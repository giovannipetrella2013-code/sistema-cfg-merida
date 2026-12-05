-- 014_territorio_normalizado.sql
-- Tabla normalizada de circuitos comunales y soporte de importación territorial.

CREATE TABLE IF NOT EXISTS sigmpp.circuito_comunal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL,
  nombre text NOT NULL,
  municipio_id smallint NOT NULL REFERENCES sigmpp.municipio(id),
  comuna_codigo text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_circuito_comunal_codigo UNIQUE (codigo)
);

CREATE INDEX IF NOT EXISTS ix_circuito_comunal_municipio
  ON sigmpp.circuito_comunal (municipio_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.circuito_comunal TO sigmpp_app;
