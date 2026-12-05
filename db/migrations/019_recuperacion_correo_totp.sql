ALTER TABLE sigmpp.usuario
  ADD COLUMN IF NOT EXISTS correo_recuperacion varchar(254),
  ADD COLUMN IF NOT EXISTS correo_recuperacion_verificado_en timestamptz;

ALTER TABLE sigmpp.recuperacion_sesion
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS correo_hash bytea;

CREATE TABLE IF NOT EXISTS sigmpp.usuario_correo_verificacion (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES sigmpp.usuario(id) ON DELETE CASCADE,
  correo_hash bytea NOT NULL,
  token_hash text NOT NULL,
  expira_en timestamptz NOT NULL,
  usado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_usuario_correo_verificacion_token
  ON sigmpp.usuario_correo_verificacion (token_hash);

CREATE INDEX IF NOT EXISTS ix_usuario_correo_verificacion_usuario
  ON sigmpp.usuario_correo_verificacion (usuario_id, creado_en DESC);

CREATE TABLE IF NOT EXISTS sigmpp.usuario_totp (
  usuario_id uuid PRIMARY KEY REFERENCES sigmpp.usuario(id) ON DELETE CASCADE,
  secreto bytea,
  secreto_pendiente bytea,
  pendiente_expira_en timestamptz,
  habilitado_en timestamptz,
  ultimo_paso_usado bigint,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sigmpp.usuario_totp_codigo_respaldo (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES sigmpp.usuario(id) ON DELETE CASCADE,
  codigo_hash text NOT NULL,
  usado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, codigo_hash)
);

CREATE INDEX IF NOT EXISTS ix_usuario_totp_codigo_respaldo_usuario
  ON sigmpp.usuario_totp_codigo_respaldo (usuario_id, usado_en);

GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.usuario_correo_verificacion TO sigmpp_app;
GRANT USAGE, SELECT ON SEQUENCE sigmpp.usuario_correo_verificacion_id_seq TO sigmpp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.usuario_totp TO sigmpp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.usuario_totp_codigo_respaldo TO sigmpp_app;
GRANT USAGE, SELECT ON SEQUENCE sigmpp.usuario_totp_codigo_respaldo_id_seq TO sigmpp_app;
