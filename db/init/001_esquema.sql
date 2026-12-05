CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE SCHEMA IF NOT EXISTS sigmpp;
SET search_path = sigmpp, public;

CREATE TYPE tipo_opp AS ENUM ('COMUNA', 'CIRCUITO');
CREATE TYPE estatus_cc AS ENUM ('VIGENTE', 'VENCIDO', 'RENOVADO_2026', 'HISTORICO');
CREATE TYPE rol_usuario AS ENUM ('ADMIN_CFG', 'CONSULTOR_ESTADAL', 'CONSULTOR_MUNICIPAL', 'CONSULTOR_COMUNAL', 'COORDINADOR_MUNICIPAL', 'RESPONSABLE_SALA', 'SISTEMATIZADOR');
CREATE TYPE estatus_proyecto AS ENUM ('REGISTRADO', 'EN_EJECUCION', 'SUSPENDIDO', 'CULMINADO', 'LIQUIDADO');
CREATE TYPE estatus_rendicion AS ENUM ('PENDIENTE', 'ENTREGADA', 'APROBADA', 'OBSERVADA');
CREATE TYPE estatus_incidencia AS ENUM ('NINGUNA', 'ABIERTA', 'EN_PROCESO', 'CERRADA');
CREATE TYPE fuente_geo AS ENUM ('OFICIAL', 'GEOCODIFICADO', 'CAMPO', 'ESTIMADO');

CREATE TABLE estado (
  id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo_cne text NOT NULL UNIQUE,
  nombre text NOT NULL
);

CREATE TABLE municipio (
  id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  estado_id smallint NOT NULL REFERENCES estado(id),
  codigo_cne text NOT NULL UNIQUE,
  nombre text NOT NULL,
  geom geometry(MultiPolygon, 4326),
  UNIQUE (estado_id, nombre)
);

CREATE TABLE parroquia (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  municipio_id smallint NOT NULL REFERENCES municipio(id),
  codigo_cne text,
  nombre text NOT NULL,
  geom geometry(MultiPolygon, 4326),
  UNIQUE (municipio_id, nombre)
);

CREATE TABLE comunidad (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parroquia_id integer NOT NULL REFERENCES parroquia(id),
  nombre text NOT NULL,
  tipo text NOT NULL DEFAULT 'CASERIO' CHECK (tipo IN ('COMUNIDAD', 'ALDEA', 'CASERIO', 'SECTOR')),
  geom geometry(Point, 4326),
  geom_fuente fuente_geo NOT NULL DEFAULT 'ESTIMADO',
  UNIQUE (parroquia_id, nombre)
);

CREATE TABLE persona (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cedula_enc bytea,
  cedula_hash bytea,
  nombres text NOT NULL,
  apellidos text NOT NULL,
  telefono text,
  correo text,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_persona_cedula_hash ON persona (cedula_hash) WHERE cedula_hash IS NOT NULL;

CREATE TABLE comuna (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cod_com_cne text NOT NULL UNIQUE CHECK (cod_com_cne ~ '^COM_[0-9]{9}$'),
  co_situr text,
  co_situr_legacy text,
  nombre text NOT NULL,
  tipo tipo_opp NOT NULL,
  parroquia_id integer NOT NULL REFERENCES parroquia(id),
  geom geometry(MultiPolygon, 4326),
  geom_fuente fuente_geo NOT NULL DEFAULT 'ESTIMADO',
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE consejo_comunal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_situr text NOT NULL UNIQUE,
  codigo_anterior text,
  nombre text NOT NULL,
  rif text CHECK (rif ~ '^[VECJPG][0-9]{9}$'),
  comuna_id uuid REFERENCES comuna(id) ON DELETE SET NULL,
  parroquia_id integer NOT NULL REFERENCES parroquia(id),
  comunidad_id bigint REFERENCES comunidad(id),
  estatus estatus_cc NOT NULL DEFAULT 'VIGENTE',
  fecha_registro date,
  fecha_vencimiento date,
  es_indigena boolean NOT NULL DEFAULT false,
  pueblo_indigena text,
  es_codigo_legacy boolean NOT NULL DEFAULT false,
  geom geometry(Point, 4326),
  geom_fuente fuente_geo NOT NULL DEFAULT 'ESTIMADO',
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT es_indigena OR pueblo_indigena IS NOT NULL)
);

