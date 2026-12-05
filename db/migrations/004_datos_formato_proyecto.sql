ALTER TABLE sigmpp.proyecto
  ADD COLUMN IF NOT EXISTS datos_formato jsonb NOT NULL DEFAULT '{}'::jsonb;
