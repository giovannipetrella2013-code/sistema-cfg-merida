ALTER TABLE sigmpp.proyecto
  ALTER COLUMN parroquia_id DROP NOT NULL;

CREATE OR REPLACE VIEW sigmpp.v_proyecto_resumen AS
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
FROM sigmpp.proyecto p
JOIN sigmpp.municipio m ON m.id = p.municipio_id
LEFT JOIN sigmpp.parroquia pr ON pr.id = p.parroquia_id
LEFT JOIN sigmpp.comuna c ON c.id = p.comuna_id
LEFT JOIN sigmpp.consejo_comunal cc ON cc.id = p.consejo_comunal_id
LEFT JOIN sigmpp.sala_gobierno s ON s.id = p.sala_id
LEFT JOIN sigmpp.proyecto_fisico f ON f.proyecto_id = p.id
LEFT JOIN sigmpp.proyecto_financiero fin ON fin.proyecto_id = p.id
LEFT JOIN LATERAL (
  SELECT sum(pd.monto) AS monto_total, max(pd.fecha) AS ultima_fecha
  FROM sigmpp.proyecto_desembolso pd
  WHERE pd.proyecto_id = p.id
) d ON true
LEFT JOIN sigmpp.proyecto_impacto i ON i.proyecto_id = p.id;
