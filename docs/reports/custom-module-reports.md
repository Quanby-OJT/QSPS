# Custom module reports (RPT-7)

Open **Administration → Custom reports**. Set an inclusive Manila date range, then choose a service category and columns, add filters, and preview. Save with a name and optionally select a role with operations-report access. In **Saved reports**, choose a definition, run it over a period, and download CSV, Excel, or PDF.

## Data and access

- Each detail row is a booking item. The period uses the booking creation date in Asia/Manila. Grouping counts booking items, and sums use the selected numeric fields at that grain.
- The registry includes booking, client name and nationality, questionnaire, recorded step results, payment status/channel/receipt, and document fields. Questionnaire fields identify the submitted template version. Step fields show only the latest recorded version for each step. File answers are unavailable. Statuses and payment channels show readable labels (for example "In assessment", "GCash"), and the service fee shows in pesos. Equals filters on text fields ignore case and surrounding spaces, so "booked" and "Booked" match the same items.
- One payment and one document can contribute attributes to each item. The payment lookup prefers succeeded and refunded statuses over other attempts, then uses the newest record. The document lookup uses the latest issue date. Payment totals are excluded from the registry because repeating booking-level money on multiple items would overstate aggregated values.
- Every operation requires `reports.operations:read`. The database filters each run by the viewer's service category and location scope. A definition is visible to its owner, members of its shared role, or eligible viewers if it is a starter. A share grants permission to run the definition within the viewer's existing scope.
- Definition saves and exports are audited. Report results stay out of the persisted browser query cache.

## Migration and verification

The `rpt7_report_definitions` migration adds the table and seeds **Transactions for the period** once per existing service category. The normal database seeder also covers categories added after the migration. Apply the migration to your approved test database before opening the report. All exports include BOQ identification, the report title, the period, and the runner. Exports use the same runner and include all matching rows for the chosen period.

1. Preview a category with known bookings. Compare results before and after filtering. Check one grouped count and sum.
2. Save a report privately, then save a role-shared definition. Verify visibility with the owner, a role member, and a different permitted account. Compare the role member's output against known records inside and outside their scope.
3. Open CSV, Excel, and PDF. Verify the header and compare the fields and values with the saved report.
4. Sign in with an account lacking `reports.operations:read`. Open the page directly, confirm HTTP 403, and check the permission-denial entry in the audit log.
