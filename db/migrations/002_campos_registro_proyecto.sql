ALTER TABLE sigmpp.proyecto
  ADD COLUMN IF NOT EXISTS organizacion text,
  ADD COLUMN IF NOT EXISTS culminado boolean,
  ADD COLUMN IF NOT EXISTS digitalizado boolean;
