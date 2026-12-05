BEGIN;

UPDATE sigmpp.usuario
   SET activo = false,
       password_hash = encode(digest(gen_random_uuid()::text, 'sha256'), 'hex'),
       credencial_cambiada_en = now()
 WHERE email IN (
   'admin@cfg.gob.ve',
   'coordinador.libertador@cfg.gob.ve'
 )
   AND activo = true;

DELETE FROM sigmpp.login_bloqueo
 WHERE usuario_id IN (
   SELECT id
     FROM sigmpp.usuario
    WHERE email IN (
      'admin@cfg.gob.ve',
      'coordinador.libertador@cfg.gob.ve'
    )
 );

INSERT INTO sigmpp.usuario_traza
  (usuario_id, accion, resultado, detalle, modulo)
SELECT id,
       'CUENTA_DEMO_DESACTIVADA',
       'OK',
       'Cuenta de demostración desactivada por política de despliegue seguro.',
       'seguridad'
  FROM sigmpp.usuario
 WHERE email IN (
   'admin@cfg.gob.ve',
   'coordinador.libertador@cfg.gob.ve'
 );

COMMIT;
