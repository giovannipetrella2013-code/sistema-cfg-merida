import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, Roles } from '../../common/auth-user';

const TIPOS_INCIDENCIA = [
  'FALTA_DOCUMENTO',
  'FALTA_FIRMA',
  'RETRASO_ENTREGA',
  'RENDICION',
  'CONVENIO',
  'OTRO',
] as const;

const PRIORIDADES = ['BAJA', 'MEDIA', 'ALTA', 'CRITICA'] as const;
const ESTATUS_INCIDENCIA_REPORTE = ['ABIERTA', 'EN_PROCESO', 'CERRADA'] as const;

class ActualizarAlertasConfigDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  dias_aviso_entrega?: number;

  @IsOptional()
  @IsBoolean()
  alertar_documentos_faltantes?: boolean;

  @IsOptional()
  @IsBoolean()
  alertar_firmas_faltantes?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value !== undefined && value !== '' && value !== null)
  @IsEmail({}, { message: 'Correo del sistematizador inválido' })
  correo_sistematizador?: string;
}

class CrearIncidenciaDto {
  @IsOptional()
  @IsUUID()
  proyecto_id?: string;

  @IsIn(TIPOS_INCIDENCIA, { message: 'Tipo de incidencia inválido' })
  tipo: (typeof TIPOS_INCIDENCIA)[number];

  @IsString()
  @MinLength(5, { message: 'Describa la incidencia (mínimo 5 caracteres)' })
  @MaxLength(1500)
  descripcion: string;

  @IsOptional()
  @IsIn(PRIORIDADES, { message: 'Prioridad inválida' })
  prioridad?: (typeof PRIORIDADES)[number];
}

class ActualizarEstatusIncidenciaDto {
  @IsIn(ESTATUS_INCIDENCIA_REPORTE, { message: 'Estatus inválido' })
  estatus: (typeof ESTATUS_INCIDENCIA_REPORTE)[number];
}

class CrearMensajeDto {
  @IsOptional()
  @IsUUID()
  proyecto_id?: string;

  @IsString()
  @MinLength(3, { message: 'Indique un asunto' })
  @MaxLength(160)
  asunto: string;

  @IsString()
  @MinLength(5, { message: 'Escriba el mensaje (mínimo 5 caracteres)' })
  @MaxLength(2000)
  mensaje: string;
}

@Injectable()
class AdminService {
  constructor(private readonly dataSource: DataSource) {}

  async obtenerAlertasConfig() {
    const [config] = await this.dataSource.query(
      `SELECT dias_aviso_entrega, alertar_documentos_faltantes,
              alertar_firmas_faltantes, correo_sistematizador, actualizado_en
         FROM sigmpp.configuracion_alerta
        WHERE id = 1`,
    );
    return config;
  }

  async actualizarAlertasConfig(dto: ActualizarAlertasConfigDto) {
    const [config] = await this.dataSource.query(
      `UPDATE sigmpp.configuracion_alerta
          SET dias_aviso_entrega = COALESCE($1, dias_aviso_entrega),
              alertar_documentos_faltantes = COALESCE($2, alertar_documentos_faltantes),
              alertar_firmas_faltantes = COALESCE($3, alertar_firmas_faltantes),
              correo_sistematizador = COALESCE($4, correo_sistematizador),
              actualizado_en = now()
        WHERE id = 1
        RETURNING dias_aviso_entrega, alertar_documentos_faltantes,
                  alertar_firmas_faltantes, correo_sistematizador, actualizado_en`,
      [
        dto.dias_aviso_entrega ?? null,
        dto.alertar_documentos_faltantes ?? null,
        dto.alertar_firmas_faltantes ?? null,
        dto.correo_sistematizador ?? null,
      ],
    );
    return config;
  }

  async listarIncidencias() {
    return this.dataSource.query(
      `SELECT i.id, i.proyecto_id, p.codigo AS proyecto_codigo, p.nombre AS proyecto,
              i.tipo, i.descripcion, i.prioridad, i.estatus, i.creado_en,
              u.email AS creado_por
         FROM sigmpp.reporte_incidencia i
         LEFT JOIN sigmpp.proyecto p ON p.id = i.proyecto_id
         LEFT JOIN sigmpp.usuario u ON u.id = i.creado_por
        ORDER BY i.creado_en DESC
        LIMIT 200`,
    );
  }

  async crearIncidencia(user: AuthUser, dto: CrearIncidenciaDto) {
    const [incidencia] = await this.dataSource.query(
      `INSERT INTO sigmpp.reporte_incidencia
         (proyecto_id, tipo, descripcion, prioridad, creado_por)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, proyecto_id, tipo, descripcion, prioridad, estatus, creado_en`,
      [
        dto.proyecto_id ?? null,
        dto.tipo,
        dto.descripcion,
        dto.prioridad ?? 'MEDIA',
        user.sub,
      ],
    );
    return incidencia;
  }

  async actualizarEstatusIncidencia(id: number, dto: ActualizarEstatusIncidenciaDto) {
    const [incidencia] = await this.dataSource.query(
      `UPDATE sigmpp.reporte_incidencia
          SET estatus = $2
        WHERE id = $1
        RETURNING id, estatus`,
      [id, dto.estatus],
    );
    return incidencia ?? { id, estatus: dto.estatus };
  }

  async listarMensajes() {
    return this.dataSource.query(
      `SELECT m.id, m.proyecto_id, p.codigo AS proyecto_codigo, p.nombre AS proyecto,
              m.asunto, m.mensaje, m.creado_en, u.email AS enviado_por
         FROM sigmpp.mensaje_sistematizador m
         LEFT JOIN sigmpp.proyecto p ON p.id = m.proyecto_id
         LEFT JOIN sigmpp.usuario u ON u.id = m.enviado_por
        ORDER BY m.creado_en DESC
        LIMIT 200`,
    );
  }

  async crearMensaje(user: AuthUser, dto: CrearMensajeDto) {
    const [mensaje] = await this.dataSource.query(
      `INSERT INTO sigmpp.mensaje_sistematizador
         (proyecto_id, asunto, mensaje, enviado_por)
       VALUES ($1, $2, $3, $4)
       RETURNING id, proyecto_id, asunto, mensaje, creado_en`,
      [dto.proyecto_id ?? null, dto.asunto, dto.mensaje, user.sub],
    );
    return mensaje;
  }
}

@Controller('admin')
@Roles('ADMIN_CFG', 'SUPER_ADMIN')
class AdminController {
  constructor(private readonly service: AdminService) {}

  @Get('alertas-config')
  obtenerAlertasConfig() {
    return this.service.obtenerAlertasConfig();
  }

  @Patch('alertas-config')
  actualizarAlertasConfig(@Body() dto: ActualizarAlertasConfigDto) {
    return this.service.actualizarAlertasConfig(dto);
  }

  @Get('incidencias')
  listarIncidencias() {
    return this.service.listarIncidencias();
  }

  @Post('incidencias')
  crearIncidencia(@CurrentUser() user: AuthUser, @Body() dto: CrearIncidenciaDto) {
    return this.service.crearIncidencia(user, dto);
  }

  @Patch('incidencias/:id/estatus')
  actualizarEstatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarEstatusIncidenciaDto,
  ) {
    return this.service.actualizarEstatusIncidencia(id, dto);
  }

  @Get('mensajes')
  listarMensajes() {
    return this.service.listarMensajes();
  }

  @Post('mensajes')
  crearMensaje(@CurrentUser() user: AuthUser, @Body() dto: CrearMensajeDto) {
    return this.service.crearMensaje(user, dto);
  }
}

@Module({
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
