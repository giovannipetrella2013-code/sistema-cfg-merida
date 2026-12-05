import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { DataSource } from 'typeorm';
import { Alcance, AuthUser, CurrentUser, Roles } from '../../common/auth-user';
import { AuditActivity } from '../../common/activity-audit';
import { addScope, addTerritorioDetalle, buildWhere, ScopeService } from '../../common/scope.service';

const ESTATUS_CC = ['VIGENTE', 'VENCIDO', 'RENOVADO_2026', 'HISTORICO'] as const;

class UpdateConsejoDto {
  @IsOptional()
  @IsIn([...ESTATUS_CC, 'EN_TRAMITE', 'OTRO'])
  estatus?: string;

  @IsOptional()
  @IsDateString()
  fecha_vencimiento?: string;

  @IsOptional()
  @Matches(/^[VECJPG][0-9]{9}$/, { message: 'RIF inválido (formato J123456789)' })
  rif?: string;

  @IsOptional()
  @IsBoolean()
  es_indigena?: boolean;

  @IsOptional()
  @IsString()
  pueblo_indigena?: string;

  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsString()
  observaciones?: string;
}

class UpdateSalaDto {
  @IsOptional()
  @IsString()
  direccion_exacta?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  capacidad?: number;

  @IsOptional()
  @IsString()
  telefono_alternativo?: string;

  @IsOptional()
  @IsString()
  correo?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitud?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitud?: number;

  @IsOptional()
  @IsIn(['OFICIAL', 'GEOCODIFICADO', 'CAMPO', 'ESTIMADO'])
  geom_fuente?: string;
}

import { GoogleSheetService } from '../google-sheet/google-sheet.service';

