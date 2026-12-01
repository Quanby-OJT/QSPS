# Offline encoding (OFF-1)

Staff holding `processing.offline:use` can keep encoding walk-ins and recording assessments when the connection drops. Everyone else sees the forms disabled with an explanation.

## What works offline

- **Walk-in:** encode a new client, pick a service and one of today's slots, answer the questions and accept the terms. Looking up an existing client needs a connection.
- **Assessment:** open an item from today's queue and record clear, return or reject. Clearing still needs every required step result.

The walk-in page caches today's slots, questionnaires and booking terms for every available service while online. The processing queue caches today's items. Open these pages online before connectivity drops.

## Limits

- **File questions** need a connection: offline they are disabled with a message. A service whose questionnaire requires a file cannot be saved offline until the connection returns.
- **No documents are issued offline.** Numbers and QR tokens come from the server when the entry is replayed.

## Storage

Each entry is saved on the device with a client-generated operation ID and its capture time, and is listed under "Pending offline entries". Data is encrypted with AES-GCM using a non-extractable key created per user at sign-in, so another user on the same browser cannot read it. Signing out deletes the cache and the keys.

## When the connection returns

Queued entries are sent in order, using the operation ID as the idempotency key. An assessment for an item the server still has as checked in or returned opens the item first. Entries the server refuses stay in the list as "Needs attention". Conflict handling and server-side replay rules are OFF-2.
