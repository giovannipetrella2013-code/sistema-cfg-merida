CREATE TABLE IF NOT EXISTS sigmpp.datos_territoriales_fila (
  clave_fuente text NOT NULL CHECK (clave_fuente IN ('DATA COMUNAS', 'COMUNAS CON CONSEJOS COMUNALES')),
  id_fila text NOT NULL CHECK (id_fila ~ '^[a-f0-9]{64}$'),
  datos jsonb NOT NULL,
  originales jsonb NOT NULL,
  sincronizado_google boolean NOT NULL DEFAULT true,
  actualizado_por text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clave_fuente, id_fila)
);

CREATE INDEX IF NOT EXISTS ix_datos_territoriales_fila_municipio
  ON sigmpp.datos_territoriales_fila (clave_fuente, btrim(upper(datos ->> 'MUNICIPIO CONSEJO COMUNAL')));

CREATE INDEX IF NOT EXISTS ix_datos_territoriales_fila_actualizado
  ON sigmpp.datos_territoriales_fila (clave_fuente, actualizado_en DESC);

DROP TRIGGER IF EXISTS trg_datos_territoriales_fila_auditoria ON sigmpp.datos_territoriales_fila;
CREATE TRIGGER trg_datos_territoriales_fila_auditoria
  AFTER INSERT OR UPDATE OR DELETE ON sigmpp.datos_territoriales_fila
  FOR EACH ROW EXECUTE FUNCTION sigmpp.fn_auditoria('id_fila');

CREATE TABLE IF NOT EXISTS sigmpp.datos_territoriales_config (
  clave_fuente text PRIMARY KEY CHECK (clave_fuente IN ('DATA COMUNAS', 'COMUNAS CON CONSEJOS COMUNALES')),
  webhook_url text NOT NULL DEFAULT '',
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

INSERT INTO sigmpp.datos_territoriales_config (clave_fuente)
VALUES ('DATA COMUNAS'), ('COMUNAS CON CONSEJOS COMUNALES')
ON CONFLICT (clave_fuente) DO NOTHING;

GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.datos_territoriales_fila TO sigmpp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp.datos_territoriales_config TO sigmpp_app;
