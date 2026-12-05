ALTER TYPE sigmpp.rol_usuario ADD VALUE IF NOT EXISTS 'CONSULTOR';

CREATE TABLE IF NOT EXISTS sigmpp.solicitud_acceso_admin (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES sigmpp.usuario(id) ON DELETE CASCADE,
  email text NOT NULL,
  codigo_hash text NOT NULL,
  expira_en timestamptz NOT NULL,
  usado boolean NOT NULL DEFAULT false,
  intentos smallint NOT NULL DEFAULT 0,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sigmpp.solicitud_registro_admin (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  codigo_hash text NOT NULL,
  expira_en timestamptz NOT NULL,
  usado boolean NOT NULL DEFAULT false,
  intentos smallint NOT NULL DEFAULT 0,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sigmpp.aprobacion_sesion_admin (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES sigmpp.usuario(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expira_en timestamptz NOT NULL,
  usado boolean NOT NULL DEFAULT false,
  aprobado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_aprobacion_sesion_admin_token
  ON sigmpp.aprobacion_sesion_admin (token_hash);

CREATE INDEX IF NOT EXISTS ix_aprobacion_sesion_admin_usuario
  ON sigmpp.aprobacion_sesion_admin (usuario_id, creado_en DESC);

CREATE TABLE IF NOT EXISTS sigmpp.usuario_traza (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid REFERENCES sigmpp.usuario(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES sigmpp.usuario(id) ON DELETE SET NULL,
  email text,
  nombre text,
  accion text NOT NULL,
  resultado text NOT NULL DEFAULT 'OK',
  detalle text,
  ip inet,
  user_agent text,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_usuario_traza_fecha
  ON sigmpp.usuario_traza (creado_en DESC);

CREATE INDEX IF NOT EXISTS ix_usuario_traza_usuario
  ON sigmpp.usuario_traza (usuario_id, creado_en DESC);

CREATE INDEX IF NOT EXISTS ix_usuario_traza_accion
  ON sigmpp.usuario_traza (accion, creado_en DESC);

CREATE TABLE IF NOT EXISTS sigmpp.configuracion_alerta (
  id smallint PRIMARY KEY DEFAULT 1,
  dias_aviso_entrega integer NOT NULL DEFAULT 7,
  alertar_documentos_faltantes boolean NOT NULL DEFAULT true,
  alertar_firmas_faltantes boolean NOT NULL DEFAULT true,
  correo_sistematizador text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CHECK (id = 1)
);

INSERT INTO sigmpp.configuracion_alerta (id) VALUES (1)
  ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS sigmpp.reporte_incidencia (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proyecto_id uuid REFERENCES sigmpp.proyecto(id) ON DELETE SET NULL,
  tipo text NOT NULL,
  descripcion text NOT NULL,
  prioridad text NOT NULL DEFAULT 'MEDIA',
  estatus text NOT NULL DEFAULT 'ABIERTA',
  creado_por uuid REFERENCES sigmpp.usuario(id) ON DELETE SET NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sigmpp.mensaje_sistematizador (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proyecto_id uuid REFERENCES sigmpp.proyecto(id) ON DELETE SET NULL,
  asunto text NOT NULL,
  mensaje text NOT NULL,
  enviado_por uuid REFERENCES sigmpp.usuario(id) ON DELETE SET NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);
