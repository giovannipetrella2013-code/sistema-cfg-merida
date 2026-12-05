CREATE TABLE IF NOT EXISTS sigmpp.importacion_lote (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creado_en timestamptz NOT NULL DEFAULT now(),
  finalizado_en timestamptz,
  usuario_id uuid NOT NULL REFERENCES sigmpp.usuario(id),
  origen text NOT NULL CHECK (origen IN ('ARCHIVO', 'GOOGLE_SHEET')),
  nombre_archivo text,
  hash_archivo text,
  filas_recibidas integer NOT NULL DEFAULT 0,
  filas_verificadas integer NOT NULL DEFAULT 0,
  filas_duplicadas integer NOT NULL DEFAULT 0,
  filas_rechazadas integer NOT NULL DEFAULT 0,
  municipios integer NOT NULL DEFAULT 0,
  consultas integer NOT NULL DEFAULT 0,
  estado text NOT NULL CHECK (estado IN ('PROCESANDO', 'COMPLETADO', 'FALLIDO')),
  webhook_estado text NOT NULL DEFAULT 'PENDIENTE',
  request_id text,
  detalle_error text
);

CREATE TABLE IF NOT EXISTS sigmpp.importacion_duplicado (
  id bigserial PRIMARY KEY,
  lote_id uuid NOT NULL REFERENCES sigmpp.importacion_lote(id) ON DELETE CASCADE,
  codigo text NOT NULL,
  consulta text,
  municipio text,
  comuna text,
  motivo text NOT NULL CHECK (motivo IN ('YA_EXISTE_EN_SHEET', 'REPETIDO_EN_ARCHIVO')),
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sigmpp.importacion_conteo (
  id bigserial PRIMARY KEY,
  lote_id uuid NOT NULL REFERENCES sigmpp.importacion_lote(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('MUNICIPIO', 'CONSULTA')),
  valor text NOT NULL,
  cantidad integer NOT NULL,
  CONSTRAINT importacion_conteo_lote_tipo_valor_key UNIQUE (lote_id, tipo, valor)
);

CREATE INDEX IF NOT EXISTS importacion_lote_creado_en_idx
  ON sigmpp.importacion_lote (creado_en DESC);

CREATE INDEX IF NOT EXISTS importacion_duplicado_lote_id_idx
  ON sigmpp.importacion_duplicado (lote_id);

CREATE INDEX IF NOT EXISTS importacion_conteo_lote_id_idx
  ON sigmpp.importacion_conteo (lote_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.importacion_lote TO sigmpp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.importacion_duplicado TO sigmpp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.importacion_conteo TO sigmpp_app;
GRANT USAGE, SELECT ON SEQUENCE sigmpp.importacion_duplicado_id_seq TO sigmpp_app;
GRANT USAGE, SELECT ON SEQUENCE sigmpp.importacion_conteo_id_seq TO sigmpp_app;
