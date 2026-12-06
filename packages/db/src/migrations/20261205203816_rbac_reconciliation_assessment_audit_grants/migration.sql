-- Integration step (demo, 6 Dec 2026): three new catalog grants (ROLE_PERMISSIONS).
--
-- 1. Module Admin -> payments.reconciliation:read (Ronnie's decision). Module
--    Admin already imports and resolves settlement files with
--    payments.deposits:verify (RON-287); it now also lists them and reads the
--    reconciliation report.
-- 2. RON-293 (TOR R212): System Admin -> processing.assessments:approve and
--    audit.logs:export.
--
-- The permission keys already exist (FND-2a). Insert-only, like every RBAC
-- migration: existing rows are never changed, and a role an administrator
-- renamed or deleted simply gets nothing. Super Admin needs no rows (it is the
-- short-circuit role).
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
	('Module Admin', 'payments.reconciliation:read'),
	('System Admin', 'processing.assessments:approve'),
	('System Admin', 'audit.logs:export')
) AS g("role_name", "permission_name")
JOIN "roles" r ON r."name" = g."role_name"
JOIN "permissions" p ON p."name" = g."permission_name"
ON CONFLICT DO NOTHING;
