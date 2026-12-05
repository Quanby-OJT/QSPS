-- RON-257 (TOR R036, R048): remove the RPT-4 Location Scope test fixture.
-- `pnpm db:seed` used to create the role "RPT-4 Scope Test Staff" and the
-- account scope-staff@qsps.local, so they reached shared databases. They now
-- come only from the opt-in `pnpm db:seed:dev-fixtures` (local development).
--
-- Safe when absent: every statement matches nothing on a database that
-- never had the fixture. This is the one deliberate DELETE on the RBAC
-- tables (see rbac-migration.spec.ts): it removes only this named
-- development role, never a role an admin created or edited.
DELETE FROM "user_scopes" WHERE "user_id" IN (
	SELECT "id" FROM "users"
	WHERE "id" = 'seed-user-rpt4-scope-staff' AND "email" = 'scope-staff@qsps.local'
);
--> statement-breakpoint
-- Cascades to its role_permissions and user_roles rows.
DELETE FROM "roles" WHERE "name" = 'RPT-4 Scope Test Staff';
--> statement-breakpoint
-- The account itself. Sessions, credentials and other owned rows cascade.
-- If the account ever left records that must be kept (for example a
-- notification), the delete is refused by a foreign key; the account is then
-- disabled, signed out and stripped of its password instead, so it can never
-- sign in again.
DO $$
BEGIN
	DELETE FROM "users"
	WHERE "id" = 'seed-user-rpt4-scope-staff' AND "email" = 'scope-staff@qsps.local';
EXCEPTION WHEN foreign_key_violation THEN
	UPDATE "users" SET "disabled_at" = COALESCE("disabled_at", now()), "updated_at" = now()
	WHERE "id" = 'seed-user-rpt4-scope-staff';
	DELETE FROM "sessions" WHERE "user_id" = 'seed-user-rpt4-scope-staff';
	DELETE FROM "accounts" WHERE "user_id" = 'seed-user-rpt4-scope-staff';
	RAISE NOTICE 'RON-257: scope-staff@qsps.local has kept records, so it was disabled instead of deleted';
END $$;
