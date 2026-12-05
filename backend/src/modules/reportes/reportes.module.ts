import { Controller, Get, Injectable, Module, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import * as ExcelJS from 'exceljs';
import { DataSource } from 'typeorm';
import { addScope, addTerritorioDetalle, buildWhere, ScopeService } from '../../common/scope.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth-user';
import { ROLES_CONSULTOR } from '../../entities/usuario.entity';
import { GoogleSheetModule } from '../google-sheet/google-sheet.module';
import { GoogleSheetService } from '../google-sheet/google-sheet.service';

@Injectable()
class ReportesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly scope: ScopeService,
    private readonly googleSheet: GoogleSheetService,
  ) {}

  obtenerEncabezadosGoogleSheet() {
    return this.googleSheet.obtenerEncabezados();
  }

  async proyectosGoogleSheet(user: AuthUser, query: Record<string, unknown>) {
    const alcance = await this.scope.resolve(user);
    if (
      alcance.bloqueado ||
      (user.rol !== 'ADMIN_CFG' &&
        user.rol !== 'SUPER_ADMIN' &&
        !ROLES_CONSULTOR.includes(user.rol) &&
        alcance.municipioId === null)
    ) {
      return [];
    }

    const municipioSolicitado = Number(query.municipio_id);
    let municipioId = Number.isInteger(municipioSolicitado) && municipioSolicitado > 0
      ? municipioSolicitado
      : undefined;
    if (alcance.municipioId !== null) {
      if (municipioId && municipioId !== alcance.municipioId) return [];
      municipioId = alcance.municipioId;
    }

    let municipio: string | undefined;
    if (municipioId) {
      const [fila] = await this.dataSource.query(
        'SELECT nombre FROM sigmpp.municipio WHERE id = $1',
        [municipioId],
      );
      if (!fila) return [];
      municipio = fila.nombre;
    }

    const parroquiaSolicitada = Number(query.parroquia_id);
    const filtros = {
      municipio,
      parroquiaId: Number.isInteger(parroquiaSolicitada) && parroquiaSolicitada > 0
        ? parroquiaSolicitada
        : undefined,
      anio: typeof query.anio === 'string' ? query.anio : undefined,
      convenio: query.convenio === 'SI' || query.convenio === 'NO' ? query.convenio : undefined,
      incidencia: query.incidencia === 'SI' || query.incidencia === 'NO' ? query.incidencia : undefined,
      limit: 5000,
    };
    const primeraPagina = await this.googleSheet.consultarExpedientes({ ...filtros, offset: 0 }, user);
    const items = [...primeraPagina.items];
    for (let offset = primeraPagina.limit; offset < primeraPagina.total; offset += primeraPagina.limit) {
      const pagina = await this.googleSheet.consultarExpedientes({ ...filtros, offset }, user);
      items.push(...pagina.items);
    }
    return items;
  }

  async matrizEstatus(user: AuthUser, query: Record<string, unknown>) {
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
    addScope(where, params, alcance, { municipio: 'pr.municipio_id' });
    addTerritorioDetalle(where, params, alcance, { comuna: 'c.nombre' });

    return this.dataSource.query(
      `SELECT m.nombre AS municipio,
              pr.nombre AS parroquia,
              c.nombre AS comuna,
              cc.codigo_situr,
              cc.nombre,
              cc.rif,
              cc.estatus,
              cc.estatus_efectivo,
              cc.fecha_registro,
              cc.fecha_vencimiento,
              cc.fecha_vencimiento - current_date AS dias_restantes,
              CASE WHEN cc.geom IS NULL THEN 'NO' ELSE 'SI' END AS georreferenciado
         FROM sigmpp.v_consejo_estatus cc
         JOIN sigmpp.parroquia pr ON pr.id = cc.parroquia_id
         JOIN sigmpp.municipio m ON m.id = pr.municipio_id
         LEFT JOIN sigmpp.comuna c ON c.id = cc.comuna_id
         ${buildWhere(where)}
        ORDER BY m.nombre, pr.nombre, cc.fecha_vencimiento NULLS LAST`,
      params,
    );
  }
}

