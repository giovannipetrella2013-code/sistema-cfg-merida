-- Rol de solo lectura para cuentas de usuario que únicamente consultan
-- el dashboard y el estatus de proyectos.
ALTER TYPE sigmpp.rol_usuario ADD VALUE IF NOT EXISTS 'CONSULTOR';
