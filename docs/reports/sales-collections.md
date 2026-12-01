# Sales and collections (RPT-2)

Open **Administration → Sales and collections** to reconcile payment activity for an inclusive date range in Asia/Manila. The report supports optional location, service category, payment channel code, and cashier name filters. The channel filter matches the stored code. The cashier filter matches part of the collector's name, ignoring case.

## What the report counts

- Each succeeded or refunded payment appears once. The date comes from the e-Receipt when present and the payment's recorded creation date otherwise. Receiptless payments show an empty receipt number, including legacy imports and recorded payment exceptions.
- The fee is the payment amount less the convenience fee. Both amounts use integer centavos. For a payment covering multiple booking items, allocate each amount separately by item fee using the RPT-1 rounding rule. Location, service category, and user scope must match the same booking item. The row shows only the matched service lines and their share of the payment.
- Payments on refunded or forfeited bookings, refunded payments, and payments with an applicable settled refund or forfeiture request appear under **Refunds and forfeitures**. Pending or rejected requests do not change the totals. An explicit payment on a request limits the adjustment to that payment. A refund takes precedence if both classifications apply. Adjustments remain attributed to the original payment reporting period.
- Channel subtotals and net collections include the matched collection rows only. The refund and forfeiture subtotals show the original matched amounts excluded from net. The report uses current statuses, so later adjustments can change an earlier period.

## Access and downloads

`GET /api/v1/reports/sales` returns the summary and separately paginated collection and adjustment rows. `GET /api/v1/reports/sales/export` accepts the same filters and a CSV, Excel, or PDF format. Both require `reports.sales:read` and use server-side scope. The standard RBAC guard audits permission denials. Successful exports are also audited.

Exports include every matching payment and the same totals as the screen when the underlying data has not changed. The backend reads bounded payment batches within a read-only snapshot and writes the file incrementally to temporary storage. It streams the completed file to the browser and removes the temporary file after the download closes. Client names and other report data are excluded from the persisted web query cache.

## Review checks

1. Run a known Manila date range with a normal payment, a refund, and a forfeiture. Compare channel subtotals and net with known amounts.
2. Filter by location, category, channel, and cashier, including a mixed booking with an out-of-scope item. Compare scoped and nationwide results.
3. Open all three downloads and compare the rows and totals with the screen. Use a range larger than one screen page.
4. Use a signed-in account lacking `reports.sales:read`. Verify that both requests return HTTP 403 and that the corresponding audit entries name the missing permission.

## Display rules

- Rows are listed by report date (receipt issuance date, else the recorded payment date), then payment, in the screen and in every export.
- The channel shows the payment channel's name; a code with no channel record (such as the onsite cashier or an old-system channel) is shown capitalised.
- An old-system payment (MIG-3) has no QSPS receipt, so its old reference is shown as the receipt number.
