-- RON-258: two new catalog grants (ROLE_PERMISSIONS).
--
-- 1. System Admin -> payments.refunds:approve. System Admin approves or rejects
--    refund and forfeiture requests and settles approved refunds. The service
--    still refuses the person who filed a request (segregation of duties).
-- 2. Collecting Officer -> payments.deposits:verify. The RCO verifies daily
--    collection reports and deposits; the service still refuses a collector who
--    tries to verify their own report.
--
-- System Admin already holds audit.logs:export (20261205203816, RON-293).
--
-- The permission keys already exist (FND-2a). Insert-only, like every RBAC
-- migration: existing rows are never changed, and a role an administrator
-- renamed or deleted simply gets nothing. Super Admin needs no rows (it is the
-- short-circuit role).
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
	('System Admin', 'payments.refunds:approve'),
	('Collecting Officer', 'payments.deposits:verify')
) AS g("role_name", "permission_name")
JOIN "roles" r ON r."name" = g."role_name"
JOIN "permissions" p ON p."name" = g."permission_name"
ON CONFLICT DO NOTHING;
