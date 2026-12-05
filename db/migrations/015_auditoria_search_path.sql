CREATE OR REPLACE FUNCTION sigmpp.fn_auditoria() RETURNS trigger
LANGUAGE plpgsql
SET search_path = sigmpp, public
AS $$
DECLARE
  v_usuario uuid;
  v_ip inet;
BEGIN
  v_usuario := nullif(current_setting('app.usuario_id', true), '')::uuid;
  v_ip := nullif(current_setting('app.ip', true), '')::inet;
  INSERT INTO sigmpp.auditoria (tabla, registro_id, operacion, datos_antes, datos_despues, campos, usuario_id, ip)
  VALUES (
    TG_TABLE_NAME,
    COALESCE(to_jsonb(NEW) ->> TG_ARGV[0], to_jsonb(OLD) ->> TG_ARGV[0]),
    left(TG_OP, 1),
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'cedula_enc' - 'nro_cuenta_enc' END,
    CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'cedula_enc' - 'nro_cuenta_enc' END,
    CASE WHEN TG_OP = 'UPDATE' THEN
      ARRAY(
        SELECT key FROM jsonb_each(to_jsonb(NEW))
        WHERE to_jsonb(NEW) -> key IS DISTINCT FROM to_jsonb(OLD) -> key
      )
    END,
    v_usuario,
    v_ip
  );
  RETURN COALESCE(NEW, OLD);
END $$;
