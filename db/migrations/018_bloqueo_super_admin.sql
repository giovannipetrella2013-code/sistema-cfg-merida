ALTER TABLE sigmpp.login_bloqueo
  ADD COLUMN IF NOT EXISTS usuario_id uuid
    REFERENCES sigmpp.usuario(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS ix_login_bloqueo_usuario
  ON sigmpp.login_bloqueo (usuario_id)
  WHERE usuario_id IS NOT NULL;
