-- Database bootstrap, run once per environment (and safely again) as the RDS master user:
--   psql -v ON_ERROR_STOP=1 -f db/bootstrap.sql
-- Passwords come from the environment, never from the file:
--   MIGRATOR_PASSWORD and APP_PASSWORD.
--
-- rallvo_migrator owns the schema and runs migrations. rallvo_app only reads and writes data
-- (no DDL), so a compromised API cannot alter the schema.
\getenv migrator_password MIGRATOR_PASSWORD
\getenv app_password APP_PASSWORD

SELECT EXISTS (SELECT FROM pg_roles WHERE rolname = 'rallvo_migrator') AS migrator_exists \gset
SELECT EXISTS (SELECT FROM pg_roles WHERE rolname = 'rallvo_app') AS app_exists \gset

\if :migrator_exists
  ALTER ROLE rallvo_migrator WITH LOGIN PASSWORD :'migrator_password';
\else
  CREATE ROLE rallvo_migrator WITH LOGIN PASSWORD :'migrator_password';
\endif

\if :app_exists
  ALTER ROLE rallvo_app WITH LOGIN PASSWORD :'app_password';
\else
  CREATE ROLE rallvo_app WITH LOGIN PASSWORD :'app_password';
\endif

SELECT current_database() AS dbname \gset
GRANT CONNECT ON DATABASE :"dbname" TO rallvo_migrator, rallvo_app;

-- The master user must be able to act as the migrator (RDS master is not a true superuser).
GRANT rallvo_migrator TO CURRENT_USER;

ALTER SCHEMA public OWNER TO rallvo_migrator;
GRANT USAGE ON SCHEMA public TO rallvo_app;

ALTER DEFAULT PRIVILEGES FOR ROLE rallvo_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO rallvo_app;
ALTER DEFAULT PRIVILEGES FOR ROLE rallvo_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO rallvo_app;

-- Re-runs: cover objects that already exist. They are owned by the migrator, so grant as it.
SET ROLE rallvo_migrator;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO rallvo_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO rallvo_app;
RESET ROLE;
