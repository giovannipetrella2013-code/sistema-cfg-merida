ALTER TABLE sigmpp.usuario
  ADD COLUMN IF NOT EXISTS circuito_comunal text,
  ADD COLUMN IF NOT EXISTS comuna text;
