import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { Alcance, AuthUser, CurrentUser, Roles } from '../../common/auth-user';
import { AuditActivity } from '../../common/activity-audit';
import { CryptoService } from '../../common/crypto.service';
import { addScope, buildWhere, ScopeService } from '../../common/scope.service';
import {
  EstatusProyecto,
  ESTATUS_PROYECTO,
} from '../../entities/proyecto.entity';
import { ROLES_CONSULTOR } from '../../entities/usuario.entity';
import { valoresBaremoValidos } from '../baremo/baremo.module';
import { CreateProyectoDto, GeorreferenciaDto, SeguimientoDto } from './dtos';

const TRANSICIONES: Record<EstatusProyecto, EstatusProyecto[]> = {
  REGISTRADO: ['EN_EJECUCION', 'SUSPENDIDO'],
  EN_EJECUCION: ['CULMINADO', 'SUSPENDIDO'],
  SUSPENDIDO: ['EN_EJECUCION', 'LIQUIDADO'],
  CULMINADO: ['LIQUIDADO'],
  LIQUIDADO: [],
};

const CAMPOS_FORMATO_ADICIONALES = [
  'acta_constitutiva_cc',
  'certificado_registro_cc',
  'codigo_situr',
  'rif_obpp',
  'cedulas_voceros',
  'certificacion_bancaria',
  'acta_asamblea_ciudadanos',
  'addendum',
  'estatus_formato',
  'observaciones',
  'enviado_dt',
  'comuna_adicional',
  'estatus_proyecto_fisico',
  'evaluacion_politica',
  'ubicacion',
  'consejos_comunales',
  'vencidos',
  'responsable_sala',
  'telefono_sala',
  'sistematizador_nombre',
  'telefono_sistematizador',
  'banco_transferido',
] as const;

function normalizarComparacion(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .trim();
}

