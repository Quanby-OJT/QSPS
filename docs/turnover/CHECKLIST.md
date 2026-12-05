# Turnover checklist: five working days (RON-245)

TOR X, XVII and XXII.12 give five working days from BOQ's written request to
hand over the source code, database, API documentation, system documentation,
configuration and stored files. This is the plan for those days. Day 1 is the
first working day after the request is received; Philippine public holidays
do not count. How each step works: [README.md](README.md).

Copy this file into the hand-over record and tick it as you go.

## Day 1: acknowledge and prepare

* [ ] Acknowledge BOQ's request in writing; note the date received and the
      due date (day 5).
* [ ] Name the people: QSPS turnover lead, the Super Admin who builds the
      archive, BOQ's receiving officer.
* [ ] Agree with BOQ how the archive is delivered (download link, encrypted
      drive, BOQ's file transfer) and how the key and the secrets are exchanged.
* [ ] BOQ supplies the key (`openssl rand -base64 32`), over a channel separate
      from the archive.
* [ ] Identify the release in production (image tag / `IMAGE_TAG`) and its git
      tag. Tag it now if it is not tagged.

## Day 2: configure and rehearse

* [ ] Build the release folder from that tag:
      `scripts/turnover/build-source-bundle.sh <tag> <folder>`.
* [ ] Mount it read-only on the backend, set `TURNOVER_SOURCE_DIR`, set
      `TURNOVER_EXPORT_KEY`, check `TURNOVER_WORK_DIR` has room; restart.
* [ ] Rehearse on staging (or a copy) with [DRY-RUN.md](DRY-RUN.md): every
      part **Included**, `turnover-decrypt` reports all files match.

## Day 3: build the archive

* [ ] Super Admin: Administration > Turnover export > Build turnover archive.
* [ ] Status **Ready**, no "not a complete turnover" warning. Any part
      **Partial** or **Missing**: fix the cause in its note and build again.
* [ ] Download it. Record the export id, size and sha256 checksum shown under
      Archive contents.
* [ ] Open it yourself with `turnover:decrypt` and keep its output.

## Day 4: deliver

* [ ] Deliver the `.qsps-turnover` file by the agreed channel.
* [ ] Send the checksum separately so BOQ can check the file they received.
* [ ] Hand over the secrets (database, auth, payment, SMS, SMTP, storage
      credentials) through BOQ's secure channel. Never inside the archive.
* [ ] Optional: transfer the GitHub repository or add BOQ's owners.
* [ ] Hand over what is outside the code (cloud accounts, domains, DNS) under
      the hosting agreement.

## Day 5: BOQ confirms

* [ ] BOQ runs `turnover:decrypt`: all files match, every part included.
* [ ] BOQ restores the database into an empty PostgreSQL (README section 5)
      and checks the row counts against `manifest.json`.
* [ ] BOQ clones the source bundle and checks the commit against `SOURCE.json`.
* [ ] Get BOQ's signed acknowledgement.

## After the hand-over

* [ ] Rotate every secret that was handed over or that BOQ now controls.
* [ ] Unset `TURNOVER_EXPORT_KEY` if no further turnover is expected; the
      stored archive is deleted after 7 days.
* [ ] File the record below.

## Record

| Item | Value |
| -- | -- |
| Request received (date) | |
| Due (day 5) | |
| Release tag / commit | |
| Export id | |
| Archive size / sha256 | |
| Parts (from the screen or `turnover:decrypt`) | |
| Delivered (date, channel) | |
| Secrets handed over (date, channel) | |
| BOQ acknowledgement (name, date) | |