CREATE TABLE sala_gobierno (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nombre text,
  comuna_id uuid NOT NULL REFERENCES comuna(id),
  consejo_comunal_id uuid REFERENCES consejo_comunal(id),
  parroquia_id integer NOT NULL REFERENCES parroquia(id),
  direccion_exacta text NOT NULL,
  capacidad integer CHECK (capacidad BETWEEN 1 AND 500),
  responsable_id uuid REFERENCES persona(id),
  sistematizador_id uuid REFERENCES persona(id),
  telefono_alternativo text,
  correo text,
  observacion text,
  activa boolean NOT NULL DEFAULT true,
  geom geometry(Point, 4326),
  geom_fuente fuente_geo NOT NULL DEFAULT 'ESTIMADO',
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usuario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  rol rol_usuario NOT NULL,
  persona_id uuid REFERENCES persona(id),
  municipio_id smallint REFERENCES municipio(id),
  circuito_comunal text,
  comuna text,
  mfa_secret_enc bytea,
  activo boolean NOT NULL DEFAULT true,
  ultimo_acceso timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_usuario_email ON usuario (lower(email));

CREATE TABLE usuario_alcance (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuario(id) ON DELETE CASCADE,
  municipio_id smallint REFERENCES municipio(id),
  parroquia_id integer REFERENCES parroquia(id),
  sala_id uuid REFERENCES sala_gobierno(id),
  CHECK (num_nonnulls(municipio_id, parroquia_id, sala_id) = 1)
);
CREATE UNIQUE INDEX ux_usuario_alcance
  ON usuario_alcance (usuario_id, municipio_id, parroquia_id, sala_id)
  NULLS NOT DISTINCT;

CREATE TABLE proyecto (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nombre text NOT NULL,
  consulta text,
  organizacion text,
  culminado boolean,
  digitalizado boolean,
  datos_formato jsonb NOT NULL DEFAULT '{}'::jsonb,
  anio smallint NOT NULL CHECK (anio BETWEEN 2000 AND 2100),
  municipio_id smallint NOT NULL REFERENCES municipio(id),
  parroquia_id integer REFERENCES parroquia(id),
  comuna_id uuid REFERENCES comuna(id),
  consejo_comunal_id uuid REFERENCES consejo_comunal(id),
  sala_id uuid REFERENCES sala_gobierno(id),
  sector_inversion text NOT NULL,
  categoria text NOT NULL,
  subcategoria text,
  unidad_responsabilidad text,
  carga_excepcional boolean NOT NULL DEFAULT false,
  estatus estatus_proyecto NOT NULL DEFAULT 'REGISTRADO',
  responsable_id uuid REFERENCES persona(id),
  sistematizador_id uuid REFERENCES persona(id),
  geom geometry(Point, 4326),
  geom_fuente fuente_geo NOT NULL DEFAULT 'ESTIMADO',
  version integer NOT NULL DEFAULT 1,
  creado_por uuid REFERENCES usuario(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE proyecto_financiero (
  proyecto_id uuid PRIMARY KEY REFERENCES proyecto(id) ON DELETE CASCADE,
  convenio text,
  rendicion estatus_rendicion NOT NULL DEFAULT 'PENDIENTE',
  incidencia estatus_incidencia NOT NULL DEFAULT 'NINGUNA',
  incidencia_detalle text,
  tiempo_ejecucion_meses smallint CHECK (tiempo_ejecucion_meses > 0),
  transformacion text,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CHECK (incidencia = 'NINGUNA' OR incidencia_detalle IS NOT NULL)
);

CREATE TABLE proyecto_desembolso (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id uuid NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  tramo smallint NOT NULL DEFAULT 1 CHECK (tramo > 0),
  fecha date NOT NULL,
  monto numeric(18, 2) NOT NULL CHECK (monto > 0),
  moneda char(3) NOT NULL DEFAULT 'VES',
  banco text,
  nro_cuenta_enc bytea,
  nro_cuenta_hash bytea,
  referencia text,
  registrado_por uuid REFERENCES usuario(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (proyecto_id, tramo)
);

CREATE TABLE proyecto_fisico (
  proyecto_id uuid PRIMARY KEY REFERENCES proyecto(id) ON DELETE CASCADE,
  avance_pct numeric(5, 2) NOT NULL DEFAULT 0 CHECK (avance_pct BETWEEN 0 AND 100),
  evaluacion_politica text,
  ponderacion numeric(5, 2) CHECK (ponderacion BETWEEN 0 AND 100),
  ultimo_cambio date,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE proyecto_impacto (
  proyecto_id uuid PRIMARY KEY REFERENCES proyecto(id) ON DELETE CASCADE,
  habitantes integer NOT NULL DEFAULT 0 CHECK (habitantes >= 0),
  votantes integer NOT NULL DEFAULT 0 CHECK (votantes >= 0),
  votaron integer NOT NULL DEFAULT 0 CHECK (votaron >= 0),
  participacion_pct numeric(5, 2) GENERATED ALWAYS AS (
    CASE WHEN votantes > 0 THEN round(votaron * 100.0 / votantes, 2) END
  ) STORED,
  CHECK (votaron <= votantes)
);

CREATE TABLE proyecto_seguimiento (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  proyecto_id uuid NOT NULL REFERENCES proyecto(id) ON DELETE CASCADE,
  fecha_corte date NOT NULL,
  estatus_anterior estatus_proyecto,
  estatus_nuevo estatus_proyecto NOT NULL,
  avance_pct numeric(5, 2) CHECK (avance_pct BETWEEN 0 AND 100),
  rendicion estatus_rendicion,
  incidencia estatus_incidencia,
  observacion text,
  usuario_id uuid NOT NULL REFERENCES usuario(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (proyecto_id, fecha_corte)
);

CREATE TABLE auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tabla text NOT NULL,
  registro_id text NOT NULL,
  operacion char(1) NOT NULL CHECK (operacion IN ('I', 'U', 'D')),
  datos_antes jsonb,
  datos_despues jsonb,
  campos text[],
  usuario_id uuid REFERENCES usuario(id),
  ip inet,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_municipio_geom ON municipio USING GIST (geom);
CREATE INDEX ix_parroquia_geom ON parroquia USING GIST (geom);
CREATE INDEX ix_comunidad_geom ON comunidad USING GIST (geom);
CREATE INDEX ix_comuna_geom ON comuna USING GIST (geom);
CREATE INDEX ix_cc_geom ON consejo_comunal USING GIST (geom);
CREATE INDEX ix_sala_geom ON sala_gobierno USING GIST (geom);
CREATE INDEX ix_proyecto_geom ON proyecto USING GIST (geom);
CREATE INDEX ix_cc_nombre_tr ON consejo_comunal USING GIN (nombre gin_trgm_ops);
CREATE INDEX ix_cc_vencimiento ON consejo_comunal (fecha_vencimiento) WHERE estatus <> 'HISTORICO';
CREATE INDEX ix_consejo_comuna ON consejo_comunal (comuna_id);
CREATE INDEX ix_consejo_parroquia ON consejo_comunal (parroquia_id);
CREATE INDEX ix_sala_parroquia ON sala_gobierno (parroquia_id);
CREATE INDEX ix_proyecto_parroquia_anio ON proyecto (parroquia_id, anio);
CREATE INDEX ix_proyecto_municipio ON proyecto (municipio_id);
CREATE INDEX ix_proyecto_sala ON proyecto (sala_id);
CREATE INDEX ix_desembolso_proyecto ON proyecto_desembolso (proyecto_id, fecha);
CREATE INDEX ix_auditoria_registro ON auditoria (tabla, registro_id, creado_en DESC);
CREATE INDEX ix_auditoria_fecha ON auditoria (creado_en DESC);
CREATE INDEX ix_seguimiento_proyecto ON proyecto_seguimiento (proyecto_id, fecha_corte DESC);

CREATE OR REPLACE FUNCTION fn_touch() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.actualizado_en = now();
  RETURN NEW;
END $$;

CREATE TRIGGER tr_touch_comuna BEFORE UPDATE ON comuna
  FOR EACH ROW EXECUTE FUNCTION fn_touch();
CREATE TRIGGER tr_touch_consejo BEFORE UPDATE ON consejo_comunal
  FOR EACH ROW EXECUTE FUNCTION fn_touch();
CREATE TRIGGER tr_touch_sala BEFORE UPDATE ON sala_gobierno
  FOR EACH ROW EXECUTE FUNCTION fn_touch();
CREATE TRIGGER tr_touch_proyecto BEFORE UPDATE ON proyecto
  FOR EACH ROW EXECUTE FUNCTION fn_touch();
CREATE TRIGGER tr_touch_financiero BEFORE UPDATE ON proyecto_financiero
  FOR EACH ROW EXECUTE FUNCTION fn_touch();
CREATE TRIGGER tr_touch_fisico BEFORE UPDATE ON proyecto_fisico
  FOR EACH ROW EXECUTE FUNCTION fn_touch();

CREATE OR REPLACE FUNCTION fn_auditoria() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_usuario uuid;
  v_ip inet;
BEGIN
  v_usuario := nullif(current_setting('app.usuario_id', true), '')::uuid;
  v_ip := nullif(current_setting('app.ip', true), '')::inet;
  INSERT INTO auditoria (tabla, registro_id, operacion, datos_antes, datos_despues, campos, usuario_id, ip)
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

CREATE TRIGGER tr_aud_consejo AFTER INSERT OR UPDATE OR DELETE ON consejo_comunal
  FOR EACH ROW EXECUTE FUNCTION fn_auditoria('id');
CREATE TRIGGER tr_aud_sala AFTER INSERT OR UPDATE OR DELETE ON sala_gobierno
  FOR EACH ROW EXECUTE FUNCTION fn_auditoria('id');
CREATE TRIGGER tr_aud_proyecto AFTER INSERT OR UPDATE OR DELETE ON proyecto
  FOR EACH ROW EXECUTE FUNCTION fn_auditoria('id');
CREATE TRIGGER tr_aud_financiero AFTER INSERT OR UPDATE OR DELETE ON proyecto_financiero
  FOR EACH ROW EXECUTE FUNCTION fn_auditoria('proyecto_id');
CREATE TRIGGER tr_aud_fisico AFTER INSERT OR UPDATE OR DELETE ON proyecto_fisico
  FOR EACH ROW EXECUTE FUNCTION fn_auditoria('proyecto_id');
CREATE TRIGGER tr_aud_impacto AFTER INSERT OR UPDATE OR DELETE ON proyecto_impacto
  FOR EACH ROW EXECUTE FUNCTION fn_auditoria('proyecto_id');
CREATE TRIGGER tr_aud_desembolso AFTER INSERT OR UPDATE OR DELETE ON proyecto_desembolso
  FOR EACH ROW EXECUTE FUNCTION fn_auditoria('proyecto_id');

CREATE VIEW v_consejo_estatus AS
SELECT cc.*,
       CASE
         WHEN cc.estatus = 'HISTORICO' THEN 'HISTORICO'
         WHEN cc.estatus = 'RENOVADO_2026'
              AND (cc.fecha_vencimiento IS NULL OR cc.fecha_vencimiento >= current_date) THEN 'VIGENTE'
         WHEN cc.fecha_vencimiento IS NOT NULL AND cc.fecha_vencimiento < current_date THEN 'VENCIDO'
         ELSE cc.estatus::text
       END AS estatus_efectivo
FROM consejo_comunal cc;

CREATE VIEW v_proyecto_resumen AS
SELECT p.id,
       p.codigo,
       p.nombre,
       p.anio,
       p.estatus,
       p.municipio_id,
       p.parroquia_id,
       p.comuna_id,
       p.consejo_comunal_id,
       p.sala_id,
       p.version,
       p.actualizado_en,
       m.nombre AS municipio,
       pr.nombre AS parroquia,
       c.nombre AS comuna,
       cc.nombre AS consejo_comunal,
       s.nombre AS sala,
       f.avance_pct,
       f.ultimo_cambio,
       fin.rendicion,
       fin.incidencia,
       fin.convenio,
       COALESCE(d.monto_total, 0) AS monto_desembolsado,
       d.ultima_fecha,
       i.habitantes,
       i.votantes,
       i.votaron,
       i.participacion_pct
FROM proyecto p
JOIN municipio m ON m.id = p.municipio_id
LEFT JOIN parroquia pr ON pr.id = p.parroquia_id
LEFT JOIN comuna c ON c.id = p.comuna_id
LEFT JOIN consejo_comunal cc ON cc.id = p.consejo_comunal_id
LEFT JOIN sala_gobierno s ON s.id = p.sala_id
LEFT JOIN proyecto_fisico f ON f.proyecto_id = p.id
LEFT JOIN proyecto_financiero fin ON fin.proyecto_id = p.id
LEFT JOIN LATERAL (
  SELECT sum(pd.monto) AS monto_total, max(pd.fecha) AS ultima_fecha
  FROM proyecto_desembolso pd
  WHERE pd.proyecto_id = p.id
) d ON true
LEFT JOIN proyecto_impacto i ON i.proyecto_id = p.id;

CREATE MATERIALIZED VIEW mv_inversion_parroquia AS
SELECT pr.id AS parroquia_id,
       pr.nombre AS parroquia,
       m.id AS municipio_id,
       m.nombre AS municipio,
       count(p.id) AS proyectos,
       COALESCE(sum(d.monto), 0) AS monto_total,
       COALESCE(avg(f.avance_pct), 0) AS avance_promedio,
       count(*) FILTER (WHERE fin.rendicion = 'PENDIENTE') AS rendiciones_pendientes,
       pr.geom
FROM parroquia pr
JOIN municipio m ON m.id = pr.municipio_id
LEFT JOIN proyecto p ON p.parroquia_id = pr.id
LEFT JOIN proyecto_fisico f ON f.proyecto_id = p.id
LEFT JOIN proyecto_financiero fin ON fin.proyecto_id = p.id
LEFT JOIN LATERAL (
  SELECT sum(pd.monto) AS monto
  FROM proyecto_desembolso pd
  WHERE pd.proyecto_id = p.id
) d ON true
GROUP BY pr.id, pr.nombre, m.id, m.nombre, pr.geom;
CREATE UNIQUE INDEX ux_mv_inversion_parroquia ON mv_inversion_parroquia (parroquia_id);

CREATE VIEW v_alerta AS
SELECT 'CC_VENCIDO'::text AS tipo,
       cc.id,
       cc.nombre,
       m.id AS municipio_id,
       cc.fecha_vencimiento AS fecha,
       cc.estatus_efectivo AS detalle
FROM v_consejo_estatus cc
JOIN parroquia pr ON pr.id = cc.parroquia_id
JOIN municipio m ON m.id = pr.municipio_id
WHERE cc.estatus_efectivo = 'VENCIDO'
UNION ALL
SELECT 'RENDICION_PENDIENTE'::text,
       p.id,
       p.nombre,
       p.municipio_id,
       p.actualizado_en::date,
       fin.rendicion::text
FROM proyecto p
JOIN proyecto_financiero fin ON fin.proyecto_id = p.id
WHERE fin.rendicion IN ('PENDIENTE', 'OBSERVADA')
UNION ALL
SELECT 'INCIDENCIA_FINANCIERA'::text,
       p.id,
       p.nombre,
       p.municipio_id,
       p.actualizado_en::date,
       fin.incidencia::text
FROM proyecto p
JOIN proyecto_financiero fin ON fin.proyecto_id = p.id
WHERE fin.incidencia IN ('ABIERTA', 'EN_PROCESO');
