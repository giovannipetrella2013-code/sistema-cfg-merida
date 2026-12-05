import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../../common/auth-user';
import { AuditActivity } from '../../common/activity-audit';
import { GoogleSheetService } from './google-sheet.service';

export class UpdateExpedienteDto {
  @IsString()
  codigo!: string;

  @IsOptional()
  @IsString()
  municipio?: string;

  @IsOptional()
  @IsString()
  consulta?: string;

  @IsOptional()
  @IsString()
  nombre_proyecto?: string;

  @IsOptional()
  @IsString()
  monto?: string;

  @IsOptional()
  @IsString()
  rif_obpp?: string;

  @IsOptional()
  @IsString()
  comuna?: string;

  @IsOptional()
  @IsString()
  organizacion?: string;

  @IsOptional()
  @IsString()
  convenio?: string;

  @IsOptional()
  @IsString()
  rendicion?: string;

  @IsOptional()
  @IsString()
  estatus?: string;

  @IsOptional()
  @IsString()
  incidencia?: string;

  @IsOptional()
  @IsString()
  observaciones?: string;

  @IsOptional()
  @IsString()
  culminado?: string;

  @IsOptional()
  @IsString()
  digitalizado?: string;

  @IsOptional()
  @IsString()
  analista_actualizacion?: string;

  @IsOptional()
  @IsString()
  fecha_ultima_actualizacion?: string;

  @IsOptional()
  @IsString()
  datos_actualizados?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(80)
  @ValidateNested({ each: true })
  @Type(() => CampoExpedienteDto)
  campos?: CampoExpedienteDto[];
}

class CampoExpedienteDto {
  @IsString()
  @MaxLength(300)
  campo!: string;

  @IsString()
  @MaxLength(2000)
  valor!: string;
}

export class SetWebhookDto {
  @IsString()
  url!: string;
}

export class ActualizarGoogleSheetDto {}

@Controller('google-sheet')
export class GoogleSheetController {
  constructor(private readonly service: GoogleSheetService) {}

  @Get('campos')
  campos() {
    return this.service.obtenerEncabezados();
  }

  @Get('variables')
  variables() {
    return this.service.obtenerCatalogoVariables();
  }

  @Get('expedientes')
  expedientes(@CurrentUser() user: AuthUser, @Query() query: Record<string, unknown>) {
    return this.service.consultarExpedientes({
      q: typeof query.q === 'string' ? query.q : undefined,
      municipio: typeof query.municipio === 'string' ? query.municipio : undefined,
      comuna: typeof query.comuna === 'string' ? query.comuna : undefined,
      circuito: typeof query.circuito === 'string' ? query.circuito : undefined,
      severidad: typeof query.severidad === 'string' ? query.severidad : undefined,
      rendicion: typeof query.rendicion === 'string' ? query.rendicion : undefined,
      convenio: typeof query.convenio === 'string' ? query.convenio : undefined,
      incidencia: typeof query.incidencia === 'string' ? query.incidencia : undefined,
      parroquiaId: Number(query.parroquia_id) || undefined,
      anio: typeof query.anio === 'string' ? query.anio : undefined,
      limit: query.limit ? Number(query.limit) : undefined,
      offset: query.offset ? Number(query.offset) : undefined,
    }, user);
  }

  @Get('alertas')
  alertas(@CurrentUser() user: AuthUser, @Query('municipio') municipio?: string) {
    return this.service.obtenerAlertas(municipio, user);
  }

  @Get('dashboard-resumen')
  dashboardResumen(
    @CurrentUser() user: AuthUser,
    @Query('municipio') municipio?: string,
    @Query('parroquia_id') parroquiaId?: string,
    @Query('anio') anio?: string,
    @Query('convenio') convenio?: string,
    @Query('incidencia') incidencia?: string,
  ) {
    const id = Number(parroquiaId);
    return this.service.resumenDashboard(
      municipio,
      Number.isInteger(id) && id > 0 ? id : undefined,
      anio,
      convenio === 'SI' || convenio === 'NO' ? convenio : undefined,
      incidencia === 'SI' || incidencia === 'NO' ? incidencia : undefined,
      user,
    );
  }

  @Get('consultas-populares')
  consultasPopulares(
    @CurrentUser() user: AuthUser,
    @Query('municipio') municipio?: string,
    @Query('anio') anio?: string,
  ) {
    return this.service.obtenerConsultasPopulares(municipio, anio, user);
  }

