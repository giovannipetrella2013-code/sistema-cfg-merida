import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addScope, addTerritorioDetalle, buildWhere, ScopeService } from '../../common/scope.service';
import { AuthUser, CurrentUser } from '../../common/auth-user';

function numero(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function bbox(value?: string): number[] | null {
  if (!value) {
    return null;
  }
  const parts = value.split(',').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  return parts;
}

@Injectable()
class GeoService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly scope: ScopeService,
  ) {}

  private async alcance(user: AuthUser) {
    return this.scope.resolve(user);
  }

  async salas(
    user: AuthUser,
    query: Record<string, unknown>,
  ) {
    const alcance = await this.alcance(user);
    const params: unknown[] = [];
    const where: string[] = ['s.geom IS NOT NULL'];
    const municipioId = numero(query.municipio_id);
    if (municipioId) {
      params.push(municipioId);
      where.push(`pr.municipio_id = $${params.length}`);
    }
    const parroquiaId = numero(query.parroquia_id);
    if (parroquiaId) {
      params.push(parroquiaId);
      where.push(`pr.id = $${params.length}`);
    }
    const area = bbox(typeof query.bbox === 'string' ? query.bbox : undefined);
    if (area) {
      params.push(...area);
      where.push(
        `s.geom && ST_MakeEnvelope($${params.length - 3}, $${params.length - 2}, $${params.length - 1}, $${params.length}, 4326)`,
      );
    }
    addScope(where, params, alcance, { municipio: 'pr.municipio_id', sala: 's.id' });
    addTerritorioDetalle(where, params, alcance, { comuna: 'c.nombre' });
    const rows = await this.dataSource.query(
      `SELECT s.id,
              s.codigo,
              s.nombre,
              s.direccion_exacta,
              s.capacidad,
              s.geom_fuente,
              c.nombre AS comuna,
              pr.nombre AS parroquia,
              m.nombre AS municipio,
              ps.nombres AS responsable_nombres,
              ps.apellidos AS responsable_apellidos,
              ps.telefono AS responsable_telefono,
              ST_AsGeoJSON(s.geom)::json AS geometry
         FROM sigmpp.sala_gobierno s
         JOIN sigmpp.comuna c ON c.id = s.comuna_id
         JOIN sigmpp.parroquia pr ON pr.id = s.parroquia_id
         JOIN sigmpp.municipio m ON m.id = pr.municipio_id
         LEFT JOIN sigmpp.persona ps ON ps.id = s.responsable_id
         ${buildWhere(where)}
         ORDER BY s.nombre
         LIMIT 3000`,
      params,
    );
    return {
      type: 'FeatureCollection',
      features: rows.map((row: any) => ({
        type: 'Feature',
        geometry: row.geometry,
        properties: {
          id: row.id,
          codigo: row.codigo,
          nombre: row.nombre,
          direccion_exacta: row.direccion_exacta,
          capacidad: row.capacidad,
          comuna: row.comuna,
          parroquia: row.parroquia,
          municipio: row.municipio,
          geom_fuente: row.geom_fuente,
          responsable: [row.responsable_nombres, row.responsable_apellidos]
            .filter(Boolean)
            .join(' '),
          telefono: row.responsable_telefono,
        },
      })),
      meta: { total: rows.length, generado_en: new Date().toISOString() },
    };
  }

  async consejos(user: AuthUser, query: Record<string, unknown>) {
    const alcance = await this.alcance(user);
    const params: unknown[] = [];
    const where: string[] = ['cc.geom IS NOT NULL'];
    const municipioId = numero(query.municipio_id);
    if (municipioId) {
      params.push(municipioId);
      where.push(`pr.municipio_id = $${params.length}`);
    }
    const parroquiaId = numero(query.parroquia_id);
    if (parroquiaId) {
      params.push(parroquiaId);
      where.push(`pr.id = $${params.length}`);
    }
    if (typeof query.estatus === 'string' && query.estatus) {
      params.push(query.estatus);
      where.push(`cc.estatus_efectivo = $${params.length}`);
    }
    const area = bbox(typeof query.bbox === 'string' ? query.bbox : undefined);
    if (area) {
      params.push(...area);
      where.push(
        `cc.geom && ST_MakeEnvelope($${params.length - 3}, $${params.length - 2}, $${params.length - 1}, $${params.length}, 4326)`,
      );
    }
    addScope(where, params, alcance, { municipio: 'pr.municipio_id' });
    addTerritorioDetalle(where, params, alcance, { comuna: 'c.nombre' });
    const rows = await this.dataSource.query(
      `SELECT cc.id,
              cc.codigo_situr,
              cc.nombre,
              cc.estatus,
              cc.estatus_efectivo,
              cc.fecha_vencimiento,
              cc.es_indigena,
              cc.geom_fuente,
              c.nombre AS comuna,
              pr.nombre AS parroquia,
              m.nombre AS municipio,
              ST_AsGeoJSON(cc.geom)::json AS geometry
         FROM sigmpp.v_consejo_estatus cc
         JOIN sigmpp.parroquia pr ON pr.id = cc.parroquia_id
         JOIN sigmpp.municipio m ON m.id = pr.municipio_id
         LEFT JOIN sigmpp.comuna c ON c.id = cc.comuna_id
         ${buildWhere(where)}
         ORDER BY cc.nombre
         LIMIT 4000`,
      params,
    );
    return {
      type: 'FeatureCollection',
      features: rows.map((row: any) => ({
        type: 'Feature',
        geometry: row.geometry,
        properties: {
          id: row.id,
          codigo_situr: row.codigo_situr,
          nombre: row.nombre,
          estatus: row.estatus,
          estatus_efectivo: row.estatus_efectivo,
          fecha_vencimiento: row.fecha_vencimiento,
          es_indigena: row.es_indigena,
          geom_fuente: row.geom_fuente,
          comuna: row.comuna,
          parroquia: row.parroquia,
          municipio: row.municipio,
        },
      })),
      meta: { total: rows.length, generado_en: new Date().toISOString() },
    };
  }

  async heatmap(user: AuthUser, query: Record<string, unknown>) {
    const alcance = await this.alcance(user);
    const params: unknown[] = [];
    const where: string[] = [];
    const municipioId = numero(query.municipio_id);
    if (municipioId) {
      params.push(municipioId);
      where.push(`pr.municipio_id = $${params.length}`);
    }
    const parroquiaId = numero(query.parroquia_id);
    if (parroquiaId) {
      params.push(parroquiaId);
      where.push(`pr.id = $${params.length}`);
    }
    addScope(where, params, alcance, { municipio: 'pr.municipio_id' });
    let comunaParam: number | null = null;
    let filtroProyectoComuna = '';
    let filtroCentroComuna = '';
    if (!alcance.bloqueado && alcance.comuna) {
      params.push(alcance.comuna.trim());
      comunaParam = params.length;
      where.push(
        `EXISTS (SELECT 1 FROM sigmpp.comuna c
                  WHERE c.parroquia_id = pr.id
                    AND unaccent(lower(btrim(c.nombre))) = unaccent(lower(btrim($${comunaParam}))))`,
      );
      filtroProyectoComuna = ` AND EXISTS (
        SELECT 1
          FROM sigmpp.comuna c
          LEFT JOIN sigmpp.consejo_comunal cc ON cc.id = p.consejo_comunal_id
         WHERE c.id = COALESCE(p.comuna_id, cc.comuna_id)
           AND unaccent(lower(btrim(c.nombre))) = unaccent(lower(btrim($${comunaParam})))
      )`;
      filtroCentroComuna = ` AND EXISTS (
        SELECT 1
          FROM sigmpp.comuna c
         WHERE c.id = cc.comuna_id
           AND unaccent(lower(btrim(c.nombre))) = unaccent(lower(btrim($${comunaParam})))
      )`;
    }
    const anio = numero(query.anio);
    let joinAnio = '';
    if (anio) {
      params.push(anio);
      joinAnio = ` AND p.anio = $${params.length}`;
    }
    const rows = await this.dataSource.query(
      `WITH base AS (
         SELECT pr.id,
                pr.nombre AS parroquia,
                m.id AS municipio_id,
                m.nombre AS municipio,
                count(p.id)::int AS proyectos,
                COALESCE(sum(d.monto), 0)::numeric AS monto_total,
                COALESCE(avg(f.avance_pct), 0)::numeric AS avance_promedio,
                count(*) FILTER (WHERE fin.rendicion IN ('PENDIENTE', 'OBSERVADA'))::int AS rendiciones_pendientes,
                ST_AsGeoJSON(cen.centro)::json AS centro
           FROM sigmpp.parroquia pr
           JOIN sigmpp.municipio m ON m.id = pr.municipio_id
           LEFT JOIN sigmpp.proyecto p ON p.parroquia_id = pr.id${joinAnio}${filtroProyectoComuna}
           LEFT JOIN sigmpp.proyecto_fisico f ON f.proyecto_id = p.id
           LEFT JOIN sigmpp.proyecto_financiero fin ON fin.proyecto_id = p.id
           LEFT JOIN LATERAL (
             SELECT sum(pd.monto) AS monto
               FROM sigmpp.proyecto_desembolso pd
              WHERE pd.proyecto_id = p.id
           ) d ON true
           LEFT JOIN LATERAL (
             SELECT ST_Centroid(ST_Collect(cc.geom)) AS centro
               FROM sigmpp.consejo_comunal cc
              WHERE cc.parroquia_id = pr.id AND cc.geom IS NOT NULL${filtroCentroComuna}
           ) cen ON true
           ${buildWhere(where)}
          GROUP BY pr.id, pr.nombre, m.id, m.nombre, cen.centro
       )
       SELECT * FROM base
        WHERE proyectos > 0
        ORDER BY monto_total DESC`,
      params,
    );
    const metrica = query.metrica === 'proyectos' ? 'proyectos' : 'monto';
    const maximo = rows.reduce(
      (max: number, row: any) =>
        Math.max(max, metrica === 'monto' ? Number(row.monto_total) : row.proyectos),
      0,
    );
    const features = rows
      .filter((row: any) => row.centro)
      .map((row: any) => {
        const valor = metrica === 'monto' ? Number(row.monto_total) : row.proyectos;
        return {
          type: 'Feature',
          geometry: row.centro,
          properties: {
            id: row.id,
            parroquia: row.parroquia,
            municipio: row.municipio,
            proyectos: row.proyectos,
            monto_total: Number(row.monto_total),
            avance_promedio: Number(row.avance_promedio),
            rendiciones_pendientes: row.rendiciones_pendientes,
            peso: maximo > 0 ? Number((valor / maximo).toFixed(4)) : 0,
            valor,
          },
        };
      });
    return {
      type: 'FeatureCollection',
      features,
      meta: {
        metrica,
        anio,
        maximo,
        total_parroquias: features.length,
        generado_en: new Date().toISOString(),
      },
    };
  }
}

@Controller('geo')
class GeoController {
  constructor(private readonly service: GeoService) {}

  @Get('salas')
  salas(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.salas(user, query);
  }

  @Get('consejos-comunales')
  consejos(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.consejos(user, query);
  }

  @Get('inversion/heatmap')
  heatmap(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.heatmap(user, query);
  }
}

@Module({
  controllers: [GeoController],
  providers: [GeoService],
})
export class GeoModule {}
