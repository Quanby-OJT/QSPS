# Offline encoding (OFF-1)

Staff holding `processing.offline:use` can keep encoding walk-ins and recording assessments when the connection drops. Everyone else sees the forms disabled with an explanation.

## What works offline

- **Walk-in:** encode a new client, pick a service and one of today's slots, answer the questions and accept the terms. Looking up an existing client needs a connection.
- **Assessment:** open an item from today's queue and record clear, return or reject. Clearing still needs every required step result.

The walk-in page caches today's slots, questionnaires and booking terms for every available service while online. The processing queue caches today's items. Open these pages online before connectivity drops.

## Limits

- **File questions** need a connection: offline they are disabled with a message. A service whose questionnaire requires a file cannot be saved offline until the connection returns.
- **No documents are issued offline.** Numbers and QR tokens come from the server when the entry is replayed.
- **Atomic replay:** Booking and assessment writes, the stored sync result/status and sync audit commit in one transaction. Business-rule conflicts run in a savepoint, so partial writes roll back before the conflict is recorded. An offline-created client may remain if its booking conflicts; a retry matches that client by email or mobile instead of creating another account.

## Storage

Each entry is saved on the device with a client-generated operation ID and its capture time, and is listed under "Pending offline entries". Data is encrypted with AES-GCM using a non-extractable key created per user at sign-in, so another user on the same browser cannot read it. Signing out deletes the cache and the keys.

## When the connection returns

Queued entries are sent in order to the sync endpoint, using the client operation ID as the durable idempotency key. The server records each operation and its result, rechecks permission and Scope, matches offline-created clients by email or mobile, and opens an assessment item first when it is still checked in or returned. An operation that no longer applies is recorded as a conflict; dependent operations are held while independent entries continue.

Staff with `processing.offline:use` can open **Offline sync** to retry a conflict with corrected details or discard it with a reason. The server audits received, applied, conflicted, retried and discarded operations. A Module Admin can inspect and resolve operations within their Scope. Replay always uses the staff identity that captured the operation; queued work from a different signed-in user is not replayed.

## Offline onsite payments (OFF-3)

Open a cashier session and load today's cashier queue while online before an outage. Only the minimal queue is cached; client names and contact details are excluded. While offline, the cashier may record cash for a cached, pending-payment Booking. QSPS queues the payment under the cashier's signed-in identity and shows a printable provisional acknowledgement marked **not an official receipt**; service must wait until the system confirms payment.

When connectivity returns, the operation rechecks both `payments.onsite:collect` and `processing.offline:use`, verifies the cashier session and Booking Scope, and confirms the onsite Payment through `PaymentService.confirm`. A successful replay issues the official Receipt and links it to the provisional operation number. If the Booking was cancelled, already paid, or its amount changed, the operation is flagged for review instead of issuing a second receipt. The cashier session summary shows the provisional amount and confirmed, pending, and conflict counts. A conflicted Payment remains in Payment Exceptions for supervisor review; discarding the sync operation does not delete the Payment.
