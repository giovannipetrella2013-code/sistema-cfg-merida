import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ROLES, Rol } from '../entities/usuario.entity';

export class LoginDto {
  @IsString()
  @MinLength(3, { message: 'Ingrese su cédula de identidad o correo institucional' })
  email: string;

  @IsString()
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password: string;
}

export type CondicionSesion =
  | 'CONSULTOR_ESTADAL'
  | 'CONSULTOR_MUNICIPAL'
  | 'CONSULTOR_COMUNAL';

export class CrearSesionDto {
  @IsString()
  @MinLength(2, { message: 'Ingrese sus nombres' })
  nombres: string;

  @IsString()
  @MinLength(2, { message: 'Ingrese sus apellidos' })
  apellidos: string;

  @Matches(/^\d{6,10}$/, { message: 'La cédula de identidad debe tener entre 6 y 10 dígitos' })
  cedula: string;

  @Matches(/^[0-9+\-() ]{7,20}$/, { message: 'Número telefónico inválido' })
  telefono: string;

  @IsEmail({}, { message: 'Correo de recuperación inválido' })
  @MaxLength(254, { message: 'El correo es demasiado largo' })
  correo_recuperacion: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'Seleccione un municipio' })
  municipio_id?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'El circuito comunal es demasiado largo' })
  circuito_comunal?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'La comuna es demasiado larga' })
  comuna?: string;

  @IsIn(['CONSULTOR_ESTADAL', 'CONSULTOR_MUNICIPAL', 'CONSULTOR_COMUNAL'], {
    message: 'Condición de sesión inválida',
  })
  condicion: CondicionSesion;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/, {
    message: 'La contraseña debe incluir mayúscula, minúscula, número y símbolo',
  })
  password: string;
}

export class CreateUsuarioDto {
  @IsEmail({}, { message: 'Correo electrónico inválido' })
  email: string;

  @IsEmail({}, { message: 'Correo de recuperación inválido' })
  @MaxLength(254, { message: 'El correo de recuperación es demasiado largo' })
  correo_recuperacion: string;

  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Ingrese los nombres del usuario' })
  @MaxLength(80, { message: 'Los nombres son demasiado largos' })
  nombres?: string;

  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Ingrese los apellidos del usuario' })
  @MaxLength(80, { message: 'Los apellidos son demasiado largos' })
  apellidos?: string;

  @IsOptional()
  @Matches(/^\d{6,10}$/, { message: 'La cédula debe tener entre 6 y 10 dígitos' })
  cedula?: string;

  @IsOptional()
  @Matches(/^[0-9+\-() ]{7,20}$/, { message: 'Número telefónico inválido' })
  telefono?: string;

  @IsString()
  @MinLength(10, { message: 'La contraseña debe tener al menos 10 caracteres' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/, {
    message: 'La contraseña debe incluir mayúscula, minúscula, número y símbolo',
  })
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'La confirmación de contraseña es demasiado larga' })
  confirmacion?: string;

  @IsIn(ROLES, { message: 'Rol de usuario inválido' })
  rol: Rol;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  municipio_id?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  circuito_comunal?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  comuna?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  sala_ids?: string[];
}

export class CambiarEstadoUsuarioDto {
  @IsBoolean()
  activo: boolean;
}

export class SolicitarPermisoAdminDto {
  @IsEmail({}, { message: 'Correo administrativo inválido' })
  email: string;

  @IsString()
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  password: string;
}

export class VerificarPermisoAdminDto {
  @IsEmail({}, { message: 'Correo administrativo inválido' })
  email: string;

  @Matches(/^\d{6}$/, { message: 'El código de verificación debe tener 6 dígitos' })
  codigo: string;
}

export class SolicitarRecuperacionDto {
  @IsString()
  @MinLength(3, { message: 'Ingrese su cédula o correo' })
  @MaxLength(254, { message: 'El identificador es demasiado largo' })
  @Matches(/^(?:\d{6,10}|[^\s@]+@(?:[^\s@.]+\.)+[^\s@.]{2,})$/, {
    message: 'Ingrese una cédula o correo válido',
  })
  identificador: string;
}

export class SolicitarRecuperacionLegadaDto {
  @Matches(/^\d{6,10}$/, { message: 'La cédula debe tener entre 6 y 10 dígitos' })
  cedula: string;

  @Matches(/^[0-9+\-() ]{7,20}$/, { message: 'Número telefónico inválido' })
  telefono: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(200, { message: 'La contraseña es demasiado larga' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/, {
    message: 'La contraseña debe incluir mayúscula, minúscula, número y símbolo',
  })
  password: string;

  @IsString()
  @MaxLength(200, { message: 'La confirmación es demasiado larga' })
  confirmacion: string;
}

export class CompletarRecuperacionDto {
  @Matches(/^[0-9a-f]{64}$/, { message: 'El enlace de recuperación no es válido' })
  token: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(200, { message: 'La contraseña es demasiado larga' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/, {
    message: 'La contraseña debe incluir mayúscula, minúscula, número y símbolo',
  })
  password: string;

  @IsString()
  @MaxLength(200, { message: 'La confirmación es demasiado larga' })
  confirmacion: string;

  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'El código de autenticación debe tener 6 dígitos' })
  codigo_totp?: string;

  @IsOptional()
  @Matches(/^[A-Fa-f0-9-]{24,48}$/, { message: 'El código de respaldo no es válido' })
  codigo_respaldo?: string;
}

export class AprobarRecuperacionDto {
  @Matches(/^[0-9a-f]{64}$/, { message: 'El enlace de recuperación no es válido' })
  token: string;
}

export class ActualizarCorreoRecuperacionDto {
  @IsEmail({}, { message: 'Correo electrónico inválido' })
  @MaxLength(254, { message: 'El correo es demasiado largo' })
  correo: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(200, { message: 'La contraseña es demasiado larga' })
  password: string;
}

export class VerificarCorreoRecuperacionDto {
  @Matches(/^[0-9a-f]{64}$/, { message: 'El enlace de verificación no es válido' })
  token: string;
}

export class IniciarTotpDto {
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(200, { message: 'La contraseña es demasiado larga' })
  password: string;
}

export class ConfirmarTotpDto {
  @Matches(/^\d{6}$/, { message: 'El código TOTP debe tener 6 dígitos' })
  codigo: string;
}

export class FiltrosTrazaDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limite?: number;

  @IsOptional()
  @IsString()
  accion?: string;

  @IsOptional()
  @IsString()
  buscar?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Identificador de usuario inválido' })
  usuario_id?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Identificador de sesión inválido' })
  session_id?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Fecha inicial inválida' })
  desde?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Fecha final inválida' })
  hasta?: string;
}

export class FiltrosSolicitudesSesionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limite?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  offset?: number;
}

export class RechazarSolicitudSesionDto {
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  motivo: string;
}