  @Patch('actualizar')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  @AuditActivity({ module: 'google-sheet', action: 'EXPEDIENTE_ACTUALIZADO', detail: 'Actualización de datos del expediente' })
  actualizar(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateExpedienteDto,
  ) {
    if (!dto.codigo || !dto.codigo.trim()) {
      throw new BadRequestException('El código del proyecto es requerido');
    }
    return this.service.actualizarExpediente(dto, user);
  }

  @Post('actualizar')
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  @Roles(
    'SUPER_ADMIN',
    'ADMIN_CFG',
    'CONSULTOR_ESTADAL',
    'CONSULTOR_MUNICIPAL',
    'CONSULTOR_COMUNAL',
    'COORDINADOR_MUNICIPAL',
    'RESPONSABLE_SALA',
    'SISTEMATIZADOR',
  )
  @AuditActivity({ module: 'google-sheet', action: 'DATOS_GOOGLE_SHEET_ACTUALIZADOS', detail: 'Actualización de datos desde Google Sheet' })
  async actualizarDatos(
    @CurrentUser() user: AuthUser,
    @Body() dto: ActualizarGoogleSheetDto,
  ) {
    void dto;
    return this.service.actualizarDatosGoogleSheet(user);
  }

  @Get('config')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  async getConfig() {
    const webhookUrl = await this.service.getWebhookUrl();
    const enmascarada = webhookUrl
      ? webhookUrl.replace(/\/([^/]+)\/exec.*$/, '/***/exec')
      : '';
    return {
      webhook_url: enmascarada,
      conectado: Boolean(webhookUrl && webhookUrl.startsWith('https://')),
      sheet_url: this.service.getSheetUrl(),
    };
  }

  @Post('config')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'google-sheet', action: 'WEBHOOK_CONFIGURADO', detail: 'Configuración del webhook de Google Sheet' })
  async setConfig(@Body() dto: SetWebhookDto) {
    await this.service.setWebhookUrl(dto.url || '');
    return { status: 'ok', webhook_url: dto.url };
  }

  @Post('sincronizar')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'google-sheet', action: 'GOOGLE_SHEET_SINCRONIZADO', detail: 'Sincronización de Google Sheet' })
  async sincronizar(@CurrentUser() user: AuthUser, @Req() req: { requestId?: string }) {
    const resultado = await this.service.registrarSincronizacionSheet(user, req?.requestId);
    return {
      status: 'ok',
      total: resultado.total,
      lote_id: resultado.lote_id,
      overrides_enviados: resultado.overrides_enviados,
      webhook_estado: resultado.webhook_estado,
      mensaje: 'Sincronización completada desde Google Sheet',
    };
  }

  @Post('importar')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'google-sheet', action: 'ARCHIVO_IMPORTADO', detail: 'Importación de archivo de proyectos' })
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  async importar(
    @UploadedFile() archivo: { originalname: string; buffer: Buffer } | undefined,
    @CurrentUser() user: AuthUser,
    @Req() req: { requestId?: string },
  ) {
    if (!archivo || !archivo.buffer) {
      throw new BadRequestException('Seleccione un archivo .xls, .xlsx o .csv');
    }
    return this.service.importarArchivo(
      archivo.buffer,
      archivo.originalname,
      user,
      req?.requestId,
    );
  }

  @Post('exportar.xlsx')
  @HttpCode(HttpStatus.OK)
  @Roles('SUPER_ADMIN')
  async exportarXlsx(
    @CurrentUser() user: AuthUser,
    @Req() req: { requestId?: string },
    @Res() response: Response,
  ) {
    const { libro, filas, total, truncado } = await this.service.generarExportacionGoogleSheet();
    await this.service.registrarExportacionGoogleSheet(
      user,
      { filas, total, truncado },
      req?.requestId,
    );
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="google-sheet-sincronizado-${new Date().toISOString().slice(0, 10)}.xlsx"`,
    );
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    await libro.xlsx.write(response);
    response.end();
  }

  @Get('importacion/resumen')
  @Roles('SUPER_ADMIN')
  resumenImportacion() {
    return this.service.resumenImportacion();
  }

  @Get('importacion/historial')
  @Roles('SUPER_ADMIN')
  historialImportacion(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const valorLimit = Number(limit ?? 20);
    const valorOffset = Number(offset ?? 0);
    if (!Number.isInteger(valorLimit) || valorLimit < 1 || valorLimit > 100) {
      throw new BadRequestException('El límite debe estar entre 1 y 100');
    }
    if (!Number.isInteger(valorOffset) || valorOffset < 0) {
      throw new BadRequestException('El desplazamiento debe ser 0 o mayor');
    }
    return this.service.historialImportacion(valorLimit, valorOffset);
  }
}
