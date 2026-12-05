CREATE TABLE IF NOT EXISTS sigmpp.google_sheet_override (
  codigo text PRIMARY KEY,
  municipio text,
  consulta text,
  nombre_proyecto text,
  comuna text,
  organizacion text,
  convenio text,
  rendicion text,
  estatus text,
  incidencia text,
  observaciones text,
  culminado text,
  digitalizado text,
  campos jsonb,
  actualizado_por text,
  actualizado_en timestamptz DEFAULT now()
);

ALTER TABLE sigmpp.google_sheet_override
  ADD COLUMN IF NOT EXISTS estatus text,
  ADD COLUMN IF NOT EXISTS observaciones text,
  ADD COLUMN IF NOT EXISTS campos jsonb;

CREATE TABLE IF NOT EXISTS sigmpp.google_sheet_config (
  clave text PRIMARY KEY,
  valor text,
  actualizado_en timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sigmpp.datos_fuente_excel (
  clave text PRIMARY KEY,
  nombre text NOT NULL,
  archivo text NOT NULL,
  filas jsonb NOT NULL DEFAULT '[]'::jsonb,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_por text
);

GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.google_sheet_override TO sigmpp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.google_sheet_config TO sigmpp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.datos_fuente_excel TO sigmpp_app;
