-- 006_baremo_medicion_proyecto.sql
-- Medición de expediente de rendición por proyecto (baremo CFG)

CREATE TABLE IF NOT EXISTS sigmpp.proyecto_baremo_item (
  proyecto_id uuid NOT NULL REFERENCES sigmpp.proyecto(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  cumple boolean NOT NULL DEFAULT false,
  observacion text,
  actualizado_por uuid REFERENCES sigmpp.usuario(id),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proyecto_id, item_key)
);

CREATE INDEX IF NOT EXISTS ix_proyecto_baremo_proyecto
  ON sigmpp.proyecto_baremo_item (proyecto_id);

COMMENT ON TABLE sigmpp.proyecto_baremo_item IS
  'Checklist por ítem del baremo de control de expediente de rendición, asociado a proyecto.';
