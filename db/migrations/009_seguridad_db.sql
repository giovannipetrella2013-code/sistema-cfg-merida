CREATE TABLE IF NOT EXISTS sigmpp.login_bloqueo (
  identificador_hash text PRIMARY KEY,
  intentos integer NOT NULL DEFAULT 0,
  bloqueado_hasta timestamptz,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_bloqueo_actualizado_idx
  ON sigmpp.login_bloqueo (actualizado_en);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sigmpp_app') THEN
    CREATE ROLE sigmpp_app LOGIN NOINHERIT;
  END IF;
END
$$;

DO $$
BEGIN
  IF '__DB_APP_PASSWORD__' NOT IN ('__DB_APP_PASSWORD__', '') THEN
    EXECUTE format('ALTER ROLE sigmpp_app WITH PASSWORD %L', '__DB_APP_PASSWORD__');
  END IF;
END
$$;

DO $$
BEGIN
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO sigmpp_app', current_database());
END
$$;

REVOKE ALL ON SCHEMA sigmpp FROM PUBLIC;
REVOKE CREATE ON SCHEMA sigmpp FROM sigmpp_app;
GRANT USAGE ON SCHEMA sigmpp TO sigmpp_app;

REVOKE ALL ON ALL TABLES IN SCHEMA sigmpp FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA sigmpp TO sigmpp_app;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA sigmpp FROM PUBLIC;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA sigmpp TO sigmpp_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA sigmpp
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sigmpp_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA sigmpp
  GRANT USAGE, SELECT ON SEQUENCES TO sigmpp_app;
