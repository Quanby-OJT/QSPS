-- RON-256 (TOR R057, R036): kiosks get their own permission key.
-- Kiosk registration, listing and revocation were guarded by
-- settings.payment-channels:manage; they now need settings.kiosks:manage.
--
-- Backward compatible: the new key goes to exactly the roles that hold
-- settings.payment-channels:manage when this runs (seeded: System Admin;
-- Super Admin needs no row, it is the short-circuit role), so nobody who
-- manages kiosks today loses access. Admins can split the two keys later on
-- the Roles screen. Insert-only, like FND-2a: existing rows are never changed.
INSERT INTO "permissions" ("name", "description") VALUES
	('settings.kiosks:manage', 'Register, list, and revoke payment kiosks')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
-- The catalog grant (ROLE_PERMISSIONS), given only while the role still
-- manages payment channels.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
	('System Admin', 'settings.kiosks:manage')
) AS g("role_name", "permission_name")
JOIN "roles" r ON r."name" = g."role_name"
JOIN "permissions" p ON p."name" = g."permission_name"
WHERE EXISTS (
	SELECT 1
	FROM "role_permissions" rp
	JOIN "permissions" pc ON pc."id" = rp."permission_id"
	WHERE rp."role_id" = r."id" AND pc."name" = 'settings.payment-channels:manage'
)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Every other role (including ones admins created) that manages payment channels.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp."role_id", k."id"
FROM "role_permissions" rp
JOIN "permissions" pc ON pc."id" = rp."permission_id"
CROSS JOIN "permissions" k
WHERE pc."name" = 'settings.payment-channels:manage'
	AND k."name" = 'settings.kiosks:manage'
ON CONFLICT DO NOTHING;
