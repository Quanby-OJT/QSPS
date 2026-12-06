-- RON-301: the transaction monitor finds the newest audit event of every
-- Document of a Booking. Only a partial (status = valid) index covered
-- booking_item_id, so each Booking seq-scanned documents.
CREATE INDEX "documents_booking_item_idx" ON "documents" ("booking_item_id");