@Injectable()
class ProyectosService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly scope: ScopeService,
    private readonly crypto: CryptoService,
  ) {}

  private assertAlcance(
    alcance: Alcance,
    municipioId: number,
    salaId: string | null,
    comunaNombre?: string | null,
  ): void {
    if (alcance.bloqueado) {
      throw new ForbiddenException('Su usuario no tiene alcance territorial configurado');
    }
    if (alcance.municipioId !== null && alcance.municipioId !== municipioId) {
      throw new ForbiddenException('El proyecto está fuera de su municipio');
    }
    if (alcance.comuna) {
      const permitida = normalizarComparacion(alcance.comuna);
      const actual = normalizarComparacion(comunaNombre ?? '');
      if (!actual || actual !== permitida) {
        throw new ForbiddenException('El proyecto está fuera de su comuna');
      }
    }
    if (alcance.salaIds.length > 0) {
      if (!salaId || !alcance.salaIds.includes(salaId)) {
        throw new ForbiddenException('El proyecto no está asignado a su Sala de Gobierno');
      }
    }
  }

  async listar(user: AuthUser, query: Record<string, unknown>) {
    const alcance = await this.scope.resolve(user);
    const params: unknown[] = [];
    const where: string[] = [];
    const municipioId = Number(query.municipio_id);
    if (Number.isInteger(municipioId) && municipioId > 0) {
      params.push(municipioId);
      where.push(`p.municipio_id = $${params.length}`);
    }
    const parroquiaId = Number(query.parroquia_id);
    if (Number.isInteger(parroquiaId) && parroquiaId > 0) {
      params.push(parroquiaId);
      where.push(`p.parroquia_id = $${params.length}`);
    }
    const comunaId = typeof query.comuna_id === 'string' ? query.comuna_id.trim() : '';
    if (comunaId) {
      params.push(comunaId);
      where.push(`p.comuna_id = $${params.length}`);
    }
    const anio = Number(query.anio);
    if (Number.isInteger(anio) && anio > 0) {
      params.push(anio);
      where.push(`p.anio = $${params.length}`);
    }
    if (typeof query.estatus === 'string' && ESTATUS_PROYECTO.includes(query.estatus as EstatusProyecto)) {
      params.push(query.estatus);
      where.push(`p.estatus = $${params.length}`);
    }
    if (typeof query.q === 'string' && query.q.trim()) {
      params.push(`%${query.q.trim()}%`);
      where.push(`(p.nombre ILIKE $${params.length} OR p.codigo ILIKE $${params.length})`);
    }
    addScope(where, params, alcance, { municipio: 'p.municipio_id', sala: 'p.sala_id' });
    if (!alcance.bloqueado && alcance.comuna) {
      params.push(alcance.comuna.trim());
      where.push(
        `EXISTS (SELECT 1 FROM sigmpp.comuna c
                  LEFT JOIN sigmpp.consejo_comunal cc ON cc.id = p.consejo_comunal_id
                  WHERE c.id = COALESCE(p.comuna_id, cc.comuna_id)
                    AND unaccent(lower(btrim(c.nombre))) = unaccent(lower(btrim($${params.length}))))`,
      );
    }

    const limite = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const pagina = Math.max(Number(query.page) || 1, 1);
    const offset = (pagina - 1) * limite;
    const filtro = buildWhere(where);

    const [totalRow] = await this.dataSource.query(
      `SELECT count(*)::int AS total FROM sigmpp.proyecto p ${filtro}`,
      params,
    );
    const items = await this.dataSource.query(
      `SELECT p.*, proyecto.consulta, proyecto.organizacion, proyecto.culminado,
              proyecto.digitalizado, proyecto.carga_excepcional, proyecto.datos_formato
         FROM sigmpp.v_proyecto_resumen p
         JOIN sigmpp.proyecto proyecto ON proyecto.id = p.id
         ${filtro}
        ORDER BY p.actualizado_en DESC NULLS LAST, p.codigo
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limite, offset],
    );
    return {
      items: items.map((row: any) => ({
        ...row,
        monto_desembolsado: Number(row.monto_desembolsado),
        avance_pct: row.avance_pct === null ? null : Number(row.avance_pct),
        participacion_pct: row.participacion_pct === null ? null : Number(row.participacion_pct),
      })),
      paginacion: { pagina, limite, total: totalRow.total, paginas: Math.ceil(totalRow.total / limite) },
    };
  }

  async detalle(user: AuthUser, id: string) {
    const alcance = await this.scope.resolve(user);
    const [proyecto] = await this.dataSource.query(
      `SELECT resumen.*, proyecto.consulta, proyecto.organizacion, proyecto.culminado,
              proyecto.digitalizado, proyecto.carga_excepcional, proyecto.datos_formato,
              c.nombre AS comuna_nombre
         FROM sigmpp.v_proyecto_resumen resumen
         JOIN sigmpp.proyecto proyecto ON proyecto.id = resumen.id
         LEFT JOIN sigmpp.consejo_comunal cc ON cc.id = proyecto.consejo_comunal_id
         LEFT JOIN sigmpp.comuna c ON c.id = COALESCE(proyecto.comuna_id, cc.comuna_id)
        WHERE resumen.id = $1`,
      [id],
    );
    if (!proyecto) {
      throw new NotFoundException('Proyecto no encontrado');
    }
    this.assertAlcance(alcance, proyecto.municipio_id, proyecto.sala_id, proyecto.comuna_nombre);

    const desembolsos = await this.dataSource.query(
      `SELECT id, tramo, fecha, monto, moneda, banco, referencia,
              (nro_cuenta_enc IS NOT NULL) AS cuenta_registrada
         FROM sigmpp.proyecto_desembolso
        WHERE proyecto_id = $1
        ORDER BY tramo`,
      [id],
    );
    const seguimiento = await this.dataSource.query(
      `SELECT id, fecha_corte, estatus_anterior, estatus_nuevo, avance_pct,
              rendicion, incidencia, observacion, usuario_id, creado_en
         FROM sigmpp.proyecto_seguimiento
        WHERE proyecto_id = $1
        ORDER BY fecha_corte DESC, id DESC`,
      [id],
    );
    return {
      ...proyecto,
      monto_desembolsado: Number(proyecto.monto_desembolsado),
      desembolsos,
      seguimiento,
    };
  }

  async crear(user: AuthUser, dto: CreateProyectoDto) {
    const alcance = await this.scope.resolve(user);
    this.assertAlcance(alcance, dto.municipio_id, dto.sala_id ?? null);

    const parroquiaId = dto.parroquia_id ?? null;
    if (parroquiaId !== null) {
      const [parroquia] = await this.dataSource.query(
        `SELECT 1 FROM sigmpp.parroquia WHERE id = $1 AND municipio_id = $2`,
        [parroquiaId, dto.municipio_id],
      );
      if (!parroquia) {
        throw new BadRequestException('La parroquia no pertenece al municipio indicado');
      }
    }

    let comunaId = dto.comuna_id ?? null;
    if (dto.comuna?.trim()) {
      const comunas = await this.dataSource.query(
        `SELECT id
           FROM sigmpp.comuna c
           JOIN sigmpp.parroquia pr ON pr.id = c.parroquia_id
          WHERE pr.municipio_id = $1
            AND ($2::integer IS NULL OR c.parroquia_id = $2)
            AND (c.id::text = $3 OR lower(c.nombre) = lower($3))
          LIMIT 2`,
        [dto.municipio_id, parroquiaId, dto.comuna.trim()],
      );
      if (comunas.length === 0) {
        throw new BadRequestException('La comuna no pertenece al municipio seleccionado');
      }
      if (comunas.length > 1) {
        throw new BadRequestException('El nombre de la comuna es ambiguo; seleccione una parroquia o use su ID');
      }
      comunaId = comunas[0].id;
    }

    const incidencia = dto.incidencia?.trim() || null;
    if (
      dto.votaron !== undefined &&
      dto.votaron > (dto.votantes ?? 0)
    ) {
      throw new BadRequestException('La cantidad de personas que votaron no puede superar a los votantes');
    }
    const estatusIncidencia = incidencia
      ? /DOCUMENTACION COMPLETA/i.test(incidencia)
        ? 'CERRADA'
        : 'EN_PROCESO'
      : 'NINGUNA';

    const codigo = dto.codigo?.trim() || `PRY-${dto.anio}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const cuenta = dto.nro_cuenta
      ? this.crypto.encrypt(dto.nro_cuenta)
      : null;
    const cuentaHash = dto.nro_cuenta
      ? this.crypto.blindIndex(dto.nro_cuenta)
      : null;
    const datosFormato: Record<string, unknown> = Object.fromEntries(
      CAMPOS_FORMATO_ADICIONALES.flatMap((campo) => {
        const valor = dto[campo];
        return typeof valor === 'string' && valor.trim()
          ? [[campo, valor.trim()]]
          : [];
      }),
    );
    const valoresBaremo = valoresBaremoValidos(dto.baremo_valores);
    if (Object.keys(valoresBaremo).length > 0) {
      datosFormato.baremo_valores = valoresBaremo;
    }

    const id = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.usuario_id', $1, true)`, [user.sub]);

      const params: unknown[] = [
        codigo,
        dto.nombre,
        dto.anio,
        dto.municipio_id,
        parroquiaId,
        comunaId,
        dto.consejo_comunal_id ?? null,
        dto.sala_id ?? null,
        dto.sector_inversion,
        dto.categoria,
        dto.subcategoria ?? null,
        dto.unidad_responsabilidad ?? null,
        dto.carga_excepcional ?? false,
        dto.responsable_id ?? null,
        dto.sistematizador_id ?? null,
        user.sub,
        dto.consulta?.trim() || null,
        dto.organizacion?.trim() || null,
        dto.culminado ?? null,
        dto.digitalizado ?? null,
        JSON.stringify(datosFormato),
      ];

      let geom = 'NULL';
      let geomFuente = 'ESTIMADO';
      if (dto.latitud !== undefined && dto.longitud !== undefined) {
        params.push(dto.longitud, dto.latitud);
        geom = `ST_SetSRID(ST_MakePoint($${params.length - 1}, $${params.length}), 4326)`;
        geomFuente = 'CAMPO';
      }

      const [row] = await manager.query(
        `INSERT INTO sigmpp.proyecto (
           codigo, nombre, anio, municipio_id, parroquia_id, comuna_id, consejo_comunal_id,
           sala_id, sector_inversion, categoria, subcategoria, unidad_responsabilidad,
           carga_excepcional, estatus, responsable_id, sistematizador_id, geom, geom_fuente,
           creado_por, consulta, organizacion, culminado, digitalizado, datos_formato
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'REGISTRADO',
           $14, $15, ${geom}, '${geomFuente}', $16, $17, $18, $19, $20, $21::jsonb
         ) RETURNING id`,
        params,
      );

      await manager.query(
        `INSERT INTO sigmpp.proyecto_financiero (
           proyecto_id, convenio, rendicion, incidencia, incidencia_detalle,
           tiempo_ejecucion_meses, transformacion
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          row.id,
          dto.convenio ?? null,
          dto.rendicion ?? 'PENDIENTE',
          estatusIncidencia,
          incidencia,
          dto.tiempo_ejecucion_meses ?? null,
          dto.transformacion?.trim() || null,
        ],
      );
      await manager.query(
        `INSERT INTO sigmpp.proyecto_fisico (
           proyecto_id, avance_pct, evaluacion_politica, ponderacion, ultimo_cambio
         ) VALUES ($1, 0, $2, $3, $4)`,
        [row.id, dto.evaluacion_politica?.trim() || null, dto.ponderacion ?? null, dto.ultimo_cambio ?? null],
      );
      await manager.query(
        `INSERT INTO sigmpp.proyecto_impacto (proyecto_id, habitantes, votantes, votaron)
         VALUES ($1, $2, $3, $4)`,
        [row.id, dto.habitantes ?? 0, dto.votantes ?? 0, dto.votaron ?? 0],
      );

      if (dto.monto_desembolsado !== undefined && dto.monto_desembolsado > 0) {
        await manager.query(
          `INSERT INTO sigmpp.proyecto_desembolso (
             proyecto_id, tramo, fecha, monto, banco, nro_cuenta_enc, nro_cuenta_hash, registrado_por
           ) VALUES ($1, 1, $2, $3, $4, $5, $6, $7)`,
          [
            row.id,
            dto.fecha_desembolso ?? new Date().toISOString().slice(0, 10),
            dto.monto_desembolsado,
            dto.banco ?? null,
            cuenta,
            cuentaHash,
            user.sub,
          ],
        );
      }
      return row.id as string;
    });

    return this.detalle(user, id);
  }

  async seguimiento(
    user: AuthUser,
    id: string,
    dto: SeguimientoDto,
    ifMatch?: string,
  ) {
    const alcance = await this.scope.resolve(user);
    const valoresBaremo = valoresBaremoValidos(dto.baremo_valores);

    const resultado = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.usuario_id', $1, true)`, [user.sub]);
      const [proyecto] = await manager.query(
        `SELECT id, municipio_id, sala_id, estatus, version
           FROM sigmpp.proyecto
          WHERE id = $1
          FOR UPDATE`,
        [id],
      );
      if (!proyecto) {
        throw new NotFoundException('Proyecto no encontrado');
      }
      this.assertAlcance(alcance, proyecto.municipio_id, proyecto.sala_id);

      const versionEsperada = ifMatch ? Number(ifMatch.replace(/^W\//, '').replace(/"/g, '')) : null;
      if (versionEsperada !== null && versionEsperada !== proyecto.version) {
        throw new ConflictException(
          `El proyecto fue modificado por otro usuario (versión ${proyecto.version})`,
        );
      }

      const actual = proyecto.estatus as EstatusProyecto;
      if (dto.estatus !== actual && !TRANSICIONES[actual].includes(dto.estatus)) {
        throw new UnprocessableEntityException(
          `Transición no permitida: ${actual} → ${dto.estatus}`,
        );
      }

      const [financiero] = await manager.query(
        `SELECT rendicion, incidencia, incidencia_detalle
           FROM sigmpp.proyecto_financiero
          WHERE proyecto_id = $1`,
        [id],
      );
      const incidencia = dto.incidencia ?? financiero?.incidencia ?? 'NINGUNA';
      const detalle =
        dto.incidencia_detalle ?? financiero?.incidencia_detalle ?? null;
      if (incidencia !== 'NINGUNA' && !detalle) {
        throw new BadRequestException('Debe indicar el detalle de la incidencia financiera');
      }

      const actualizarBaremo = Object.keys(valoresBaremo).length > 0;
      await manager.query(
        `UPDATE sigmpp.proyecto
            SET estatus = $1, version = version + 1
                ${actualizarBaremo
                  ? `, datos_formato = COALESCE(datos_formato, '{}'::jsonb)
                        || jsonb_build_object(
                             'baremo_valores',
                             COALESCE(datos_formato->'baremo_valores', '{}'::jsonb) || $3::jsonb
                           )`
                  : ''}
          WHERE id = $2`,
        actualizarBaremo ? [dto.estatus, id, JSON.stringify(valoresBaremo)] : [dto.estatus, id],
      );
      await manager.query(
        `INSERT INTO sigmpp.proyecto_fisico (proyecto_id, avance_pct, ultimo_cambio)
         VALUES ($1, $2, $3)
         ON CONFLICT (proyecto_id) DO UPDATE
            SET avance_pct = EXCLUDED.avance_pct,
                ultimo_cambio = EXCLUDED.ultimo_cambio`,
        [id, dto.avance_pct, dto.fecha_corte],
      );
      await manager.query(
        `INSERT INTO sigmpp.proyecto_financiero (proyecto_id, rendicion, incidencia, incidencia_detalle)
          VALUES ($1, COALESCE($2::sigmpp.estatus_rendicion, 'PENDIENTE'), $3::sigmpp.estatus_incidencia, $4)
          ON CONFLICT (proyecto_id) DO UPDATE
             SET rendicion = COALESCE($2::sigmpp.estatus_rendicion, sigmpp.proyecto_financiero.rendicion),
                 incidencia = $3::sigmpp.estatus_incidencia,
                 incidencia_detalle = $4`,
        [id, dto.rendicion ?? null, incidencia, incidencia === 'NINGUNA' ? null : detalle],
      );

      const [seguimiento] = await manager.query(
        `INSERT INTO sigmpp.proyecto_seguimiento (
           proyecto_id, fecha_corte, estatus_anterior, estatus_nuevo,
           avance_pct, rendicion, incidencia, observacion, usuario_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          id,
          dto.fecha_corte,
          actual,
          dto.estatus,
          dto.avance_pct,
          dto.rendicion ?? null,
          incidencia,
          dto.observacion ?? null,
          user.sub,
        ],
      );
      return seguimiento.id as number;
    });

    const detalle = await this.detalle(user, id);
    return { ...detalle, seguimiento_id: resultado };
  }

  async georreferenciar(
    user: AuthUser,
    id: string,
    dto: GeorreferenciaDto,
  ) {
    const alcance = await this.scope.resolve(user);
    const [proyecto] = await this.dataSource.query(
      `SELECT id, municipio_id, sala_id
         FROM sigmpp.proyecto
        WHERE id = $1`,
      [id],
    );
    if (!proyecto) {
      throw new NotFoundException('Proyecto no encontrado');
    }
    this.assertAlcance(alcance, proyecto.municipio_id, proyecto.sala_id);

    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.usuario_id', $1, true)`, [user.sub]);
      await manager.query(
        `UPDATE sigmpp.proyecto
            SET geom = ST_SetSRID(ST_MakePoint($2, $3), 4326),
                geom_fuente = $4::sigmpp.fuente_geo,
                version = version + 1
          WHERE id = $1`,
        [id, dto.longitud, dto.latitud, dto.geom_fuente ?? 'CAMPO'],
      );
    });

    return this.detalle(user, id);
  }

  async eliminar(user: AuthUser, id: string) {
    const alcance = await this.scope.resolve(user);
    const [proyecto] = await this.dataSource.query(
      `SELECT id, municipio_id, sala_id
         FROM sigmpp.proyecto
        WHERE id = $1`,
      [id],
    );
    if (!proyecto) {
      throw new NotFoundException('Proyecto no encontrado');
    }
    this.assertAlcance(alcance, proyecto.municipio_id, proyecto.sala_id);

    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.usuario_id', $1, true)`, [user.sub]);
      await manager.query(`DELETE FROM sigmpp.proyecto WHERE id = $1`, [id]);
    });

    return { eliminado: true, id };
  }

  async auditoria(user: AuthUser, id: string) {
    const alcance = await this.scope.resolve(user);
    const [proyecto] = await this.dataSource.query(
      `SELECT municipio_id, sala_id FROM sigmpp.proyecto WHERE id = $1`,
      [id],
    );
    if (!proyecto) {
      throw new NotFoundException('Proyecto no encontrado');
    }
    this.assertAlcance(alcance, proyecto.municipio_id, proyecto.sala_id);
    return this.dataSource.query(
      `SELECT id, tabla, operacion, campos, datos_antes, datos_despues, usuario_id, creado_en
         FROM sigmpp.auditoria
        WHERE registro_id = $1
        ORDER BY creado_en DESC
        LIMIT 200`,
      [id],
    );
  }
}

