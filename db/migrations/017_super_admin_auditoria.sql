ALTER TYPE sigmpp.rol_usuario ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';

ALTER TABLE sigmpp.aprobacion_sesion_admin
  ALTER COLUMN token_hash DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS estado text,
  ADD COLUMN IF NOT EXISTS resuelto_por uuid REFERENCES sigmpp.usuario(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resuelto_en timestamptz,
  ADD COLUMN IF NOT EXISTS motivo_resolucion text;

UPDATE sigmpp.aprobacion_sesion_admin
   SET estado = CASE
     WHEN aprobado_en IS NOT NULL THEN 'APROBADA'
     WHEN usado THEN 'CANCELADA'
     WHEN expira_en <= now() THEN 'EXPIRADA'
     ELSE 'PENDIENTE'
   END
 WHERE estado IS NULL;

UPDATE sigmpp.aprobacion_sesion_admin
   SET token_hash = NULL
 WHERE estado = 'PENDIENTE';

ALTER TABLE sigmpp.aprobacion_sesion_admin
  ALTER COLUMN estado SET DEFAULT 'PENDIENTE',
  ALTER COLUMN estado SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'ck_aprobacion_sesion_admin_estado'
       AND conrelid = 'sigmpp.aprobacion_sesion_admin'::regclass
  ) THEN
    ALTER TABLE sigmpp.aprobacion_sesion_admin
      ADD CONSTRAINT ck_aprobacion_sesion_admin_estado
      CHECK (estado IN ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'EXPIRADA', 'CANCELADA'));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS ix_aprobacion_sesion_admin_pendiente
  ON sigmpp.aprobacion_sesion_admin (creado_en DESC)
  WHERE estado = 'PENDIENTE';

CREATE TABLE IF NOT EXISTS sigmpp.usuario_sesion (
  id uuid PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES sigmpp.usuario(id) ON DELETE CASCADE,
  creado_en timestamptz NOT NULL DEFAULT now(),
  expira_en timestamptz NOT NULL,
  cerrada_en timestamptz,
  revocada_en timestamptz,
  ultima_actividad_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_usuario_sesion_usuario_fecha
  ON sigmpp.usuario_sesion (usuario_id, creado_en DESC);

CREATE INDEX IF NOT EXISTS ix_usuario_sesion_activa
  ON sigmpp.usuario_sesion (usuario_id, expira_en)
  WHERE cerrada_en IS NULL AND revocada_en IS NULL;

ALTER TABLE sigmpp.usuario_traza
  ADD COLUMN IF NOT EXISTS sesion_id uuid REFERENCES sigmpp.usuario_sesion(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS request_id uuid,
  ADD COLUMN IF NOT EXISTS modulo text,
  ADD COLUMN IF NOT EXISTS recurso_id text,
  ADD COLUMN IF NOT EXISTS actor_rol text;

CREATE INDEX IF NOT EXISTS ix_usuario_traza_sesion_fecha
  ON sigmpp.usuario_traza (sesion_id, creado_en DESC);

CREATE INDEX IF NOT EXISTS ix_usuario_traza_modulo_fecha
  ON sigmpp.usuario_traza (modulo, creado_en DESC);

GRANT SELECT, INSERT, UPDATE ON sigmpp.usuario_sesion TO sigmpp_app;
GRANT SELECT, INSERT ON sigmpp.usuario_traza TO sigmpp_app;
REVOKE UPDATE, DELETE ON sigmpp.usuario_traza FROM sigmpp_app;
