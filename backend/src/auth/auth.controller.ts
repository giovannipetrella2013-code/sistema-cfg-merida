import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuditActivity } from '../common/activity-audit';
import { AuthUser, CurrentUser, Public, Roles } from '../common/auth-user';
import { RequestConContexto } from '../common/request-context';
import { AuthService, ResultadoAprobacionAdmin } from './auth.service';
import {
  ActualizarCorreoRecuperacionDto,
  AprobarRecuperacionDto,
  CambiarEstadoUsuarioDto,
  CompletarRecuperacionDto,
  ConfirmarTotpDto,
  CrearSesionDto,
  CreateUsuarioDto,
  FiltrosSolicitudesSesionDto,
  FiltrosTrazaDto,
  LoginDto,
  IniciarTotpDto,
  RechazarSolicitudSesionDto,
  SolicitarRecuperacionDto,
  SolicitarRecuperacionLegadaDto,
  SolicitarPermisoAdminDto,
  VerificarPermisoAdminDto,
  VerificarCorreoRecuperacionDto,
} from './dtos';

function contextoDesde(request: Request) {
  const agente = request.headers['user-agent'];
  const contexto = request as Request & RequestConContexto;
  return {
    ip: request.ip ?? null,
    userAgent: typeof agente === 'string' ? agente.slice(0, 512) : null,
    requestId: contexto.requestId ?? null,
    sessionId: contexto.user?.sessionId ?? null,
    actorRole: contexto.user?.rol ?? null,
  };
}