@Controller('proyectos')
class ProyectosController {
  constructor(private readonly service: ProyectosService) {}

  @Get()
  listar(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.listar(user, query);
  }

  @Get(':id')
  detalle(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.detalle(user, id);
  }

  @Get(':id/auditoria')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN', ...ROLES_CONSULTOR, 'COORDINADOR_MUNICIPAL')
  auditoria(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.auditoria(user, id);
  }

  @Post()
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'proyectos', action: 'PROYECTO_REGISTRADO', detail: 'Registro de proyecto' })
  crear(@CurrentUser() user: AuthUser, @Body() dto: CreateProyectoDto) {
    return this.service.crear(user, dto);
  }

  @Patch(':id/seguimiento')
  @HttpCode(200)
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'proyectos', action: 'PROYECTO_SEGUIMIENTO_ACTUALIZADO', detail: 'Actualización de seguimiento de proyecto' })
  seguimiento(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SeguimientoDto,
    @Headers('if-match') ifMatch?: string,
  ) {
    return this.service.seguimiento(user, id, dto, ifMatch);
  }

  @Patch(':id/georreferencia')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'proyectos', action: 'PROYECTO_GEOREFERENCIADO', detail: 'Actualización de georreferencia de proyecto' })
  georreferenciar(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GeorreferenciaDto,
  ) {
    return this.service.georreferenciar(user, id, dto);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'proyectos', action: 'PROYECTO_ELIMINADO', detail: 'Eliminación de proyecto' })
  eliminar(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.eliminar(user, id);
  }
}

@Module({
  controllers: [ProyectosController],
  providers: [ProyectosService],
})
export class ProyectosModule {}
