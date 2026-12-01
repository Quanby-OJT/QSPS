# Legacy cutover runbook (MIG-5)

How BOQ moves from the legacy system to QSPS on cutover day. It lists the
freeze, the steps in order, who does each, the checks that must pass before
the next step, and how to roll back.

> **Draft.** The legacy dump has not been handed over (PRD decision B3). Times,
> names and the pass threshold below are placeholders until BOQ and the
> previous Service Provider agree them. Rehearse this runbook end to end on a
> staging copy before using it in production.

Tools: `tools/legacy-migration/` (extract, rehearse, check-qr, purge; see its
README). Staging format and import rules: `docs/migration/README.md`.

## Roles

| Role               | Who (to confirm)                     | Does                                                    |
| ------------------ | ------------------------------------ | ------------------------------------------------------- |
| Cutover lead       | Quanby team lead                     | Runs the timeline, calls go / no-go and rollback        |
| Migration operator | Quanby developer                     | Restores the dump, runs extract and the imports         |
| QSPS administrator | Holder of `migration.imports:manage` | Signs in for the imports; reviews every batch           |
| BOQ data owner     | BOQ                                  | Signs off each reconciliation report and the QR samples |
| Legacy provider    | Previous Service Provider            | Delivers the final dump; freezes the legacy system      |
| DevOps             | Quanby DevOps                        | Backups, maintenance page, old-domain redirect          |

## Before cutover day

- [ ] Final dump format agreed with the legacy provider; `src/legacy-schema.ts`
      and `config/code-map.json` updated and reviewed (README, "When the real
      dump arrives").
- [ ] Real `LegacyQrResolver` merged, matching the format of BOQ's sample codes.
- [ ] Full **commit rehearsal on a staging copy** done:
      `pnpm rehearse -- --commit --staging-copy`. Every file at or above the
      agreed threshold, and `rehearsal.md` signed by BOQ. Record its run time:
      it sets the freeze window below.
- [ ] `pnpm check-qr` passes on the staging copy for BOQ's ten sample codes.
- [ ] Clients told about the claim process (`/claim-account`, MIG-2).
- [ ] DevOps ready to point the old verification host at
      `<QSPS>/verify/legacy/<old path>`.

## Timeline

`T` is the moment the legacy system stops taking changes. The freeze lasts the
recorded rehearsal time plus at least 100% margin.

| When       | Step                                                                                                                                                 | Owner                       | Done when                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------- |
| T − 1 day  | 1. Announce the freeze window to BOQ staff and clients.                                                                                              | Cutover lead                | Notice sent                                       |
| T − 2 h    | 2. **Backup QSPS** production database; confirm the restore works.                                                                                   | DevOps                      | Backup id recorded                                |
| T          | 3. **Freeze** the legacy system: read-only or offline.                                                                                               | Legacy provider             | Provider confirms no writes since T               |
| T          | 4. QSPS shows a maintenance notice for imports (bookings continue).                                                                                  | DevOps                      | Notice visible                                    |
| T + 15 min | 5. Final dump handed over and restored as `legacy_restore` on the encrypted migration machine.                                                       | Legacy provider, operator   | Restore finished; row counts match the provider's |
| T + 30 min | 6. `pnpm extract`. Check `unmapped.csv` and "Not in the code map" lines are empty or agreed.                                                         | Operator                    | manifest.json saved                               |
| then       | 7. Import in order, each as dry-run then commit: Locations, Services (if any), Client accounts, Code mappings, Bookings, Payments, Issued documents. | Operator with administrator | Each batch committed, nothing left valid          |
| after each | 8. Download the reconciliation CSV; compare source, imported, skipped and the payments day totals.                                                   | Administrator               | Counts match; payment days all `Equal`            |
| then       | 9. Verification checks (below).                                                                                                                      | Operator, BOQ               | All pass                                          |
| then       | 10. **Go / no-go.**                                                                                                                                  | Cutover lead with BOQ       | Signed                                            |
| go         | 11. DevOps switches the old verification host to the QSPS redirect; maintenance notice removed.                                                      | DevOps                      | Old QR codes open QSPS                            |
| go + 1 day | 12. Monitor claims, verification lookups and support tickets.                                                                                        | Cutover lead                | No open migration issues                          |

## Verification checks (step 9)

- [ ] Every reconciliation report has invalid, duplicate and review counts
      explained in writing, and imported plus skipped equals valid.
- [ ] Payments: count and amount per Manila day `Equal` for every day.
- [ ] Ten documents sampled by BOQ: `pnpm check-qr -- samples.txt` passes, and
      each verifies by number and birth date on `/verify/legacy`.
- [ ] Five client accounts sampled by BOQ can be claimed (`/claim-account`).
- [ ] Five bookings sampled by BOQ show the right history on the client's
      transactions page.
- [ ] Audit log has the `import.batch.*`, `user.import`, `booking.import`,
      `payment.import` and `document.import` entries for the run.

## Rollback

Imports only add rows with a `legacy_id` (MIG-1 to MIG-4); nothing that QSPS
created is changed. Choose by how far the cutover got:

| Situation                                          | Rollback                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A check fails **before** go (step 10)              | Stop. Restore the QSPS backup from step 2 (removes every imported row together). Unfreeze the legacy system. Fix and reschedule.                                                                                                          |
| A problem found **after** go, within the first day | Cutover lead and BOQ decide: fix forward with a corrected re-import (re-runs skip what exists), or restore the step-2 backup and replay QSPS changes made since go. Old verification host redirected back to the legacy system by DevOps. |
| Old QR codes do not open QSPS                      | DevOps points the old host back at the legacy verification page; QSPS data stays.                                                                                                                                                         |

Never delete imported rows by hand: documents, payments and audit entries are
insert-only by design.

## After sign-off

1. BOQ signs `rehearsal.md` / the production reconciliation reports; keep the
   signed copies in BOQ's records, not in the repository.
2. `pnpm --filter @repo/legacy-migration purge -- --yes` on the migration machine.
3. Drop the restored database: `DROP DATABASE legacy_restore;` and delete the
   dump files and any backups of them. Record who did it and when.
4. The legacy provider confirms their copies are handled per their contract.
