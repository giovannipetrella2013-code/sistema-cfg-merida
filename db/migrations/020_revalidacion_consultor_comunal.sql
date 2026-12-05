WITH cuentas_revalidar AS (
  UPDATE sigmpp.usuario
     SET activo = false,
         credencial_cambiada_en = now()
   WHERE rol = 'CONSULTOR_COMUNAL'
     AND activo = true
  RETURNING id
),
solicitudes_anteriores AS (
  UPDATE sigmpp.aprobacion_sesion_admin a
     SET usado = true,
         estado = 'CANCELADA',
         resuelto_en = now(),
         motivo_resolucion = 'Revalidación de alcance comunal por endurecimiento de seguridad.'
    FROM cuentas_revalidar c
   WHERE a.usuario_id = c.id
     AND a.estado = 'PENDIENTE'
  RETURNING a.usuario_id
)
INSERT INTO sigmpp.aprobacion_sesion_admin
  (usuario_id, token_hash, expira_en, estado, usado)
SELECT c.id, NULL, now() + interval '30 days', 'PENDIENTE', false
  FROM cuentas_revalidar c;
