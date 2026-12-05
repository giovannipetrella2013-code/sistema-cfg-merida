import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import * as nodemailer from 'nodemailer';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AlcanceTerritorial, AuthUser, JwtPayload } from '../common/auth-user';
import { CryptoService } from '../common/crypto.service';
import { duracionVentana, Ventana } from '../common/rate-limit.service';
import { Rol, ROLES_CONSULTOR, Usuario } from '../entities/usuario.entity';
import {
  CompletarRecuperacionDto,
  ActualizarCorreoRecuperacionDto,
  CambiarEstadoUsuarioDto,
  ConfirmarTotpDto,
  CondicionSesion,
  CrearSesionDto,
  CreateUsuarioDto,
  FiltrosSolicitudesSesionDto,
  FiltrosTrazaDto,
  IniciarTotpDto,
  SolicitarRecuperacionDto,
  SolicitarRecuperacionLegadaDto,
  VerificarCorreoRecuperacionDto,
} from './dtos';
import {
  crearCodigosRespaldo,
  crearSecretoTotp,
  normalizarCodigoRespaldo,
  pasoTotpCoincidente,
  uriTotp,
} from './totp';

interface UsuarioAutenticable {
  id: string;
  email: string;
  password_hash: string;
  rol: Rol;
  municipio_id: number | null;
  municipio_nombre?: string | null;
  circuito_comunal?: string | null;
  comuna?: string | null;
  activo: boolean;
  nombres?: string | null;
  apellidos?: string | null;
}

interface SesionUsuario {
  id: string;
  email: string;
  rol: Rol;
  municipio_id: number | null;
  municipio_nombre?: string | null;
  circuito_comunal?: string | null;
  comuna?: string | null;
  nombres?: string | null;
  apellidos?: string | null;
}

interface ContextoTraza {
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
  sessionId?: string | null;
  actorRole?: string | null;
}

function contextoConActor(
  contexto: ContextoTraza | undefined,
  actorRole: Rol,
): ContextoTraza {
  return {
    ip: contexto?.ip ?? null,
    userAgent: contexto?.userAgent ?? null,
    requestId: contexto?.requestId ?? null,
    sessionId: contexto?.sessionId ?? null,
    actorRole,
  };
}

interface DatosTerritorialesSesion {
  municipio: string;
  circuitoComunal: string;
  comuna: string;
}

type ResultadoTraza = 'OK' | 'FALLIDO' | 'PENDIENTE';

interface DatosTraza {
  usuarioId?: string | null;
  actorId?: string | null;
  email?: string | null;
  nombre?: string | null;
  accion: string;
  modulo?: string | null;
  recursoId?: string | null;
  resultado?: ResultadoTraza;
  detalle?: string | null;
  contexto?: ContextoTraza;
}

export interface ResultadoAprobacionAdmin {
  ok: boolean;
  titulo: string;
  mensaje: string;
  email?: string;
  usuarioId?: string;
  rol?: Rol;
}

const ADMIN_SECURITY_EMAIL_DEFAULT = 'cfg.acceso2026@gmail.com';
const CODIGO_VIGENCIA_SEGUNDOS = 600;
const API_PUBLIC_URL_DEFAULT = 'http://localhost:3000';
const MAX_INTENTOS_CODIGO = 5;
const RECUPERACION_VIGENCIA_SEGUNDOS = 30 * 60;
const VERIFICACION_CORREO_VIGENCIA_SEGUNDOS = 30 * 60;
const TOTP_PENDIENTE_VIGENCIA_SEGUNDOS = 10 * 60;
const ROLES_CON_TOTP = new Set<Rol>(['ADMIN_CFG', 'SUPER_ADMIN']);
const ROLES_CON_TOTP_REQUERIDO = new Set<Rol>(['SUPER_ADMIN']);
const ROLES_CON_DESAFIO_SUPER_ADMIN = new Set<Rol>(['SUPER_ADMIN']);

const ETIQUETAS_CONDICION: Record<CondicionSesion, string> = {
  CONSULTOR_ESTADAL: 'Consultor Estadal',
  CONSULTOR_MUNICIPAL: 'Consultor Municipal',
  CONSULTOR_COMUNAL: 'Consultor Comunal',
};

