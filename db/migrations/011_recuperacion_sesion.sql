ALTER TABLE sigmpp.usuario
  ADD COLUMN IF NOT EXISTS credencial_cambiada_en timestamptz;

CREATE TABLE IF NOT EXISTS sigmpp.recuperacion_sesion (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES sigmpp.usuario(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  token_hash text NOT NULL,
  identificador_hash text NOT NULL,
  expira_en timestamptz NOT NULL,
  usado boolean NOT NULL DEFAULT false,
  intentos smallint NOT NULL DEFAULT 0,
  aprobado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_recuperacion_sesion_token
  ON sigmpp.recuperacion_sesion (token_hash);

CREATE INDEX IF NOT EXISTS ix_recuperacion_sesion_usuario
  ON sigmpp.recuperacion_sesion (usuario_id, creado_en DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.recuperacion_sesion TO sigmpp_app;
GRANT USAGE, SELECT ON SEQUENCE sigmpp.recuperacion_sesion_id_seq TO sigmpp_app;
