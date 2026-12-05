import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addScope, addTerritorioDetalle, buildWhere, ScopeService } from '../../common/scope.service';
import { Alcance, AuthUser, CurrentUser } from '../../common/auth-user';

interface Filtros {
  municipioId: number | null;
  parroquiaId: number | null;
  anio: number | null;
}

function numero(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function filtros(query: Record<string, unknown>): Filtros {
  return {
    municipioId: numero(query.municipio_id),
    parroquiaId: numero(query.parroquia_id),
    anio: numero(query.anio),
  };
}

function filtrosProyectos(alcance: Alcance, filtro: Filtros) {
  const params: unknown[] = [];
  const where: string[] = [];
  if (filtro.municipioId) {
    params.push(filtro.municipioId);
    where.push(`p.municipio_id = $${params.length}`);
  }
  if (filtro.parroquiaId) {
    params.push(filtro.parroquiaId);
    where.push(`p.parroquia_id = $${params.length}`);
  }
  if (filtro.anio) {
    params.push(filtro.anio);
    where.push(`p.anio = $${params.length}`);
  }
  addScope(where, params, alcance, { municipio: 'p.municipio_id', sala: 'p.sala_id' });
  addTerritorioDetalle(where, params, alcance, { comuna: 'c.nombre' });
  return { params, where: buildWhere(where) };
}

@Injectable()
class DashboardService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly scope: ScopeService,
  ) {}

  private async consejos(alcance: Alcance, filtro: Filtros) {
    const params: unknown[] = [];
    const where: string[] = [];
    if (filtro.municipioId) {
      params.push(filtro.municipioId);
      where.push(`pr.municipio_id = $${params.length}`);
    }
    if (filtro.parroquiaId) {
      params.push(filtro.parroquiaId);
      where.push(`pr.id = $${params.length}`);
    }
    addScope(where, params, alcance, { municipio: 'pr.municipio_id' });
    addTerritorioDetalle(where, params, alcance, { comuna: 'c.nombre' });
    const [row] = await this.dataSource.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE cc.estatus_efectivo = 'VIGENTE')::int AS vigentes,
              count(*) FILTER (WHERE cc.estatus_efectivo = 'VENCIDO')::int AS vencidos,
              count(*) FILTER (WHERE cc.estatus = 'RENOVADO_2026')::int AS renovados,
              count(*) FILTER (WHERE cc.estatus = 'HISTORICO')::int AS historicos,
              count(*) FILTER (WHERE cc.es_indigena)::int AS indigenas
          FROM sigmpp.v_consejo_estatus cc
          JOIN sigmpp.parroquia pr ON pr.id = cc.parroquia_id
          LEFT JOIN sigmpp.comuna c ON c.id = cc.comuna_id
          ${buildWhere(where)}`,
      params,
    );
    return row;
  }

  private async comunas(alcance: Alcance, filtro: Filtros) {
    const params: unknown[] = [];
    const where: string[] = [];
    if (filtro.municipioId) {
      params.push(filtro.municipioId);
      where.push(`pr.municipio_id = $${params.length}`);
    }
    if (filtro.parroquiaId) {
      params.push(filtro.parroquiaId);
      where.push(`pr.id = $${params.length}`);
    }
    addScope(where, params, alcance, { municipio: 'pr.municipio_id' });
    addTerritorioDetalle(where, params, alcance, { comuna: 'c.nombre' });
    const [row] = await this.dataSource.query(
      `SELECT count(*)::int AS total
         FROM sigmpp.comuna c
         JOIN sigmpp.parroquia pr ON pr.id = c.parroquia_id
         ${buildWhere(where)}`,
      params,
    );
    return row.total;
  }

  private async salas(alcance: Alcance, filtro: Filtros) {
    const params: unknown[] = [];
    const where: string[] = [];
    if (filtro.municipioId) {
      params.push(filtro.municipioId);
      where.push(`pr.municipio_id = $${params.length}`);
    }
    if (filtro.parroquiaId) {
      params.push(filtro.parroquiaId);
      where.push(`pr.id = $${params.length}`);
    }
    addScope(where, params, alcance, { municipio: 'pr.municipio_id', sala: 's.id' });
    addTerritorioDetalle(where, params, alcance, { comuna: 'c.nombre' });
    const [row] = await this.dataSource.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE s.geom IS NOT NULL)::int AS georreferenciadas,
              COALESCE(sum(s.capacidad), 0)::int AS capacidad_total
         FROM sigmpp.sala_gobierno s
         JOIN sigmpp.parroquia pr ON pr.id = s.parroquia_id
         LEFT JOIN sigmpp.comuna c ON c.id = s.comuna_id
         ${buildWhere(where)}`,
      params,
    );
    return row;
  }

  private async proyectos(alcance: Alcance, filtro: Filtros) {
    const params: unknown[] = [];
    const where: string[] = [];
    if (filtro.municipioId) {
      params.push(filtro.municipioId);
      where.push(`p.municipio_id = $${params.length}`);
    }
    if (filtro.parroquiaId) {
      params.push(filtro.parroquiaId);
      where.push(`p.parroquia_id = $${params.length}`);
    }
    if (filtro.anio) {
      params.push(filtro.anio);
      where.push(`p.anio = $${params.length}`);
    }
    addScope(where, params, alcance, { municipio: 'p.municipio_id', sala: 'p.sala_id' });
    addTerritorioDetalle(where, params, alcance, { comuna: 'c.nombre' });
    const [row] = await this.dataSource.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE p.estatus = 'EN_EJECUCION')::int AS en_ejecucion,
              count(*) FILTER (WHERE p.estatus = 'CULMINADO')::int AS culminados,
              count(*) FILTER (WHERE p.estatus = 'SUSPENDIDO')::int AS suspendidos,
              COALESCE(sum(d.monto), 0)::numeric AS monto_desembolsado,
              COALESCE(avg(f.avance_pct), 0)::numeric AS avance_promedio,
              count(*) FILTER (WHERE fin.rendicion IN ('PENDIENTE', 'OBSERVADA'))::int AS rendiciones_pendientes,
              count(*) FILTER (WHERE fin.incidencia IN ('ABIERTA', 'EN_PROCESO'))::int AS incidencias_abiertas,
              count(*) FILTER (WHERE p.carga_excepcional)::int AS cargas_excepcionales
         FROM sigmpp.proyecto p
         LEFT JOIN sigmpp.comuna c ON c.id = p.comuna_id
         LEFT JOIN sigmpp.proyecto_fisico f ON f.proyecto_id = p.id
         LEFT JOIN sigmpp.proyecto_financiero fin ON fin.proyecto_id = p.id
         LEFT JOIN LATERAL (
           SELECT sum(pd.monto) AS monto
             FROM sigmpp.proyecto_desembolso pd
            WHERE pd.proyecto_id = p.id
         ) d ON true
         ${buildWhere(where)}`,
      params,
    );
    return {
      ...row,
      monto_desembolsado: Number(row.monto_desembolsado),
      avance_promedio: Number(row.avance_promedio),
    };
  }

  async proyectosPorTerritorio(user: AuthUser, filtro: Filtros) {
    const alcance = await this.scope.resolve(user);
    const { params, where } = filtrosProyectos(alcance, filtro);
    const municipios = await this.dataSource.query(
      `SELECT m.id, m.nombre, count(p.id)::int AS total
          FROM sigmpp.proyecto p
          JOIN sigmpp.municipio m ON m.id = p.municipio_id
          LEFT JOIN sigmpp.comuna c ON c.id = p.comuna_id
          ${where}
         GROUP BY m.id, m.nombre
        ORDER BY total DESC, m.nombre
        LIMIT 23`,
      params,
    );
    const parroquias = await this.dataSource.query(
      `SELECT pr.id, pr.nombre, pr.municipio_id, m.nombre AS municipio, count(p.id)::int AS total
          FROM sigmpp.proyecto p
          JOIN sigmpp.municipio m ON m.id = p.municipio_id
          JOIN sigmpp.parroquia pr ON pr.id = p.parroquia_id
          LEFT JOIN sigmpp.comuna c ON c.id = p.comuna_id
          ${where ? `${where} AND p.parroquia_id IS NOT NULL` : 'WHERE p.parroquia_id IS NOT NULL'}
        GROUP BY pr.id, pr.nombre, pr.municipio_id, m.nombre
        ORDER BY total DESC, m.nombre, pr.nombre`,
      params,
    );
    return { municipios, parroquias };
  }

  async kpis(user: AuthUser, filtro: Filtros) {
    const alcance = await this.scope.resolve(user);
    const [consejos, comunas, salas, proyectos] = await Promise.all([
      this.consejos(alcance, filtro),
      this.comunas(alcance, filtro),
      this.salas(alcance, filtro),
      this.proyectos(alcance, filtro),
    ]);
    return {
      alcance: {
        municipio_id: alcance.municipioId ?? filtro.municipioId,
        municipio_nombre: alcance.municipioNombre,
        circuito_comunal: alcance.circuitoComunal,
        comuna: alcance.comuna,
        parroquia_id: filtro.parroquiaId,
        anio: filtro.anio,
        restringido: alcance.municipioId !== null || alcance.bloqueado,
      },
      cc: consejos,
      comunas,
      salas,
      proyectos,
      actualizado_en: new Date().toISOString(),
    };
  }

  async alertas(user: AuthUser, filtro: Filtros, tipo?: string, limite = 25) {
    const alcance = await this.scope.resolve(user);
    const agregarFiltroComuna = (where: string[], params: unknown[]) => {
      if (alcance.bloqueado || !alcance.comuna) return;
      params.push(alcance.comuna.trim());
      const comuna = `$${params.length}`;
      where.push(`(
        (a.tipo = 'CC_VENCIDO' AND EXISTS (
          SELECT 1
            FROM sigmpp.v_consejo_estatus cc
            JOIN sigmpp.comuna c ON c.id = cc.comuna_id
           WHERE cc.id = a.id
             AND unaccent(lower(btrim(c.nombre))) = unaccent(lower(btrim(${comuna})))
        ))
        OR
        (a.tipo IN ('RENDICION_PENDIENTE', 'INCIDENCIA_FINANCIERA') AND EXISTS (
          SELECT 1
            FROM sigmpp.proyecto p
            LEFT JOIN sigmpp.consejo_comunal cc ON cc.id = p.consejo_comunal_id
            JOIN sigmpp.comuna c ON c.id = COALESCE(p.comuna_id, cc.comuna_id)
           WHERE p.id = a.id
             AND unaccent(lower(btrim(c.nombre))) = unaccent(lower(btrim(${comuna})))
        ))
      )`);
    };
    const params: unknown[] = [];
    const where: string[] = [];
    addScope(where, params, alcance, { municipio: 'a.municipio_id' });
    agregarFiltroComuna(where, params);
    if (filtro.municipioId) {
      params.push(filtro.municipioId);
      where.push(`a.municipio_id = $${params.length}`);
    }
    if (tipo) {
      params.push(tipo);
      where.push(`a.tipo = $${params.length}`);
    }
    const limiteSeguro = Math.min(Math.max(Number(limite) || 25, 1), 200);
    params.push(limiteSeguro);
    const filas = await this.dataSource.query(
      `SELECT a.tipo, a.id, a.nombre, a.fecha, a.detalle, m.nombre AS municipio
         FROM sigmpp.v_alerta a
         JOIN sigmpp.municipio m ON m.id = a.municipio_id
         ${buildWhere(where)}
        ORDER BY CASE a.tipo
                   WHEN 'INCIDENCIA_FINANCIERA' THEN 1
                   WHEN 'CC_VENCIDO' THEN 2
                   ELSE 3
                 END,
                 a.fecha DESC NULLS LAST
        LIMIT $${params.length}`,
      params,
    );
    const countParams: unknown[] = [];
    const countWhere: string[] = [];
    addScope(countWhere, countParams, alcance, { municipio: 'a.municipio_id' });
    agregarFiltroComuna(countWhere, countParams);
    if (filtro.municipioId) {
      countParams.push(filtro.municipioId);
      countWhere.push(`a.municipio_id = $${countParams.length}`);
    }
    const conteos = await this.dataSource.query(
      `SELECT tipo, count(*)::int AS total
         FROM sigmpp.v_alerta a
         ${buildWhere(countWhere)}
        GROUP BY tipo
        ORDER BY tipo`,
      countParams,
    );
    return { items: filas, conteos };
  }
}

@Controller('dashboard')
class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get('kpis')
  kpis(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.kpis(user, filtros(query));
  }

  @Get('alertas')
  alertas(
    @CurrentUser() user: AuthUser,
    @Query() query: Record<string, unknown>,
  ) {
    return this.service.alertas(
      user,
      filtros(query),
      typeof query.tipo === 'string' ? query.tipo : undefined,
      Number(query.limit),
    );
  }

  @Get('proyectos-por-territorio')
  proyectosPorTerritorio(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.proyectosPorTerritorio(user, filtros(query));
  }

}

@Module({
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
