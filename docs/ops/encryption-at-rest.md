# Encryption at rest (RON-246, TOR R177)

TOR R177 asks for "TLS 1.2+ in transit; encryption of sensitive data at rest
and in backups". This runbook covers the at-rest half: where QSPS keeps data,
how each hosting option encrypts it, how to prove it (AC1), how backups stay
encrypted with keys kept elsewhere (AC2), and how every key is rotated (AC3).

Which option applies depends on where BOQ hosts the system (AWS, DICT
GovCloud, a BOQ data centre, another cloud). That decision is open. Each
option below stands on its own, and the evidence script works on any Linux
host.

Contents

1. [R177 compliance matrix](#1-r177-compliance-matrix)
2. [What QSPS stores, and where](#2-what-qsps-stores-and-where)
3. [Option A: AWS (the current deploy target)](#3-option-a-aws-the-current-deploy-target)
4. [Option B: self-managed Linux host (LUKS / dm-crypt)](#4-option-b-self-managed-linux-host-luks--dm-crypt)
5. [Option C: Azure, Google Cloud, DICT GovCloud and managed Postgres providers](#5-option-c-azure-google-cloud-dict-govcloud-and-managed-postgres-providers)
6. [Backups](#6-backups)
7. [Producing the AC1 evidence](#7-producing-the-ac1-evidence)
8. [Key inventory and custody](#8-key-inventory-and-custody)
9. [Rotation procedures](#9-rotation-procedures)
10. [App-level encryption: what is and is not encrypted](#10-app-level-encryption-what-is-and-is-not-encrypted)
11. [Known gaps and follow-ups](#11-known-gaps-and-follow-ups)
12. [Security review sign-off (AC4)](#12-security-review-sign-off-ac4)

---

## 1. R177 compliance matrix

| Area                          | Control                                                         | Where it is configured                                                                                                                                                                                                      | Status                                                                                                       |
| ----------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| In transit, internet to edge  | TLS 1.2 and 1.3 only, forward-secret AEAD suites                | Production: AWS load balancer listener with ACM certificate (outside this repo). Staging: host Nginx. Bundled proxy: `nginx/nginx.conf` (`ssl_protocols TLSv1.2 TLSv1.3`). Smoke test: `scripts/smoke-tls.sh`               | In place. Confirm the ALB uses a TLS 1.2+ security policy, for example `ELBSecurityPolicy-TLS13-1-2-2021-06` |
| In transit, app to database   | TLS to Postgres                                                 | `DATABASE_URL` with `sslmode=require` (or `verify-full` with the provider CA)                                                                                                                                               | Depends on the deployed `DATABASE_URL`. Set it; RDS supports it out of the box                               |
| Database at rest              | Encrypted disk or managed DB encryption                         | Option A: RDS `StorageEncrypted` with KMS. Option B: LUKS2 under the Postgres data directory. Option C: provider encryption                                                                                                 | Needs the hosting decision (BOQ), then evidence (section 7)                                                  |
| Uploaded files at rest        | Encrypted bucket or encrypted disk                              | `STORAGE_DRIVER=s3` with SSE-KMS default bucket encryption, or `STORAGE_DRIVER=local` with `STORAGE_LOCAL_DIR` on the LUKS mount                                                                                            | Gap today, see section 11 item 1                                                                             |
| Backups                       | Encrypted to a public key; the private key is held off the host | Backups runbook, `docs/ops/backups.md` (RON-243), and section 6                                                                                                                                                             | Owned by RON-243; requirements in section 6                                                                  |
| App-level, sensitive payloads | AES-256-GCM per record, with authenticated data                 | `apps/backend/src/modules/v1/certificates/payload-cipher.ts` (`DOCUMENT_PAYLOAD_KEY`), `apps/backend/src/modules/v1/processing/steps/pe-results.ts` (`PE_RESULTS_ENCRYPTION_KEY`), turnover archive (`TURNOVER_EXPORT_KEY`) | In code. The keys are not yet forwarded by the deploy workflows, see section 11 item 2                       |
| Secrets                       | Kept out of the repo and images; injected at deploy             | GitHub environment secrets, then AWS SSM Parameter Store (production) or `/opt/staging/.env` with mode 600 (staging)                                                                                                        | In place. Store the SSM parameter as `SecureString` with KMS (section 3.5)                                   |

---

## 2. What QSPS stores, and where

### 2.1 Postgres

- The deploy compose files (`docker-compose.production.yml`,
  `docker-compose.staging.yml`) do not run Postgres. The backend reaches an
  external database through `DATABASE_URL`, a GitHub environment secret. On the
  current AWS setup that is a managed database provisioned in
  turbo-infrastructure (Terraform, outside this repo).
- The local `docker-compose.yml` expects Postgres on the host
  (`host.docker.internal`). There is no Postgres volume in any compose file.
- Postgres holds all personal data: accounts, bookings, form answers, payments,
  documents, audit log. See section 10 for the few columns that are also
  encrypted by the application.

### 2.2 Uploaded files (FileStorage)

All private files go through one interface,
`apps/backend/src/common/storage/file-storage.ts`, chosen by `STORAGE_DRIVER`
in `apps/backend/src/common/storage/storage.module.ts`:

| `STORAGE_DRIVER`  | Adapter                 | Where bytes go                                                                                                                                                                                                  |
| ----------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `local` (default) | `local-file-storage.ts` | Files under `STORAGE_LOCAL_DIR` (default `.storage`, resolved from the process working directory). Writes go to a temp file, then rename                                                                        |
| `s3`              | `s3-file-storage.ts`    | A private S3-compatible bucket (`S3_BUCKET`, `S3_REGION`, optional `S3_ENDPOINT` for Supabase Storage or MinIO). The adapter sends no `ServerSideEncryption` header, so the bucket's default encryption applies |

Keys stored (prefixes):

| Prefix                                                | Content                                                                                                  | Written by                                          |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `form-uploads/pending/<userId>/<uuid>.<ext>`          | Questionnaire file answers before the form is saved (cleaned up by `pending-uploads-cleanup.service.ts`) | `forms/form-uploads.service.ts`                     |
| `form-uploads/<userId>/<uuid>.<ext>`                  | Confirmed questionnaire uploads (IDs, permits, medical files)                                            | `forms/form-uploads.service.ts` (copy from pending) |
| `deposit-slips/<collectorId>/<uuid>.<ext>`            | Collection deposit slips                                                                                 | `payments/collection-reports.service.ts`            |
| `announcements/<uuid>.<ext>`                          | Announcement media                                                                                       | `announcements/announcements.service.ts`            |
| `archive/<dataClass>/<stamp>-<first>-<last>.jsonl.gz` | Archived records (gzip, not encrypted)                                                                   | `common/archive/archive.service.ts`                 |
| `turnover/<id>-<stamp>.qsps-turnover`                 | Turnover export, AES-256-GCM encrypted with `TURNOVER_EXPORT_KEY`                                        | `migration/turnover.service.ts`                     |

In the backend image the working directory is `/app` and the process runs as
user `nodejs` (uid 1001, gid 1001), so the default local path is
`/app/.storage` inside the container.

### 2.3 Other state

- **Redis** (`docker-compose.production.yml`, service `redis`): throttle
  counters and the RBAC permission cache, `--appendonly no`, no volume. No
  personal data. Redis 7 still writes its default RDB snapshot into the
  container's `/data`, which disappears with the container.
- **Container logs**: the Docker log driver on the host. Logs carry no
  passwords or tokens by design, but they do carry user ids and IP addresses.
  They live on the host root disk, so the root disk must be encrypted too.
- **Backups**: see section 6 and the backups runbook.

---

## 3. Option A: AWS (the current deploy target)

Production is an EC2 Auto Scaling group behind a load balancer; staging is one
EC2 instance with an Elastic IP. All of the controls below live in
turbo-infrastructure (Terraform), not in this repo. Ask the infrastructure
owner to confirm each one and paste the evidence (section 7).

### 3.1 Database: RDS (or Aurora) with KMS

- `storage_encrypted = true` and `kms_key_id = <customer managed key>` on the
  `aws_db_instance`. A customer managed key (CMK) is preferred over the AWS
  managed `aws/rds` key, because only a CMK can have its key policy restricted
  and its use audited separately.
- Encryption covers the storage, automated backups, snapshots, read replicas
  and logs of that instance.
- Snapshots copied to another region or account need `--kms-key-id` for a key
  in the target.
- An unencrypted RDS instance **cannot** be encrypted in place:
  1. Take a manual snapshot: `aws rds create-db-snapshot`.
  2. Copy it with encryption: `aws rds copy-db-snapshot --source-db-snapshot-identifier <snap> --target-db-snapshot-identifier <snap>-enc --kms-key-id <cmk-arn>`.
  3. Restore a new instance from the encrypted copy, switch `DATABASE_URL`
     during a maintenance window, then delete the old instance.
- Require TLS from the app: parameter group `rds.force_ssl = 1`, and
  `sslmode=require` (or `verify-full` with the RDS CA bundle) in `DATABASE_URL`.

### 3.2 EC2 disks (root and any data volumes)

- Turn on EBS encryption by default for the account and region:
  `aws ec2 enable-ebs-encryption-by-default` and
  `aws ec2 modify-ebs-default-kms-key-id --kms-key-id <cmk-arn>`.
- In the launch template, set `encrypted = true` and `kms_key_id` on every
  block device mapping, so new ASG instances never start unencrypted.
- An existing unencrypted volume: snapshot it, `aws ec2 copy-snapshot --encrypted --kms-key-id <cmk-arn>`,
  create a volume from the copy, swap it in. For ASG instances it is simpler to
  roll new instances from the fixed launch template.

### 3.3 Uploads: S3 with SSE-KMS

Production runs several instances, so uploads must live in S3, not on an
instance disk (see section 11 item 1).

- Bucket default encryption: SSE-KMS with a CMK and S3 Bucket Keys on.
  `aws s3api put-bucket-encryption --bucket <bucket> --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"aws:kms","KMSMasterKeyID":"<cmk-arn>"},"BucketKeyEnabled":true}]}'`
- Block all public access on the bucket; versioning on.
- Do **not** add a bucket policy that denies `PutObject` without an
  `x-amz-server-side-encryption` header: the S3 adapter sends no such header
  and relies on the bucket default, so that policy would reject every upload.
  To enforce KMS, deny only requests whose header names a different algorithm
  (`StringNotEqualsIfExists` on `s3:x-amz-server-side-encryption` = `aws:kms`).
- Grant the instance role `kms:GenerateDataKey` and `kms:Decrypt` on the CMK,
  and use the instance role instead of `S3_ACCESS_KEY_ID` /
  `S3_SECRET_ACCESS_KEY` (the adapter falls back to the default AWS credential
  chain when both are unset).
- Backend settings: `STORAGE_DRIVER=s3`, `S3_BUCKET`, `S3_REGION`.

### 3.4 Backups on AWS

RDS automated backups and snapshots inherit the instance's KMS key. The
application-level backups from RON-243 are additionally encrypted with an age
public key before they leave the host (section 6), so a leaked bucket or
snapshot copy is not enough to read them.

### 3.5 Secrets in SSM

The production workflow writes the env payload to SSM Parameter Store. Make
sure the parameter type is `SecureString` with a CMK, and that only the
instance role and the deploy role can `ssm:GetParameter` / `kms:Decrypt` it.
Evidence: `aws ssm describe-parameters --parameter-filters Key=Name,Values=<name> --query 'Parameters[0].[Type,KeyId]'`.

### 3.6 KMS key policy and rotation

- One CMK per purpose is easiest to reason about: `qsps-rds`, `qsps-ebs`,
  `qsps-s3`, `qsps-ssm`. One shared CMK is acceptable if the key policy is tight.
- `aws kms enable-key-rotation --key-id <id>` (yearly automatic rotation of
  the key material; old material stays available for decryption, nothing needs
  re-encrypting).
- Key administrators are not key users. Turn on CloudTrail for KMS events.

---

## 4. Option B: self-managed Linux host (LUKS / dm-crypt)

Use this when QSPS runs on a VM or server BOQ or DICT gives you root on, and
the provider cannot prove disk encryption. LUKS inside the VM works whatever
the hypervisor does, so it is also the fallback for Option C.

### 4.1 Target layout

```
/dev/sdb (or an LVM logical volume, or a second virtual disk)
 └─ LUKS2 container  ->  /dev/mapper/qsps_data
     └─ ext4 (or xfs)  mounted at /srv/qsps
         ├─ pgdata/           Postgres data directory (owned by uid 999 in the postgres image, or 70 in postgres:*-alpine)
         ├─ uploads/          STORAGE_LOCAL_DIR for the backend (owned by uid 1001, gid 1001)
         └─ backups-staging/  where the backup job writes before upload (encrypted to age first anyway)
```

Also encrypt the root disk (installer option "encrypt the disk" / LUKS on the
root LV) or at least swap, because Postgres pages and container logs can end
up there. Encrypted swap without a stored key:
`swap /dev/sdX2 /dev/urandom swap,cipher=aes-xts-plain64,size=512` in
`/etc/crypttab`.

### 4.2 Create and mount the encrypted volume

Run as root. Replace `/dev/sdb` with the empty disk or logical volume.
**`luksFormat` destroys whatever is on the device.**

```bash
# 0. Tools
apt-get install -y cryptsetup        # Debian/Ubuntu
# dnf install -y cryptsetup          # RHEL/Rocky/Alma

# 1. Confirm the device is the empty one
lsblk -o NAME,TYPE,SIZE,FSTYPE,MOUNTPOINT

# 2. Create the LUKS2 container (prompts for the operator passphrase twice)
cryptsetup luksFormat --type luks2 \
  --cipher aes-xts-plain64 --key-size 512 --hash sha256 \
  --pbkdf argon2id --label qsps_data /dev/sdb

# 3. Add a second keyslot: the recovery passphrase that goes to BOQ escrow
cryptsetup luksAddKey /dev/sdb

# 4. Back up the LUKS header (losing it loses the data). Store the file
#    OFF this host, with the escrow passphrase. It contains no plaintext data,
#    but anyone with it and an old passphrase can open the disk.
cryptsetup luksHeaderBackup /dev/sdb --header-backup-file /root/qsps_data.luks-header
#    -> copy it off-host, then: shred -u /root/qsps_data.luks-header

# 5. Open, make a filesystem, mount
cryptsetup open /dev/sdb qsps_data
mkfs.ext4 -L qsps_data /dev/mapper/qsps_data
mkdir -p /srv/qsps
mount /dev/mapper/qsps_data /srv/qsps

# 6. Directories and owners
mkdir -p /srv/qsps/pgdata /srv/qsps/uploads /srv/qsps/backups-staging
chown 999:999   /srv/qsps/pgdata        # postgres:16 (Debian) image; use 70:70 for postgres:16-alpine
chown 1001:1001 /srv/qsps/uploads       # backend image user nodejs
chmod 700 /srv/qsps/pgdata /srv/qsps/uploads /srv/qsps/backups-staging
```

### 4.3 Unlocking at boot

Pick one, and record which in the custody table (section 8):

| Method                             | `/etc/crypttab` line                                                                                                           | Trade-off                                                                                                         |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Operator passphrase at the console | `qsps_data UUID=<luks-uuid> none luks,discard`                                                                                 | Strongest. A reboot needs a person with the passphrase (out-of-band console)                                      |
| Network-bound (Clevis + Tang)      | `qsps_data UUID=<luks-uuid> none luks,_netdev,discard` plus `clevis luks bind -d /dev/sdb tang '{"url":"http://<tang-host>"}'` | Unattended reboot only while the Tang server on BOQ's network is reachable. A stolen disk will not open elsewhere |
| TPM2                               | `systemd-cryptenroll --tpm2-device=auto --tpm2-pcrs=7 /dev/sdb`, then `qsps_data UUID=<luks-uuid> none luks,tpm2-device=auto`  | Unattended. Protects a removed disk, not a stolen whole server. Virtual TPMs depend on the hypervisor             |

Never put a key file on the same host unencrypted (`/etc/crypttab` third field
pointing to a file on the root disk), unless the root disk is itself LUKS
encrypted with a passphrase or TPM.

Get the UUID with `cryptsetup luksUUID /dev/sdb`. Then in `/etc/fstab`:

```
/dev/mapper/qsps_data  /srv/qsps  ext4  defaults,noatime,nofail,x-systemd.requires=systemd-cryptsetup@qsps_data.service  0 2
```

Make Docker wait for the mount, otherwise containers can start on an empty
`/srv/qsps` on the root disk:

```bash
mkdir -p /etc/systemd/system/docker.service.d
cat >/etc/systemd/system/docker.service.d/qsps-data.conf <<'EOF'
[Unit]
RequiresMountsFor=/srv/qsps
EOF
systemctl daemon-reload
```

### 4.4 Putting the Docker volumes on the encrypted mount

Two ways. Either works; the evidence script checks the resulting paths.

**(a) Bind mounts into `/srv/qsps` (recommended).** Explicit, easy to audit.
`docker-compose.production.yml` is not changed by this ticket (the backup
service from RON-243 is added there). On a self-managed host, put the
following in an override file next to it, for example
`/opt/app/docker-compose.encrypted.yml`, and start with
`docker compose -f docker-compose.production.yml -f docker-compose.encrypted.yml up -d`:

```yaml
# docker-compose.encrypted.yml - self-managed host only (RON-246).
# Postgres and uploads live on the LUKS mount at /srv/qsps.
services:
  postgres:
    image: postgres:16
    container_name: qsps-postgres
    environment:
      POSTGRES_DB: qsps
      POSTGRES_USER: ${POSTGRES_USER:?POSTGRES_USER is required}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}
      PGDATA: /var/lib/postgresql/data/pgdata
    volumes:
      # Bind mount, not a named volume: the data is wherever /srv/qsps is,
      # and /srv/qsps is the dm-crypt device.
      - /srv/qsps/pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d qsps"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped
    # No ports: reachable only from the compose network.

  backend:
    environment:
      # Same container network, so TLS is optional on this hop; the traffic
      # never leaves the host. DATABASE_URL must then point at the service:
      #   postgres://<user>:<password>@postgres:5432/qsps
      - STORAGE_DRIVER=local
      - STORAGE_LOCAL_DIR=/var/lib/qsps/uploads
    volumes:
      - /srv/qsps/uploads:/var/lib/qsps/uploads
    depends_on:
      postgres:
        condition: service_healthy
```

Notes:

- Compose merges `environment` lists from both files, so the override adds
  `STORAGE_DRIVER` and `STORAGE_LOCAL_DIR` to the backend's existing settings.
- With a single host, `STORAGE_DRIVER=local` is fine. With more than one app
  host, use S3-compatible storage (MinIO on the encrypted mount, or a provider
  bucket) instead, so every instance sees the same files.
- The postgres image runs as uid 999 (Debian) after its entrypoint; the
  `chown` in 4.2 matches that.

**(b) Move Docker's whole data root onto the encrypted mount.** Simpler if
you want every named volume, image layer and container log encrypted:

```bash
systemctl stop docker docker.socket
mkdir -p /srv/qsps/docker
rsync -aHAX /var/lib/docker/ /srv/qsps/docker/
cat >/etc/docker/daemon.json <<'EOF'
{ "data-root": "/srv/qsps/docker" }
EOF
systemctl start docker
docker info --format '{{ .DockerRootDir }}'   # -> /srv/qsps/docker
```

Then named volumes resolve under `/srv/qsps/docker/volumes/...`, and the
script can check them with `--docker-volume pgdata=<volume-name>`. Keep the
old `/var/lib/docker` until the stack is verified, then remove it.

### 4.5 Moving existing data onto the encrypted mount

1. Take and verify a backup (backups runbook).
2. `docker compose ... stop backend web postgres`.
3. `rsync -aHAX --numeric-ids <old pgdata>/ /srv/qsps/pgdata/` and the same
   for uploads.
4. Start with the override file, check `/api/v1/health` and a known upload.
5. Run the evidence script (section 7).
6. Securely remove the old plaintext copies. `shred` is not reliable on SSDs
   or thin-provisioned virtual disks; if the old data sat on such a disk,
   treat that disk as sensitive until it is discarded or its whole volume is
   wiped by the provider.

---

## 5. Option C: Azure, Google Cloud, DICT GovCloud and managed Postgres providers

The rule is the same everywhere: the database storage, the file storage and
the backups each need provider encryption that you can show with a command or
an attestation, or LUKS inside the VM (Option B).

### 5.1 Microsoft Azure

| Data     | Control                                                                                                                                     | Evidence                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| VM disks | Server-side encryption with platform keys (always on) or customer-managed keys through a Disk Encryption Set; optionally encryption at host | `az disk show -g <rg> -n <disk> --query "encryption"` and `az vm show -g <rg> -n <vm> --query "securityProfile.encryptionAtHost"` |
| Database | Azure Database for PostgreSQL flexible server: always encrypted at rest; CMK through Key Vault optional                                     | `az postgres flexible-server show -g <rg> -n <srv> --query "dataEncryption"`                                                      |
| Uploads  | Blob Storage (S3-compatible only through a gateway; QSPS speaks S3, so use MinIO in gateway mode or LUKS + `local`)                         | `az storage account show -n <acct> --query "encryption"`                                                                          |
| Keys     | Key Vault with purge protection and soft delete; rotation policy on the key                                                                 | `az keyvault key rotation-policy show --vault-name <kv> -n <key>`                                                                 |

### 5.2 Google Cloud

| Data     | Control                                                                                                      | Evidence                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| VM disks | Always encrypted (Google-managed); CMEK through Cloud KMS optional                                           | `gcloud compute disks describe <disk> --zone <z> --format="value(diskEncryptionKey.kmsKeyName)"` (empty = Google-managed) |
| Database | Cloud SQL for PostgreSQL: always encrypted; CMEK optional                                                    | `gcloud sql instances describe <inst> --format="value(diskEncryptionConfiguration.kmsKeyName,diskEncryptionStatus)"`      |
| Uploads  | Cloud Storage through its S3-interoperable XML API (`S3_ENDPOINT=https://storage.googleapis.com`, HMAC keys) | `gcloud storage buckets describe gs://<bucket> --format="value(default_kms_key)"`                                         |
| Keys     | Cloud KMS key with a rotation period                                                                         | `gcloud kms keys describe <key> --keyring <ring> --location <loc> --format="value(rotationPeriod,nextRotationTime)"`      |

### 5.3 DICT GovCloud or a BOQ data centre

These are usually VMware or OpenStack. Ask the provider, in writing, for:

- whether VM disks are encrypted at rest (vSAN data-at-rest encryption,
  VM Encryption with a KMS, or an OpenStack Cinder encrypted volume type), who
  holds the keys, and how that is evidenced;
- whether backups and snapshots they take of the VM are encrypted, and who can
  restore them.

If the answer is "no", "not for this tier" or cannot be evidenced, use
Option B inside the VM. That keeps the keys with BOQ regardless of the
hypervisor. The provider can then still snapshot the VM, but only ciphertext.

### 5.4 Managed Postgres from another provider (Supabase, Neon and similar)

These encrypt storage at rest (AES-256) on their side. The evidence is the
provider's security documentation and its SOC 2 / ISO 27001 report, saved
with the sign-off, plus `sslmode=require` in `DATABASE_URL`. Keys are held by
the provider, which BOQ must accept in the security review (AC4). The
QSPS-side backups (section 6) are still encrypted with BOQ's own key.

---

## 6. Backups

The backup job, its schedule and its restore steps are owned by RON-243: see
the backups runbook, `docs/ops/backups.md`. This section states the
encryption requirements that runbook satisfies, so the R177 evidence is
complete in one place.

1. **Encrypt before the data leaves the host.** Each dump and each uploads
   archive is encrypted with [age](https://age-encryption.org) to one or more
   public keys (`age -r <recipient> ...` or `age -R recipients.txt ...`). GPG
   with public keys is an acceptable alternative. Never use a symmetric
   passphrase stored on the host.
2. **The private key never sits on the database host or next to the backups.**
   The host only has the public recipients. The private identity file is held
   offline, as in section 8: one copy with the QSPS operations lead (hardware
   token or password manager), one sealed copy in BOQ escrow.
3. **At least two recipients.** One operations key plus one BOQ escrow key, so
   losing a single private key does not lose every backup.
4. **The storage target is encrypted too.** For S3, SSE-KMS with a CMK and
   the bucket's Object Lock / versioning as in RON-243. That is defence in
   depth; the age layer is what makes AC2 hold.
5. **Restores happen on a separate machine** that has the private key for the
   duration of the restore drill only.
6. **Provider snapshots** (RDS snapshots, EBS snapshots, hypervisor
   snapshots) are encrypted by the provider key (sections 3 to 5). They are a
   second line, not a replacement for the age-encrypted backups.

Evidence for AC2: the recipients file on the host contains only public keys
(lines starting `age1`), `ls` of the backup location shows `.age` files only,
and a restore drill record from the backups runbook naming who held the
private key.

---

## 7. Producing the AC1 evidence

### 7.1 The check script

`scripts/security/check-encryption-at-rest.sh` (tests:
`scripts/security/check-encryption-at-rest.test.sh`). It is read-only, prints
one `PASS` / `FAIL` / `UNKNOWN` line per location and a summary, and exits `0`
(all pass), `1` (something is not encrypted) or `2` (could not tell). Run it as
root on the host. `--help` lists every option.

Self-managed host (Option B):

```bash
sudo bash scripts/security/check-encryption-at-rest.sh \
  --pgdata /srv/qsps/pgdata --uploads /srv/qsps/uploads \
  --path backups=/srv/qsps/backups-staging --evidence \
  | tee "encryption-evidence-$(hostname)-$(date -u +%Y%m%d).txt"
```

With Docker named volumes instead of bind mounts:

```bash
sudo bash scripts/security/check-encryption-at-rest.sh --no-pgdata --no-uploads \
  --docker-volume pgdata=<project>_pgdata --docker-volume uploads=<project>_uploads --evidence
```

AWS (Option A), from a production instance with the instance role, or from an
admin workstation for the managed parts:

```bash
bash scripts/security/check-encryption-at-rest.sh --no-pgdata --no-uploads \
  --rds-instance <db-instance-id> --s3-bucket <uploads-bucket> --s3-bucket <backup-bucket>

# On an instance: is the root EBS volume encrypted? (needs ec2:DescribeVolumes)
sudo bash scripts/security/check-encryption-at-rest.sh --no-pgdata --no-uploads \
  --path root=/ --path docker=/var/lib/docker --check-ebs
```

Defaults: `--pgdata` is `$QSPS_PGDATA_PATH` or `/srv/qsps/pgdata`;
`--uploads` is `$QSPS_UPLOADS_PATH` or `/srv/qsps/uploads`.

### 7.2 Commands to paste alongside it

Self-managed host:

```bash
lsblk -o NAME,TYPE,FSTYPE,SIZE,MOUNTPOINT
findmnt --target /srv/qsps/pgdata
findmnt --target /srv/qsps/uploads
cryptsetup status qsps_data            # type LUKS2, cipher aes-xts-plain64, keysize 512 bits
cryptsetup luksDump /dev/sdb | grep -E '^(Version|Keyslots|  [0-9]+: luks2)|Cipher|PBKDF'
cat /etc/crypttab                       # shows the unlock method, not a key
docker inspect qsps-postgres --format '{{ json .Mounts }}'
docker inspect production-backend --format '{{ json .Mounts }}'
```

`cryptsetup luksDump` prints the header (salts, keyslot parameters), never the
volume key, as long as `--dump-volume-key` / `--dump-master-key` is not given.
Never run it with those options for evidence.

AWS:

```bash
aws rds describe-db-instances --db-instance-identifier <id> \
  --query 'DBInstances[0].[DBInstanceIdentifier,StorageEncrypted,KmsKeyId]' --output table
aws ec2 get-ebs-encryption-by-default
aws ec2 describe-volumes --filters Name=attachment.instance-id,Values=<instance-id> \
  --query 'Volumes[].[VolumeId,Encrypted,KmsKeyId]' --output table
aws ec2 describe-launch-template-versions --launch-template-id <lt-id> --versions '$Latest' \
  --query 'LaunchTemplateVersions[0].LaunchTemplateData.BlockDeviceMappings[].Ebs.[Encrypted,KmsKeyId]'
aws s3api get-bucket-encryption --bucket <uploads-bucket>
aws s3api get-public-access-block --bucket <uploads-bucket>
aws kms get-key-rotation-status --key-id <cmk-id>
```

Store the outputs with the date, host and operator name in the security
review folder. Re-run after every infrastructure change and at least once a
quarter.

---

## 8. Key inventory and custody

Names only. Values live in the GitHub environment secrets, then SSM
(production) or `/opt/staging/.env` (staging), or in the custody locations
below. Nothing here is ever committed.

| Key / secret                                                                                                                      | Protects                                                                                               | Format                                                                                    | Used by                                        | Custody                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| LUKS operator passphrase (Option B)                                                                                               | Encrypted data disk                                                                                    | Passphrase, keyslot 0                                                                     | Operator at boot (or Clevis/TPM)               | Operations lead, password manager                                                                       |
| LUKS recovery passphrase + header backup (Option B)                                                                               | Disk recovery                                                                                          | Passphrase, keyslot 1; header file                                                        | Disaster recovery only                         | BOQ escrow, sealed, two-person access                                                                   |
| AWS KMS CMKs (`qsps-rds`, `qsps-ebs`, `qsps-s3`, `qsps-ssm`) (Option A)                                                           | RDS, EBS, S3, SSM                                                                                      | KMS key, material never leaves KMS                                                        | AWS services, instance role                    | Key admins in AWS IAM; CloudTrail audited                                                               |
| Backup age identities (RON-243)                                                                                                   | Backup files                                                                                           | age X25519 key pair; only the public `age1...` recipients on the host                     | Backup job encrypts; restore drill decrypts    | Private keys: operations lead (hardware token or password manager) and BOQ escrow; never on the DB host |
| `DOCUMENT_PAYLOAD_KEY`                                                                                                            | CRT-7 payloads (human remains, biological substance documents) in `documents.payload`                  | 32 bytes, base64                                                                          | Backend                                        | Secret store; escrow copy with BOQ (losing it makes those payloads unreadable)                          |
| `PE_RESULTS_ENCRYPTION_KEY`                                                                                                       | CRT-9 Physical Examination step results                                                                | 32 bytes, 64 hex                                                                          | Backend                                        | As above                                                                                                |
| `TURNOVER_EXPORT_KEY`                                                                                                             | Turnover archive (MIG-6)                                                                               | 32 bytes, base64                                                                          | Backend; `turnover-decrypt` script on BOQ side | Supplied by BOQ; see the turnover docs (RON-245)                                                        |
| `BETTER_AUTH_SECRET`                                                                                                              | Session signing; encryption of TOTP secrets, recovery codes and emailed OTPs; HMAC of SMS destinations | High-entropy string (`authSecretSchema`)                                                  | Backend and the auth package                   | Secret store                                                                                            |
| `DATABASE_URL` (password part), `POSTGRES_PASSWORD` (Option B)                                                                    | Database login                                                                                         | Password                                                                                  | Backend, backup job                            | Secret store                                                                                            |
| `REDIS_PASSWORD`                                                                                                                  | Redis login                                                                                            | Password                                                                                  | Backend, Redis                                 | Secret store                                                                                            |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`                                                                                       | Bucket access (only when no instance role)                                                             | Access key                                                                                | Backend                                        | Secret store; prefer the instance role                                                                  |
| `SMTP_PASS`, `SMS_API_TOKEN`, `FCM_PRIVATE_KEY`, `CAPTCHA_SECRET_KEY`, `GOOGLE_CLIENT_SECRET`, `POSTHOG_FEATURE_FLAGS_SECRET_KEY` | Third-party service credentials                                                                        | Provider-specific                                                                         | Backend / auth                                 | Secret store; owned at each provider's console                                                          |
| `SENTRY_AUTH_TOKEN`                                                                                                               | Source-map upload in CI                                                                                | Token                                                                                     | CI only                                        | GitHub secret                                                                                           |
| `DEMO_GATEWAY_SECRET`, `FAKE_PAYMENT_SECRET`                                                                                      | Demo simulators only                                                                                   | String                                                                                    | Backend while `DEMO_MODE` is on                | Not production secrets; never enable `DEMO_MODE` in production                                          |
| TLS private keys                                                                                                                  | HTTPS                                                                                                  | ACM-managed (production), certbot files (staging host Nginx, bundled proxy `nginx/certs`) | Load balancer, Nginx                           | ACM: never exported. Certbot: `/etc/letsencrypt` on the host, root-only                                 |

Custody rules:

- Every escrow copy is two-person: one QSPS operations person and one BOQ
  security officer, logged when opened.
- A key's escrow copy is tested when it is created (decrypt a test record or
  open the LUKS volume with the recovery keyslot) and after every rotation.
- People leaving the project: rotate every secret they could read (section 9).

---

## 9. Rotation procedures

Schedule: yearly for keys with no automatic rotation, immediately on suspected
compromise or when someone with access leaves. Record each rotation (date,
key name, operator, reviewer) in the change log for the security review.

### 9.1 Disk keys

**LUKS passphrases (cheap, no data re-encryption):**

```bash
cryptsetup luksAddKey /dev/sdb               # add the new passphrase (asks for an existing one)
cryptsetup open --test-passphrase /dev/sdb   # confirm the new one works
cryptsetup luksKillSlot /dev/sdb <old-slot>  # remove the old slot (see luksDump for slot numbers)
cryptsetup luksHeaderBackup /dev/sdb --header-backup-file <file>   # new header backup to escrow, replace the old one
```

The old header backup still opens with the old passphrase, so replace it in
escrow and destroy the old copy.

**LUKS volume key (only after a suspected volume-key leak):** LUKS2 can
re-encrypt online: `cryptsetup reencrypt /dev/sdb` (keeps the device usable;
takes hours on large disks; take a backup first; the header backup must be
renewed afterwards).

**Clevis/Tang:** rotate Tang keys on the Tang server (`tangd-keygen`, mark the
old key hidden), then `clevis luks regen -d /dev/sdb -s <slot>`.

**TPM2:** `systemd-cryptenroll --wipe-slot=tpm2 --tpm2-device=auto /dev/sdb`
after firmware or boot-chain changes.

**AWS KMS:** `aws kms enable-key-rotation` gives yearly automatic rotation
with no re-encryption. To move to a different CMK, RDS needs the
snapshot-copy-restore path (3.1), EBS needs snapshot copy (3.2), and S3 needs
the new default key plus a batch copy-in-place of existing objects if they
must move off the old key.

**Azure / GCP:** rotation policy on the Key Vault key or Cloud KMS key
rotation period; disks and databases pick up new versions automatically when
configured for automatic key version updates.

### 9.2 Backup encryption keys (age)

1. Generate a new identity offline: `age-keygen -o qsps-backup-<yyyy>.key`
   (prints the public `age1...` recipient).
2. Add the new recipient to the host's recipients file **alongside** the old
   one; run one backup and test-restore it with the new private key.
3. Remove the old recipient from the recipients file.
4. Keep the old private key in escrow until every backup encrypted to it has
   passed its retention period (see the backups runbook), then destroy it and
   record the destruction.
5. If the old private key leaked: stop relying on old backups; take a fresh
   backup immediately, and shorten or purge the old backup chain after BOQ
   agrees.

### 9.3 `DOCUMENT_PAYLOAD_KEY` and `PE_RESULTS_ENCRYPTION_KEY`

Both ciphers store a fixed-format envelope with **no key identifier** (CRT-7:
`{v, alg, iv, tag, data}`; CRT-9: `{scheme, nonce, tag, ciphertext}`), and the
backend reads exactly one key. Changing the environment value therefore makes
every existing encrypted record unreadable until it is re-encrypted.

Procedure until keyed rotation exists (section 11 item 3):

1. Generate the new key: `openssl rand -base64 32` (CRT-7) or
   `openssl rand -hex 32` (CRT-9). Keep it in the secret store, not a file.
2. Take and verify a backup.
3. In a maintenance window with the backend stopped, run a one-off
   re-encryption job that opens every affected row with the old key and seals
   it with the new one in one transaction (CRT-7 rows: `documents` with an
   encrypted payload, bound to their document type and number; CRT-9 rows: the
   PE step results, bound to booking item, step, form template and version).
   This tool does not exist yet; it must reuse `payload-cipher.ts` and
   `pe-results.ts` so the authenticated data stays identical.
4. Deploy the new key, start the backend, open one record of each kind.
5. Keep the old key in escrow for the backup retention period, because
   restored backups hold rows sealed with it.

Rotate only on suspected compromise until step 3 has tooling.

### 9.4 `TURNOVER_EXPORT_KEY`

Each turnover archive is sealed with the key that was set when it was
exported. Rotation: BOQ supplies a new key, it is deployed, and new exports
use it. BOQ keeps old keys for as long as it keeps old archives. Details are
in the turnover documentation (RON-245).

### 9.5 `BETTER_AUTH_SECRET`

Better Auth 1.7 uses this one value to sign sessions and to encrypt each
user's TOTP secret, recovery codes and emailed one-time codes (the
`twoFactor` plugin in `packages/auth/src/auth-plugins.ts`). The backend also
uses it as the HMAC key for queued SMS destinations
(`smsDestinationKey` in `packages/auth/src/sms.ts`). Rotating it:

- signs every user out;
- makes stored TOTP secrets and recovery codes undecryptable, so affected
  users must set up MFA again (staff are required to);
- makes queued, unsent SMS notifications fail their destination check (they
  are marked `failed`).

Procedure: announce a window; drain the notification outbox; generate the
value as in the README section "Generating BETTER_AUTH_SECRET"; deploy; tell
users to sign in again and re-enrol MFA. There is no admin screen today that
resets a user's two-factor enrolment, so the rotation also needs a one-off,
reviewed maintenance step that removes the users' Better Auth `two_factor`
rows and clears their two-factor flag, after which staff are sent to MFA
enrolment on their next sign-in. Rotate on compromise or yearly, as BOQ
decides.

### 9.6 Other application secrets

| Secret                                                                                                                            | Rotation                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database password (`DATABASE_URL`, `POSTGRES_PASSWORD`)                                                                           | Create the new password (`ALTER ROLE ... PASSWORD`, or RDS master password / Secrets Manager rotation), update the secret, deploy, confirm health. Keep the old one valid until the deploy finishes, then revoke |
| `REDIS_PASSWORD`                                                                                                                  | Update the secret and redeploy; Redis and backend restart together. Only cache and throttle state is lost                                                                                                        |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`                                                                                       | Create a second access key, deploy it, delete the old one. Better: remove them and use the instance role                                                                                                         |
| `SMTP_PASS`, `SMS_API_TOKEN`, `FCM_PRIVATE_KEY`, `CAPTCHA_SECRET_KEY`, `GOOGLE_CLIENT_SECRET`, `POSTHOG_FEATURE_FLAGS_SECRET_KEY` | Issue a new credential at the provider, update the secret, deploy, revoke the old credential                                                                                                                     |
| `SENTRY_AUTH_TOKEN`                                                                                                               | Create a new token in Sentry, update the GitHub secret, revoke the old one                                                                                                                                       |

After any change to GitHub environment secrets, rerun the deploy so SSM
(production) or `/opt/staging/.env` (staging) gets the new values.

### 9.7 TLS certificates

- Production: ACM renews automatically. Check the ALB listener's certificate
  expiry and security policy quarterly.
- Staging host Nginx and the bundled proxy: certbot renews automatically; test
  with `certbot renew --dry-run`. To rotate the private key (compromise), run
  `certbot certonly --force-renewal --reuse-key=false -d <domain>`, reload
  Nginx, and revoke the old certificate (`certbot revoke`).
- Verify with `scripts/smoke-tls.sh` (bundled proxy) or
  `openssl s_client -connect <host>:443 -tls1_2` and `-tls1_1` (the second must
  fail).

---

## 10. App-level encryption: what is and is not encrypted

Disk or managed-DB encryption (sections 3 to 5) protects all of the data below
against a stolen disk, snapshot or backup. App-level encryption additionally
protects a few fields against someone who can read the database itself. This
is the current state; this ticket adds no app-level encryption.

| Data                                                                                                                                                           | App-level protection                                                                                        | Code                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| CRT-7 document payloads (human remains, biological permit, biological certification)                                                                           | AES-256-GCM, random 96-bit IV, document type and number as authenticated data                               | `certificates/payload-cipher.ts`, `DOCUMENT_PAYLOAD_KEY`                                                |
| CRT-9 Physical Examination step results                                                                                                                        | AES-256-GCM, random nonce, booking item, step, template and version as authenticated data                   | `processing/steps/pe-results.ts`, `PE_RESULTS_ENCRYPTION_KEY`                                           |
| Turnover archive files                                                                                                                                         | AES-256-GCM with BOQ's key; sha256 of the ciphertext stored                                                 | `migration/turnover.service.ts`, `TURNOVER_EXPORT_KEY`                                                  |
| TOTP secrets, recovery codes, emailed OTPs                                                                                                                     | Encrypted by Better Auth with `BETTER_AUTH_SECRET`                                                          | `packages/auth/src/auth-plugins.ts` (`storeOTP: "encrypted"`)                                           |
| Passwords and staff password history                                                                                                                           | One-way hashes (Better Auth format)                                                                         | `packages/db/src/schema.ts` (`password_hash`)                                                           |
| Kiosk device tokens                                                                                                                                            | SHA-256 hash only                                                                                           | `payments/kiosks.service.ts`, `kiosks.token_hash`                                                       |
| SMS verification codes, SMS destinations                                                                                                                       | HMAC-SHA256 with `BETTER_AUTH_SECRET`                                                                       | `packages/auth/src/sms.ts`                                                                              |
| Audit log                                                                                                                                                      | Integrity only (sha256 hash chain), not confidentiality                                                     | `common/audit/audit-chain.ts`                                                                           |
| Client offline queue (onsite captures synced later)                                                                                                            | Encrypted and identity-scoped on the client; the server receives it over TLS and stores it as ordinary rows | `apps/web/features/processing/api/offline-mutations.ts`, `payments.service.ts` (`collectOfflineOnsite`) |
| **Not app-encrypted:** user profile data (names, email, mobile, address), bookings, form answers other than PE results, payments and receipts, settlement data | Rely on disk / managed-DB encryption                                                                        |                                                                                                         |
| **Not app-encrypted:** Google OAuth access and refresh tokens in the `account` table (Better Auth `encryptOAuthTokens` is not enabled)                         | Rely on disk / managed-DB encryption                                                                        | `packages/auth/src/config.ts` (`account`)                                                               |
| **Not app-encrypted:** uploaded files (`form-uploads/`, `deposit-slips/`, `announcements/`)                                                                    | Rely on bucket SSE or the encrypted disk                                                                    | `common/storage/*`                                                                                      |
| **Not app-encrypted:** archive files (`archive/<dataClass>/*.jsonl.gz`)                                                                                        | gzip only; rely on bucket SSE or the encrypted disk                                                         | `common/archive/archive.service.ts`                                                                     |

---

## 11. Known gaps and follow-ups

Found while writing this runbook. None is fixed by RON-246; each needs its own
ticket or a decision.

1. **Deployed uploads are on the container's writable layer.** Neither
   `docker-compose.production.yml` nor `docker-compose.staging.yml` sets
   `STORAGE_DRIVER`, `STORAGE_LOCAL_DIR` or any volume for the backend, so the
   backend uses `local` storage at `/app/.storage` inside the container. The
   files are lost when the container is recreated (every deploy), and in the
   production ASG each instance sees only its own files. The backend logs a
   warning at boot in production for this. Fix: set `STORAGE_DRIVER=s3` and
   the `S3_*` settings in the deploy payloads and compose files (production),
   and either S3 or a bind mount on the encrypted volume (staging, single
   host). The compose file is owned by RON-243 for now, so this is a
   follow-up.
2. **The app-level encryption keys are not deployed.** The deploy workflows
   (`.github/workflows/deploy-production.yml`, `deploy-staging.yml`) and the
   deploy compose files do not forward `DOCUMENT_PAYLOAD_KEY`,
   `PE_RESULTS_ENCRYPTION_KEY` or `TURNOVER_EXPORT_KEY`. Those features fail
   closed (cannot issue or read CRT-7 / CRT-9 records, cannot export) rather
   than storing plaintext, but they do not work in a deployed environment
   until the keys are added.
3. **No keyed rotation for CRT-7 / CRT-9 payloads.** The envelopes carry no
   key id, so rotation needs a re-encryption job (9.3). Suggested follow-up:
   add a key id to the envelope and accept a list of old keys for decryption.
4. **Archive files are not encrypted by the app.** They rely on storage
   encryption only. Consider sealing them like the turnover archive.
5. **OAuth tokens in plaintext columns.** Enable Better Auth
   `account.encryptOAuthTokens`, or stop storing refresh tokens, if Google
   sign-in is used in production.
6. **ALB TLS policy and `sslmode` on `DATABASE_URL`** live outside this repo;
   confirm both during the review.

---

## 12. Security review sign-off (AC4)

To be completed by the reviewer (Ronnie / BOQ security). Attach the evidence
from section 7.

| Item                                                      | Evidence attached | Reviewer | Date | Result |
| --------------------------------------------------------- | ----------------- | -------- | ---- | ------ |
| Hosting option chosen (A / B / C)                         |                   |          |      |        |
| Database storage encrypted                                |                   |          |      |        |
| Uploads storage encrypted (and gap 1 resolved)            |                   |          |      |        |
| Host root disk / swap encrypted                           |                   |          |      |        |
| Backups encrypted, private key off-host (backups runbook) |                   |          |      |        |
| Key custody table filled in and escrow tested             |                   |          |      |        |
| Rotation procedures accepted                              |                   |          |      |        |
| App-level keys deployed (gap 2)                           |                   |          |      |        |
