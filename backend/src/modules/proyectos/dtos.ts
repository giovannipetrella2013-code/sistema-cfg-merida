import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  ESTATUS_INCIDENCIA,
  ESTATUS_PROYECTO,
  ESTATUS_RENDICION,
} from '../../entities/proyecto.entity';
import { BaremoValoresDto } from '../baremo/baremo.module';

export { BaremoValoresDto } from '../baremo/baremo.module';

export class CreateProyectoDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  codigo?: string;

  @IsString()
  @MinLength(4)
  @MaxLength(240)
  nombre: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  consulta?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  comuna?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  organizacion?: string;

  @IsOptional()
  @IsIn(ESTATUS_RENDICION)
  rendicion?: (typeof ESTATUS_RENDICION)[number];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  incidencia?: string;

  @IsOptional()
  @IsString()
  observaciones?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  acta_constitutiva_cc?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  certificado_registro_cc?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  codigo_situr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  rif_obpp?: string;

  @IsOptional()
  @IsString()
  cedulas_voceros?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  certificacion_bancaria?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  acta_asamblea_ciudadanos?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  addendum?: string;

  @IsOptional()
  @IsString()
  estatus_formato?: string;

  @IsOptional()
  @IsString()
  enviado_dt?: string;

  @IsOptional()
  @IsString()
  comuna_adicional?: string;

  @IsOptional()
  @IsString()
  estatus_proyecto_fisico?: string;

  @IsOptional()
  @IsString()
  evaluacion_politica?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  ponderacion?: number;

  @IsOptional()
  @IsDateString()
  ultimo_cambio?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tiempo_ejecucion_meses?: number;

  @IsOptional()
  @IsString()
  transformacion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  ubicacion?: string;

  @IsOptional()
  @IsString()
  consejos_comunales?: string;

  @IsOptional()
  @IsString()
  vencidos?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  habitantes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  votantes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  votaron?: number;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  responsable_sala?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  telefono_sala?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  sistematizador_nombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  telefono_sistematizador?: string;

  @IsOptional()
  @IsString()
  banco_transferido?: string;

  @IsOptional()
  @IsBoolean()
  culminado?: boolean;

  @IsOptional()
  @IsBoolean()
  digitalizado?: boolean;

  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  anio: number;

  @Type(() => Number)
  @IsInt()
  municipio_id: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  parroquia_id?: number;

  @IsOptional()
  @IsUUID()
  comuna_id?: string;

  @IsOptional()
  @IsUUID()
  consejo_comunal_id?: string;

  @IsOptional()
  @IsUUID()
  sala_id?: string;

  @IsString()
  sector_inversion: string;

  @IsString()
  categoria: string;

  @IsOptional()
  @IsString()
  subcategoria?: string;

  @IsOptional()
  @IsString()
  unidad_responsabilidad?: string;

  @IsOptional()
  @IsUUID()
  responsable_id?: string;

  @IsOptional()
  @IsUUID()
  sistematizador_id?: string;

  @IsOptional()
  @IsBoolean()
  carga_excepcional?: boolean;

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
  @IsString()
  convenio?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monto_desembolsado?: number;

  @IsOptional()
  @IsDateString()
  fecha_desembolso?: string;

  @IsOptional()
  @IsString()
  banco?: string;

  @IsOptional()
  @IsString()
  nro_cuenta?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => BaremoValoresDto)
  baremo_valores?: BaremoValoresDto;
}

export class SeguimientoDto {
  @IsDateString()
  fecha_corte: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  avance_pct: number;

  @IsIn(ESTATUS_PROYECTO)
  estatus: (typeof ESTATUS_PROYECTO)[number];

  @IsOptional()
  @IsIn(ESTATUS_RENDICION)
  rendicion?: (typeof ESTATUS_RENDICION)[number];

  @IsOptional()
  @IsIn(ESTATUS_INCIDENCIA)
  incidencia?: (typeof ESTATUS_INCIDENCIA)[number];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  incidencia_detalle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  observacion?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => BaremoValoresDto)
  baremo_valores?: BaremoValoresDto;
}

export class GeorreferenciaDto {
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitud: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitud: number;

  @IsOptional()
  @IsIn(['OFICIAL', 'GEOCODIFICADO', 'CAMPO', 'ESTIMADO'])
  geom_fuente?: 'OFICIAL' | 'GEOCODIFICADO' | 'CAMPO' | 'ESTIMADO';
}