const COLUMNAS: Array<{ header: string; key: string; width: number }> = [
  { header: 'Municipio', key: 'municipio', width: 24 },
  { header: 'Parroquia', key: 'parroquia', width: 26 },
  { header: 'Comuna / Circuito', key: 'comuna', width: 34 },
  { header: 'Código SITUR', key: 'codigo_situr', width: 26 },
  { header: 'Consejo Comunal', key: 'nombre', width: 40 },
  { header: 'RIF', key: 'rif', width: 14 },
  { header: 'Estatus registrado', key: 'estatus', width: 18 },
  { header: 'Estatus efectivo', key: 'estatus_efectivo', width: 18 },
  { header: 'Fecha de registro', key: 'fecha_registro', width: 14 },
  { header: 'Fecha de vencimiento', key: 'fecha_vencimiento', width: 16 },
  { header: 'Días restantes', key: 'dias_restantes', width: 14 },
  { header: 'Georreferenciado', key: 'georreferenciado', width: 16 },
];

@Controller('reportes')
class ReportesController {
  constructor(private readonly service: ReportesService) {}

  @Get('proyectos-google-sheet.xlsx')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN', ...ROLES_CONSULTOR)
  async proyectosGoogleSheet(
    @CurrentUser() user: AuthUser,
    @Query() query: Record<string, unknown>,
    @Res() response: Response,
  ) {
    const filas = await this.service.proyectosGoogleSheet(user, query);
    const encabezados = await this.service.obtenerEncabezadosGoogleSheet();
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'SIGMPP-Mérida';
    const hoja = workbook.addWorksheet('Expedientes CFG');
    const columnas = [
      { header: 'Severidad', key: 'severidad', width: 22 },
      { header: 'Clasificación', key: 'severidad_label', width: 30 },
      { header: 'Editado en SIGMPP', key: 'editado_local', width: 20 },
      { header: 'Actualizado en', key: 'actualizado_en', width: 24 },
      ...encabezados.map((header, indice) => ({
        header,
        key: `campo_${indice}`,
        width: Math.min(Math.max(header.length + 3, 14), 36),
      })),
    ];
    hoja.columns = columnas;
    hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hoja.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0B3B6F' },
    };
    hoja.getRow(1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
    hoja.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: filas.length + 1, column: columnas.length },
    };

    for (const fila of filas) {
      const row: Record<string, string> = {
        severidad: fila.severidad,
        severidad_label: fila.severidad_label,
        editado_local: fila.editado_local ? 'SI' : 'NO',
        actualizado_en: fila.actualizado_en ?? '',
      };
      fila.campos.forEach((campo, indice) => {
        row[`campo_${indice}`] = campo.valor;
      });
      hoja.addRow(row);
    }

    const fecha = new Date().toISOString().slice(0, 10);
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="reporte-proyectos-cfg-${fecha}.xlsx"`,
    );
    await workbook.xlsx.write(response);
    response.end();
  }

  @Get('matriz-estatus.xlsx')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN', ...ROLES_CONSULTOR)
  async matriz(
    @CurrentUser() user: AuthUser,
    @Query() query: Record<string, unknown>,
    @Res() response: Response,
  ) {
    const filas = await this.service.matrizEstatus(user, query);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'SIGMPP-Mérida';
    const hoja = workbook.addWorksheet('Matriz de estatus');
    hoja.columns = COLUMNAS;
    hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hoja.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0B3B6F' },
    };
    hoja.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
    hoja.autoFilter = { from: 'A1', to: `L${filas.length + 1}` };

    for (const fila of filas) {
      hoja.addRow({
        ...fila,
        dias_restantes:
          fila.dias_restantes === null || fila.dias_restantes === undefined
            ? ''
            : Number(fila.dias_restantes),
      });
    }

    for (let index = 2; index <= filas.length + 1; index += 1) {
      const estatus = String(filas[index - 2].estatus_efectivo ?? '');
      const celda = hoja.getCell(`H${index}`);
      celda.font = {
        bold: true,
        color: {
          argb:
            estatus === 'VENCIDO'
              ? 'FFC62828'
              : estatus === 'VIGENTE'
                ? 'FF2E7D32'
                : 'FFF9A825',
        },
      };
    }

    const fecha = new Date().toISOString().slice(0, 10);
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="matriz-estatus-cc-${fecha}.xlsx"`,
    );
    await workbook.xlsx.write(response);
    response.end();
  }
}

@Module({
  imports: [GoogleSheetModule],
  controllers: [ReportesController],
  providers: [ReportesService],
})
export class ReportesModule {}