const USUARIO_SEGURO = `
  id,
  email,
  rol,
  municipio_id,
  circuito_comunal,
  comuna,
  activo,
  ultimo_acceso,
  creado_en
`;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly maxIntentosLogin: number;
  private readonly bloqueoLoginSegundos: number;
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    private readonly jwtService: JwtService,
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly crypto: CryptoService,
  ) {
    this.maxIntentosLogin = Number(this.config.get('RATE_LIMIT_LOGIN_MAX') ?? 5) || 5;
    this.bloqueoLoginSegundos = Math.floor(
      duracionVentana(this.config.get<Ventana>('RATE_LIMIT_LOGIN_WINDOW') ?? '15 m') / 1000,
    );
  }

  private assertSuperAdmin(actor: AuthUser): void {
    if (actor?.rol !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Solo SUPER USUARIO puede gestionar cuentas y consultar la bitácora');
    }
  }

  private async registrarTraza(datos: DatosTraza): Promise<void> {
    try {
      await this.dataSource.query(
        `INSERT INTO sigmpp.usuario_traza
           (usuario_id, actor_id, email, nombre, accion, resultado, detalle, ip, user_agent,
              sesion_id, request_id, actor_rol, modulo, recurso_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::inet, $9, $10::uuid, $11::uuid, $12, $13, $14)`,
        [
          datos.usuarioId ?? null,
          datos.actorId ?? null,
          datos.email ?? null,
          datos.nombre ?? null,
          datos.accion,
          datos.resultado ?? 'OK',
          datos.detalle ?? null,
          datos.contexto?.ip ?? null,
          datos.contexto?.userAgent ?? null,
          datos.contexto?.sessionId ?? null,
          datos.contexto?.requestId ?? null,
          datos.contexto?.actorRole ?? null,
          datos.modulo ?? null,
          datos.recursoId ?? null,
        ],
      );
    } catch (error) {
      this.logger.error(
        `No se pudo registrar la traza de usuario: ${
          error instanceof Error ? error.name : 'Error'
        }`,
      );
    }
  }

  private async construirSesion(usuario: SesionUsuario, contexto?: ContextoTraza) {
    const alcance: AlcanceTerritorial = {
      municipio_id: usuario.municipio_id ?? null,
      municipio_nombre: usuario.municipio_nombre ?? null,
      circuito_comunal: usuario.circuito_comunal ?? null,
      comuna: usuario.comuna ?? null,
    };
    const sessionId = randomUUID();
    const payload: JwtPayload = {
      sub: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
      municipio_id: usuario.municipio_id,
      sid: sessionId,
      alcance,
    };
    const accessToken = this.jwtService.sign(payload);
    const claims = this.jwtService.decode(accessToken) as JwtPayload | null;
    if (!claims || typeof claims.exp !== 'number') {
      throw new Error('No se pudo determinar la expiración de la sesión');
    }

    await this.dataSource.query(
      `INSERT INTO sigmpp.usuario_sesion (id, usuario_id, expira_en)
       VALUES ($1, $2, to_timestamp($3))`,
      [sessionId, usuario.id, claims.exp],
    );
    const contextoSesion: ContextoTraza = {
      ip: contexto?.ip ?? null,
      userAgent: contexto?.userAgent ?? null,
      requestId: contexto?.requestId ?? null,
      sessionId,
      actorRole: usuario.rol,
    };
    await this.registrarTraza({
      usuarioId: usuario.id,
      actorId: usuario.id,
      accion: 'SESION_ABIERTA',
      resultado: 'OK',
      detalle: 'Inicio de sesión autenticado',
      contexto: contextoSesion,
    });
    const nombre = [usuario.nombres, usuario.apellidos]
      .filter((parte) => Boolean(parte && String(parte).trim()))
      .join(' ')
      .trim();

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: Math.max(0, claims.exp - Math.floor(Date.now() / 1000)),
      usuario: {
        id: usuario.id,
        email: usuario.email,
        rol: usuario.rol,
        municipio_id: usuario.municipio_id,
        nombre: nombre || null,
        alcance,
      },
    };
  }

  private async buscarUsuarioAutenticable(
    identificador: string,
  ): Promise<UsuarioAutenticable | null> {
    const valor = identificador.trim();
    if (!valor) {
      return null;
    }

    if (valor.includes('@')) {
      const [fila] = await this.dataSource.query(
        `SELECT u.id, u.email, u.password_hash, u.rol, u.municipio_id,
                u.circuito_comunal, u.comuna, u.activo,
                p.nombres, p.apellidos, m.nombre AS municipio_nombre
           FROM sigmpp.usuario u
           LEFT JOIN sigmpp.persona p ON p.id = u.persona_id
           LEFT JOIN sigmpp.municipio m ON m.id = u.municipio_id
          WHERE lower(u.email) = $1
          LIMIT 1`,
        [valor.toLowerCase()],
      );
      return fila ?? null;
    }

    const cedula = valor.replace(/\D/g, '');
    if (!cedula) {
      return null;
    }
    const [fila] = await this.dataSource.query(
      `SELECT u.id, u.email, u.password_hash, u.rol, u.municipio_id,
              u.circuito_comunal, u.comuna, u.activo,
              p.nombres, p.apellidos, m.nombre AS municipio_nombre
         FROM sigmpp.persona p
         JOIN sigmpp.usuario u ON u.persona_id = p.id
         LEFT JOIN sigmpp.municipio m ON m.id = u.municipio_id
        WHERE p.cedula_hash = $1
        LIMIT 1`,
      [this.crypto.blindIndex(cedula)],
    );
    return fila ?? null;
  }

  private cedulaEnmascarada(valor: Buffer | null): string | null {
    if (!valor) {
      return null;
    }
    try {
      return this.crypto.maskDocument(this.crypto.decrypt(valor));
    } catch {
      return null;
    }
  }

  private hashSecreto(codigo: string): string {
    return createHash('sha256').update(codigo).digest('hex');
  }

  private coincideHash(valor: Uint8Array, esperado: Uint8Array): boolean {
    const actual = Buffer.from(valor);
    const comparacion = Buffer.from(esperado);
    return actual.length === comparacion.length && timingSafeEqual(actual, comparacion);
  }

  private variantesTelefono(valor: string): string[] {
    const digitos = valor.replace(/\D/g, '');
    const variantes = new Set<string>([digitos]);
    if (digitos.length === 12 && digitos.startsWith('58')) {
      variantes.add(digitos.slice(2));
      variantes.add(`0${digitos.slice(2)}`);
    }
    if (digitos.length === 11 && digitos.startsWith('0')) {
      variantes.add(digitos.slice(1));
      variantes.add(`58${digitos.slice(1)}`);
    }
    return [...variantes].filter(Boolean);
  }

  private get destinoSeguridad(): string {
    return (
      this.config.get<string>('ADMIN_SECURITY_EMAIL')?.trim() ||
      ADMIN_SECURITY_EMAIL_DEFAULT
    );
  }

  private get urlPublicaApi(): string {
    return (
      this.config.get<string>('API_PUBLIC_URL')?.trim() || API_PUBLIC_URL_DEFAULT
    ).replace(/\/+$/, '');
  }

  private get smtpConfigurado(): boolean {
    return Boolean(
      this.config.get<string>('SMTP_HOST') &&
        this.config.get<string>('SMTP_USER') &&
        this.config.get<string>('SMTP_PASS'),
    );
  }

  private async enviarCodigoSeguridad(
    destino: string,
    codigo: string,
    solicitante: string,
  ): Promise<void> {
    if (!this.smtpConfigurado) {
      return;
    }
    const transporte = nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST'),
      port: Number(this.config.get<string>('SMTP_PORT') ?? 587),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      requireTLS: true,
      tls: { rejectUnauthorized: true },
      auth: {
        user: this.config.get<string>('SMTP_USER'),
        pass: this.config.get<string>('SMTP_PASS'),
      },
    });
    await transporte.sendMail({
      from:
        this.config.get<string>('SMTP_FROM') ??
        this.config.get<string>('SMTP_USER'),
      to: destino,
      subject: 'SIGMPP · Permiso de acceso a cuenta administradora',
      text: [
        'Se solicitó un permiso de acceso a la cuenta administradora del SIGMPP.',
        '',
        `Correo solicitante: ${solicitante}`,
        `Código de verificación: ${codigo}`,
        `Vigencia: ${CODIGO_VIGENCIA_SEGUNDOS / 60} minutos`,
        '',
        'Si usted no realizó esta solicitud, ignore este mensaje y revise la seguridad de la cuenta.',
      ].join('\n'),
    });
  }

  private async enviarEnlaceRecuperacion(
    destino: string,
    enlace: string,
    cedulaEnmascarada: string | null,
  ): Promise<void> {
    if (!this.smtpConfigurado) {
      throw new ServiceUnavailableException(
        'El envío de correo de seguridad no está configurado. Contacte al administrador del sistema.',
      );
    }
    const transporte = nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST'),
      port: Number(this.config.get<string>('SMTP_PORT') ?? 587),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      requireTLS: true,
      tls: { rejectUnauthorized: true },
      auth: {
        user: this.config.get<string>('SMTP_USER'),
        pass: this.config.get<string>('SMTP_PASS'),
      },
    });
    await transporte.sendMail({
      from:
        this.config.get<string>('SMTP_FROM') ??
        this.config.get<string>('SMTP_USER'),
      to: destino,
      subject: 'SIGMPP · Solicitud de recuperación de clave',
      text: [
        'Se recibió una solicitud para recuperar el acceso a una cuenta del SIGMPP.',
        '',
        `Cédula: ${cedulaEnmascarada ?? 'no disponible'}`,
        `Fecha de la solicitud: ${new Date().toLocaleString('es-VE')}`,
        '',
        'Para aprobar el cambio de clave, abra el siguiente enlace:',
        enlace,
        '',
        `El enlace es de uso único y vigente por ${RECUPERACION_VIGENCIA_SEGUNDOS / 60} minutos.`,
        'Al aprobarlo se revocarán las sesiones anteriores de la cuenta.',
        'Si no reconoce esta solicitud, ignore este mensaje.',
      ].join('\n'),
    });
  }

  private crearTransporteCorreo() {
    if (!this.smtpConfigurado) {
      throw new ServiceUnavailableException('El servicio de correo no está disponible.');
    }
    return nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST'),
      port: Number(this.config.get<string>('SMTP_PORT') ?? 587),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      requireTLS: true,
      tls: { rejectUnauthorized: true },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: {
        user: this.config.get<string>('SMTP_USER'),
        pass: this.config.get<string>('SMTP_PASS'),
      },
    });
  }

  private async enviarEnlaceRecuperacionCuenta(destino: string, enlace: string): Promise<void> {
    const transporte = this.crearTransporteCorreo();
    await transporte.sendMail({
      from: this.config.get<string>('SMTP_FROM') ?? this.config.get<string>('SMTP_USER'),
      to: destino,
      subject: 'SIGMPP · Recuperación de acceso',
      text: [
        'Se solicitó recuperar el acceso a una cuenta del SIGMPP.',
        '',
        'Para continuar, abra este enlace y establezca su nueva clave:',
        enlace,
        '',
        `El enlace vence en ${RECUPERACION_VIGENCIA_SEGUNDOS / 60} minutos y solo puede utilizarse una vez.`,
        'Si no reconoce esta solicitud, ignore este mensaje. Su clave no cambiará.',
      ].join('\n'),
    });
  }

  private async enviarEnlaceVerificacionCorreo(destino: string, enlace: string): Promise<void> {
    const transporte = this.crearTransporteCorreo();
    await transporte.sendMail({
      from: this.config.get<string>('SMTP_FROM') ?? this.config.get<string>('SMTP_USER'),
      to: destino,
      subject: 'SIGMPP · Verifique su correo de recuperación',
      text: [
        'Se solicitó registrar este correo como correo de recuperación de una cuenta SIGMPP.',
        '',
        'Confirme que puede recibir mensajes en esta dirección:',
        enlace,
        '',
        `El enlace vence en ${VERIFICACION_CORREO_VIGENCIA_SEGUNDOS / 60} minutos y solo puede utilizarse una vez.`,
        'Si no reconoce esta solicitud, ignore este mensaje.',
      ].join('\n'),
    });
  }

  private async enviarSolicitudSesion(
    destino: string,
    datos: {
      nombres: string;
      apellidos: string;
      cedula: string;
      telefono: string;
      email: string;
      condicion: CondicionSesion;
      territorial: DatosTerritorialesSesion;
    },
  ): Promise<void> {
    if (!this.smtpConfigurado) {
      return;
    }
    const transporte = nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST'),
      port: Number(this.config.get<string>('SMTP_PORT') ?? 587),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      requireTLS: true,
      tls: { rejectUnauthorized: true },
      auth: {
        user: this.config.get<string>('SMTP_USER'),
        pass: this.config.get<string>('SMTP_PASS'),
      },
    });
    const etiqueta = ETIQUETAS_CONDICION[datos.condicion];
    const lineas = [
      `Se recibió una solicitud para crear una sesión con condición de ${etiqueta} en el SIGMPP.`,
      '',
      `Nombre y apellidos: ${datos.nombres} ${datos.apellidos}`,
      `Cédula de identidad: ${datos.cedula}`,
      `Número telefónico: ${datos.telefono}`,
      `Identificador de la sesión: ${datos.email}`,
      `Municipio: ${datos.territorial.municipio}`,
      `Circuito comunal: ${datos.territorial.circuitoComunal}`,
      `Comuna: ${datos.territorial.comuna}`,
      `Fecha de la solicitud: ${new Date().toLocaleString('es-VE')}`,
      '',
    ];
    lineas.push(
      `La solicitud de ${etiqueta} quedó pendiente de revisión en el panel de SUPER USUARIO.`,
      'La cuenta no estará activa hasta que una persona autorizada resuelva la solicitud dentro del sistema.',
    );
    lineas.push('Si no reconoce esta solicitud, ignore este mensaje.');

    await transporte.sendMail({
      from:
        this.config.get<string>('SMTP_FROM') ??
        this.config.get<string>('SMTP_USER'),
      to: destino,
      subject: `SIGMPP · Permiso para crear una sesión de ${etiqueta}`,
      text: lineas.join('\n'),
    });
  }

  private async enviarNotificacionSesion(datos: {
    dto: CrearSesionDto;
    cedula: string;
    email: string;
    condicion: CondicionSesion;
    territorial: DatosTerritorialesSesion;
  }): Promise<boolean> {
    const destino = this.destinoSeguridad;
    if (!this.smtpConfigurado) {
      this.logger.warn(`SMTP no configurado. Notificación de sesión ${datos.condicion} omitida.`);
      return false;
    }
    try {
      await this.enviarSolicitudSesion(destino, {
        nombres: datos.dto.nombres.trim(),
        apellidos: datos.dto.apellidos.trim(),
        cedula: datos.cedula,
        telefono: datos.dto.telefono.trim(),
        email: datos.email,
        condicion: datos.condicion,
        territorial: datos.territorial,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `No se pudo enviar la notificación de sesión ${datos.condicion}: ${
          error instanceof Error ? error.name : 'Error'
        }`,
      );
      return false;
    }
  }

  private hashIdentificadorLogin(identificador: string, ip: string | null | undefined): string {
    return createHash('sha256')
      .update(`${identificador.trim().toLowerCase()}|${ip ?? 'sin-ip'}`)
      .digest('hex');
  }

  private async verificarBloqueoLogin(
    identificador: string,
    ip: string | null | undefined,
  ): Promise<number | null> {
    const hash = this.hashIdentificadorLogin(identificador, ip);
    const [fila] = await this.dataSource.query(
      `SELECT bloqueado_hasta
         FROM sigmpp.login_bloqueo
        WHERE identificador_hash = $1`,
      [hash],
    );
    if (!fila?.bloqueado_hasta) {
      return null;
    }
    const restante = Math.ceil((new Date(fila.bloqueado_hasta).getTime() - Date.now()) / 1000);
    if (restante <= 0) {
      await this.dataSource.query(`DELETE FROM sigmpp.login_bloqueo WHERE identificador_hash = $1`, [
        hash,
      ]);
      return null;
    }
    return restante;
  }

  private async registrarFalloLogin(
    identificador: string,
    ip: string | null | undefined,
    usuarioId: string | null = null,
  ): Promise<void> {
    const hash = this.hashIdentificadorLogin(identificador, ip);
    await this.dataSource.query(
      `INSERT INTO sigmpp.login_bloqueo
         (identificador_hash, intentos, actualizado_en, usuario_id)
       VALUES ($1, 1, now(), $3)
       ON CONFLICT (identificador_hash) DO UPDATE
          SET intentos = CASE
                WHEN sigmpp.login_bloqueo.actualizado_en < now() - ($2 * interval '1 second') THEN 1
                ELSE sigmpp.login_bloqueo.intentos + 1
              END,
              usuario_id = COALESCE(sigmpp.login_bloqueo.usuario_id, EXCLUDED.usuario_id),
              actualizado_en = now(),
              bloqueado_hasta = CASE
                WHEN sigmpp.login_bloqueo.actualizado_en < now() - ($2 * interval '1 second') THEN NULL
                ELSE sigmpp.login_bloqueo.bloqueado_hasta
              END`,
      [hash, this.bloqueoLoginSegundos, usuarioId],
    );
    await this.dataSource.query(
      `UPDATE sigmpp.login_bloqueo
          SET bloqueado_hasta = now() + ($2 * interval '1 second')
        WHERE identificador_hash = $1
          AND intentos >= $3
          AND bloqueado_hasta IS NULL`,
      [hash, this.bloqueoLoginSegundos, this.maxIntentosLogin],
    );
  }

  private async limpiarFalloLogin(
    identificador: string,
    ip: string | null | undefined,
  ): Promise<void> {
    await this.dataSource.query(`DELETE FROM sigmpp.login_bloqueo WHERE identificador_hash = $1`, [
      this.hashIdentificadorLogin(identificador, ip),
    ]);
  }

  async login(email: string, password: string, contexto?: ContextoTraza) {
    const identificador = email.trim();
    const restanteBloqueo = await this.verificarBloqueoLogin(identificador, contexto?.ip);
    if (restanteBloqueo) {
      throw new HttpException(
        { statusCode: 429, message: 'Demasiados intentos', retryAfter: restanteBloqueo },
        429,
      );
    }
    const usuario = await this.buscarUsuarioAutenticable(identificador);

    if (!usuario) {
      await this.registrarFalloLogin(identificador, contexto?.ip);
      await this.registrarTraza({
        email: identificador,
        accion: 'LOGIN_FALLIDO',
        resultado: 'FALLIDO',
        detalle: 'Credenciales inválidas: usuario no encontrado',
        contexto,
      });
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const valida = await bcrypt.compare(password, usuario.password_hash);
    if (!valida) {
      await this.registrarFalloLogin(identificador, contexto?.ip, usuario.id);
      await this.registrarTraza({
        usuarioId: usuario.id,
        actorId: usuario.id,
        email: usuario.email,
        nombre: [usuario.nombres, usuario.apellidos].filter(Boolean).join(' ').trim() || null,
        accion: 'LOGIN_FALLIDO',
        resultado: 'FALLIDO',
        detalle: 'Contraseña incorrecta',
        contexto,
      });
      throw new UnauthorizedException('Credenciales inválidas');
    }

    if (!usuario.activo) {
      await this.registrarTraza({
        usuarioId: usuario.id,
        actorId: usuario.id,
        email: usuario.email,
        nombre: [usuario.nombres, usuario.apellidos].filter(Boolean).join(' ').trim() || null,
        accion: 'LOGIN_BLOQUEADO',
        resultado: 'FALLIDO',
        detalle:
          usuario.rol === 'ADMIN_CFG'
            ? 'Cuenta de Administrador pendiente de aprobación'
            : 'Cuenta inactiva',
        contexto,
      });
      if (usuario.rol === 'ADMIN_CFG') {
        throw new ForbiddenException(
          'Su solicitud de sesión de Administrador está pendiente de aprobación.',
        );
      }
      throw new UnauthorizedException(
        'La cuenta está inactiva. Contacte al administrador del sistema.',
      );
    }

    await this.limpiarFalloLogin(identificador, contexto?.ip);
    if (ROLES_CON_DESAFIO_SUPER_ADMIN.has(usuario.rol)) {
      const desafio = await this.emitirPermisoAdmin(usuario);
      await this.registrarTraza({
        usuarioId: usuario.id,
        actorId: usuario.id,
        email: usuario.email,
        accion: 'LOGIN_ADMIN_DESAFIO',
        resultado: 'PENDIENTE',
        detalle: 'Credenciales correctas; falta verificar el código de acceso administrativo.',
        contexto,
      });
      return desafio;
    }

    await this.usuarios.update(usuario.id, { ultimoAcceso: new Date() });
    await this.registrarTraza({
      usuarioId: usuario.id,
      actorId: usuario.id,
      email: usuario.email,
      nombre: [usuario.nombres, usuario.apellidos].filter(Boolean).join(' ').trim() || null,
      accion: 'LOGIN_EXITOSO',
      resultado: 'OK',
      detalle: `Rol: ${usuario.rol}`,
      contexto,
    });

    return this.construirSesion(usuario, contexto);
  }

  private async emitirPermisoAdmin(usuario: { id: string; email: string }) {
    if (!this.smtpConfigurado) {
      throw new ServiceUnavailableException(
        'El envío de correo de seguridad no está configurado. Contacte al administrador del sistema.',
      );
    }

    const codigo = randomInt(100000, 1000000).toString();
    const expiraEn = new Date(Date.now() + CODIGO_VIGENCIA_SEGUNDOS * 1000);
    await this.dataSource.query(
      `UPDATE sigmpp.solicitud_acceso_admin
          SET usado = true
        WHERE usuario_id = $1 AND usado = false`,
      [usuario.id],
    );
    await this.dataSource.query(
      `INSERT INTO sigmpp.solicitud_acceso_admin (usuario_id, email, codigo_hash, expira_en)
       VALUES ($1, $2, $3, $4)`,
      [usuario.id, usuario.email, this.hashSecreto(codigo), expiraEn],
    );

    try {
      await this.enviarCodigoSeguridad(this.destinoSeguridad, codigo, usuario.email);
    } catch (error) {
      this.logger.error(
        `No se pudo enviar el código de seguridad: ${error instanceof Error ? error.name : 'Error'}`,
      );
      await this.dataSource.query(
        `UPDATE sigmpp.solicitud_acceso_admin
            SET usado = true
          WHERE usuario_id = $1 AND usado = false`,
        [usuario.id],
      );
      throw new ServiceUnavailableException(
        'No fue posible enviar el permiso de acceso. Intente nuevamente.',
      );
    }

    return {
      requiere_verificacion_admin: true as const,
      email: usuario.email,
      expira_en: CODIGO_VIGENCIA_SEGUNDOS,
      mensaje: 'Se envió un código al correo de seguridad configurado. Ingréselo para continuar.',
    };
  }

  async cerrarSesion(usuario: AuthUser, contexto?: ContextoTraza) {
    const [sesion] = await this.dataSource.query(
      `UPDATE sigmpp.usuario_sesion
          SET cerrada_en = COALESCE(cerrada_en, now()),
              ultima_actividad_en = now()
        WHERE id = $1::uuid
          AND usuario_id = $2::uuid
          AND revocada_en IS NULL
        RETURNING id`,
      [usuario.sessionId, usuario.sub],
    );
    if (!sesion) {
      throw new UnauthorizedException('La sesión ya no está activa');
    }
    await this.registrarTraza({
      usuarioId: usuario.sub,
      actorId: usuario.sub,
      accion: 'SESION_CERRADA',
      resultado: 'OK',
      contexto: contextoConActor(contexto, usuario.rol),
    });
    return { status: 'ok' };
  }

  async crearSesion(dto: CrearSesionDto, contexto?: ContextoTraza) {
    const cedula = dto.cedula.replace(/\D/g, '');
    const cedulaHash = this.crypto.blindIndex(cedula);
    const cedulaVisible = this.crypto.maskDocument(cedula);

    const [existente] = await this.dataSource.query(
      `SELECT u.id, u.email, u.rol, u.activo
         FROM sigmpp.persona p
         JOIN sigmpp.usuario u ON u.persona_id = p.id
        WHERE p.cedula_hash = $1
        LIMIT 1`,
      [cedulaHash],
    );

    if (existente) {
      await this.registrarTraza({
        usuarioId: existente.id,
        email: existente.email,
        accion: 'SESION_RECHAZADA',
        resultado: 'FALLIDO',
        detalle: `La cédula ${cedulaVisible} ya tiene una sesión registrada`,
        contexto,
      });
      if (!existente.activo && existente.rol === 'ADMIN_CFG') {
        throw new ConflictException(
          'Ya existe una solicitud de sesión de Administrador con esta cédula, pendiente de aprobación.',
        );
      }
      throw new ConflictException(
        'Ya existe una sesión registrada con esta cédula de identidad',
      );
    }

    const email = `${cedula}@miembro.cfg.gob.ve`;
    const [emailExistente] = await this.dataSource.query(
      `SELECT id, email FROM sigmpp.usuario WHERE lower(email) = $1`,
      [email],
    );
    if (emailExistente) {
      await this.registrarTraza({
        usuarioId: emailExistente.id,
        email: emailExistente.email,
        accion: 'SESION_RECHAZADA',
        resultado: 'FALLIDO',
        detalle: `El identificador ${email} ya está registrado`,
        contexto,
      });
      throw new ConflictException(
        'Ya existe una sesión registrada con esta cédula de identidad',
      );
    }

    const condicion = dto.condicion;
    const comunal = condicion === 'CONSULTOR_COMUNAL';
    const municipal = condicion === 'CONSULTOR_MUNICIPAL';

    if ((municipal || comunal) && !dto.municipio_id) {
      throw new BadRequestException('Seleccione el municipio de la sesión');
    }
    if (comunal && !dto.comuna?.trim()) {
      throw new BadRequestException('Seleccione o escriba la comuna de la sesión');
    }

    const municipioIdGuardado = municipal || comunal ? dto.municipio_id ?? null : null;
    const [municipio] = municipioIdGuardado
      ? await this.dataSource.query(
          `SELECT id, nombre
             FROM sigmpp.municipio
            WHERE id = $1`,
          [municipioIdGuardado],
        )
      : [];
    if (municipioIdGuardado && !municipio) {
      throw new BadRequestException('El municipio seleccionado no existe');
    }

    const territorial: DatosTerritorialesSesion = {
      municipio: municipio?.nombre ?? 'Todo el estado',
      circuitoComunal: dto.circuito_comunal?.trim() || 'NO APLICA',
      comuna: comunal
        ? dto.comuna!.trim()
        : 'NO APLICA',
    };
    const detalleTerritorial =
      `Municipio: ${territorial.municipio}; ` +
      `Circuito comunal: ${territorial.circuitoComunal}; ` +
      `Comuna: ${territorial.comuna}`;

    const activo = false;
    const passwordHash = await bcrypt.hash(dto.password, 12);

    const usuario: {
      id: string;
      email: string;
      rol: Rol;
      municipio_id: number | null;
      municipio_nombre: string;
      circuito_comunal: string;
      comuna: string;
      nombres: string;
      apellidos: string;
    } = await this.dataSource.transaction(async (manager) => {
      const [persona] = await manager.query(
        `INSERT INTO sigmpp.persona (cedula_enc, cedula_hash, nombres, apellidos, telefono)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          this.crypto.encrypt(cedula),
          cedulaHash,
          dto.nombres.trim(),
          dto.apellidos.trim(),
          dto.telefono.trim(),
        ],
      );

      const [creado] = await manager.query(
        `INSERT INTO sigmpp.usuario
           (email, correo_recuperacion, password_hash, rol, persona_id, activo,
            municipio_id, circuito_comunal, comuna)
         VALUES ($1, $2, $3, $4::sigmpp.rol_usuario, $5, $6, $7, $8, $9)
         RETURNING ${USUARIO_SEGURO}`,
        [
          email,
          dto.correo_recuperacion.trim().toLowerCase(),
          passwordHash,
          condicion,
          persona.id,
          activo,
          municipioIdGuardado,
          territorial.circuitoComunal,
          territorial.comuna,
        ],
      );

      return {
        ...creado,
        municipio_nombre: territorial.municipio,
        circuito_comunal: territorial.circuitoComunal,
        comuna: territorial.comuna,
        nombres: dto.nombres.trim(),
        apellidos: dto.apellidos.trim(),
      };
    });

    await this.dataSource.query(
      `UPDATE sigmpp.aprobacion_sesion_admin
          SET usado = true, estado = 'CANCELADA', resuelto_en = now()
        WHERE usuario_id = $1 AND estado = 'PENDIENTE'`,
      [usuario.id],
    );
    await this.dataSource.query(
      `INSERT INTO sigmpp.aprobacion_sesion_admin
         (usuario_id, token_hash, expira_en, estado)
       VALUES ($1, NULL, now() + interval '30 days', 'PENDIENTE')`,
      [usuario.id],
    );

    const destino = this.destinoSeguridad;
    const etiqueta = ETIQUETAS_CONDICION[condicion];
    const enviado = await this.enviarNotificacionSesion({
      dto,
      cedula,
      email,
      condicion,
      territorial,
    });
    await this.registrarTraza({
      usuarioId: usuario.id,
      actorId: usuario.id,
      email: usuario.email,
      nombre: `${usuario.nombres} ${usuario.apellidos}`.trim(),
      accion: 'SESION_CONSULTOR_PENDIENTE',
      resultado: 'PENDIENTE',
      detalle:
        `Solicitud enviada a ${destino}. ${detalleTerritorial}. ` +
        `Correo ${enviado ? 'enviado' : 'no enviado'}.`,
      contexto,
    });

    return {
      pendiente: true,
      enviado,
      mensaje:
        `Solicitud de sesión de ${etiqueta} registrada. La cuenta quedará disponible cuando un SUPER USUARIO la apruebe.`,
    };
  }

  async listarSolicitudesSesion(filtros: FiltrosSolicitudesSesionDto) {
    const limite = Math.min(Math.max(filtros.limite ?? 50, 1), 100);
    const offset = Math.min(Math.max(filtros.offset ?? 0, 0), 10000);
    const [resumen] = await this.dataSource.query(
      `SELECT count(*)::int AS total
         FROM sigmpp.aprobacion_sesion_admin a
         JOIN sigmpp.usuario u ON u.id = a.usuario_id
        WHERE a.estado = 'PENDIENTE' AND a.expira_en > now() AND u.activo = false`,
    );
    const items = await this.dataSource.query(
      `SELECT a.id, u.id AS usuario_id, u.email, u.rol, u.creado_en,
              NULLIF(trim(concat_ws(' ', p.nombres, p.apellidos)), '') AS nombre,
              m.nombre AS municipio, u.circuito_comunal, u.comuna,
              a.creado_en AS solicitada_en, a.expira_en
         FROM sigmpp.aprobacion_sesion_admin a
         JOIN sigmpp.usuario u ON u.id = a.usuario_id
         LEFT JOIN sigmpp.persona p ON p.id = u.persona_id
         LEFT JOIN sigmpp.municipio m ON m.id = u.municipio_id
        WHERE a.estado = 'PENDIENTE'
          AND a.expira_en > now()
          AND u.activo = false
        ORDER BY a.creado_en ASC, a.id ASC
        LIMIT $1 OFFSET $2`,
      [limite, offset],
    );
    return { items, total: resumen?.total ?? 0, limite, offset };
  }

  async resolverSolicitudSesion(
    solicitudId: number,
    actor: AuthUser,
    aprobar: boolean,
    motivo: string | undefined,
    contexto?: ContextoTraza,
  ) {
    const resultado = await this.dataSource.transaction(async (manager) => {
      const [solicitud] = await manager.query(
        `SELECT a.id, a.usuario_id, a.estado, a.expira_en, u.email, u.rol, u.activo
           FROM sigmpp.aprobacion_sesion_admin a
           JOIN sigmpp.usuario u ON u.id = a.usuario_id
          WHERE a.id = $1
          FOR UPDATE OF a, u`,
        [solicitudId],
      );
      if (!solicitud || solicitud.estado !== 'PENDIENTE' || solicitud.activo) {
        throw new NotFoundException('La solicitud pendiente no existe');
      }
      if (new Date(solicitud.expira_en).getTime() <= Date.now()) {
        await manager.query(
          `UPDATE sigmpp.aprobacion_sesion_admin
              SET estado = 'EXPIRADA', usado = true, resuelto_en = now()
            WHERE id = $1`,
          [solicitudId],
        );
        return { expirada: true as const, email: solicitud.email as string, usuarioId: solicitud.usuario_id as string };
      }
      const rol = solicitud.rol as Rol;
      if (rol !== 'ADMIN_CFG' && !ROLES_CONSULTOR.includes(rol)) {
        throw new ConflictException('El rol de la solicitud ya no es válido');
      }
      await manager.query(
        `UPDATE sigmpp.aprobacion_sesion_admin
            SET estado = $2,
                usado = true,
                aprobado_en = CASE WHEN $2 = 'APROBADA' THEN now() ELSE aprobado_en END,
                resuelto_por = $3,
                resuelto_en = now(),
                motivo_resolucion = $4
          WHERE id = $1`,
        [solicitudId, aprobar ? 'APROBADA' : 'RECHAZADA', actor.sub, motivo?.trim() || null],
      );
      if (aprobar) {
        await manager.query(`UPDATE sigmpp.usuario SET activo = true WHERE id = $1`, [solicitud.usuario_id]);
      }
      return {
        expirada: false as const,
        email: solicitud.email as string,
        usuarioId: solicitud.usuario_id as string,
        rol,
      };
    });

    if (resultado.expirada) {
      await this.registrarTraza({
        usuarioId: resultado.usuarioId,
        actorId: actor.sub,
        email: resultado.email,
        accion: 'SOLICITUD_SESION_EXPIRADA',
        resultado: 'FALLIDO',
        contexto,
      });
      throw new ConflictException('La solicitud ya expiró');
    }

    await this.registrarTraza({
      usuarioId: resultado.usuarioId,
      actorId: actor.sub,
      email: resultado.email,
      accion: aprobar ? 'SOLICITUD_SESION_APROBADA' : 'SOLICITUD_SESION_RECHAZADA',
      resultado: 'OK',
      detalle: `Rol ${resultado.rol}; motivo: ${motivo?.trim() || 'no indicado'}`,
      contexto: contextoConActor(contexto, actor.rol),
    });
    return {
      status: 'ok',
      decision: aprobar ? 'APROBADA' : 'RECHAZADA',
      mensaje: aprobar ? 'La cuenta fue activada.' : 'La solicitud fue rechazada.',
    };
  }

  async estadoSeguridad(actor: AuthUser) {
    const [estado] = await this.dataSource.query(
      `SELECT u.correo_recuperacion,
              u.correo_recuperacion_verificado_en IS NOT NULL AS correo_verificado,
              EXISTS (
                SELECT 1
                  FROM sigmpp.usuario_totp t
                 WHERE t.usuario_id = u.id AND t.habilitado_en IS NOT NULL
              ) AS totp_habilitado
         FROM sigmpp.usuario u
        WHERE u.id = $1 AND u.activo = true`,
      [actor.sub],
    );
    if (!estado) {
      throw new UnauthorizedException('La cuenta no está disponible.');
    }
    return {
      correo_recuperacion: estado.correo_recuperacion as string | null,
      correo_verificado: Boolean(estado.correo_verificado),
      totp_disponible: ROLES_CON_TOTP.has(actor.rol),
      totp_requerido: ROLES_CON_TOTP_REQUERIDO.has(actor.rol),
      totp_habilitado: Boolean(estado.totp_habilitado),
    };
  }

  async actualizarCorreoRecuperacion(
    actor: AuthUser,
    dto: ActualizarCorreoRecuperacionDto,
  ) {
    const correo = dto.correo.trim().toLowerCase();
    const [cuenta] = await this.dataSource.query(
      `SELECT password_hash FROM sigmpp.usuario WHERE id = $1 AND activo = true`,
      [actor.sub],
    );
    if (!cuenta || !(await bcrypt.compare(dto.password, cuenta.password_hash))) {
      throw new UnauthorizedException('No se pudo validar la cuenta.');
    }
    if (!this.smtpConfigurado) {
      throw new ServiceUnavailableException('El servicio de correo no está disponible.');
    }

    const token = randomBytes(32).toString('hex');
    const expiraEn = new Date(Date.now() + VERIFICACION_CORREO_VIGENCIA_SEGUNDOS * 1000);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [actor.sub]);
      const [actualizado] = await manager.query(
        `UPDATE sigmpp.usuario
            SET correo_recuperacion = $2,
                correo_recuperacion_verificado_en = NULL
          WHERE id = $1 AND activo = true
          RETURNING id`,
        [actor.sub, correo],
      );
      if (!actualizado) {
        throw new UnauthorizedException('La cuenta no está disponible.');
      }
      await manager.query(
        `UPDATE sigmpp.recuperacion_sesion
            SET usado = true
          WHERE usuario_id = $1 AND usado = false`,
        [actor.sub],
      );
      await manager.query(
        `UPDATE sigmpp.usuario_correo_verificacion
            SET usado_en = now()
          WHERE usuario_id = $1 AND usado_en IS NULL`,
        [actor.sub],
      );
      await manager.query(
        `INSERT INTO sigmpp.usuario_correo_verificacion
           (usuario_id, correo_hash, token_hash, expira_en)
         VALUES ($1, $2, $3, $4)`,
        [actor.sub, this.crypto.blindIndex(correo), this.hashSecreto(token), expiraEn],
      );
    });

    const enlace =
      `${this.urlPublicaApi}/api/v1/auth/seguridad/correo/confirmar` +
      `#token=${encodeURIComponent(token)}`;
    try {
      await this.enviarEnlaceVerificacionCorreo(correo, enlace);
    } catch (error) {
      this.logger.error(
        `No se pudo enviar verificación de correo: ${error instanceof Error ? error.name : 'Error'}`,
      );
      await this.dataSource.query(
        `UPDATE sigmpp.usuario_correo_verificacion
            SET usado_en = now()
          WHERE usuario_id = $1 AND token_hash = $2 AND usado_en IS NULL`,
        [actor.sub, this.hashSecreto(token)],
      );
      throw new ServiceUnavailableException('No fue posible enviar el enlace. Intente nuevamente.');
    }

    await this.registrarTraza({
      usuarioId: actor.sub,
      actorId: actor.sub,
      accion: 'CORREO_RECUPERACION_SOLICITADO',
      resultado: 'PENDIENTE',
      detalle: 'Se solicitó verificar el correo de recuperación.',
      contexto: { ip: null, userAgent: null },
    });
    return {
      solicitado: true,
      mensaje: 'Si el correo puede recibir mensajes, llegará un enlace de verificación.',
    };
  }

  async confirmarCorreoRecuperacion(dto: VerificarCorreoRecuperacionDto) {
    const resultado = await this.dataSource.transaction(async (manager) => {
      const [fila] = await manager.query(
        `SELECT v.id, v.usuario_id, v.correo_hash, v.expira_en, v.usado_en,
                u.correo_recuperacion, u.activo
           FROM sigmpp.usuario_correo_verificacion v
           JOIN sigmpp.usuario u ON u.id = v.usuario_id
          WHERE v.token_hash = $1
          ORDER BY v.creado_en DESC
          LIMIT 1
          FOR UPDATE OF v, u`,
        [this.hashSecreto(dto.token)],
      );
      if (!fila || !fila.activo || fila.usado_en || !fila.correo_recuperacion ||
          !this.coincideHash(
            Buffer.from(fila.correo_hash),
            this.crypto.blindIndex(fila.correo_recuperacion),
          )) {
        return { ok: false as const, usuarioId: null };
      }
      if (new Date(fila.expira_en).getTime() < Date.now()) {
        await manager.query(
          `UPDATE sigmpp.usuario_correo_verificacion SET usado_en = now() WHERE id = $1`,
          [fila.id],
        );
        return { ok: false as const, usuarioId: fila.usuario_id as string };
      }
      await manager.query(
        `UPDATE sigmpp.usuario_correo_verificacion SET usado_en = now() WHERE id = $1`,
        [fila.id],
      );
      await manager.query(
        `UPDATE sigmpp.usuario
            SET correo_recuperacion_verificado_en = now()
          WHERE id = $1 AND activo = true AND correo_recuperacion = $2`,
        [fila.usuario_id, fila.correo_recuperacion],
      );
      await manager.query(
        `UPDATE sigmpp.recuperacion_sesion
            SET usado = true
          WHERE usuario_id = $1 AND usado = false`,
        [fila.usuario_id],
      );
      return { ok: true as const, usuarioId: fila.usuario_id as string };
    });

    await this.registrarTraza({
      usuarioId: resultado.usuarioId,
      accion: resultado.ok ? 'CORREO_RECUPERACION_VERIFICADO' : 'CORREO_RECUPERACION_VERIFICACION_FALLIDA',
      resultado: resultado.ok ? 'OK' : 'FALLIDO',
      detalle: resultado.ok ? 'Se verificó el correo de recuperación.' : 'Enlace de verificación inválido o vencido.',
      contexto: { ip: null, userAgent: null },
    });
    if (!resultado.ok) {
      throw new BadRequestException('El enlace no es válido o expiró. Solicite uno nuevo.');
    }
    return { verificado: true, mensaje: 'Correo de recuperación verificado.' };
  }

  async iniciarTotp(actor: AuthUser, dto: IniciarTotpDto) {
    if (!ROLES_CON_TOTP.has(actor.rol)) {
      throw new ForbiddenException('Esta función solo está disponible para cuentas administradoras.');
    }
    const [cuenta] = await this.dataSource.query(
      `SELECT password_hash, email, correo_recuperacion_verificado_en
         FROM sigmpp.usuario
        WHERE id = $1 AND activo = true`,
      [actor.sub],
    );
    if (!cuenta || !(await bcrypt.compare(dto.password, cuenta.password_hash))) {
      throw new UnauthorizedException('No se pudo validar la cuenta.');
    }
    if (!cuenta.correo_recuperacion_verificado_en) {
      throw new BadRequestException('Verifique primero su correo de recuperación.');
    }

    const secreto = crearSecretoTotp();
    const vencimiento = new Date(Date.now() + TOTP_PENDIENTE_VIGENCIA_SEGUNDOS * 1000);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [actor.sub]);
      const [actual] = await manager.query(
        `SELECT habilitado_en FROM sigmpp.usuario_totp WHERE usuario_id = $1 FOR UPDATE`,
        [actor.sub],
      );
      if (actual?.habilitado_en) {
        throw new ConflictException('La autenticación TOTP ya está habilitada.');
      }
      await manager.query(
        `INSERT INTO sigmpp.usuario_totp
           (usuario_id, secreto_pendiente, pendiente_expira_en, actualizado_en)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (usuario_id) DO UPDATE
           SET secreto_pendiente = EXCLUDED.secreto_pendiente,
               pendiente_expira_en = EXCLUDED.pendiente_expira_en,
               actualizado_en = now()
         WHERE sigmpp.usuario_totp.habilitado_en IS NULL`,
        [actor.sub, this.crypto.encrypt(secreto), vencimiento],
      );
    });

    return {
      secreto,
      uri: uriTotp(secreto, cuenta.email),
      expira_en: TOTP_PENDIENTE_VIGENCIA_SEGUNDOS,
    };
  }

  async confirmarTotp(actor: AuthUser, dto: ConfirmarTotpDto) {
    if (!ROLES_CON_TOTP.has(actor.rol)) {
      throw new ForbiddenException('Esta función solo está disponible para cuentas administradoras.');
    }
    const codigos = crearCodigosRespaldo();
    const resultado = await this.dataSource.transaction(async (manager) => {
      const [fila] = await manager.query(
        `SELECT secreto_pendiente, pendiente_expira_en, habilitado_en
           FROM sigmpp.usuario_totp
          WHERE usuario_id = $1
          FOR UPDATE`,
        [actor.sub],
      );
      if (fila?.habilitado_en || !fila?.secreto_pendiente ||
          new Date(fila.pendiente_expira_en).getTime() < Date.now()) {
        return { ok: false as const };
      }
      const secreto = this.crypto.decrypt(Buffer.from(fila.secreto_pendiente));
      const paso = pasoTotpCoincidente(secreto, dto.codigo);
      if (paso === null) {
        return { ok: false as const };
      }
      await manager.query(
        `UPDATE sigmpp.usuario_totp
            SET secreto = secreto_pendiente,
                secreto_pendiente = NULL,
                pendiente_expira_en = NULL,
                habilitado_en = now(),
                ultimo_paso_usado = $2,
                actualizado_en = now()
          WHERE usuario_id = $1`,
        [actor.sub, paso],
      );
      await manager.query(
        `DELETE FROM sigmpp.usuario_totp_codigo_respaldo WHERE usuario_id = $1`,
        [actor.sub],
      );
      await manager.query(
        `UPDATE sigmpp.recuperacion_sesion
            SET usado = true
          WHERE usuario_id = $1 AND usado = false`,
        [actor.sub],
      );
      for (const codigo of codigos) {
        await manager.query(
          `INSERT INTO sigmpp.usuario_totp_codigo_respaldo (usuario_id, codigo_hash)
           VALUES ($1, $2)`,
          [actor.sub, this.hashSecreto(normalizarCodigoRespaldo(codigo))],
        );
      }
      return { ok: true as const };
    });
    if (!resultado.ok) {
      throw new BadRequestException('El código no es válido o el enrolamiento expiró.');
    }
    await this.registrarTraza({
      usuarioId: actor.sub,
      actorId: actor.sub,
      accion: 'TOTP_HABILITADO',
      resultado: 'OK',
      detalle: 'Se habilitó TOTP y se generaron códigos de respaldo de un solo uso.',
      contexto: { ip: null, userAgent: null },
    });
    return {
      habilitado: true,
      codigos_respaldo: codigos,
      aviso: 'Guarde estos códigos fuera del dispositivo. No volverán a mostrarse.',
    };
  }

  async solicitarRecuperacion(dto: SolicitarRecuperacionDto, contexto?: ContextoTraza) {
    const respuesta = {
      solicitado: true,
      expira_en: RECUPERACION_VIGENCIA_SEGUNDOS,
      mensaje:
        'Si los datos coinciden con una cuenta activa y apta, se envió un enlace al correo de recuperación verificado.',
    };
    if (!this.smtpConfigurado) {
      throw new ServiceUnavailableException('El servicio de correo no está disponible.');
    }

    const identificador = dto.identificador.trim();
    const cuentaPorCorreo = identificador.includes('@');
    const [cuenta] = cuentaPorCorreo
      ? await this.dataSource.query(
          `SELECT u.id, u.rol::text AS rol, u.activo, u.correo_recuperacion,
                  u.correo_recuperacion_verificado_en,
                  EXISTS (
                    SELECT 1 FROM sigmpp.usuario_totp t
                     WHERE t.usuario_id = u.id AND t.habilitado_en IS NOT NULL
                  ) AS totp_habilitado
             FROM sigmpp.usuario u
            WHERE lower(u.email) = lower($1)
            LIMIT 1`,
          [identificador],
        )
      : await this.dataSource.query(
          `SELECT u.id, u.rol::text AS rol, u.activo, u.correo_recuperacion,
                  u.correo_recuperacion_verificado_en,
                  EXISTS (
                    SELECT 1 FROM sigmpp.usuario_totp t
                     WHERE t.usuario_id = u.id AND t.habilitado_en IS NOT NULL
                  ) AS totp_habilitado
             FROM sigmpp.persona p
             JOIN sigmpp.usuario u ON u.persona_id = p.id
            WHERE p.cedula_hash = $1
            LIMIT 1`,
          [this.crypto.blindIndex(identificador.replace(/\D/g, ''))],
        );

    if (
      !cuenta?.activo ||
      !cuenta.correo_recuperacion ||
      !cuenta.correo_recuperacion_verificado_en ||
      (ROLES_CON_TOTP_REQUERIDO.has(cuenta.rol as Rol) && !cuenta.totp_habilitado)
    ) {
      await this.registrarTraza({
        usuarioId: cuenta?.id ?? null,
        accion: 'RECUPERACION_SOLICITADA',
        resultado: 'FALLIDO',
        detalle: 'Solicitud sin cuenta elegible o sin factores de recuperación habilitados.',
        contexto: { ip: null, userAgent: null, requestId: contexto?.requestId ?? null },
      });
      return respuesta;
    }

    const token = randomBytes(32).toString('hex');
    const expiraEn = new Date(Date.now() + RECUPERACION_VIGENCIA_SEGUNDOS * 1000);
    const identificadorHash = this.hashIdentificadorLogin(identificador, contexto?.ip);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [cuenta.id]);
      await manager.query(
        `UPDATE sigmpp.recuperacion_sesion
            SET usado = true
          WHERE usuario_id = $1 AND usado = false`,
        [cuenta.id],
      );
      await manager.query(
        `INSERT INTO sigmpp.recuperacion_sesion
           (usuario_id, password_hash, token_hash, identificador_hash, expira_en, correo_hash)
         VALUES ($1, NULL, $2, $3, $4, $5)`,
        [
          cuenta.id,
          this.hashSecreto(token),
          identificadorHash,
          expiraEn,
          this.crypto.blindIndex(cuenta.correo_recuperacion),
        ],
      );
    });

    const enlace =
      `${this.urlPublicaApi}/api/v1/auth/recuperacion/restablecer` +
      `#token=${encodeURIComponent(token)}`;
    try {
      await this.enviarEnlaceRecuperacionCuenta(cuenta.correo_recuperacion, enlace);
    } catch (error) {
      this.logger.error(
        `No se pudo enviar recuperación: ${error instanceof Error ? error.name : 'Error'}`,
      );
      await this.dataSource.query(
        `UPDATE sigmpp.recuperacion_sesion
            SET usado = true
          WHERE usuario_id = $1 AND token_hash = $2 AND usado = false`,
        [cuenta.id, this.hashSecreto(token)],
      );
      throw new ServiceUnavailableException('No fue posible enviar el enlace. Intente nuevamente.');
    }
    await this.registrarTraza({
      usuarioId: cuenta.id,
      accion: 'RECUPERACION_SOLICITADA',
      resultado: 'PENDIENTE',
      detalle: 'Se envió un enlace de recuperación al correo previamente verificado.',
      contexto: { ip: null, userAgent: null, requestId: contexto?.requestId ?? null },
    });
    return respuesta;
  }

  async completarRecuperacion(dto: CompletarRecuperacionDto, contexto?: ContextoTraza) {
    if (dto.password !== dto.confirmacion) {
      throw new BadRequestException('Las contraseñas no coinciden.');
    }
    const hashToken = this.hashSecreto(dto.token);
    const [previa] = await this.dataSource.query(
      `SELECT r.id
         FROM sigmpp.recuperacion_sesion r
        WHERE r.token_hash = $1
          AND r.password_hash IS NULL
          AND r.usado = false
          AND r.expira_en > now()
        LIMIT 1`,
      [hashToken],
    );
    if (!previa) {
      throw new BadRequestException('El enlace no es válido o expiró. Solicite uno nuevo.');
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const resultado = await this.dataSource.transaction(async (manager) => {
      const [fila] = await manager.query(
        `SELECT r.id, r.usuario_id, r.expira_en, r.usado, r.password_hash,
                r.correo_hash,
                u.rol::text AS rol, u.activo, u.correo_recuperacion,
                u.correo_recuperacion_verificado_en,
                EXISTS (
                  SELECT 1 FROM sigmpp.usuario_totp t
                   WHERE t.usuario_id = u.id AND t.habilitado_en IS NOT NULL
                ) AS totp_habilitado
           FROM sigmpp.recuperacion_sesion r
           JOIN sigmpp.usuario u ON u.id = r.usuario_id
          WHERE r.token_hash = $1
          LIMIT 1
          FOR UPDATE OF r, u`,
        [hashToken],
      );
      if (!fila || fila.usado || fila.password_hash !== null ||
          new Date(fila.expira_en).getTime() < Date.now() ||
          !fila.activo || !fila.correo_recuperacion_verificado_en) {
        return { ok: false as const, usuarioId: fila?.usuario_id as string | undefined };
      }
      if (!fila.correo_hash || !this.coincideHash(
        Buffer.from(fila.correo_hash),
        this.crypto.blindIndex(fila.correo_recuperacion),
      )) {
        return { ok: false as const, usuarioId: fila.usuario_id as string };
      }

      if (
        ROLES_CON_TOTP_REQUERIDO.has(fila.rol as Rol) ||
        Boolean(fila.totp_habilitado)
      ) {
        const factor = await this.consumirFactorTotp(manager, fila.usuario_id, dto);
        if (!factor) {
          return { ok: false as const, usuarioId: fila.usuario_id as string };
        }
      } else if (dto.codigo_totp || dto.codigo_respaldo) {
        return { ok: false as const, usuarioId: fila.usuario_id as string };
      }

      await manager.query(
        `UPDATE sigmpp.recuperacion_sesion
            SET usado = true, aprobado_en = now()
          WHERE id = $1 AND usado = false`,
        [fila.id],
      );
      await manager.query(
        `UPDATE sigmpp.usuario
            SET password_hash = $1, credencial_cambiada_en = now()
          WHERE id = $2`,
        [passwordHash, fila.usuario_id],
      );
      await manager.query(
        `UPDATE sigmpp.usuario_sesion
            SET revocada_en = COALESCE(revocada_en, now())
          WHERE usuario_id = $1 AND cerrada_en IS NULL AND revocada_en IS NULL`,
        [fila.usuario_id],
      );
      await manager.query(`DELETE FROM sigmpp.login_bloqueo WHERE usuario_id = $1`, [
        fila.usuario_id,
      ]);
      return {
        ok: true as const,
        usuarioId: fila.usuario_id as string,
        correo: fila.correo_recuperacion as string,
      };
    });

    await this.registrarTraza({
      usuarioId: resultado.usuarioId ?? null,
      accion: resultado.ok ? 'RECUPERACION_APROBADA' : 'RECUPERACION_APROBACION_FALLIDA',
      resultado: resultado.ok ? 'OK' : 'FALLIDO',
      detalle: resultado.ok
        ? 'Clave cambiada desde enlace verificado; sesiones anteriores revocadas.'
        : 'Enlace vencido, reutilizado o segundo factor inválido.',
      contexto: { ip: null, userAgent: null, requestId: contexto?.requestId ?? null },
    });
    if (!resultado.ok) {
      throw new BadRequestException('El enlace no es válido o expiró, o el factor de seguridad no coincide.');
    }

    try {
      const transporte = this.crearTransporteCorreo();
      await transporte.sendMail({
        from: this.config.get<string>('SMTP_FROM') ?? this.config.get<string>('SMTP_USER'),
        to: resultado.correo,
        subject: 'SIGMPP · Clave actualizada',
        text: 'La clave de su cuenta SIGMPP fue actualizada. Si no reconoce este cambio, contacte al administrador de seguridad.',
      });
    } catch (error) {
      this.logger.error(
        `No se pudo notificar el cambio de clave: ${error instanceof Error ? error.name : 'Error'}`,
      );
    }
    return {
      ok: true,
      mensaje: 'La clave se actualizó y las sesiones anteriores fueron revocadas.',
    };
  }

  private async consumirFactorTotp(
    manager: EntityManager,
    usuarioId: string,
    dto: CompletarRecuperacionDto,
  ): Promise<boolean> {
    if (Boolean(dto.codigo_totp) === Boolean(dto.codigo_respaldo)) {
      return false;
    }
    const [totp] = await manager.query(
      `SELECT secreto, habilitado_en, ultimo_paso_usado
         FROM sigmpp.usuario_totp
        WHERE usuario_id = $1
        FOR UPDATE`,
      [usuarioId],
    );
    if (!totp?.habilitado_en || !totp.secreto) {
      return false;
    }
    if (dto.codigo_totp) {
      const secreto = this.crypto.decrypt(Buffer.from(totp.secreto));
      const paso = pasoTotpCoincidente(
        secreto,
        dto.codigo_totp,
        Date.now(),
        totp.ultimo_paso_usado === null ? -1 : Number(totp.ultimo_paso_usado),
      );
      if (paso === null) {
        return false;
      }
      await manager.query(
        `UPDATE sigmpp.usuario_totp
            SET ultimo_paso_usado = $2, actualizado_en = now()
          WHERE usuario_id = $1`,
        [usuarioId, paso],
      );
      return true;
    }

    const codigo = normalizarCodigoRespaldo(dto.codigo_respaldo ?? '');
    if (codigo.length !== 24) {
      return false;
    }
    const [respaldo] = await manager.query(
      `SELECT id
         FROM sigmpp.usuario_totp_codigo_respaldo
        WHERE usuario_id = $1 AND codigo_hash = $2 AND usado_en IS NULL
        FOR UPDATE`,
      [usuarioId, this.hashSecreto(codigo)],
    );
    if (!respaldo) {
      return false;
    }
    const [consumido] = await manager.query(
      `UPDATE sigmpp.usuario_totp_codigo_respaldo
          SET usado_en = now()
        WHERE id = $1 AND usado_en IS NULL
        RETURNING id`,
      [respaldo.id],
    );
    return Boolean(consumido);
  }

  async solicitarRecuperacionLegada(
    dto: SolicitarRecuperacionLegadaDto,
    contexto?: ContextoTraza,
  ) {
    const respuesta = {
      solicitado: true,
      expira_en: RECUPERACION_VIGENCIA_SEGUNDOS,
      mensaje:
        'Si los datos coinciden con una cuenta activa, se envió una solicitud de aprobación al correo de seguridad.',
    };

    if (!this.smtpConfigurado) {
      throw new ServiceUnavailableException(
        'El envío de correo de seguridad no está configurado. Contacte al administrador del sistema.',
      );
    }
    if (dto.password !== dto.confirmacion) {
      throw new BadRequestException('Las contraseñas no coinciden');
    }

    const cedula = dto.cedula.replace(/\D/g, '');
    const variantesTelefono = this.variantesTelefono(dto.telefono);
    const [cuenta] = await this.dataSource.query(
      `SELECT u.id, u.activo, u.rol::text AS rol,
              u.correo_recuperacion_verificado_en,
              EXISTS (
                SELECT 1 FROM sigmpp.usuario_totp t
                 WHERE t.usuario_id = u.id AND t.habilitado_en IS NOT NULL
              ) AS totp_habilitado
         FROM sigmpp.persona p
         JOIN sigmpp.usuario u ON u.persona_id = p.id
        WHERE p.cedula_hash = $1
          AND regexp_replace(coalesce(p.telefono, ''), '\D', '', 'g') = ANY($2::text[])
        LIMIT 1`,
      [this.crypto.blindIndex(cedula), variantesTelefono],
    );
    if (
      !cuenta?.activo ||
      (ROLES_CON_TOTP.has(cuenta.rol as Rol)
        ? Boolean(cuenta.totp_habilitado)
        : Boolean(cuenta.correo_recuperacion_verificado_en))
    ) {
      await this.registrarTraza({
        usuarioId: cuenta?.id ?? null,
        accion: 'RECUPERACION_SOLICITADA',
        resultado: 'FALLIDO',
        detalle: 'Solicitud sin coincidencia de datos, cuenta inactiva o factor privilegiado habilitado.',
        contexto: { ip: null, userAgent: null, requestId: contexto?.requestId ?? null },
      });
      return respuesta;
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const token = randomBytes(32).toString('hex');
    const expiraEn = new Date(Date.now() + RECUPERACION_VIGENCIA_SEGUNDOS * 1000);
    const identificadorHash = this.hashIdentificadorLogin(cedula, contexto?.ip);

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE sigmpp.recuperacion_sesion
            SET usado = true
          WHERE usuario_id = $1 AND usado = false`,
        [cuenta.id],
      );
      await manager.query(
        `INSERT INTO sigmpp.recuperacion_sesion
           (usuario_id, password_hash, token_hash, identificador_hash, expira_en)
         VALUES ($1, $2, $3, $4, $5)`,
        [cuenta.id, passwordHash, this.hashSecreto(token), identificadorHash, expiraEn],
      );
    });

    const enlace =
      `${this.urlPublicaApi}/api/v1/auth/recuperacion/aprobar` +
      `#token=${encodeURIComponent(token)}`;
    try {
      await this.enviarEnlaceRecuperacion(
        this.destinoSeguridad,
        enlace,
        this.crypto.maskDocument(cedula),
      );
    } catch (error) {
      this.logger.error(
        `No se pudo enviar la recuperación: ${error instanceof Error ? error.name : 'Error'}`,
      );
      throw new ServiceUnavailableException(
        'No fue posible enviar la solicitud de recuperación. Intente nuevamente.',
      );
    }

    await this.registrarTraza({
      usuarioId: cuenta.id,
      accion: 'RECUPERACION_SOLICITADA',
      resultado: 'PENDIENTE',
      detalle: 'Solicitud de cambio de clave pendiente de aprobación por correo de seguridad.',
      contexto: { ip: null, userAgent: null, requestId: contexto?.requestId ?? null },
    });
    return respuesta;
  }

  async aprobarRecuperacion(
    token: string | undefined,
    contexto?: ContextoTraza,
  ): Promise<ResultadoAprobacionAdmin> {
    const valor = token?.trim().toLowerCase() ?? '';
    if (!/^[0-9a-f]{64}$/.test(valor)) {
      return {
        ok: false,
        titulo: 'Enlace no válido',
        mensaje: 'El enlace de recuperación está incompleto o no es válido.',
      };
    }

    const resultado = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [valor]);
      const [fila] = await manager.query(
        `SELECT r.id, r.usuario_id, r.password_hash, r.identificador_hash,
                r.expira_en, r.usado, u.rol::text AS rol, u.activo,
                u.correo_recuperacion_verificado_en,
                EXISTS (
                  SELECT 1 FROM sigmpp.usuario_totp t
                   WHERE t.usuario_id = u.id AND t.habilitado_en IS NOT NULL
                ) AS totp_habilitado
           FROM sigmpp.recuperacion_sesion r
           JOIN sigmpp.usuario u ON u.id = r.usuario_id
          WHERE r.token_hash = $1
          ORDER BY r.creado_en DESC
          LIMIT 1
          FOR UPDATE OF r, u`,
        [this.hashSecreto(valor)],
      );

      if (!fila) {
        return {
          ok: false as const,
          titulo: 'Enlace no reconocido',
          mensaje: 'No existe una solicitud asociada a este enlace. Solicite una nueva recuperación.',
        };
      }
      if (fila.usado) {
        return {
          ok: false as const,
          titulo: 'Enlace ya utilizado',
          mensaje: 'Esta recuperación ya fue aprobada. El enlace no puede usarse nuevamente.',
        };
      }
      if (
        !fila.password_hash ||
        !fila.activo ||
        (ROLES_CON_TOTP.has(fila.rol as Rol)
          ? Boolean(fila.totp_habilitado)
          : Boolean(fila.correo_recuperacion_verificado_en))
      ) {
        await manager.query(
          `UPDATE sigmpp.recuperacion_sesion SET usado = true WHERE id = $1`,
          [fila.id],
        );
        return {
          ok: false as const,
          titulo: 'Enlace no disponible',
          mensaje: 'La solicitud no está disponible para este flujo. Inicie una recuperación nueva.',
          usuarioId: fila.usuario_id as string,
        };
      }
      if (new Date(fila.expira_en).getTime() < Date.now()) {
        await manager.query(
          `UPDATE sigmpp.recuperacion_sesion SET usado = true WHERE id = $1`,
          [fila.id],
        );
        return {
          ok: false as const,
          titulo: 'Enlace expirado',
          mensaje: 'El enlace de recuperación expiró. Solicite una nueva recuperación.',
        };
      }

      await manager.query(
        `UPDATE sigmpp.recuperacion_sesion
            SET usado = true, aprobado_en = now()
          WHERE id = $1`,
        [fila.id],
      );
      await manager.query(
        `UPDATE sigmpp.usuario
            SET password_hash = $1, credencial_cambiada_en = now()
          WHERE id = $2 AND activo = true`,
        [fila.password_hash, fila.usuario_id],
      );
      await manager.query(
        `UPDATE sigmpp.usuario_sesion
            SET revocada_en = COALESCE(revocada_en, now())
          WHERE usuario_id = $1 AND cerrada_en IS NULL AND revocada_en IS NULL`,
        [fila.usuario_id],
      );
      await manager.query(`DELETE FROM sigmpp.login_bloqueo WHERE usuario_id = $1`, [
        fila.usuario_id,
      ]);
      return {
        ok: true as const,
        titulo: 'Clave actualizada',
        mensaje:
          'La clave fue cambiada correctamente. Las sesiones anteriores quedaron revocadas. Ingrese con su cédula y la nueva clave.',
        usuarioId: fila.usuario_id as string,
      };
    });

    await this.registrarTraza({
      usuarioId: resultado.usuarioId ?? null,
      accion: resultado.ok ? 'RECUPERACION_APROBADA' : 'RECUPERACION_APROBACION_FALLIDA',
      resultado: resultado.ok ? 'OK' : 'FALLIDO',
      detalle: resultado.ok ? 'Cambio de clave aprobado desde enlace de seguridad.' : resultado.titulo,
      contexto,
    });
    return resultado;
  }

  async solicitarPermisoAdmin(email: string, password: string) {
    const usuario = await this.usuarios.findOne({
      where: { email: email.trim().toLowerCase() },
    });

    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    if (!ROLES_CON_DESAFIO_SUPER_ADMIN.has(usuario.rol)) {
      throw new BadRequestException(
        'Esta cuenta no requiere un permiso de acceso administrativo.',
      );
    }

    const valida = await bcrypt.compare(password, usuario.passwordHash);
    if (!valida) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    return this.emitirPermisoAdmin({ id: usuario.id, email: usuario.email });
  }

  async verificarPermisoAdmin(email: string, codigo: string) {
    const usuario = await this.usuarios.findOne({
      where: { email: email.trim().toLowerCase() },
    });
    if (
      !usuario ||
      !usuario.activo ||
      !ROLES_CON_DESAFIO_SUPER_ADMIN.has(usuario.rol)
    ) {
      throw new UnauthorizedException('Solicitud de acceso no válida');
    }

    const resultado = await this.dataSource.transaction(async (manager) => {
      const [solicitud] = await manager.query(
        `SELECT id, codigo_hash, expira_en, intentos
           FROM sigmpp.solicitud_acceso_admin
          WHERE usuario_id = $1 AND usado = false
          ORDER BY creado_en DESC
          LIMIT 1
          FOR UPDATE`,
        [usuario.id],
      );
      if (!solicitud) {
        return {
          ok: false as const,
          mensaje: 'No existe una solicitud de acceso vigente. Solicite un nuevo permiso.',
        };
      }
      if (new Date(solicitud.expira_en).getTime() < Date.now()) {
        await manager.query(
          `UPDATE sigmpp.solicitud_acceso_admin SET usado = true WHERE id = $1`,
          [solicitud.id],
        );
        return { ok: false as const, mensaje: 'El permiso de acceso expiró. Solicite uno nuevo.' };
      }
      if (Number(solicitud.intentos) >= MAX_INTENTOS_CODIGO) {
        await manager.query(
          `UPDATE sigmpp.solicitud_acceso_admin SET usado = true WHERE id = $1`,
          [solicitud.id],
        );
        return {
          ok: false as const,
          mensaje: 'Se superó el número de intentos permitidos. Solicite un nuevo permiso.',
        };
      }

      const recibido = Buffer.from(this.hashSecreto(codigo.trim()), 'hex');
      const esperado = Buffer.from(String(solicitud.codigo_hash), 'hex');
      if (!this.coincideHash(esperado, recibido)) {
        const intentos = Number(solicitud.intentos) + 1;
        await manager.query(
          `UPDATE sigmpp.solicitud_acceso_admin
              SET intentos = $2, usado = $3
            WHERE id = $1`,
          [solicitud.id, intentos, intentos >= MAX_INTENTOS_CODIGO],
        );
        return {
          ok: false as const,
          mensaje: `Código de verificación incorrecto. Intentos restantes: ${Math.max(
            MAX_INTENTOS_CODIGO - intentos,
            0,
          )}.`,
        };
      }

      await manager.query(
        `UPDATE sigmpp.solicitud_acceso_admin
            SET usado = true
          WHERE id = $1`,
        [solicitud.id],
      );
      return { ok: true as const };
    });

    if (!resultado.ok) {
      throw new UnauthorizedException(resultado.mensaje);
    }
    await this.usuarios.update(usuario.id, { ultimoAcceso: new Date() });

    return this.construirSesion({
      id: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
      municipio_id: usuario.municipioId,
    });
  }

  async listarUsuarios(actor: AuthUser) {
    this.assertSuperAdmin(actor);
    const filas: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT u.id, u.email, u.rol, u.municipio_id, u.circuito_comunal, u.comuna,
              m.nombre AS municipio,
              p.nombres, p.apellidos, p.cedula_enc, p.telefono AS persona_telefono,
              u.activo, u.ultimo_acceso, u.creado_en,
              COALESCE(
                array_agg(DISTINCT s.id) FILTER (WHERE s.id IS NOT NULL),
                ARRAY[]::uuid[]
              ) AS sala_ids,
              COALESCE(
                string_agg(DISTINCT s.nombre, ', ') FILTER (WHERE s.nombre IS NOT NULL),
                ''
              ) AS salas
         FROM sigmpp.usuario u
         LEFT JOIN sigmpp.municipio m ON m.id = u.municipio_id
         LEFT JOIN sigmpp.persona p ON p.id = u.persona_id
          LEFT JOIN sigmpp.usuario_alcance ua ON ua.usuario_id = u.id
          LEFT JOIN sigmpp.sala_gobierno s ON s.id = ua.sala_id
         WHERE (u.activo = true
            OR u.email <> ('eliminado-' || u.id::text || '@invalid.local'))
          AND ($1 = 'SUPER_ADMIN' OR u.rol <> 'SUPER_ADMIN')
         GROUP BY u.id, u.circuito_comunal, u.comuna, m.nombre, p.nombres, p.apellidos, p.cedula_enc, p.telefono
        ORDER BY u.creado_en DESC, u.email`,
      [actor.rol],
    );

    return filas.map((fila) => {
      const { cedula_enc: cedulaEnc, nombres, apellidos, persona_telefono, ...resto } = fila;
      const nombre = [nombres, apellidos]
        .filter((parte) => Boolean(parte && String(parte).trim()))
        .join(' ')
        .trim();
      return {
        ...resto,
        nombre: nombre || null,
        cedula: this.cedulaEnmascarada(cedulaEnc as Buffer | null),
        telefono: (persona_telefono as string | null) ?? null,
      };
    });
  }

  async obtenerOpcionesUsuarios(actor: AuthUser) {
    this.assertSuperAdmin(actor);
    const [municipios, salas] = await Promise.all([
      this.dataSource.query(
        `SELECT id, nombre
           FROM sigmpp.municipio
          ORDER BY nombre`,
      ),
      this.dataSource.query(
        `SELECT s.id, s.nombre, s.codigo, m.id AS municipio_id, m.nombre AS municipio
           FROM sigmpp.sala_gobierno s
           JOIN sigmpp.parroquia p ON p.id = s.parroquia_id
           JOIN sigmpp.municipio m ON m.id = p.municipio_id
          WHERE s.activa = true
          ORDER BY m.nombre, s.nombre`,
      ),
    ]);
    return { municipios, salas };
  }

  async listarTraza(filtros: FiltrosTrazaDto, actor: AuthUser) {
    this.assertSuperAdmin(actor);
    const condiciones: string[] = [];
    const params: unknown[] = [];

    if (actor.rol !== 'SUPER_ADMIN') {
      condiciones.push(
        `NOT EXISTS (
           SELECT 1 FROM sigmpp.usuario privileged
            WHERE privileged.rol = 'SUPER_ADMIN'
              AND (privileged.id = t.usuario_id OR privileged.id = t.actor_id)
         )`,
      );
    }

    if (filtros.accion) {
      params.push(filtros.accion);
      condiciones.push(`t.accion = $${params.length}`);
    }

    const buscar = filtros.buscar?.trim();
    if (buscar) {
      params.push(`%${buscar}%`);
      const p = params.length;
      condiciones.push(
        `(t.email ILIKE $${p} OR t.nombre ILIKE $${p} OR t.detalle ILIKE $${p} OR t.user_agent ILIKE $${p})`,
      );
    }

    if (filtros.usuario_id) {
      params.push(filtros.usuario_id);
      const p = params.length;
      condiciones.push(`(t.usuario_id = $${p}::uuid OR t.actor_id = $${p}::uuid)`);
    }

    if (filtros.session_id) {
      params.push(filtros.session_id);
      condiciones.push(`t.sesion_id = $${params.length}::uuid`);
    }

    if (filtros.desde) {
      params.push(filtros.desde);
      condiciones.push(`t.creado_en >= $${params.length}::date`);
    }

    if (filtros.hasta) {
      params.push(filtros.hasta);
      condiciones.push(`t.creado_en < ($${params.length}::date + interval '1 day')`);
    }

    const donde = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';
    const limite = Math.min(Math.max(filtros.limite ?? 200, 1), 500);
    const offset = Math.min(Math.max(filtros.offset ?? 0, 0), 10000);

    const [resumen] = await this.dataSource.query(
      `SELECT count(*)::int AS total
         FROM sigmpp.usuario_traza t
         ${donde}`,
      params,
    );

    const items = await this.dataSource.query(
      `SELECT t.id::text AS id,
              t.usuario_id,
              t.actor_id,
              t.email,
              t.nombre,
              t.accion,
              t.resultado,
              t.detalle,
              t.modulo,
              t.recurso_id,
              t.sesion_id,
              t.request_id,
              host(t.ip) AS ip,
              t.user_agent,
              t.creado_en,
              COALESCE(
                NULLIF(trim(concat_ws(' ', p.nombres, p.apellidos)), ''),
                t.nombre,
                t.email
              ) AS usuario_nombre,
              COALESCE(
                NULLIF(trim(concat_ws(' ', a.nombres, a.apellidos)), ''),
                au.email
              ) AS actor_nombre,
              u.email AS usuario_email,
              au.email AS actor_email,
              COALESCE(t.actor_rol, au.rol::text) AS actor_rol
         FROM sigmpp.usuario_traza t
         LEFT JOIN sigmpp.usuario u ON u.id = t.usuario_id
         LEFT JOIN sigmpp.persona p ON p.id = u.persona_id
         LEFT JOIN sigmpp.usuario au ON au.id = t.actor_id
         LEFT JOIN sigmpp.persona a ON a.id = au.persona_id
         ${donde}
        ORDER BY t.creado_en DESC, t.id DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limite, offset],
    );

    const acciones: Array<{ accion: string; total: number }> = await this.dataSource.query(
      `SELECT t.accion, count(*)::int AS total
         FROM sigmpp.usuario_traza t
         ${donde}
        GROUP BY t.accion
        ORDER BY total DESC, t.accion ASC`,
      params,
    );

    return { items, total: resumen?.total ?? 0, limite, offset, acciones };
  }

  async crearUsuario(dto: CreateUsuarioDto, actor: AuthUser, contexto?: ContextoTraza) {
    this.assertSuperAdmin(actor);
    const datosPersonalesRecibidos = [dto.nombres, dto.apellidos, dto.cedula, dto.telefono];
    let datosPersonales: {
      nombres: string;
      apellidos: string;
      cedula: string;
      telefono: string;
    } | null = null;
    if (actor.rol === 'SUPER_ADMIN') {
      const nombres = dto.nombres?.trim();
      const apellidos = dto.apellidos?.trim();
      const cedula = dto.cedula?.replace(/\D/g, '');
      const telefono = dto.telefono?.trim();
      if (!nombres || !apellidos || !cedula || !telefono) {
        throw new BadRequestException('Complete los datos personales del usuario');
      }
      if (dto.password !== dto.confirmacion) {
        throw new BadRequestException('Las contraseñas no coinciden');
      }
      datosPersonales = { nombres, apellidos, cedula, telefono };
    } else if (
      datosPersonalesRecibidos.some((valor) => valor !== undefined) ||
      dto.confirmacion !== undefined
    ) {
      throw new ForbiddenException(
        'Solo SUPER USUARIO puede registrar datos personales en esta operación',
      );
    }

    const email = dto.email.trim().toLowerCase();
    let municipioId = dto.municipio_id ?? null;
    const salaIds = dto.sala_ids ?? [];
    let circuitoComunal = dto.circuito_comunal?.trim() || null;
    let comuna = dto.comuna?.trim() || null;
    const esEstadal = dto.rol === 'CONSULTOR_ESTADAL';
    const esMunicipal = dto.rol === 'CONSULTOR_MUNICIPAL';
    const esComunal = dto.rol === 'CONSULTOR_COMUNAL';

    if (dto.rol === 'ADMIN_CFG' || dto.rol === 'SUPER_ADMIN' || esEstadal) {
      if (salaIds.length > 0) {
        throw new BadRequestException('Este rol no se asigna a salas');
      }
      municipioId = null;
      circuitoComunal = null;
      comuna = null;
    }
    if (esMunicipal) {
      if (municipioId === null || salaIds.length > 0) {
        throw new BadRequestException(
          'El consultor municipal requiere un municipio y no se asigna a salas',
        );
      }
      circuitoComunal = null;
      comuna = null;
    }
    if (esComunal) {
      if (municipioId === null || !comuna || salaIds.length > 0) {
        throw new BadRequestException(
          'El consultor comunal requiere municipio y comuna, y no se asigna a salas',
        );
      }
      circuitoComunal = circuitoComunal ?? 'NO APLICA';
    }
    if (dto.rol === 'COORDINADOR_MUNICIPAL' && (municipioId === null || salaIds.length > 0)) {
      throw new BadRequestException(
        'El coordinador requiere un municipio y no se asigna a salas',
      );
    }
    if (
      (dto.rol === 'RESPONSABLE_SALA' || dto.rol === 'SISTEMATIZADOR') &&
      (municipioId !== null || salaIds.length === 0)
    ) {
      throw new BadRequestException(
        'El responsable y el sistematizador requieren al menos una sala asignada',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      const creado = await this.dataSource.transaction(async (manager) => {
        if (municipioId !== null) {
          const [municipio] = await manager.query(
            'SELECT 1 FROM sigmpp.municipio WHERE id = $1',
            [municipioId],
          );
          if (!municipio) {
            throw new BadRequestException('El municipio seleccionado no existe');
          }
        }

        if (salaIds.length > 0) {
          const salas: Array<{ id: string }> = await manager.query(
            `SELECT id
               FROM sigmpp.sala_gobierno
              WHERE id = ANY($1::uuid[]) AND activa = true`,
            [salaIds],
          );
          if (salas.length !== salaIds.length) {
            throw new BadRequestException('Una o más salas no existen o están inactivas');
          }
        }

        let personaId: string | null = null;
        if (datosPersonales) {
          const [persona] = await manager.query(
            `INSERT INTO sigmpp.persona (cedula_enc, cedula_hash, nombres, apellidos, telefono)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
            [
              this.crypto.encrypt(datosPersonales.cedula),
              this.crypto.blindIndex(datosPersonales.cedula),
              datosPersonales.nombres,
              datosPersonales.apellidos,
              datosPersonales.telefono,
            ],
          );
          personaId = persona.id;
        }

        const [usuario] = await manager.query(
          `INSERT INTO sigmpp.usuario
             (email, correo_recuperacion, password_hash, rol, persona_id,
              municipio_id, circuito_comunal, comuna, activo)
           VALUES ($1, $2, $3, $4::sigmpp.rol_usuario, $5, $6, $7, $8, true)
           RETURNING ${USUARIO_SEGURO}`,
          [
            email,
            dto.correo_recuperacion.trim().toLowerCase(),
            passwordHash,
            dto.rol,
            personaId,
            municipioId,
            circuitoComunal,
            comuna,
          ],
        );

        for (const salaId of salaIds) {
          await manager.query(
            `INSERT INTO sigmpp.usuario_alcance (usuario_id, sala_id)
             VALUES ($1, $2)`,
            [usuario.id, salaId],
          );
        }

        return { ...usuario, sala_ids: salaIds };
      });

      await this.registrarTraza({
        usuarioId: creado.id,
        actorId: actor.sub,
        email: creado.email,
        accion: 'USUARIO_CREADO',
        resultado: 'OK',
        detalle:
          `Rol ${dto.rol}` +
          (municipioId !== null ? `; municipio ${municipioId}` : '') +
          (salaIds.length > 0 ? `; ${salaIds.length} sala(s)` : ''),
        contexto: contextoConActor(contexto, actor.rol),
      });

      return creado;
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        throw new ConflictException('Ya existe una cuenta con ese correo o documento de identidad');
      }
      throw error;
    }
  }

  async cambiarEstadoUsuario(
    actor: AuthUser,
    usuarioId: string,
    dto: CambiarEstadoUsuarioDto,
    contexto?: ContextoTraza,
  ) {
    this.assertSuperAdmin(actor);
    const resultado = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock($1)`, [72160411]);
      const [usuario] = await manager.query(
        `SELECT id, email, rol, activo
           FROM sigmpp.usuario
          WHERE id = $1
          FOR UPDATE`,
        [usuarioId],
      );
      if (!usuario) {
        throw new NotFoundException('Usuario no encontrado');
      }
      if (actor.sub !== usuarioId && actor.rol !== 'SUPER_ADMIN' &&
          (usuario.rol === 'ADMIN_CFG' || usuario.rol === 'SUPER_ADMIN')) {
        throw new ForbiddenException('Solo SUPER USUARIO puede gestionar cuentas privilegiadas');
      }
      if (actor.sub === usuarioId && !dto.activo) {
        throw new BadRequestException('No puede desactivar su propia cuenta');
      }
      if (usuario.rol === 'ADMIN_CFG' && usuario.activo && !dto.activo) {
        const [admins] = await manager.query(
          `SELECT count(*)::int AS total
             FROM sigmpp.usuario
            WHERE rol = 'ADMIN_CFG' AND activo = true`,
        );
        if (admins.total <= 1) {
          throw new ConflictException('No se puede desactivar el último administrador activo');
        }
      }
      if (usuario.rol === 'SUPER_ADMIN' && usuario.activo && !dto.activo) {
        const [superAdmins] = await manager.query(
          `SELECT count(*)::int AS total
             FROM sigmpp.usuario
            WHERE rol = 'SUPER_ADMIN' AND activo = true`,
        );
        if (superAdmins.total <= 1) {
          throw new ConflictException('No se puede desactivar el último SUPER USUARIO activo');
        }
      }
      const [actualizado] = await manager.query(
        `UPDATE sigmpp.usuario
            SET activo = $2
          WHERE id = $1
          RETURNING ${USUARIO_SEGURO}`,
        [usuarioId, dto.activo],
      );
      if (!dto.activo) {
        await manager.query(
          `UPDATE sigmpp.usuario_sesion
              SET revocada_en = COALESCE(revocada_en, now())
            WHERE usuario_id = $1 AND cerrada_en IS NULL AND revocada_en IS NULL`,
          [usuarioId],
        );
      }
      return {
        actualizado,
        email: usuario.email as string,
        rol: usuario.rol as Rol,
        estadoAnterior: usuario.activo as boolean,
      };
    });

    await this.registrarTraza({
      usuarioId,
      actorId: actor.sub,
      email: resultado.email,
      accion: dto.activo ? 'USUARIO_ACTIVADO' : 'USUARIO_DESACTIVADO',
      resultado: 'OK',
      detalle:
        `Rol ${resultado.rol}; estado anterior: ` +
        `${resultado.estadoAnterior ? 'activo' : 'inactivo'}`,
      contexto: contextoConActor(contexto, actor.rol),
    });

    return resultado.actualizado;
  }

  async eliminarUsuario(
    actor: AuthUser,
    usuarioId: string,
    contexto?: ContextoTraza,
  ) {
    this.assertSuperAdmin(actor);
    const hashInvalido = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
    const emailAnonimo = `eliminado-${usuarioId}@invalid.local`;
    const resultado = await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock($1)`, [72160411]);
      const [usuario] = await manager.query(
        `SELECT id, email, rol, activo, persona_id
           FROM sigmpp.usuario
          WHERE id = $1
          FOR UPDATE`,
        [usuarioId],
      );
      if (!usuario) {
        throw new NotFoundException('Usuario no encontrado');
      }
      if (actor.sub !== usuarioId && actor.rol !== 'SUPER_ADMIN' &&
          (usuario.rol === 'ADMIN_CFG' || usuario.rol === 'SUPER_ADMIN')) {
        throw new ForbiddenException('Solo SUPER USUARIO puede gestionar cuentas privilegiadas');
      }
      if (actor.sub === usuarioId) {
        throw new BadRequestException('No puede eliminar su propia cuenta');
      }
      if (!usuario.activo && usuario.email === emailAnonimo) {
        return { rol: usuario.rol as Rol, yaEliminado: true };
      }
      if (usuario.rol === 'ADMIN_CFG' && usuario.activo) {
        const [admins] = await manager.query(
          `SELECT count(*)::int AS total
             FROM sigmpp.usuario
            WHERE rol = 'ADMIN_CFG' AND activo = true`,
        );
        if (admins.total <= 1) {
          throw new ConflictException('No se puede eliminar el último administrador activo');
        }
      }
      if (usuario.rol === 'SUPER_ADMIN' && usuario.activo) {
        const [superAdmins] = await manager.query(
          `SELECT count(*)::int AS total
             FROM sigmpp.usuario
            WHERE rol = 'SUPER_ADMIN' AND activo = true`,
        );
        if (superAdmins.total <= 1) {
          throw new ConflictException('No se puede eliminar el último SUPER USUARIO activo');
        }
      }

      const personaId = usuario.persona_id as string | null;
      if (personaId) {
        const [referencias] = await manager.query(
          `SELECT
             EXISTS (SELECT 1 FROM sigmpp.usuario WHERE persona_id = $1 AND id <> $2) OR
             EXISTS (SELECT 1 FROM sigmpp.sala_gobierno
                      WHERE responsable_id = $1 OR sistematizador_id = $1) OR
             EXISTS (SELECT 1 FROM sigmpp.proyecto
                      WHERE responsable_id = $1 OR sistematizador_id = $1) AS referenciada`,
          [personaId, usuarioId],
        );
        if (!referencias.referenciada) {
          await manager.query(
            `UPDATE sigmpp.persona
                SET cedula_enc = NULL,
                    cedula_hash = NULL,
                    nombres = 'USUARIO',
                    apellidos = 'ELIMINADO',
                    telefono = NULL,
                    correo = NULL
              WHERE id = $1`,
            [personaId],
          );
        }
      }

      await manager.query(`DELETE FROM sigmpp.usuario_alcance WHERE usuario_id = $1`, [usuarioId]);
      await manager.query(
        `UPDATE sigmpp.solicitud_acceso_admin
            SET usado = true, expira_en = now()
          WHERE usuario_id = $1 AND usado = false`,
        [usuarioId],
      );
      await manager.query(
        `UPDATE sigmpp.aprobacion_sesion_admin
            SET usado = true, estado = 'CANCELADA', resuelto_en = now()
          WHERE usuario_id = $1 AND estado = 'PENDIENTE'`,
        [usuarioId],
      );
      await manager.query(
        `UPDATE sigmpp.usuario_sesion
            SET revocada_en = COALESCE(revocada_en, now())
          WHERE usuario_id = $1 AND cerrada_en IS NULL AND revocada_en IS NULL`,
        [usuarioId],
      );
      await manager.query(
        `UPDATE sigmpp.usuario
            SET activo = false,
                email = $2,
                password_hash = $3,
                persona_id = NULL,
                municipio_id = NULL,
                circuito_comunal = NULL,
                comuna = NULL,
                mfa_secret_enc = NULL,
                ultimo_acceso = NULL
          WHERE id = $1`,
        [usuarioId, emailAnonimo, hashInvalido],
      );

      return { rol: usuario.rol as Rol, yaEliminado: false };
    });

    await this.registrarTraza({
      usuarioId,
      actorId: actor.sub,
      accion: 'USUARIO_ELIMINADO',
      resultado: 'OK',
      detalle:
        `Rol ${resultado.rol}; borrado lógico anonimizado` +
        (resultado.yaEliminado ? ' (repetido)' : ''),
      contexto: contextoConActor(contexto, actor.rol),
    });

    return { id: usuarioId, eliminado: true };
  }
}