function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function paginaAprobacion(resultado: ResultadoAprobacionAdmin): string {
  const color = resultado.ok ? '#0f7b52' : '#b42318';
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SIGMPP · ${escaparHtml(resultado.titulo)}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #0f172a; }
    main { max-width: 32rem; margin: 2rem; padding: 2rem; background: #fff; border-radius: 1rem;
      box-shadow: 0 12px 32px rgba(15, 23, 42, .12); border-top: 5px solid ${color}; }
    h1 { font-size: 1.35rem; margin: 0 0 .75rem; color: ${color}; }
    p { line-height: 1.6; font-size: .95rem; margin: 0; }
    small { display: block; margin-top: 1.5rem; color: #64748b; }
  </style>
</head>
<body>
  <main>
    <h1>${escaparHtml(resultado.titulo)}</h1>
    <p>${escaparHtml(resultado.mensaje)}</p>
    <small>SIGMPP · Consejo Federal de Gobierno · Estado Bolivariano de Mérida</small>
  </main>
</body>
</html>`;
}

const SCRIPT_RECUPERACION = [
  "const destino = document.getElementById('resultado');",
  "const boton = document.getElementById('confirmar');",
  "const estado = document.getElementById('estado');",
  "const token = new URLSearchParams(location.hash.slice(1)).get('token') ?? '';",
  "if (!/^[0-9a-f]{64}$/.test(token)) {",
  "  estado.textContent = 'El enlace de recuperación no es válido.';",
  "  boton.disabled = true;",
  "} else {",
  "  history.replaceState(null, '', location.pathname + location.search);",
  "  boton.addEventListener('click', async () => {",
  "    boton.disabled = true;",
  "    estado.textContent = 'Procesando la solicitud…';",
  "    try {",
  "      const respuesta = await fetch('/api/v1/auth/recuperacion/aprobar', {",
  "        method: 'POST',",
  "        headers: { 'Content-Type': 'application/json' },",
  "        body: JSON.stringify({ token })",
  "      });",
  "      if (!respuesta.ok) {",
  "        const requestId = respuesta.headers.get('X-Request-Id');",
  "        estado.textContent = 'No se pudo aprobar el cambio de clave.' + (requestId ? ' Referencia: ' + requestId : '');",
  "        return;",
  "      }",
  "      const pagina = new DOMParser().parseFromString(await respuesta.text(), 'text/html');",
  "      const titulo = pagina.querySelector('h1')?.textContent?.trim();",
  "      const mensaje = pagina.querySelector('main p')?.textContent?.trim();",
  "      if (!titulo || !mensaje) {",
  "        estado.textContent = 'El sistema devolvió una respuesta inesperada. Solicite un nuevo enlace.';",
  "        return;",
  "      }",
  "      const encabezado = document.createElement('h1');",
  "      encabezado.textContent = titulo;",
  "      const parrafo = document.createElement('p');",
  "      parrafo.textContent = mensaje;",
  "      destino.replaceChildren(encabezado, parrafo);",
  "    } catch {",
  "      estado.textContent = 'No se recibió confirmación del sistema. Vuelva a abrir el enlace; si ya fue utilizado, pruebe la clave solicitada.';",
  "    }",
  "  });",
  "}",
].join('\n');

const SCRIPT_RESTABLECER_CLAVE = [
  "const formulario = document.getElementById('formulario');",
  "const estado = document.getElementById('estado');",
  "const token = new URLSearchParams(location.hash.slice(1)).get('token') ?? '';",
  "if (!/^[0-9a-f]{64}$/.test(token)) {",
  "  estado.textContent = 'El enlace no es válido. Solicite uno nuevo.';",
  "  formulario.querySelector('button[type=submit]').disabled = true;",
  "} else {",
  "  history.replaceState(null, '', location.pathname + location.search);",
  "  formulario.addEventListener('submit', async (evento) => {",
  "    evento.preventDefault();",
  "    const password = document.getElementById('password').value;",
  "    const confirmacion = document.getElementById('confirmacion').value;",
  "    const factor = document.getElementById('factor').value.trim();",
  "    if (password !== confirmacion) { estado.textContent = 'Las claves no coinciden.'; return; }",
  "    const cuerpo = { token, password, confirmacion };",
  "    if (factor) {",
  "      const tipo = document.getElementById('tipo-factor').value;",
  "      cuerpo[tipo === 'respaldo' ? 'codigo_respaldo' : 'codigo_totp'] = factor;",
  "    }",
  "    const boton = formulario.querySelector('button[type=submit]');",
  "    boton.disabled = true;",
  "    estado.textContent = 'Actualizando la clave…';",
  "    try {",
  "      const respuesta = await fetch('/api/v1/auth/recuperacion/completar', {",
  "        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo)",
  "      });",
  "      const datos = await respuesta.json();",
  "      estado.textContent = respuesta.ok ? datos.mensaje : 'No se pudo completar la recuperación. Verifique el enlace y el factor de seguridad.';",
  "      if (respuesta.ok) formulario.replaceChildren(); else boton.disabled = false;",
  "    } catch {",
  "      estado.textContent = 'No se recibió confirmación. Verifique su conexión e intente nuevamente.';",
  "      boton.disabled = false;",
  "    }",
  "  });",
  "}",
].join('\n');

const SCRIPT_VERIFICAR_CORREO = [
  "const boton = document.getElementById('confirmar');",
  "const estado = document.getElementById('estado');",
  "const token = new URLSearchParams(location.hash.slice(1)).get('token') ?? '';",
  "if (!/^[0-9a-f]{64}$/.test(token)) {",
  "  estado.textContent = 'El enlace no es válido. Solicite uno nuevo desde su cuenta.';",
  "  boton.disabled = true;",
  "} else {",
  "  history.replaceState(null, '', location.pathname + location.search);",
  "  boton.addEventListener('click', async () => {",
  "    boton.disabled = true;",
  "    estado.textContent = 'Verificando…';",
  "    try {",
  "      const respuesta = await fetch('/api/v1/auth/seguridad/correo/confirmar', {",
  "        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token })",
  "      });",
  "      const datos = await respuesta.json();",
  "      estado.textContent = respuesta.ok ? datos.mensaje : 'El enlace no es válido o expiró. Solicite uno nuevo.';",
  "    } catch {",
  "      estado.textContent = 'No se recibió confirmación. Vuelva a abrir el enlace.';",
  "      boton.disabled = false;",
  "    }",
  "  });",
  "}",
].join('\n');

function paginaRecuperacionInicial(): string {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>SIGMPP · Recuperación de clave</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #0f172a; }
    main { max-width: 32rem; margin: 2rem; padding: 2rem; background: #fff; border-radius: 1rem;
      box-shadow: 0 12px 32px rgba(15, 23, 42, .12); border-top: 5px solid #0f7b52; }
    h1 { font-size: 1.35rem; margin: 0 0 .75rem; color: #0f7b52; }
    p { line-height: 1.6; font-size: .95rem; margin: 0; }
    button { margin-top: 1.25rem; padding: .7rem 1rem; border: 0; border-radius: .5rem;
      background: #0f7b52; color: #fff; font: inherit; cursor: pointer; }
    button:disabled { opacity: .6; cursor: wait; }
    [aria-live] { margin-top: 1rem; }
  </style>
</head>
<body>
  <main id="resultado">
    <h1>Recuperación de clave</h1>
    <p>Confirme solo si usted solicitó cambiar la clave de su cuenta.</p>
    <button id="confirmar" type="button">Confirmar cambio de clave</button>
    <p id="estado" aria-live="polite"></p>
  </main>
  <script src="/api/v1/auth/recuperacion/aprobar.js"></script>
</body>
</html>`;
}

function paginaRestablecerClave(): string {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>SIGMPP · Restablecer clave</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #0f172a; }
    main { width: min(32rem, calc(100% - 2rem)); margin: 1rem; padding: 2rem; background: #fff;
      border-radius: 1rem; box-shadow: 0 12px 32px rgba(15, 23, 42, .12); }
    h1 { font-size: 1.35rem; margin: 0 0 .75rem; color: #0f7b52; }
    p { line-height: 1.6; font-size: .95rem; }
    label { display: block; margin-top: 1rem; font-size: .85rem; font-weight: 600; }
    input, select { box-sizing: border-box; width: 100%; margin-top: .35rem; padding: .7rem;
      border: 1px solid #cbd5e1; border-radius: .5rem; font: inherit; }
    button { margin-top: 1.25rem; padding: .7rem 1rem; border: 0; border-radius: .5rem;
      background: #0f7b52; color: #fff; font: inherit; cursor: pointer; }
    button:disabled { opacity: .6; cursor: wait; }
    [aria-live] { margin-top: 1rem; }
  </style>
</head>
<body>
  <main>
    <h1>Restablecer clave</h1>
    <p>SUPER_ADMIN debe confirmar TOTP o un código de respaldo. Las demás cuentas solo lo necesitan si ya activaron TOTP.</p>
    <form id="formulario">
      <label>Nueva clave<input id="password" type="password" minlength="8" maxlength="200" autocomplete="new-password" required /></label>
      <label>Confirmar nueva clave<input id="confirmacion" type="password" minlength="8" maxlength="200" autocomplete="new-password" required /></label>
      <label>Tipo de factor
        <select id="tipo-factor"><option value="totp">Código TOTP</option><option value="respaldo">Código de respaldo</option></select>
      </label>
      <label>Código de autenticación<input id="factor" type="text" inputmode="text" maxlength="48" autocomplete="one-time-code" /></label>
      <button type="submit">Actualizar clave</button>
    </form>
    <p id="estado" aria-live="polite"></p>
  </main>
  <script src="/api/v1/auth/recuperacion/restablecer.js"></script>
</body>
</html>`;
}

function paginaVerificarCorreo(): string {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>SIGMPP · Verificar correo</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f1f5f9;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #0f172a; }
    main { max-width: 32rem; margin: 2rem; padding: 2rem; background: #fff; border-radius: 1rem;
      box-shadow: 0 12px 32px rgba(15, 23, 42, .12); border-top: 5px solid #0f7b52; }
    h1 { font-size: 1.35rem; margin: 0 0 .75rem; color: #0f7b52; }
    p { line-height: 1.6; font-size: .95rem; }
    button { margin-top: 1.25rem; padding: .7rem 1rem; border: 0; border-radius: .5rem;
      background: #0f7b52; color: #fff; font: inherit; cursor: pointer; }
    button:disabled { opacity: .6; cursor: wait; }
    [aria-live] { margin-top: 1rem; }
  </style>
</head>
<body>
  <main>
    <h1>Verificar correo de recuperación</h1>
    <p>Confirme solo si solicitó registrar esta dirección en su cuenta SIGMPP.</p>
    <button id="confirmar" type="button">Confirmar correo</button>
    <p id="estado" aria-live="polite"></p>
  </main>
  <script src="/api/v1/auth/seguridad/correo/confirmar.js"></script>
</body>
</html>`;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('login')
  login(@Body() dto: LoginDto, @Req() request: Request) {
    return this.authService.login(dto.email, dto.password, contextoDesde(request));
  }

  @Public()
  @Post('sesion')
  crearSesion(@Body() dto: CrearSesionDto, @Req() request: Request) {
    return this.authService.crearSesion(dto, contextoDesde(request));
  }

  @Public()
  @Post('admin/solicitar-permiso')
  solicitarPermisoAdmin(@Body() dto: SolicitarPermisoAdminDto) {
    return this.authService.solicitarPermisoAdmin(dto.email, dto.password);
  }

  @Public()
  @Post('admin/verificar-permiso')
  verificarPermisoAdmin(@Body() dto: VerificarPermisoAdminDto) {
    return this.authService.verificarPermisoAdmin(dto.email, dto.codigo);
  }

  @Public()
  @Post('recuperacion/solicitar')
  @Header('Cache-Control', 'no-store')
  solicitarRecuperacion(@Body() dto: SolicitarRecuperacionDto, @Req() request: Request) {
    return this.authService.solicitarRecuperacion(dto, contextoDesde(request));
  }

  @Public()
  @Post('recuperacion/solicitar-legada')
  @Header('Cache-Control', 'no-store')
  solicitarRecuperacionLegada(
    @Body() dto: SolicitarRecuperacionLegadaDto,
    @Req() request: Request,
  ) {
    return this.authService.solicitarRecuperacionLegada(dto, contextoDesde(request));
  }

  @Public()
  @Get('recuperacion/aprobar')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  paginaRecuperacion() {
    return paginaRecuperacionInicial();
  }

  @Public()
  @Get('recuperacion/aprobar.js')
  @Header('Content-Type', 'application/javascript; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  scriptRecuperacion() {
    return SCRIPT_RECUPERACION;
  }

  @Public()
  @Post('recuperacion/aprobar')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async aprobarRecuperacion(@Body() dto: AprobarRecuperacionDto, @Req() request: Request) {
    const resultado = await this.authService.aprobarRecuperacion(dto.token, contextoDesde(request));
    return paginaAprobacion(resultado);
  }

  @Public()
  @Get('recuperacion/restablecer')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  paginaRestablecerClave() {
    return paginaRestablecerClave();
  }

  @Public()
  @Get('recuperacion/restablecer.js')
  @Header('Content-Type', 'application/javascript; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  scriptRestablecerClave() {
    return SCRIPT_RESTABLECER_CLAVE;
  }

  @Public()
  @Post('recuperacion/completar')
  @Header('Cache-Control', 'no-store')
  completarRecuperacion(@Body() dto: CompletarRecuperacionDto, @Req() request: Request) {
    return this.authService.completarRecuperacion(dto, contextoDesde(request));
  }

  @Get('seguridad')
  @Header('Cache-Control', 'no-store')
  seguridadCuenta(@CurrentUser() user: AuthUser) {
    return this.authService.estadoSeguridad(user);
  }

  @Post('seguridad/correo')
  @Header('Cache-Control', 'no-store')
  actualizarCorreoRecuperacion(
    @CurrentUser() user: AuthUser,
    @Body() dto: ActualizarCorreoRecuperacionDto,
  ) {
    return this.authService.actualizarCorreoRecuperacion(user, dto);
  }

  @Public()
  @Get('seguridad/correo/confirmar')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  paginaVerificarCorreoRecuperacion() {
    return paginaVerificarCorreo();
  }

  @Public()
  @Get('seguridad/correo/confirmar.js')
  @Header('Content-Type', 'application/javascript; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  scriptVerificarCorreoRecuperacion() {
    return SCRIPT_VERIFICAR_CORREO;
  }

  @Public()
  @Post('seguridad/correo/confirmar')
  @Header('Cache-Control', 'no-store')
  confirmarCorreoRecuperacion(@Body() dto: VerificarCorreoRecuperacionDto) {
    return this.authService.confirmarCorreoRecuperacion(dto);
  }

  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  @Post('seguridad/totp/iniciar')
  @Header('Cache-Control', 'no-store')
  iniciarTotp(@CurrentUser() user: AuthUser, @Body() dto: IniciarTotpDto) {
    return this.authService.iniciarTotp(user, dto);
  }

  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  @Post('seguridad/totp/confirmar')
  @Header('Cache-Control', 'no-store')
  confirmarTotp(@CurrentUser() user: AuthUser, @Body() dto: ConfirmarTotpDto) {
    return this.authService.confirmarTotp(user, dto);
  }

  @Get('perfil')
  perfil(@CurrentUser() user: AuthUser) {
    return user;
  }

  @Post('logout')
  logout(@CurrentUser() user: AuthUser, @Req() request: Request) {
    return this.authService.cerrarSesion(user, contextoDesde(request));
  }

  @Roles('SUPER_ADMIN')
  @Get('solicitudes-sesion')
  @AuditActivity({ module: 'seguridad', action: 'SOLICITUDES_ACCESO_CONSULTADAS', detail: 'Consulta de solicitudes de acceso pendientes' })
  listarSolicitudesSesion(@Query() filtros: FiltrosSolicitudesSesionDto) {
    return this.authService.listarSolicitudesSesion(filtros);
  }

  @Roles('SUPER_ADMIN')
  @Post('solicitudes-sesion/:id/aprobar')
  aprobarSolicitudSesion(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Req() request: Request,
  ) {
    return this.authService.resolverSolicitudSesion(id, actor, true, undefined, contextoDesde(request));
  }

  @Roles('SUPER_ADMIN')
  @Post('solicitudes-sesion/:id/rechazar')
  rechazarSolicitudSesion(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RechazarSolicitudSesionDto,
    @Req() request: Request,
  ) {
    return this.authService.resolverSolicitudSesion(id, actor, false, dto.motivo, contextoDesde(request));
  }

  @Roles('SUPER_ADMIN')
  @Get('usuarios')
  @AuditActivity({ module: 'cuentas', action: 'USUARIOS_CONSULTADOS', detail: 'Consulta de cuentas de usuario' })
  listarUsuarios(@CurrentUser() actor: AuthUser) {
    return this.authService.listarUsuarios(actor);
  }

  @Roles('SUPER_ADMIN')
  @Get('usuarios/opciones')
  obtenerOpcionesUsuarios(@CurrentUser() actor: AuthUser) {
    return this.authService.obtenerOpcionesUsuarios(actor);
  }

  @Roles('SUPER_ADMIN')
  @Get('traza')
  @AuditActivity({ module: 'auditoria', action: 'BITACORA_CONSULTADA', detail: 'Consulta de la bitácora de actividad' })
  listarTraza(@Query() filtros: FiltrosTrazaDto, @CurrentUser() actor: AuthUser) {
    return this.authService.listarTraza(filtros, actor);
  }

  @Roles('SUPER_ADMIN')
  @Post('usuarios')
  crearUsuario(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateUsuarioDto,
    @Req() request: Request,
  ) {
    return this.authService.crearUsuario(dto, actor, contextoDesde(request));
  }

  @Roles('SUPER_ADMIN')
  @Patch('usuarios/:id/estado')
  cambiarEstadoUsuario(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CambiarEstadoUsuarioDto,
    @Req() request: Request,
  ) {
    return this.authService.cambiarEstadoUsuario(actor, id, dto, contextoDesde(request));
  }

  @Roles('SUPER_ADMIN')
  @Delete('usuarios/:id')
  eliminarUsuario(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
  ) {
    return this.authService.eliminarUsuario(actor, id, contextoDesde(request));
  }
}