@Injectable()
class OppService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly scope: ScopeService,
    private readonly googleSheet: GoogleSheetService,
  ) {}

  private assertMunicipio(alcance: Alcance, municipioId: number): void {
    if (alcance.bloqueado) {
      throw new ForbiddenException('Usuario sin alcance territorial');
    }
    if (alcance.municipioId !== null && alcance.municipioId !== municipioId) {
      throw new ForbiddenException('Registro fuera de su municipio');
    }
  }

  async consejos(user: AuthUser, query: Record<string, unknown>) {
    const alcance = await this.scope.resolve(user);
    const params: unknown[] = [];
    const where: string[] = [];
    const municipioId = Number(query.municipio_id);
    if (Number.isInteger(municipioId) && municipioId > 0) {
      params.push(municipioId);
      where.push(`pr.municipio_id = $${params.length}`);
    }
    const parroquiaId = Number(query.parroquia_id);
    if (Number.isInteger(parroquiaId) && parroquiaId > 0) {
      params.push(parroquiaId);
      where.push(`pr.id = $${params.length}`);
    }
    if (typeof query.estatus === 'string' && query.estatus) {
      params.push(query.estatus);
      where.push(`cc.estatus_efectivo = $${params.length}`);
    }
    if (typeof query.q === 'string' && query.q.trim()) {
      params.push(`%${query.q.trim()}%`);
      where.push(`(cc.nombre ILIKE $${params.length} OR cc.codigo_situr ILIKE $${params.length})`);
    }
    addScope(where, params, alcance, { municipio: 'pr.municipio_id' });
    if (!alcance.bloqueado && alcance.comuna) {
      params.push(alcance.comuna.trim());
      where.push(
        `EXISTS (SELECT 1 FROM sigmpp.comuna c
                  WHERE c.id = cc.comuna_id
                    AND unaccent(lower(btrim(c.nombre))) = unaccent(lower(btrim($${params.length}))))`,
      );
    }

    const limite = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const pagina = Math.max(Number(query.page) || 1, 1);
    const offset = (pagina - 1) * limite;
    const filtro = buildWhere(where);
    const [totalRow] = await this.dataSource.query(
      `SELECT count(*)::int AS total
         FROM sigmpp.v_consejo_estatus cc
         JOIN sigmpp.parroquia pr ON pr.id = cc.parroquia_id
         ${filtro}`,
      params,
    );
    const items = await this.dataSource.query(
      `SELECT cc.id, cc.codigo_situr, cc.nombre, cc.rif, cc.estatus, cc.estatus_efectivo,
              cc.fecha_registro, cc.fecha_vencimiento, cc.es_indigena,
              c.nombre AS comuna, pr.nombre AS parroquia, m.nombre AS municipio
         FROM sigmpp.v_consejo_estatus cc
         JOIN sigmpp.parroquia pr ON pr.id = cc.parroquia_id
         JOIN sigmpp.municipio m ON m.id = pr.municipio_id
         LEFT JOIN sigmpp.comuna c ON c.id = cc.comuna_id
         ${filtro}
        ORDER BY cc.fecha_vencimiento NULLS LAST, cc.nombre
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limite, offset],
    );
    return {
      items,
      paginacion: { pagina, limite, total: totalRow.total, paginas: Math.ceil(totalRow.total / limite) },
    };
  }

  async actualizarConsejo(user: AuthUser, id: string, dto: UpdateConsejoDto) {
    const alcance = await this.scope.resolve(user);
    const [actual] = await this.dataSource.query(
      `SELECT cc.id, cc.comuna_id, cc.es_indigena, cc.pueblo_indigena, pr.municipio_id
         FROM sigmpp.consejo_comunal cc
         JOIN sigmpp.parroquia pr ON pr.id = cc.parroquia_id
        WHERE cc.id = $1`,
      [id],
    );
    if (!actual) {
      throw new NotFoundException('Consejo comunal no encontrado');
    }
    this.assertMunicipio(alcance, actual.municipio_id);

    if (alcance.salaIds.length > 0) {
      const [sala] = await this.dataSource.query(
        `SELECT 1
           FROM sigmpp.sala_gobierno s
          WHERE s.comuna_id = $1 AND s.id = ANY($2::uuid[])
          LIMIT 1`,
        [actual.comuna_id, alcance.salaIds],
      );
      if (!sala) {
        throw new ForbiddenException('El consejo comunal no está adscrito a su Sala de Gobierno');
      }
    }

    const esIndigena = dto.es_indigena ?? actual.es_indigena;
    const pueblo = dto.pueblo_indigena ?? actual.pueblo_indigena;
    if (esIndigena && !pueblo) {
      throw new BadRequestException('Debe indicar el pueblo indígena');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.usuario_id', $1, true)`, [user.sub]);
      await manager.query(
        `UPDATE sigmpp.consejo_comunal
            SET estatus = COALESCE($2, estatus),
                fecha_vencimiento = $3::date,
                rif = COALESCE($4, rif),
                es_indigena = $5,
                pueblo_indigena = $6,
                nombre = COALESCE($7, nombre),
                observaciones = COALESCE($8, observaciones)
          WHERE id = $1`,
        [
          id,
          dto.estatus ?? null,
          dto.fecha_vencimiento === undefined ? null : dto.fecha_vencimiento || null,
          dto.rif ?? null,
          esIndigena,
          esIndigena ? pueblo : null,
          dto.nombre ?? null,
          dto.observaciones ?? null,
        ],
      );
    });

    return this.dataSource.query(
      `SELECT cc.id, cc.codigo_situr, cc.nombre, cc.rif, cc.estatus,
              cc.fecha_vencimiento, cc.es_indigena, cc.pueblo_indigena,
              v.estatus_efectivo
         FROM sigmpp.consejo_comunal cc
         JOIN sigmpp.v_consejo_estatus v ON v.id = cc.id
        WHERE cc.id = $1`,
      [id],
    );
  }

  async consulta(user: AuthUser, query: Record<string, unknown>) {
    const alcance = await this.scope.resolve(user);
    const q = typeof query.q === 'string' ? query.q.trim() : '';
    if (q.length < 2) {
      throw new BadRequestException('Ingrese al menos 2 caracteres');
    }
    if (q.length > 120) {
      throw new BadRequestException('La búsqueda no puede superar 120 caracteres');
    }
    const params: unknown[] = [`%${q}%`];

    const whereScope = [];
    addScope(whereScope, params, alcance, { municipio: 'm.id' });
    addTerritorioDetalle(whereScope, params, alcance, { comuna: 'c.nombre' });
    const scopeSql = buildWhere(whereScope);

    const comunaRows = await this.dataSource.query(
      `SELECT c.id, c.cod_com_cne AS codigo, c.co_situr AS co_situr, c.nombre, pr.nombre AS parroquia_nombre, m.nombre AS municipio_nombre, pr.municipio_id
         FROM sigmpp.comuna c
         JOIN sigmpp.parroquia pr ON pr.id = c.parroquia_id
         JOIN sigmpp.municipio m ON m.id = pr.municipio_id
         WHERE (c.nombre ILIKE $1 OR c.cod_com_cne ILIKE $1 OR c.co_situr ILIKE $1 OR c.co_situr_legacy ILIKE $1)
         ${scopeSql ? 'AND ' + scopeSql.replace(/^WHERE\s+/i, '') : ''}
         ORDER BY c.nombre
         LIMIT 5`,
      scopeSql ? [...params] : params,
    );

    const consejoParams: unknown[] = [`%${q}%`];
    const consejoScope = [];
    addScope(consejoScope, consejoParams, alcance, { municipio: 'm.id' });
    addTerritorioDetalle(consejoScope, consejoParams, alcance, { comuna: 'c.nombre' });
    const consejoScopeSql = buildWhere(consejoScope);
    const consejoRows = await this.dataSource.query(
      `SELECT cc.id, cc.codigo_situr, cc.nombre, cc.rif, cc.estatus, cc.fecha_registro, cc.fecha_vencimiento, cc.es_indigena, cc.pueblo_indigena, NULL::text AS observaciones, cc.comuna_id, pr.nombre AS parroquia_nombre, m.nombre AS municipio_nombre, pr.municipio_id
         FROM sigmpp.consejo_comunal cc
         JOIN sigmpp.parroquia pr ON pr.id = cc.parroquia_id
         JOIN sigmpp.municipio m ON m.id = pr.municipio_id
         LEFT JOIN sigmpp.comuna c ON c.id = cc.comuna_id
         WHERE (cc.nombre ILIKE $1 OR cc.codigo_situr ILIKE $1)
         ${consejoScopeSql ? 'AND ' + consejoScopeSql.replace(/^WHERE\s+/i, '') : ''}
         ORDER BY cc.nombre
         LIMIT 10`,
      consejoScopeSql ? [...consejoParams] : consejoParams,
    );

    let comuna: any = null;
    let consejo: any = null;

    if (consejoRows.length > 0) {
      consejo = consejoRows[0];
    } else if (comunaRows.length > 0) {
      comuna = comunaRows[0];
      const ccParams: unknown[] = [comuna.id];
      const ccScope = [];
      addScope(ccScope, ccParams, alcance, { municipio: 'pr.municipio_id' });
      const ccScopeSql = buildWhere(ccScope);
      const ccRows = await this.dataSource.query(
        `SELECT cc.id, cc.codigo_situr, cc.nombre, cc.rif, cc.estatus, cc.fecha_registro, cc.fecha_vencimiento, cc.es_indigena, cc.pueblo_indigena, NULL::text AS observaciones, cc.comuna_id, pr.nombre AS parroquia_nombre, m.nombre AS municipio_nombre, pr.municipio_id
           FROM sigmpp.consejo_comunal cc
           JOIN sigmpp.parroquia pr ON pr.id = cc.parroquia_id
           JOIN sigmpp.municipio m ON m.id = pr.municipio_id
           WHERE cc.comuna_id = $1
           ${ccScopeSql ? 'AND ' + ccScopeSql.replace(/^WHERE\s+/i, '') : ''}
           ORDER BY cc.nombre
           LIMIT 1`,
        ccScopeSql ? [...ccParams] : ccParams,
      );
      if (ccRows.length > 0) {
        consejo = ccRows[0];
      }
    }

    const proyectosParams: unknown[] = [];
    const filtroEntidadProyecto: string[] = [];
    if (consejo?.id) {
      proyectosParams.push(consejo.id);
      filtroEntidadProyecto.push(`p.consejo_comunal_id = $${proyectosParams.length}`);
    } else if (comuna?.id) {
      proyectosParams.push(comuna.id);
      filtroEntidadProyecto.push(`p.comuna_id = $${proyectosParams.length}`);
    }
    proyectosParams.push(`%${q}%`);
    const indiceBusqueda = proyectosParams.length;
    const proyectosWhere = [
      `(${filtroEntidadProyecto.length ? `${filtroEntidadProyecto.join(' AND ')} OR ` : ''}(p.codigo ILIKE $${indiceBusqueda} OR p.nombre ILIKE $${indiceBusqueda}))`,
    ];
    addScope(proyectosWhere, proyectosParams, alcance, { municipio: 'p.municipio_id', sala: 'p.sala_id' });
    addTerritorioDetalle(proyectosWhere, proyectosParams, alcance, { comuna: 'c.nombre' });
    const proyectos = await this.dataSource.query(
      `SELECT p.id, p.nombre, p.codigo, p.anio, p.estatus, p.municipio_id, m.nombre AS municipio_nombre,
              p.parroquia_id, pr.nombre AS parroquia_nombre, p.comuna_id, p.consejo_comunal_id,
              p.sala_id, NULL::numeric AS monto_aprobado_bs, p.monto_desembolsado AS monto_desembolsado_bs,
              COALESCE(p.avance_pct, 0) AS avance_pct
         FROM sigmpp.v_proyecto_resumen p
         JOIN sigmpp.municipio m ON m.id = p.municipio_id
         LEFT JOIN sigmpp.parroquia pr ON pr.id = p.parroquia_id
         LEFT JOIN sigmpp.consejo_comunal cc ON cc.id = p.consejo_comunal_id
         LEFT JOIN sigmpp.comuna c ON c.id = COALESCE(p.comuna_id, cc.comuna_id)
         ${buildWhere(proyectosWhere)}
         ORDER BY p.actualizado_en DESC
         LIMIT 100`,
      proyectosParams,
    );

    const expedientesRes = await this.googleSheet
      .consultarExpedientes({ q, limit: 30 }, user)
      .catch(() => ({ items: [] }));

    return {
      tipo: consejo ? 'consejo_comunal' : comuna ? 'comuna' : 'circuito_comunal',
      comuna,
      consejo,
      proyectos,
      expedientes: expedientesRes.items,
    };
  }

  async salas(user: AuthUser, query: Record<string, unknown>) {
    const alcance = await this.scope.resolve(user);
    const params: unknown[] = [];
    const where: string[] = [];
    const municipioId = Number(query.municipio_id);
    if (Number.isInteger(municipioId) && municipioId > 0) {
      params.push(municipioId);
      where.push(`pr.municipio_id = $${params.length}`);
    }
    if (typeof query.q === 'string' && query.q.trim()) {
      params.push(`%${query.q.trim()}%`);
      where.push(`(s.nombre ILIKE $${params.length} OR s.direccion_exacta ILIKE $${params.length})`);
    }
    addScope(where, params, alcance, { municipio: 'pr.municipio_id', sala: 's.id' });
    if (!alcance.bloqueado && alcance.comuna) {
      params.push(alcance.comuna.trim());
      where.push(
        `EXISTS (SELECT 1 FROM sigmpp.comuna c
                  WHERE c.id = s.comuna_id
                    AND unaccent(lower(btrim(c.nombre))) = unaccent(lower(btrim($${params.length}))))`,
      );
    }
    const limite = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const pagina = Math.max(Number(query.page) || 1, 1);
    const offset = (pagina - 1) * limite;
    const filtro = buildWhere(where);
    const [totalRow] = await this.dataSource.query(
      `SELECT count(*)::int AS total
         FROM sigmpp.sala_gobierno s
         JOIN sigmpp.parroquia pr ON pr.id = s.parroquia_id
         ${filtro}`,
      params,
    );
    const items = await this.dataSource.query(
      `SELECT s.id, s.codigo, s.nombre, s.direccion_exacta, s.capacidad,
              s.telefono_alternativo, s.correo, s.geom_fuente,
              ST_Y(s.geom) AS latitud, ST_X(s.geom) AS longitud,
              c.nombre AS comuna, pr.nombre AS parroquia, m.nombre AS municipio,
              TRIM(CONCAT(ps.nombres, ' ', ps.apellidos)) AS responsable,
              ps.telefono AS responsable_telefono
         FROM sigmpp.sala_gobierno s
         JOIN sigmpp.parroquia pr ON pr.id = s.parroquia_id
         JOIN sigmpp.municipio m ON m.id = pr.municipio_id
         JOIN sigmpp.comuna c ON c.id = s.comuna_id
         LEFT JOIN sigmpp.persona ps ON ps.id = s.responsable_id
         ${filtro}
        ORDER BY m.nombre, pr.nombre, s.nombre
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limite, offset],
    );
    return {
      items,
      paginacion: { pagina, limite, total: totalRow.total, paginas: Math.ceil(totalRow.total / limite) },
    };
  }

  async actualizarSala(user: AuthUser, id: string, dto: UpdateSalaDto) {
    const alcance = await this.scope.resolve(user);
    const [actual] = await this.dataSource.query(
      `SELECT s.id, pr.municipio_id
         FROM sigmpp.sala_gobierno s
         JOIN sigmpp.parroquia pr ON pr.id = s.parroquia_id
        WHERE s.id = $1`,
      [id],
    );
    if (!actual) {
      throw new NotFoundException('Sala de Gobierno no encontrada');
    }
    this.assertMunicipio(alcance, actual.municipio_id);
    if (alcance.salaIds.length > 0 && !alcance.salaIds.includes(id)) {
      throw new ForbiddenException('Solo puede actualizar su Sala de Gobierno');
    }

    const geom =
      dto.latitud !== undefined && dto.longitud !== undefined
        ? `ST_SetSRID(ST_MakePoint($8, $9), 4326)`
        : 'geom';

    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.usuario_id', $1, true)`, [user.sub]);
      await manager.query(
        `UPDATE sigmpp.sala_gobierno
            SET direccion_exacta = COALESCE($2, direccion_exacta),
                capacidad = COALESCE($3::int, capacidad),
                telefono_alternativo = COALESCE($4, telefono_alternativo),
                correo = COALESCE($5, correo),
                geom = ${geom},
                geom_fuente = CASE WHEN $10::sigmpp.fuente_geo IS NULL THEN geom_fuente ELSE $10::sigmpp.fuente_geo END
          WHERE id = $1`,
        [
          id,
          dto.direccion_exacta ?? null,
          dto.capacidad ?? null,
          dto.telefono_alternativo ?? null,
          dto.correo ?? null,
          null,
          null,
          dto.longitud ?? null,
          dto.latitud ?? null,
          dto.geom_fuente ?? null,
        ],
      );
    });

    return this.dataSource.query(
      `SELECT s.id, s.codigo, s.nombre, s.direccion_exacta, s.capacidad,
              s.telefono_alternativo, s.correo, s.geom_fuente,
              ST_Y(s.geom) AS latitud, ST_X(s.geom) AS longitud
         FROM sigmpp.sala_gobierno s
        WHERE s.id = $1`,
      [id],
    );
  }
}

@Controller('opp')
class OppController {
  constructor(private readonly service: OppService) {}

  @Get('consulta')
  consulta(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.consulta(user, query);
  }

  @Get('consejos')
  consejos(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.consejos(user, query);
  }

  @Patch('consejos/:id')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'opp', action: 'CONSEJO_COMUNAL_ACTUALIZADO', detail: 'Actualización de consejo comunal' })
  actualizarConsejo(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConsejoDto,
  ) {
    return this.service.actualizarConsejo(user, id, dto);
  }

  @Get('salas')
  salas(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.salas(user, query);
  }

  @Patch('salas/:id')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'opp', action: 'SALA_ACTUALIZADA', detail: 'Actualización de sala de gobierno' })
  actualizarSala(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSalaDto,
  ) {
    return this.service.actualizarSala(user, id, dto);
  }
}

import { GoogleSheetModule } from '../google-sheet/google-sheet.module';

@Module({
  imports: [GoogleSheetModule],
  controllers: [OppController],
  providers: [OppService],
})
export class OppModule {}
