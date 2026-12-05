-- QSPS backups (RON-243): run after pg_restore --no-owner --no-acl.
--
-- Roles live outside a single database, so a restore to a clean host has no
-- qsps_archiver role and no grants to it. This repeats the role part of the
-- OPS-4 migration (packages/db/src/migrations/20261127002224_ops4_audit_archiver),
-- which drizzle will not re-run because the restored migration history says it
-- already ran. Safe to run more than once. Without enough privilege it only
-- prints a notice: audit archiving stays off until a database owner runs it.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qsps_archiver') THEN
        CREATE ROLE qsps_archiver NOLOGIN;
    END IF;
    GRANT SELECT, DELETE ON audit_log, notifications, payment_events TO qsps_archiver;
    EXECUTE format('GRANT qsps_archiver TO %I', current_user);
EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'qsps_archiver could not be set up (%); audit archiving stays off until a database owner runs ops/backup/post-restore.sql', SQLERRM;
END
$$;
