-- Limpieza manual de datos (CONSERVA SOLO SUPER_ADMIN).
-- Ejecutar en Supabase SQL Editor con rol con privilegios suficientes.
-- ACCIÓN DESTRUCTIVA: revisar antes de ejecutar. No ejecutar en producción sin respaldo.

BEGIN;

CREATE TEMP TABLE super_admins ON COMMIT DROP AS
SELECT id, persona_id
  FROM sigmpp.usuario
 WHERE rol = 'SUPER_ADMIN' AND activo = true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM super_admins) THEN
    RAISE EXCEPTION 'Abortado: no existe un SUPER_ADMIN activo. No se realizó limpieza.';
  END IF;
END $$;

-- Trazas/auditoría/sesiones/solicitudes/recuperación/bloqueos (toda la traza)
DELETE FROM sigmpp.usuario_traza;
DELETE FROM sigmpp.auditoria;
DELETE FROM sigmpp.usuario_sesion;
DELETE FROM sigmpp.solicitud_acceso_admin;
DELETE FROM sigmpp.solicitud_registro_admin;
DELETE FROM sigmpp.aprobacion_sesion_admin;
DELETE FROM sigmpp.recuperacion_sesion;
DELETE FROM sigmpp.usuario_correo_verificacion;
DELETE FROM sigmpp.usuario_totp_codigo_respaldo;
DELETE FROM sigmpp.usuario_totp;
DELETE FROM sigmpp.login_bloqueo;

-- Usuarios no SUPER_ADMIN y sus alcances
DELETE FROM sigmpp.usuario_alcance
 WHERE usuario_id NOT IN (SELECT id FROM super_admins);

UPDATE sigmpp.proyecto
   SET creado_por = NULL
 WHERE creado_por NOT IN (SELECT id FROM super_admins);

UPDATE sigmpp.proyecto_baremo_item
   SET actualizado_por = NULL
 WHERE actualizado_por IS NOT NULL
   AND actualizado_por NOT IN (SELECT id FROM super_admins);

DELETE FROM sigmpp.usuario
 WHERE id NOT IN (SELECT id FROM super_admins);

-- Personas huérfanas (no ligadas a SUPER_ADMIN ni a registros operativos)
DELETE FROM sigmpp.persona p
 WHERE NOT EXISTS (SELECT 1 FROM super_admins sa WHERE sa.persona_id = p.id)
   AND NOT EXISTS (SELECT 1 FROM sigmpp.usuario u WHERE u.persona_id = p.id)
   AND NOT EXISTS (SELECT 1 FROM sigmpp.sala_gobierno s WHERE s.responsable_id = p.id OR s.sistematizador_id = p.id)
   AND NOT EXISTS (SELECT 1 FROM sigmpp.proyecto pr WHERE pr.responsable_id = p.id OR pr.sistematizador_id = p.id);

COMMIT;

-- Verificación
SELECT rol, activo, count(*) AS total
  FROM sigmpp.usuario
 GROUP BY rol, activo
 ORDER BY rol, activo;

SELECT
  (SELECT count(*) FROM sigmpp.usuario_traza) AS trazas,
  (SELECT count(*) FROM sigmpp.usuario_sesion) AS sesiones,
  (SELECT count(*) FROM sigmpp.auditoria) AS auditoria,
  (SELECT count(*) FROM sigmpp.aprobacion_sesion_admin) AS aprobaciones,
  (SELECT count(*) FROM sigmpp.recuperacion_sesion) AS recuperaciones,
  (SELECT count(*) FROM sigmpp.login_bloqueo) AS bloqueos;
