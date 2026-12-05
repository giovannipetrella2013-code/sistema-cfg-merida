const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const raiz = path.join(__dirname, '..');
const { construirCsp } = require(path.join(raiz, 'dist/config/csp.js'));
const { validateEnv, origenesPermitidos } = require(path.join(raiz, 'dist/config/env.validation.js'));
const { OriginGuard } = require(path.join(raiz, 'dist/common/origin.guard.js'));
const { ErroresGlobalesFilter } = require(path.join(raiz, 'dist/common/errores.filter.js'));
const {
  RateLimitService,
  claveRateLimit,
  duracionVentana,
} = require(path.join(raiz, 'dist/common/rate-limit.service.js'));
const { bucketPara } = require(path.join(raiz, 'dist/common/rate-limit.guard.js'));
const {
  GoogleSheetService,
  LIMITE_EXPORTACION,
  valorSeguroParaExcel,
} = require(path.join(raiz, 'dist/modules/google-sheet/google-sheet.service.js'));
const {
  addScope,
  addTerritorioDetalle,
  buildWhere,
  ScopeService,
} = require(path.join(raiz, 'dist/common/scope.service.js'));
const { JwtAuthGuard } = require(path.join(raiz, 'dist/auth/jwt-auth.guard.js'));
const { RolesGuard } = require(path.join(raiz, 'dist/auth/roles.guard.js'));
const { AuthController } = require(path.join(raiz, 'dist/auth/auth.controller.js'));
const { AuthService } = require(path.join(raiz, 'dist/auth/auth.service.js'));
const {
  ActualizarCorreoRecuperacionDto,
  CompletarRecuperacionDto,
  ConfirmarTotpDto,
  CrearSesionDto,
  CreateUsuarioDto,
  SolicitarRecuperacionDto,
} = require(path.join(raiz, 'dist/auth/dtos.js'));
const {
  codigoTotpParaPaso,
  crearCodigosRespaldo,
  crearSecretoTotp,
  normalizarCodigoRespaldo,
  pasoTotpCoincidente,
} = require(path.join(raiz, 'dist/auth/totp.js'));
const { ActualizarGoogleSheetDto } = require(path.join(raiz, 'dist/modules/google-sheet/google-sheet.controller.js'));
const { ROLES, ROLES_CONSULTOR } = require(path.join(raiz, 'dist/entities/usuario.entity.js'));
const { plainToInstance } = require('class-transformer');
const { validate } = require('class-validator');
const { BadRequestException, ForbiddenException, UnauthorizedException } = require('@nestjs/common');

function contextoHttp(request, response = { setHeader() {} }) {
  return {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    getHandler: () => ({}),
    getClass: () => ({}),
  };
}

function entornoBase() {
  return {
    DATABASE_URL: 'postgresql://usuario:clave@localhost:5432/base',
    JWT_SECRET: 'x'.repeat(40),
    ENCRYPTION_KEY: 'a'.repeat(64),
    CORS_ORIGIN: 'http://localhost:5173',
    API_PUBLIC_URL: 'http://localhost:3000',
    GOOGLE_SHEET_CSV_URL: 'https://docs.google.com/spreadsheets/d/e/ejemplo/pub?output=csv',
    DATA_COMUNAS_CSV_URL: 'https://docs.google.com/spreadsheets/d/e/comunas/pub?output=csv',
    CONSEJOS_COMUNALES_CSV_URL: 'https://docs.google.com/spreadsheets/d/e/consejos/pub?output=csv',
    GOOGLE_SHEET_WEBHOOK_SECRET: 'x'.repeat(40),
    RATE_LIMIT_LOGIN_MAX: '5',
    RATE_LIMIT_LOGIN_WINDOW: '15 m',
    RATE_LIMIT_AUTH_MAX: '10',
    RATE_LIMIT_AUTH_WINDOW: '15 m',
    RATE_LIMIT_MUTACION_MAX: '60',
    RATE_LIMIT_MUTACION_WINDOW: '15 m',
    RATE_LIMIT_LECTURA_MAX: '300',
    RATE_LIMIT_LECTURA_WINDOW: '15 m',
    RATE_LIMIT_RECUPERACION_MAX: '3',
    RATE_LIMIT_RECUPERACION_WINDOW: '15 m',
    RATE_LIMIT_IMPORTACION_MAX: '5',
    RATE_LIMIT_IMPORTACION_WINDOW: '15 m',
    RATE_LIMIT_CATALOGO_MAX: '120',
    RATE_LIMIT_CATALOGO_WINDOW: '15 m',
  };
}

test('CSP no queda desactivada y restringe scripts, objetos y orígenes de conexión', () => {
  const csp = construirCsp(['https://app.example.org/']);
  assert.deepEqual(csp.defaultSrc, ["'self'"]);
  assert.deepEqual(csp.scriptSrc, ["'self'"]);
  assert.deepEqual(csp.objectSrc, ["'none'"]);
  assert.deepEqual(csp.frameAncestors, ["'none'"]);
  assert.ok(csp.connectSrc.includes('https://app.example.org'));
  assert.ok(!JSON.stringify(csp).includes("'unsafe-eval'"));
});

test('orígenes permitidos se normalizan y descartan valores inválidos', () => {
  assert.deepEqual(origenesPermitidos(' https://a.test/ , , http://b.test '), [
    'https://a.test',
    'http://b.test',
  ]);
  assert.deepEqual(origenesPermitidos(undefined), []);
});

test('validación de entorno falla cerrado sin filtrar valores', () => {
  assert.doesNotThrow(() => validateEnv(entornoBase()));
  assert.equal(validateEnv({ ...entornoBase(), TRUST_PROXY: '1' }).TRUST_PROXY, '1');
  let error;
  try {
    validateEnv({ ...entornoBase(), JWT_SECRET: 'corto' });
  } catch (capturado) {
    error = capturado;
  }
  assert.ok(error instanceof Error);
  assert.match(error.message, /JWT_SECRET/);
  assert.ok(!error.message.includes('corto'));
  assert.throws(() => validateEnv({ ...entornoBase(), DATABASE_URL: undefined }), /DATABASE_URL/);
  assert.throws(
    () =>
      validateEnv({
        ...entornoBase(),
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://app.example.org',
      }),
    /UPSTASH/,
  );
});

test('la importación exige URL pública de Google y secreto de webhook no ejemplo', () => {
  assert.throws(
    () => validateEnv({ ...entornoBase(), GOOGLE_SHEET_CSV_URL: 'https://evil.example/pub?output=csv' }),
    /GOOGLE_SHEET_CSV_URL/,
  );
  assert.throws(
    () =>
      validateEnv({
        ...entornoBase(),
        GOOGLE_SHEET_WEBHOOK_SECRET: 'valor-falso-de-webhook-google-sheets-000000',
      }),
    /GOOGLE_SHEET_WEBHOOK_SECRET/,
  );
});

test('el webhook de Google solo acepta el dominio de Apps Script', () => {
  const modulo = require(path.join(raiz, 'dist/modules/google-sheet/google-sheet.service.js'));
  const servicio = Object.create(modulo.GoogleSheetService.prototype);
  assert.doesNotThrow(() => servicio.validarUrlWebhook('https://script.google.com/macros/s/abc/exec'));
  assert.throws(
    () => servicio.validarUrlWebhook('https://evil.example/macros/s/abc/exec'),
    /script\.google\.com/,
  );
});

test('OriginGuard rechaza mutaciones sin Origin o con origen no permitido', () => {
  const guard = new OriginGuard({ get: () => 'https://app.example.org' });
  assert.equal(
    guard.canActivate(contextoHttp({ method: 'POST', headers: { origin: 'https://app.example.org' } })),
    true,
  );
  assert.throws(
    () => guard.canActivate(contextoHttp({ method: 'PATCH', headers: {} })),
    /Origen no permitido/,
  );
  assert.throws(
    () => guard.canActivate(contextoHttp({ method: 'DELETE', headers: { origin: 'https://atacante.test' } })),
    /Origen no permitido/,
  );
  assert.equal(guard.canActivate(contextoHttp({ method: 'GET', headers: {} })), true);
});

test('filtro global devuelve mensaje genérico y requestId sin PII', () => {
  const filtro = new ErroresGlobalesFilter();
  let salida;
  const host = contextoHttp(
    { requestId: 'req-123', method: 'POST', baseUrl: '/api/v1', route: { path: '/auth/login' } },
    {
      status(code) {
        return { json: (body) => { salida = { code, body }; } };
      },
    },
  );
  filtro.catch(new BadRequestException('correo.persona@ejemplo.com'), host);
  assert.equal(salida.code, 400);
  assert.equal(salida.body.message, 'Solicitud inválida');
  assert.equal(salida.body.requestId, 'req-123');
  assert.ok(!JSON.stringify(salida.body).includes('correo.persona@ejemplo.com'));
});

test('cuerpo demasiado grande devuelve 413 generico y errores desconocidos fallan cerrado', () => {
  const filtro = new ErroresGlobalesFilter();
  const capturar = () => {
    let salida;
    const host = contextoHttp(
      { requestId: 'req-413', method: 'POST', baseUrl: '/api/v1', route: { path: '/auth/sesion' } },
      {
        status(code) {
          return { json: (body) => { salida = { code, body }; } };
        },
      },
    );
    return { host, leer: () => salida };
  };

  const exceso = capturar();
  filtro.catch(
    Object.assign(new Error('correo.persona@ejemplo.com'), {
      status: 413,
      statusCode: 413,
      type: 'entity.too.large',
    }),
    exceso.host,
  );
  assert.equal(exceso.leer().code, 413);
  assert.equal(exceso.leer().body.message, 'Solicitud demasiado grande');
  assert.equal(exceso.leer().body.requestId, 'req-413');
  assert.ok(!JSON.stringify(exceso.leer().body).includes('correo.persona@ejemplo.com'));

  const desconocido = capturar();
  filtro.catch(Object.assign(new Error('secreto'), { status: 777 }), desconocido.host);
  assert.equal(desconocido.leer().code, 500);
  assert.equal(desconocido.leer().body.message, 'Error interno del servidor');
  assert.ok(!JSON.stringify(desconocido.leer().body).includes('secreto'));
});

test('el alcance territorial se aplica con parametros y falla cerrado sin alcance', () => {
  const where = [];
  const params = [];
  addScope(
    where,
    params,
    { municipioId: 7, salaIds: ['11111111-1111-4111-8111-111111111111'], bloqueado: false },
    { municipio: 'p.municipio_id', sala: 'p.sala_id' },
  );
  assert.equal(
    buildWhere(where),
    'WHERE p.municipio_id = $1 AND p.sala_id = ANY($2::uuid[])',
  );
  assert.deepEqual(params, [7, ['11111111-1111-4111-8111-111111111111']]);

  const cerrado = [];
  const sinParametros = [];
  addScope(
    cerrado,
    sinParametros,
    { municipioId: 7, salaIds: [], bloqueado: true },
    { municipio: 'p.municipio_id' },
  );
  assert.equal(buildWhere(cerrado), 'WHERE false');
  assert.deepEqual(sinParametros, []);
});

test('la consulta unificada busca proyectos por código o nombre y conserva el alcance territorial', () => {
  const fuente = fs.readFileSync(path.join(raiz, 'src/modules/opp/opp.module.ts'), 'utf8');
  const consulta = fuente.slice(
    fuente.indexOf('async consulta('),
    fuente.indexOf('async salas('),
  );

  assert.match(consulta, /q\.length > 120/);
  assert.match(consulta, /p\.codigo ILIKE \$\$\{indiceBusqueda\}/);
  assert.match(consulta, /p\.nombre ILIKE \$\$\{indiceBusqueda\}/);
  assert.match(consulta, /addScope\(proyectosWhere, proyectosParams, alcance/);
  assert.match(consulta, /addTerritorioDetalle\(proyectosWhere, proyectosParams, alcance/);
  assert.match(consulta, /LIMIT 100/);
});

test('rate limit separa por IP, usuario y ruta y aplica Retry-After', async () => {
  const config = {
    get: (clave) =>
      ({
        RATE_LIMIT_LOGIN_MAX: 2,
        RATE_LIMIT_LOGIN_WINDOW: '1 m',
        RATE_LIMIT_AUTH_MAX: 10,
        RATE_LIMIT_AUTH_WINDOW: '1 m',
        RATE_LIMIT_MUTACION_MAX: 10,
        RATE_LIMIT_MUTACION_WINDOW: '1 m',
        RATE_LIMIT_LECTURA_MAX: 10,
        RATE_LIMIT_LECTURA_WINDOW: '1 m',
        RATE_LIMIT_RECUPERACION_MAX: 2,
        RATE_LIMIT_RECUPERACION_WINDOW: '1 m',
        RATE_LIMIT_IMPORTACION_MAX: 2,
        RATE_LIMIT_IMPORTACION_WINDOW: '1 m',
        RATE_LIMIT_CATALOGO_MAX: 2,
        RATE_LIMIT_CATALOGO_WINDOW: '1 m',
      })[clave],
  };
  const servicio = new RateLimitService(config);
  const clave = claveRateLimit('203.0.113.4', 'usuario-1', '/auth/login');
  assert.notEqual(clave, claveRateLimit('203.0.113.5', 'usuario-1', '/auth/login'));
  assert.notEqual(clave, claveRateLimit('203.0.113.4', undefined, '/auth/login'));
  assert.equal(duracionVentana('1 m'), 60000);

  assert.equal((await servicio.consumir('login', clave)).permitido, true);
  assert.equal((await servicio.consumir('login', clave)).permitido, true);
  const tercero = await servicio.consumir('login', clave);
  assert.equal(tercero.permitido, false);
  assert.ok(tercero.reinicio > Date.now());
});

test('la ruta de salud usa el bucket de lectura y no agota el de autenticación', () => {
  assert.equal(bucketPara('/api/v1/salud', true, 'GET'), 'lectura');
  assert.equal(bucketPara('/api/v1/auth/login', true, 'POST'), 'mutacion');
  assert.equal(bucketPara('/api/v1/auth/sesion', true, 'POST'), 'auth');
  assert.equal(bucketPara('/api/v1/auth/recuperacion/solicitar', true, 'POST'), 'recuperacion');
  assert.equal(bucketPara('/api/v1/auth/recuperacion/aprobar', true, 'POST'), 'recuperacion');
  assert.equal(bucketPara('/api/v1/auth/recuperacion/aprobar', true, 'GET'), 'auth');
  assert.equal(bucketPara('/api/v1/proyectos', false, 'POST'), 'mutacion');
  assert.equal(bucketPara('/api/v1/proyectos', false, 'GET'), 'lectura');
  assert.equal(bucketPara('/api/v1/google-sheet/importar', false, 'POST'), 'importacion');
  assert.equal(bucketPara('/api/v1/google-sheet/actualizar', false, 'POST'), 'importacion');
  assert.equal(bucketPara('/api/v1/google-sheet/actualizar', false, 'PATCH'), 'mutacion');
  assert.equal(bucketPara('/api/v1/google-sheet/importacion/historial', false, 'GET'), 'lectura');
});

test('el bloqueo de login usa RATE_LIMIT_LOGIN_* y solo cuenta credenciales fallidas', () => {
  const servicio = fs.readFileSync(path.join(raiz, 'src/auth/auth.service.ts'), 'utf8');
  const guard = fs.readFileSync(path.join(raiz, 'src/common/rate-limit.guard.ts'), 'utf8');
  assert.match(servicio, /RATE_LIMIT_LOGIN_MAX/);
  assert.match(servicio, /RATE_LIMIT_LOGIN_WINDOW/);
  assert.match(servicio, /registrarFalloLogin\(identificador, contexto\?\.ip\)/);
  assert.match(servicio, /limpiarFalloLogin\(identificador, contexto\?\.ip\)/);
  const inicioFallo = servicio.indexOf('if (!valida)');
  assert.ok(inicioFallo >= 0);
  assert.match(servicio.slice(inicioFallo, inicioFallo + 500), /registrarFalloLogin/);
  assert.ok(!/auth\/login'\)\s*\{\s*return 'login'/.test(guard));
});

test('solo SUPER_ADMIN usa desafío de login y ADMIN_CFG entra con su cuenta activa', async () => {
  const bcrypt = require('bcryptjs');
  const { createHash } = require('node:crypto');
  const password = 'ClaveValida123!';
  const passwordHash = await bcrypt.hash(password, 4);
  const expiraEn = new Date(Date.now() + 60_000);
  const config = {
    get: (clave) =>
      ({
        SMTP_HOST: 'smtp.example.org',
        SMTP_USER: 'correo@example.org',
        SMTP_PASS: 'valor-de-prueba',
      })[clave],
  };

  for (const rol of ['ADMIN_CFG', 'SUPER_ADMIN']) {
    const email = `${rol.toLowerCase()}@example.test`;
    let codigoEnviado;
    let codigoUsado = false;
    let sesionesCreadas = 0;
    const usuario = {
      id: `${rol}-id`,
      email,
      passwordHash,
      rol,
      activo: true,
      municipioId: null,
    };
    const dataSource = {
      query: async (sql) => {
        if (sql.includes('SELECT bloqueado_hasta')) return [];
        if (sql.includes('WHERE lower(u.email) = $1')) {
          return [{
            id: usuario.id,
            email,
            password_hash: passwordHash,
            rol,
            municipio_id: null,
            activo: true,
          }];
        }
        if (sql.includes('INSERT INTO sigmpp.usuario_sesion')) sesionesCreadas += 1;
        return [];
      },
      transaction: async (operacion) =>
        operacion({
          query: async (sql) => {
            if (sql.includes('SELECT id, codigo_hash')) {
              return codigoUsado
                ? []
                : [{
                    id: 1,
                    codigo_hash: createHash('sha256').update(codigoEnviado).digest('hex'),
                    expira_en: expiraEn,
                    intentos: 0,
                  }];
            }
            if (sql.includes('UPDATE sigmpp.solicitud_acceso_admin')) {
              codigoUsado = true;
            }
            return [];
          },
        }),
    };
    const repositorio = {
      findOne: async () => usuario,
      update: async () => undefined,
    };
    const jwt = {
      sign: () => 'jwt-de-prueba',
      decode: () => ({ exp: Math.floor(Date.now() / 1000) + 900 }),
    };
    const servicio = new AuthService(repositorio, jwt, dataSource, config, {});
    servicio.enviarCodigoSeguridad = async (_destino, codigo) => {
      codigoEnviado = codigo;
    };

    const respuesta = await servicio.login(email, password);
    if (rol === 'ADMIN_CFG') {
      assert.equal(respuesta.access_token, 'jwt-de-prueba');
      assert.equal('requiere_verificacion_admin' in respuesta, false);
      assert.equal(codigoEnviado, undefined);
      assert.equal(sesionesCreadas, 1);
      const segundoIngreso = await servicio.login(email, password);
      assert.equal(segundoIngreso.access_token, 'jwt-de-prueba');
      assert.equal(sesionesCreadas, 2);
      await assert.rejects(
        () => servicio.verificarPermisoAdmin(email, '123456'),
        UnauthorizedException,
      );
      continue;
    }

    assert.equal(respuesta.requiere_verificacion_admin, true);
    assert.equal(respuesta.email, email);
    assert.equal('access_token' in respuesta, false);
    assert.equal(sesionesCreadas, 0);

    const sesion = await servicio.verificarPermisoAdmin(email, codigoEnviado);
    assert.equal(sesion.access_token, 'jwt-de-prueba');
    assert.equal(codigoUsado, true);
    assert.equal(sesionesCreadas, 1);
    await assert.rejects(
      () => servicio.verificarPermisoAdmin(email, codigoEnviado),
      UnauthorizedException,
    );
    assert.equal(sesionesCreadas, 1);
  }
});

test('solo SUPER_ADMIN tiene TOTP obligatorio para recuperación', async () => {
  const servicio = new AuthService(
    {},
    {},
    {
      query: async () => [{
        correo_recuperacion: 'persona@example.test',
        correo_verificado: true,
        totp_habilitado: false,
      }],
    },
    { get: () => undefined },
    {},
  );
  const administrador = await servicio.estadoSeguridad({ sub: 'admin-id', rol: 'ADMIN_CFG' });
  const superAdmin = await servicio.estadoSeguridad({ sub: 'super-id', rol: 'SUPER_ADMIN' });

  assert.equal(administrador.totp_disponible, true);
  assert.equal(administrador.totp_requerido, false);
  assert.equal(superAdmin.totp_disponible, true);
  assert.equal(superAdmin.totp_requerido, true);
});

test('la importación exige SUPER_ADMIN y su migración concede permisos mínimos', () => {
  const controlador = fs.readFileSync(
    path.join(raiz, 'src/modules/google-sheet/google-sheet.controller.ts'),
    'utf8',
  );
  const inicio = controlador.indexOf("@Post('importar')");
  assert.ok(inicio >= 0);
  const segmento = controlador.slice(inicio, inicio + 400);
  assert.match(segmento, /@Roles\('SUPER_ADMIN'\)/);
  assert.match(segmento, /FileInterceptor/);

  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '012_importacion_sincronizacion.sql'),
    'utf8',
  );
  assert.match(migracion, /GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp\.importacion_lote TO sigmpp_app/);
  assert.match(migracion, /GRANT USAGE, SELECT ON SEQUENCE sigmpp\.importacion_conteo_id_seq TO sigmpp_app/);
});

test('el código fuente no ejecuta DDL ni expone secretos en logs o respuestas', () => {
  const leer = (relativo) => fs.readFileSync(path.join(raiz, relativo), 'utf8');
  const auth = leer('src/auth/auth.service.ts');
  const admin = leer('src/modules/admin/admin.module.ts');
  const principal = leer('src/main.ts');
  const listarTs = (directorio) =>
    fs.readdirSync(directorio, { withFileTypes: true }).flatMap((entrada) => {
      const ruta = path.join(directorio, entrada.name);
      if (entrada.isDirectory()) return listarTs(ruta);
      return entrada.name.endsWith('.ts') ? [ruta] : [];
    });
  const fuentes = listarTs(path.join(raiz, 'src'));
  assert.ok(
    fuentes.every((ruta) => !/CREATE TABLE|ALTER TYPE|ALTER TABLE|CREATE INDEX|CREATE TYPE/i.test(fs.readFileSync(ruta, 'utf8'))),
  );
  assert.ok(!/codigo_desarrollo|enlace_aprobacion_desarrollo|error\.stack|x-forwarded-for/.test(auth));
  assert.ok(!/contentSecurityPolicy:\s*false/.test(principal));
  assert.ok(!/origin:\s*origenes\.length/.test(principal));
  const nginx = fs.readFileSync(path.join(raiz, '..', 'frontend', 'nginx.conf'), 'utf8');
  assert.match(nginx, /add_header Content-Security-Policy \$spa_csp always;/);
  assert.doesNotMatch(nginx, /\$http_cf_connecting_ip/);
  assert.match(nginx, /proxy_set_header X-Forwarded-For \$remote_addr;/);
  assert.match(nginx, /proxy_set_header X-Forwarded-Proto \$proto_cliente;/);
  assert.match(nginx, /proxy_set_header Host \$http_host;/);
  assert.ok(!nginx.includes('$proxy_add_x_forwarded_for'));
});

function contextoBearer() {
  return contextoHttp({ headers: { authorization: 'Bearer token' } });
}

test('JwtAuthGuard rechaza cuentas inactivas o con rol cambiado', async () => {
  const jwtService = {
    verify: () => ({
      sub: 'id-usuario',
      email: 'usuario@example.test',
      rol: 'CONSULTOR_MUNICIPAL',
      sid: '11111111-1111-4111-8111-111111111111',
    }),
  };
  const reflector = { getAllAndOverride: () => false };
  const guard = (filas) =>
    new JwtAuthGuard(jwtService, reflector, { query: async () => filas });

  await assert.rejects(
    () => guard([{ activo: false, rol: 'CONSULTOR_MUNICIPAL' }]).canActivate(contextoBearer()),
    UnauthorizedException,
  );
  await assert.rejects(() => guard([]).canActivate(contextoBearer()), UnauthorizedException);
  await assert.rejects(
    () => guard([{ activo: true, rol: 'ADMIN_CFG' }]).canActivate(contextoBearer()),
    UnauthorizedException,
  );
});

test('JwtAuthGuard acepta cuentas activas con el rol vigente', async () => {
  const jwtService = {
    verify: () => ({
      sub: 'id-usuario',
      email: 'usuario@example.test',
      rol: 'CONSULTOR_MUNICIPAL',
      sid: '11111111-1111-4111-8111-111111111111',
    }),
  };
  const reflector = { getAllAndOverride: () => false };
  const guard = new JwtAuthGuard(jwtService, reflector, {
    query: async () => [{ activo: true, rol: 'CONSULTOR_MUNICIPAL' }],
  });
  const contexto = contextoBearer();
  assert.equal(await guard.canActivate(contexto), true);
  assert.equal(contexto.switchToHttp().getRequest().user.sub, 'id-usuario');
});

test('JwtAuthGuard revoca tokens emitidos antes del cambio de credencial', async () => {
  const iat = Math.floor(Date.now() / 1000) - 60;
  const jwtService = {
    verify: () => ({
      sub: 'id-usuario',
      email: 'usuario@example.test',
      rol: 'CONSULTOR_MUNICIPAL',
      sid: '11111111-1111-4111-8111-111111111111',
      iat,
    }),
  };
  const reflector = { getAllAndOverride: () => false };
  const guard = (credencial_cambiada_en) =>
    new JwtAuthGuard(jwtService, reflector, {
      query: async () => [{ activo: true, rol: 'CONSULTOR_MUNICIPAL', credencial_cambiada_en }],
    });

  await assert.rejects(
    () => guard(new Date((iat + 10) * 1000).toISOString()).canActivate(contextoBearer()),
    /credencial fue cambiada/,
  );
  assert.equal(
    await guard(new Date((iat - 10) * 1000).toISOString()).canActivate(contextoBearer()),
    true,
  );
});

test('eliminar usuario conserva autorización, anonimiza y revoca accesos', () => {
  const controlador = fs.readFileSync(
    path.join(raiz, 'src/auth/auth.controller.ts'),
    'utf8',
  );
  const servicio = fs.readFileSync(path.join(raiz, 'src/auth/auth.service.ts'), 'utf8');
  assert.match(controlador, /@Roles\('SUPER_ADMIN'\)\s+@Delete\('usuarios\/:id'\)/);
  assert.match(servicio, /No puede eliminar su propia cuenta/);
  assert.match(servicio, /No se puede eliminar el último administrador activo/);
  assert.match(servicio, /No se puede eliminar el último SUPER USUARIO activo/);
  assert.match(servicio, /Solo SUPER USUARIO puede gestionar cuentas privilegiadas/);
  assert.match(servicio, /DELETE FROM sigmpp\.usuario_alcance/);
  assert.match(servicio, /solicitud_acceso_admin/);
  assert.match(servicio, /aprobacion_sesion_admin/);
  assert.match(servicio, /USUARIO_ELIMINADO/);
  assert.match(servicio, /eliminado-\$\{usuarioId\}@invalid\.local/);
  assert.match(servicio, /u\.email <> \('eliminado-' \|\| u\.id::text \|\| '@invalid\.local'\)/);
});

test('la configuración de producción rechaza valores de ejemplo y transporte inseguro', () => {
  const produccion = {
    ...entornoBase(),
    NODE_ENV: 'production',
    DB_SSL: 'true',
    TRUST_PROXY: '1',
    API_PUBLIC_URL: 'https://api.example.org',
    CORS_ORIGIN: 'https://app.example.org',
    UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'valor-de-prueba',
    SMTP_HOST: 'smtp.example.org',
    SMTP_USER: 'correo@example.org',
    SMTP_PASS: 'valor-de-prueba',
    SMTP_FROM: 'correo@example.org',
  };
  assert.doesNotThrow(() => validateEnv(produccion));
  assert.throws(() => validateEnv({ ...produccion, DB_SSL: 'false' }), /DB_SSL/);
  assert.throws(() => validateEnv({ ...produccion, TRUST_PROXY: 'true' }), /TRUST_PROXY/);
  assert.throws(
    () => validateEnv({ ...produccion, API_PUBLIC_URL: 'http://api.example.org' }),
    /API_PUBLIC_URL/,
  );
  assert.throws(
    () => validateEnv({ ...entornoBase(), JWT_SECRET: 'change-me-in-production-with-at-least-32-characters' }),
    /JWT_SECRET/,
  );
  assert.throws(
    () => validateEnv({ ...entornoBase(), JWT_SECRET: 'valor-falso-de-ejemplo-reemplazar-antes-de-usar-000000' }),
    /JWT_SECRET/,
  );
  assert.throws(
    () => validateEnv({ ...entornoBase(), ENCRYPTION_KEY: 'b'.repeat(64) }),
    /ENCRYPTION_KEY/,
  );
});

test('OriginGuard admite el mismo origen para la página de aprobación', () => {
  const guard = new OriginGuard({ get: () => 'https://app.example.org' });
  assert.equal(
    guard.canActivate(
      contextoHttp({
        method: 'POST',
        headers: { origin: 'https://api.example.org', host: 'api.example.org' },
        protocol: 'https',
      }),
    ),
    true,
  );
  assert.throws(() =>
    guard.canActivate(
      contextoHttp({
        method: 'POST',
        headers: { origin: 'https://api.example.org', host: 'api.example.org' },
        protocol: 'http',
      }),
    ),
  );
});

test('abrir el enlace de recuperación no aprueba el cambio hasta confirmar explícitamente', async () => {
  const controlador = new AuthController({});
  const pagina = controlador.paginaRecuperacion();
  const script = controlador.scriptRecuperacion();
  let fetches = 0;
  const boton = {
    disabled: false,
    addEventListener: (evento, callback) => {
      assert.equal(evento, 'click');
      boton.alConfirmar = callback;
    },
  };
  const estado = { textContent: '' };
  const destino = { replaceChildren: (...hijos) => { destino.hijos = hijos; } };
  const documento = {
    getElementById: (id) => ({ resultado: destino, confirmar: boton, estado })[id],
    createElement: (tag) => ({ tag, textContent: '' }),
  };
  const contexto = {
    document: documento,
    location: { hash: `#token=${'a'.repeat(64)}`, pathname: '/api/v1/auth/recuperacion/aprobar', search: '' },
    history: { replaceState() {} },
    URLSearchParams,
    DOMParser: class {
      parseFromString() {
        return {
          querySelector: (selector) =>
            selector === 'h1'
              ? { textContent: 'Clave actualizada' }
              : selector === 'main p'
                ? { textContent: 'La clave fue cambiada correctamente.' }
                : null,
        };
      }
    },
    fetch: async (ruta, opciones) => {
      fetches += 1;
      assert.equal(ruta, '/api/v1/auth/recuperacion/aprobar');
      assert.equal(opciones.method, 'POST');
      assert.equal(JSON.parse(opciones.body).token, 'a'.repeat(64));
      return {
        ok: true,
        headers: { get: () => null },
        text: async () => '<html></html>',
      };
    },
  };

  assert.match(pagina, /Confirmar cambio de clave/);
  vm.runInNewContext(script, contexto);
  assert.equal(fetches, 0);

  await boton.alConfirmar();
  assert.equal(fetches, 1);
  assert.equal(destino.hijos[0].textContent, 'Clave actualizada');
  assert.equal(destino.hijos[1].textContent, 'La clave fue cambiada correctamente.');
});

test('el enlace nuevo no cambia la clave en GET y el POST requiere acción del usuario', async () => {
  const controlador = new AuthController({});
  const pagina = controlador.paginaRestablecerClave();
  const script = controlador.scriptRestablecerClave();
  let enviar = 0;
  const boton = { disabled: false };
  const formulario = {
    addEventListener: (evento, callback) => {
      assert.equal(evento, 'submit');
      formulario.alEnviar = callback;
    },
    querySelector: () => boton,
    replaceChildren: () => {
      formulario.limpiado = true;
    },
  };
  const campos = {
    password: { value: 'ClaveNueva123!' },
    confirmacion: { value: 'ClaveNueva123!' },
    factor: { value: '' },
  };
  const estado = { textContent: '' };
  const contexto = {
    document: {
      getElementById: (id) => ({ formulario, estado, ...campos })[id],
    },
    location: {
      hash: `#token=${'a'.repeat(64)}`,
      pathname: '/api/v1/auth/recuperacion/restablecer',
      search: '',
    },
    history: { replaceState() {} },
    URLSearchParams,
    fetch: async (ruta, opciones) => {
      enviar += 1;
      assert.equal(ruta, '/api/v1/auth/recuperacion/completar');
      assert.equal(opciones.method, 'POST');
      assert.deepEqual(JSON.parse(opciones.body), {
        token: 'a'.repeat(64),
        password: 'ClaveNueva123!',
        confirmacion: 'ClaveNueva123!',
      });
      return { ok: true, json: async () => ({ mensaje: 'Clave actualizada.' }) };
    },
  };

  assert.match(pagina, /id="formulario"/);
  assert.match(pagina, /no-referrer/);
  vm.runInNewContext(script, contexto);
  assert.equal(enviar, 0);
  await formulario.alEnviar({ preventDefault() {} });
  assert.equal(enviar, 1);
  assert.equal(formulario.limpiado, true);
  assert.equal(estado.textContent, 'Clave actualizada.');
});

test('las decisiones de acceso requieren sesión SUPER_ADMIN y los enlaces públicos anteriores desaparecen', () => {
  const controlador = fs.readFileSync(
    path.join(raiz, 'src/auth/auth.controller.ts'),
    'utf8',
  );
  assert.match(controlador, /@Roles\('SUPER_ADMIN'\)\s+@Get\('solicitudes-sesion'\)/);
  assert.match(controlador, /@Roles\('SUPER_ADMIN'\)\s+@Post\('solicitudes-sesion\/:id\/aprobar'\)/);
  assert.match(controlador, /@Roles\('SUPER_ADMIN'\)\s+@Post\('solicitudes-sesion\/:id\/rechazar'\)/);
  assert.doesNotMatch(controlador, /admin\/aprobar-sesion/);
  assert.doesNotMatch(controlador, /@Post\('registro\/admin\//);
});

test('cuentas y bitácora requieren SUPER_ADMIN en todos los endpoints', () => {
  const controlador = fs.readFileSync(
    path.join(raiz, 'src/auth/auth.controller.ts'),
    'utf8',
  );
  for (const ruta of [
    "@Get('usuarios')",
    "@Get('usuarios/opciones')",
    "@Get('traza')",
    "@Post('usuarios')",
    "@Patch('usuarios/:id/estado')",
    "@Delete('usuarios/:id')",
  ]) {
    const inicio = controlador.indexOf(ruta);
    assert.ok(inicio >= 0, `No se encontró la ruta ${ruta}`);
    assert.match(controlador.slice(Math.max(0, inicio - 50), inicio), /@Roles\('SUPER_ADMIN'\)\s*$/);
  }
});

test('carga y mutaciones de fuentes quedan protegidas para SUPER_ADMIN', () => {
  const leer = (ruta) => fs.readFileSync(path.join(raiz, ruta), 'utf8');
  const sheet = leer('src/modules/google-sheet/google-sheet.controller.ts');
  const territoriales = leer('src/modules/datos-territoriales/datos-territoriales.module.ts');
  const salas = leer('src/modules/salas-gobierno/salas-gobierno.module.ts');
  const proyectos = leer('src/modules/proyectos/proyectos.module.ts');
  for (const [contenido, ruta] of [
    [sheet, "@Post('sincronizar')"],
    [sheet, "@Post('importar')"],
    [territoriales, "@Post('sincronizar')"],
    [territoriales, "@Patch('filas/:id')"],
    [salas, "@Post('datos/:clave/importar')"],
    [proyectos, "@Post()"],
    [proyectos, "@Patch(':id/seguimiento')"],
  ]) {
    const inicio = contenido.indexOf(ruta);
    assert.ok(inicio >= 0, `No se encontró la ruta ${ruta}`);
    assert.match(contenido.slice(inicio, inicio + 260), /@Roles\(\s*'SUPER_ADMIN',?\s*\)/);
  }
});

test('la migración registra sesiones y la bitácora ampliada sin permitir borrar eventos', () => {
  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '017_super_admin_auditoria.sql'),
    'utf8',
  );
  assert.match(migracion, /ADD VALUE IF NOT EXISTS 'SUPER_ADMIN'/);
  assert.match(migracion, /CREATE TABLE IF NOT EXISTS sigmpp\.usuario_sesion/);
  assert.match(migracion, /sesion_id uuid REFERENCES sigmpp\.usuario_sesion/);
  assert.match(migracion, /request_id uuid/);
  assert.match(migracion, /modulo text/);
  assert.match(migracion, /recurso_id text/);
  assert.match(migracion, /REVOKE UPDATE, DELETE ON sigmpp\.usuario_traza FROM sigmpp_app/);
});

test('ADMIN_CFG no puede crear ni gestionar cuentas privilegiadas', async () => {
  const config = { get: () => undefined };
  const servicioCrear = new AuthService({}, {}, {}, config, {});
  await assert.rejects(
    () =>
      servicioCrear.crearUsuario(
        { email: 'super@example.test', password: 'Abcdef123!', rol: 'SUPER_ADMIN' },
        { sub: 'actor', rol: 'ADMIN_CFG' },
      ),
    ForbiddenException,
  );
  const usuarioId = '11111111-1111-4111-8111-111111111111';
  const dataSource = {
    transaction: async (operacion) =>
      operacion({
        query: async (sql) =>
          sql.includes('SELECT id, email, rol, activo')
            ? [{ id: usuarioId, email: 'super@example.test', rol: 'SUPER_ADMIN', activo: true }]
            : [],
      }),
  };
  const servicioGestion = new AuthService({}, {}, dataSource, config, {});
  await assert.rejects(
    () =>
      servicioGestion.cambiarEstadoUsuario(
        { sub: 'actor', rol: 'ADMIN_CFG' },
        usuarioId,
        { activo: false },
      ),
    ForbiddenException,
  );
  await assert.rejects(
    () =>
      servicioGestion.eliminarUsuario(
        { sub: 'actor', rol: 'ADMIN_CFG' },
        usuarioId,
      ),
    ForbiddenException,
  );
});

test('ADMIN_CFG no puede consultar cuentas ni bitácora y se deniega antes de acceder a BD', async () => {
  let accesosBd = 0;
  const dataSource = {
    query: async () => {
      accesosBd += 1;
      throw new Error('No debe acceder a la base de datos');
    },
    transaction: async () => {
      accesosBd += 1;
      throw new Error('No debe iniciar transacciones');
    },
  };
  const servicio = new AuthService({}, {}, dataSource, { get: () => undefined }, {});
  const actor = { sub: 'actor', rol: 'ADMIN_CFG' };
  const operaciones = [
    () => servicio.listarUsuarios(actor),
    () => servicio.obtenerOpcionesUsuarios(actor),
    () => servicio.listarTraza({}, actor),
    () => servicio.crearUsuario({}, actor),
    () => servicio.cambiarEstadoUsuario(actor, '11111111-1111-4111-8111-111111111111', { activo: false }),
    () => servicio.eliminarUsuario(actor, '11111111-1111-4111-8111-111111111111'),
  ];

  for (const operacion of operaciones) {
    await assert.rejects(operacion, ForbiddenException);
  }
  assert.equal(accesosBd, 0);
});

test('SUPER_ADMIN registra identidad cifrada al crear una cuenta y no la agrega a la traza', async () => {
  const personaId = '22222222-2222-4222-8222-222222222222';
  const usuarioId = '33333333-3333-4333-8333-333333333333';
  const capturas = { persona: null, usuario: null, traza: null };
  const dataSource = {
    transaction: async (operacion) =>
      operacion({
        query: async (sql, params) => {
          if (sql.includes('INSERT INTO sigmpp.persona')) {
            capturas.persona = params;
            return [{ id: personaId }];
          }
          if (sql.includes('INSERT INTO sigmpp.usuario\n')) {
            capturas.usuario = params;
            return [{ id: usuarioId, email: 'usuario@example.test', rol: 'ADMIN_CFG' }];
          }
          throw new Error('Consulta inesperada en la prueba de creación de cuenta');
        },
      }),
    query: async (_sql, params) => {
      capturas.traza = params;
      return [];
    },
  };
  const crypto = {
    encrypt: (value) => Buffer.from(`cifrado:${value}`),
    blindIndex: (value) => Buffer.from(`indice:${value}`),
  };
  const servicio = new AuthService({}, {}, dataSource, { get: () => undefined }, crypto);

  await servicio.crearUsuario(
    {
      email: 'usuario@example.test',
      correo_recuperacion: 'persona@example.test',
      password: 'Abcdef123!',
      confirmacion: 'Abcdef123!',
      rol: 'ADMIN_CFG',
      nombres: 'Nombre Prueba',
      apellidos: 'Apellido Prueba',
      cedula: '12345678',
      telefono: '04141234567',
    },
    { sub: 'actor', rol: 'SUPER_ADMIN' },
  );

  assert.deepEqual(capturas.persona, [
    Buffer.from('cifrado:12345678'),
    Buffer.from('indice:12345678'),
    'Nombre Prueba',
    'Apellido Prueba',
    '04141234567',
  ]);
  assert.equal(capturas.usuario[4], personaId);
  assert.equal(capturas.usuario[0], 'usuario@example.test');
  assert.equal(capturas.usuario[1], 'persona@example.test');
  assert.equal(capturas.traza[6], 'Rol ADMIN_CFG');
  assert.ok(!JSON.stringify(capturas.traza).includes('12345678'));
  assert.ok(!JSON.stringify(capturas.traza).includes('04141234567'));
  assert.ok(!JSON.stringify(capturas.traza).includes('Nombre Prueba'));

  const servicioRestringido = new AuthService({}, {}, {}, { get: () => undefined }, {});
  await assert.rejects(
    () =>
      servicioRestringido.crearUsuario(
        {
          email: 'ordinario@example.test',
          password: 'Abcdef123!',
          rol: 'SISTEMATIZADOR',
          nombres: 'Nombre Prueba',
          apellidos: 'Apellido Prueba',
          cedula: '12345678',
          telefono: '04141234567',
        },
        { sub: 'actor', rol: 'ADMIN_CFG' },
      ),
    ForbiddenException,
  );
  await assert.rejects(
    () =>
      servicioRestringido.crearUsuario(
        {
          email: 'incompleto@example.test',
          password: 'Abcdef123!',
          confirmacion: 'Abcdef123!',
          rol: 'ADMIN_CFG',
        },
        { sub: 'actor', rol: 'SUPER_ADMIN' },
      ),
    BadRequestException,
  );
});

test('despliegue seguro no conserva cuentas demo ni acepta cabeceras CF falsificables', () => {
  const initUsuarios = fs.readFileSync(
    path.join(raiz, '..', 'db', 'init', '003_usuarios.sql'),
    'utf8',
  );
  assert.doesNotMatch(initUsuarios, /Admin123!|Coord123!|admin@cfg\.gob\.ve|coordinador\.libertador@cfg\.gob\.ve/);

  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '021_retira_usuarios_demo.sql'),
    'utf8',
  );
  assert.match(migracion, /UPDATE sigmpp\.usuario/);
  assert.match(migracion, /activo = false/);
  assert.match(migracion, /CUENTA_DEMO_DESACTIVADA/);

  const nginx = fs.readFileSync(
    path.join(raiz, '..', 'frontend', 'nginx.conf'),
    'utf8',
  );
  assert.doesNotMatch(nginx, /\$http_cf_connecting_ip/);
  assert.match(nginx, /proxy_set_header X-Forwarded-For \$remote_addr/);

  const auth = fs.readFileSync(
    path.join(raiz, 'src/auth/auth.service.ts'),
    'utf8',
  );
  assert.ok((auth.match(/requireTLS: true/g) || []).length >= 4);
  assert.ok((auth.match(/rejectUnauthorized: true/g) || []).length >= 4);
});

test('CreateUsuarioDto valida los datos personales del formulario SUPER_ADMIN', async () => {
  const base = {
    email: 'usuario@example.test',
    password: 'Abcdef123!',
    confirmacion: 'Abcdef123!',
    rol: 'ADMIN_CFG',
    nombres: 'Nombre Prueba',
    apellidos: 'Apellido Prueba',
    cedula: '12345678',
    telefono: '0414-1234567',
    correo_recuperacion: 'persona@example.test',
  };
  const valido = plainToInstance(CreateUsuarioDto, base);
  assert.deepEqual(await validate(valido), []);

  const invalido = plainToInstance(CreateUsuarioDto, {
    ...base,
    cedula: '12-ABC',
    telefono: 'x',
  });
  const errores = await validate(invalido);
  assert.ok(errores.some((error) => error.property === 'cedula'));
  assert.ok(errores.some((error) => error.property === 'telefono'));
});

test('la recuperación no revela si la cuenta existe y exige confirmación de clave', async () => {
  const config = {
    get: (clave) =>
      ({
        SMTP_HOST: 'smtp.example.org',
        SMTP_USER: 'correo@example.org',
        SMTP_PASS: 'valor-de-prueba',
      })[clave],
  };
  const crypto = { blindIndex: () => 'hash', maskDocument: (valor) => valor };
  const servicio = new AuthService({}, {}, { query: async () => [] }, config, crypto);
  const datos = {
    cedula: '12345678',
    telefono: '04161234567',
    password: 'Clave123!',
    confirmacion: 'Clave123!',
  };

  const respuesta = await servicio.solicitarRecuperacionLegada(datos, { ip: null, userAgent: null });
  assert.equal(respuesta.solicitado, true);
  assert.equal(respuesta.expira_en, 1800);
  assert.ok(!JSON.stringify(respuesta).includes('12345678'));
  assert.ok(!JSON.stringify(respuesta).includes('04161234567'));

  await assert.rejects(
    () =>
      servicio.solicitarRecuperacionLegada(
        { ...datos, confirmacion: 'OtraClave123!' },
        { ip: null, userAgent: null },
      ),
    BadRequestException,
  );
  assert.equal((await servicio.aprobarRecuperacion('token-invalido')).ok, false);
});

test('la recuperación normaliza el teléfono y registra intentos sin coincidencia sin PII', async () => {
  const config = {
    get: (clave) =>
      ({
        SMTP_HOST: 'smtp.example.org',
        SMTP_USER: 'correo@example.org',
        SMTP_PASS: 'valor-de-prueba',
      })[clave],
  };
  const crypto = { blindIndex: () => 'hash', maskDocument: (valor) => valor };
  const consultas = [];
  const dataSource = {
    query: async (sql, parametros = []) => {
      consultas.push({ sql, parametros });
      return [];
    },
  };
  const servicio = new AuthService({}, {}, dataSource, config, crypto);
  const datos = {
    cedula: '12345678',
    telefono: '+58 412 1234567',
    password: 'Clave123!',
    confirmacion: 'Clave123!',
  };

  const respuesta = await servicio.solicitarRecuperacionLegada(datos, { ip: null, userAgent: null });
  assert.equal(respuesta.solicitado, true);
  const busquedas = consultas.filter((consulta) => consulta.sql.includes('p.cedula_hash = $1'));
  assert.equal(busquedas.length, 1);
  assert.deepEqual(
    [...busquedas[0].parametros[1]].sort(),
    ['04121234567', '4121234567', '584121234567'].sort(),
  );

  await servicio.solicitarRecuperacionLegada(
    { ...datos, telefono: '0416-1234567' },
    { ip: null, userAgent: null },
  );
  const busquedas2 = consultas.filter((consulta) => consulta.sql.includes('p.cedula_hash = $1'));
  assert.equal(busquedas2.length, 2);
  assert.deepEqual(
    [...busquedas2[1].parametros[1]].sort(),
    ['04161234567', '4161234567', '584161234567'].sort(),
  );

  const traza = consultas.find(
    (consulta) =>
      consulta.sql.includes('usuario_traza') &&
      consulta.parametros.includes('RECUPERACION_SOLICITADA'),
  );
  assert.ok(traza);
  const parametrosTraza = JSON.stringify(traza.parametros);
  assert.ok(!parametrosTraza.includes(datos.cedula));
  assert.ok(!parametrosTraza.includes('584121234567'));
  assert.ok(!parametrosTraza.includes('04161234567'));
});

test('el flujo legado no permite recuperar cuentas privilegiadas con TOTP ni cuentas con correo verificado', async () => {
  const intentos = [];
  const config = {
    get: (clave) =>
      ({
        SMTP_HOST: 'smtp.example.org',
        SMTP_USER: 'correo@example.org',
        SMTP_PASS: 'valor-de-prueba',
      })[clave],
  };
  const dataSource = {
    query: async (sql, parametros = []) => {
      intentos.push({ sql, parametros });
      if (sql.includes('p.cedula_hash = $1')) {
        return [
          {
            id: 'cuenta-id',
            activo: true,
            rol: 'SUPER_ADMIN',
            totp_habilitado: true,
            correo_recuperacion_verificado_en: null,
          },
        ];
      }
      return [];
    },
  };
  const servicio = new AuthService(
    {},
    {},
    dataSource,
    config,
    { blindIndex: () => 'hash', maskDocument: (valor) => valor },
  );
  const datos = {
    cedula: '12345678',
    telefono: '04161234567',
    password: 'Clave123!',
    confirmacion: 'Clave123!',
  };

  await servicio.solicitarRecuperacionLegada(datos);
  assert.equal(intentos.some((intento) => intento.sql.includes('INSERT INTO sigmpp.recuperacion_sesion')), false);

  intentos.length = 0;
  dataSource.query = async (sql, parametros = []) => {
    intentos.push({ sql, parametros });
    if (sql.includes('p.cedula_hash = $1')) {
      return [
        {
          id: 'cuenta-id',
          activo: true,
          rol: 'CONSULTOR_COMUNAL',
          totp_habilitado: false,
          correo_recuperacion_verificado_en: new Date(),
        },
      ];
    }
    return [];
  };
  await servicio.solicitarRecuperacionLegada(datos);
  assert.equal(intentos.some((intento) => intento.sql.includes('INSERT INTO sigmpp.recuperacion_sesion')), false);
});

test('la recuperación nueva solo envía al correo verificado y no guarda una clave pendiente', async () => {
  const correo = 'persona@example.test';
  const inserciones = [];
  const consultas = [];
  const dataSource = {
    query: async (sql, parametros = []) => {
      consultas.push({ sql, parametros });
      if (sql.includes('p.cedula_hash = $1')) {
        return [{
          id: 'usuario-id',
          rol: 'CONSULTOR_COMUNAL',
          activo: true,
          correo_recuperacion: correo,
          correo_recuperacion_verificado_en: new Date(),
          totp_habilitado: false,
        }];
      }
      return [];
    },
    transaction: async (operacion) =>
      operacion({
        query: async (sql, parametros = []) => {
          if (sql.includes('INSERT INTO sigmpp.recuperacion_sesion')) {
            inserciones.push({ sql, parametros });
          }
          return [];
        },
      }),
  };
  const config = {
    get: (clave) =>
      ({
        SMTP_HOST: 'smtp.example.org',
        SMTP_USER: 'correo@example.org',
        SMTP_PASS: 'valor-de-prueba',
        API_PUBLIC_URL: 'https://api.example.test',
      })[clave],
  };
  const crypto = { blindIndex: (valor) => Buffer.from(`indice:${valor}`) };
  const servicio = new AuthService({}, {}, dataSource, config, crypto);
  let mensajeCorreo;
  servicio.enviarEnlaceRecuperacionCuenta = async (destino, enlace) => {
    mensajeCorreo = { destino, enlace };
  };

  const respuesta = await servicio.solicitarRecuperacion(
    { identificador: '12345678' },
    { ip: '192.0.2.1', userAgent: null },
  );
  assert.equal(respuesta.solicitado, true);
  assert.ok(!JSON.stringify(respuesta).includes(correo));
  assert.equal(mensajeCorreo.destino, correo);
  assert.match(mensajeCorreo.enlace, /#token=[0-9a-f]{64}$/);
  assert.equal(inserciones.length, 1);
  assert.match(inserciones[0].sql, /VALUES \(\$1, NULL, \$2/);
  assert.match(inserciones[0].sql, /password_hash, token_hash/);
  assert.ok(!consultas.some((consulta) => consulta.parametros.includes(correo)));

  const sinVerificar = {
    ...dataSource,
    query: async (sql, parametros = []) => {
      consultas.push({ sql, parametros });
      if (sql.includes('lower(u.email)')) {
        return [{
          id: 'usuario-id',
          rol: 'CONSULTOR_COMUNAL',
          activo: true,
          correo_recuperacion: correo,
          correo_recuperacion_verificado_en: null,
          totp_habilitado: false,
        }];
      }
      return [];
    },
    transaction: async () => {
      throw new Error('No debe guardar solicitudes de cuentas sin correo verificado');
    },
  };
  const servicioSinVerificar = new AuthService({}, {}, sinVerificar, config, crypto);
  let enviado = false;
  servicioSinVerificar.enviarEnlaceRecuperacionCuenta = async () => {
    enviado = true;
  };
  const respuestaSinVerificar = await servicioSinVerificar.solicitarRecuperacion({
    identificador: 'persona@example.test',
  });
  assert.deepEqual(respuestaSinVerificar, respuesta);
  assert.equal(enviado, false);
});

test('la recuperación cambia clave atómicamente, revoca sesiones y limpia bloqueos', async () => {
  const correo = 'persona@example.test';
  const pasos = [];
  const huellaCorreo = Buffer.from('huella-correo');
  const dataSource = {
    query: async (sql, parametros = []) => {
      if (sql.includes('SELECT r.id') && sql.includes('password_hash IS NULL')) {
        return [{ id: 8 }];
      }
      if (sql.includes('usuario_traza')) {
        pasos.push({ sql, parametros });
      }
      return [];
    },
    transaction: async (operacion) =>
      operacion({
        query: async (sql, parametros = []) => {
          pasos.push({ sql, parametros });
          if (sql.includes('SELECT r.id, r.usuario_id')) {
            return [{
              id: 8,
              usuario_id: 'usuario-id',
              expira_en: new Date(Date.now() + 60_000),
              usado: false,
              password_hash: null,
              correo_hash: huellaCorreo,
              rol: 'CONSULTOR_COMUNAL',
              activo: true,
              correo_recuperacion: correo,
              correo_recuperacion_verificado_en: new Date(),
            }];
          }
          return [];
        },
      }),
  };
  const servicio = new AuthService(
    {},
    {},
    dataSource,
    { get: (clave) => ({ SMTP_HOST: 'smtp', SMTP_USER: 'user', SMTP_PASS: 'pass' })[clave] },
    { blindIndex: () => huellaCorreo },
  );
  let avisoEnviado = false;
  servicio.crearTransporteCorreo = () => ({
    sendMail: async (mail) => {
      avisoEnviado = mail.to === correo;
    },
  });

  const clave = 'ClaveNueva123!';
  const respuesta = await servicio.completarRecuperacion({
    token: 'a'.repeat(64),
    password: clave,
    confirmacion: clave,
  });
  assert.equal(respuesta.ok, true);
  assert.equal(avisoEnviado, true);
  const cambio = pasos.find((paso) => paso.sql.includes('SET password_hash = $1'));
  assert.ok(await require('bcryptjs').compare(clave, cambio.parametros[0]));
  assert.ok(pasos.some((paso) => paso.sql.includes('UPDATE sigmpp.usuario_sesion')));
  assert.ok(pasos.some((paso) => paso.sql.includes('DELETE FROM sigmpp.login_bloqueo')));
  assert.ok(!JSON.stringify(pasos).includes(clave));
});

test('ADMIN_CFG recupera por correo verificado sin TOTP si no lo habilitó', async () => {
  const pasos = [];
  const huellaCorreo = Buffer.from('huella-correo');
  const dataSource = {
    query: async (sql) => sql.includes('password_hash IS NULL') ? [{ id: 8 }] : [],
    transaction: async (operacion) =>
      operacion({
        query: async (sql, parametros = []) => {
          pasos.push({ sql, parametros });
          if (sql.includes('SELECT r.id, r.usuario_id')) {
            return [{
              id: 8,
              usuario_id: 'admin-id',
              expira_en: new Date(Date.now() + 60_000),
              usado: false,
              password_hash: null,
              correo_hash: huellaCorreo,
              rol: 'ADMIN_CFG',
              activo: true,
              correo_recuperacion: 'admin@example.test',
              correo_recuperacion_verificado_en: new Date(),
              totp_habilitado: false,
            }];
          }
          return [];
        },
      }),
  };
  const servicio = new AuthService(
    {},
    {},
    dataSource,
    {
      get: (clave) =>
        ({
          SMTP_HOST: 'smtp.example.test',
          SMTP_USER: 'correo@example.test',
          SMTP_PASS: 'clave-de-prueba',
        })[clave],
    },
    { blindIndex: () => huellaCorreo },
  );
  servicio.crearTransporteCorreo = () => ({ sendMail: async () => undefined });
  const clave = 'ClaveNueva123!';
  const respuesta = await servicio.completarRecuperacion({
    token: 'b'.repeat(64),
    password: clave,
    confirmacion: clave,
  });

  assert.equal(respuesta.ok, true);
  assert.equal(
    pasos.some((paso) => paso.sql.includes('SELECT secreto, habilitado_en')),
    false,
  );
  assert.ok(pasos.some((paso) => paso.sql.includes('SET password_hash = $1')));
});

test('la recuperación de SUPER_ADMIN no omite TOTP cuando falta el factor', async () => {
  const pasos = [];
  const dataSource = {
    query: async (sql) => sql.includes('SELECT r.id') ? [{ id: 8 }] : [],
    transaction: async (operacion) =>
      operacion({
        query: async (sql) => {
          pasos.push(sql);
          if (sql.includes('SELECT r.id, r.usuario_id')) {
            return [{
              id: 8,
              usuario_id: 'super-admin-id',
              expira_en: new Date(Date.now() + 60_000),
              usado: false,
              password_hash: null,
              correo_hash: Buffer.from('huella-correo'),
              rol: 'SUPER_ADMIN',
              activo: true,
              correo_recuperacion: 'super@example.test',
              correo_recuperacion_verificado_en: new Date(),
            }];
          }
          return [];
        },
      }),
  };
  const servicio = new AuthService(
    {},
    {},
    dataSource,
    { get: () => undefined },
    { blindIndex: () => Buffer.from('huella-correo') },
  );
  await assert.rejects(
    () => servicio.completarRecuperacion({
      token: 'a'.repeat(64),
      password: 'ClaveNueva123!',
      confirmacion: 'ClaveNueva123!',
      codigo_totp: '123456',
    }),
    BadRequestException,
  );
  assert.ok(pasos.some((sql) => sql.includes('FROM sigmpp.usuario_totp')));
  assert.equal(pasos.some((sql) => sql.includes('SET password_hash = $1')), false);
});

test('la recuperación usa token de un solo uso, bcrypt y revoca credenciales anteriores', () => {
  const leer = (relativo) => fs.readFileSync(path.join(raiz, relativo), 'utf8');
  const controlador = leer('src/auth/auth.controller.ts');
  const servicio = leer('src/auth/auth.service.ts');
  const dtos = leer('src/auth/dtos.ts');
  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '011_recuperacion_sesion.sql'),
    'utf8',
  );
  const migracionNueva = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '019_recuperacion_correo_totp.sql'),
    'utf8',
  );

  assert.match(controlador, /@Post\('recuperacion\/solicitar'\)/);
  assert.match(controlador, /@Get\('recuperacion\/aprobar'\)/);
  assert.match(controlador, /@Post\('recuperacion\/aprobar'\)/);
  assert.match(controlador, /@Post\('recuperacion\/completar'\)/);
  assert.match(controlador, /@Post\('seguridad\/correo\/confirmar'\)/);
  assert.match(controlador, /@Roles\('ADMIN_CFG', 'SUPER_ADMIN'\)/);
  assert.ok(!controlador.includes('?token='));
  assert.match(dtos, /class SolicitarRecuperacionDto/);
  assert.match(dtos, /class AprobarRecuperacionDto/);
  assert.match(servicio, /bcrypt\.hash\(dto\.password, 12\)/);
  assert.match(servicio, /this\.hashSecreto\(token\)/);
  assert.match(servicio, /INSERT INTO sigmpp\.recuperacion_sesion/);
  assert.match(servicio, /pg_advisory_xact_lock/);
  assert.match(servicio, /credencial_cambiada_en = now\(\)/);
  assert.match(servicio, /DELETE FROM sigmpp\.login_bloqueo/);
  assert.match(servicio, /RECUPERACION_SOLICITADA/);
  assert.match(servicio, /RECUPERACION_APROBADA/);
  assert.match(migracion, /CREATE TABLE IF NOT EXISTS sigmpp\.recuperacion_sesion/);
  assert.match(migracion, /GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp\.recuperacion_sesion/);
  assert.match(migracionNueva, /correo_recuperacion_verificado_en/);
  assert.match(migracionNueva, /ALTER COLUMN password_hash DROP NOT NULL/);
  assert.match(migracionNueva, /CREATE TABLE IF NOT EXISTS sigmpp\.usuario_totp/);
  assert.match(migracionNueva, /CREATE TABLE IF NOT EXISTS sigmpp\.usuario_totp_codigo_respaldo/);
});

test('TOTP usa RFC 6238, rechaza replay y genera códigos de respaldo aleatorios', () => {
  const secretoRfc = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(codigoTotpParaPaso(secretoRfc, 1), '287082');

  const secreto = crearSecretoTotp();
  const paso = 58_000_000;
  const codigo = codigoTotpParaPaso(secreto, paso);
  const ahora = paso * 30_000;
  assert.equal(pasoTotpCoincidente(secreto, codigo, ahora, paso - 1), paso);
  assert.equal(pasoTotpCoincidente(secreto, codigo, ahora, paso), null);
  assert.equal(pasoTotpCoincidente(secreto, '000000', ahora, paso - 1), null);

  const codigos = crearCodigosRespaldo();
  assert.equal(codigos.length, 10);
  assert.ok(codigos.every((valor) => /^[A-F0-9]{24}$/.test(valor)));
  assert.equal(
    normalizarCodigoRespaldo(`${codigos[0].slice(0, 12)}-${codigos[0].slice(12)}`),
    codigos[0],
  );
  assert.equal(new Set(codigos).size, codigos.length);
});

test('los DTO nuevos acotan identificadores, correo, clave y factores', async () => {
  const solicitud = plainToInstance(SolicitarRecuperacionDto, { identificador: '12345678' });
  assert.deepEqual(await validate(solicitud), []);
  const solicitudInvalida = plainToInstance(SolicitarRecuperacionDto, {
    identificador: 'x'.repeat(255),
  });
  assert.ok((await validate(solicitudInvalida)).length > 0);

  const correo = plainToInstance(ActualizarCorreoRecuperacionDto, {
    correo: 'persona@example.test',
    password: 'ClaveActual123!',
  });
  assert.deepEqual(await validate(correo), []);
  const totp = plainToInstance(ConfirmarTotpDto, { codigo: '123456' });
  assert.deepEqual(await validate(totp), []);
  const completar = plainToInstance(CompletarRecuperacionDto, {
    token: 'a'.repeat(64),
    password: 'ClaveNueva123!',
    confirmacion: 'ClaveNueva123!',
    codigo_totp: '123456',
  });
  assert.deepEqual(await validate(completar), []);
});

test('la recuperación aprobada limpia los bloqueos asociados a la cuenta', async () => {
  const usuarioId = 'super-admin-id';
  const consultasTransaccion = [];
  const dataSource = {
    query: async () => [],
    transaction: async (operacion) =>
      operacion({
        query: async (sql, parametros = []) => {
          consultasTransaccion.push({ sql, parametros });
          if (sql.includes('SELECT r.id, r.usuario_id')) {
            return [
              {
                id: 8,
                usuario_id: usuarioId,
                password_hash: 'bcrypt-hash',
                identificador_hash: 'legacy-hash',
                expira_en: new Date(Date.now() + 60_000),
                usado: false,
                rol: 'SUPER_ADMIN',
                activo: true,
                correo_recuperacion_verificado_en: null,
                totp_habilitado: false,
              },
            ];
          }
          return [];
        },
      }),
  };
  const servicio = new AuthService({}, {}, dataSource, { get: () => undefined }, {});

  const resultado = await servicio.aprobarRecuperacion('a'.repeat(64));

  assert.equal(resultado.ok, true);
  const limpieza = consultasTransaccion.find((consulta) =>
    consulta.sql.includes('DELETE FROM sigmpp.login_bloqueo'),
  );
  assert.deepEqual(limpieza.parametros, [usuarioId]);
  assert.match(limpieza.sql, /WHERE usuario_id = \$1/);
});

test('la aprobación legada rechaza cuentas inactivas o con TOTP privilegiado habilitado', async () => {
  for (const cuenta of [
    { rol: 'SUPER_ADMIN', activo: true, totp_habilitado: true },
    { rol: 'CONSULTOR_COMUNAL', activo: false, totp_habilitado: false },
  ]) {
    const consultas = [];
    const dataSource = {
      query: async () => [],
      transaction: async (operacion) =>
        operacion({
          query: async (sql, parametros = []) => {
            consultas.push({ sql, parametros });
            if (sql.includes('SELECT r.id, r.usuario_id')) {
              return [{
                id: 8,
                usuario_id: 'cuenta-id',
                password_hash: 'bcrypt-hash',
                identificador_hash: 'legacy-hash',
                expira_en: new Date(Date.now() + 60_000),
                usado: false,
                correo_recuperacion_verificado_en: null,
                ...cuenta,
              }];
            }
            return [];
          },
        }),
    };
    const servicio = new AuthService({}, {}, dataSource, { get: () => undefined }, {});

    const resultado = await servicio.aprobarRecuperacion('a'.repeat(64));

    assert.equal(resultado.ok, false);
    assert.equal(
      consultas.some((consulta) => consulta.sql.includes('SET password_hash')),
      false,
    );
    assert.ok(consultas.some((consulta) =>
      consulta.sql.includes('UPDATE sigmpp.recuperacion_sesion SET usado = true'),
    ));
  }
});

test('los intentos fallidos de una cuenta guardan su vínculo para recuperación selectiva', async () => {
  const consultas = [];
  const dataSource = {
    query: async (sql, parametros = []) => {
      consultas.push({ sql, parametros });
      return [];
    },
  };
  const servicio = new AuthService({}, {}, dataSource, { get: () => undefined }, {});

  await servicio.registrarFalloLogin('super@example.test', '127.0.0.1', 'super-admin-id');

  const registro = consultas.find((consulta) => consulta.sql.includes('INSERT INTO sigmpp.login_bloqueo'));
  assert.match(registro.sql, /usuario_id/);
  assert.equal(registro.parametros[2], 'super-admin-id');
});

test('los controles adicionales de seguridad están presentes en código y configuración', () => {
  const leer = (relativo) => fs.readFileSync(path.join(raiz, relativo), 'utf8');
  const compose = fs.readFileSync(path.join(raiz, '..', 'docker-compose.yml'), 'utf8');
  const login = fs.readFileSync(
    path.join(raiz, '..', 'frontend', 'src', 'pages', 'LoginPage.tsx'),
    'utf8',
  );
  const principal = leer('src/main.ts');
  const servicio = leer('src/auth/auth.service.ts');
  const filtro = leer('src/common/errores.filter.ts');
  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '009_seguridad_db.sql'),
    'utf8',
  );
  assert.match(compose, /\$\{JWT_SECRET:\?/);
  assert.match(compose, /\$\{DB_APP_PASSWORD:\?/);
  assert.match(compose, /127\.0\.0\.1:\$\{WEB_PORT/);
  assert.ok(!/dev-only-secret/.test(compose));
  assert.ok(!/Acceso de demostración/.test(login));
  assert.match(principal, /hsts:/);
  assert.match(servicio, /sigmpp\.login_bloqueo/);
  assert.match(filtro, /Retry-After/);
  assert.match(migracion, /CREATE ROLE sigmpp_app/);
  assert.match(migracion, /REVOKE CREATE ON SCHEMA sigmpp FROM sigmpp_app/);
});

test('nginx no intercepta las rutas API .js con el manejador de archivos estáticos', () => {
  const nginx = fs.readFileSync(path.join(raiz, '..', 'frontend', 'nginx.conf'), 'utf8');
  assert.match(nginx, /location \^~ \/api\/ \{/);
  assert.ok(!/location \/api\/ \{/.test(nginx));
});

test('el webhook firmado y el snippet verifican HMAC e idempotencia sin secretos fijos', () => {
  const servicio = fs.readFileSync(
    path.join(raiz, 'src/modules/google-sheet/google-sheet.service.ts'),
    'utf8',
  );
  const modal = fs.readFileSync(
    path.join(raiz, '..', 'frontend', 'src', 'components', 'GoogleSheetSyncModal.tsx'),
    'utf8',
  );
  assert.match(servicio, /createHmac\('sha256', secreto\)/);
  assert.match(servicio, /'X-Firma': firma/);
  assert.match(servicio, /'X-Idempotencia': idempotencia/);
  assert.match(modal, /getProperty\('SECRETO_WEBHOOK'\)/);
  assert.match(modal, /computeHmacSha256Signature/);
  assert.match(modal, /iguales\(esperada, firma\)/);
  assert.match(modal, /600000/);
  assert.ok(!/SECRETO_WEBHOOK'\s*:\s*'/.test(modal));
  assert.ok(!/macros\/s\/[A-Za-z0-9]{10}/.test(modal));
});

test('la exportación del Google Sheet exige SUPER_ADMIN, usa límite de operación pesada y no se cachea', () => {
  const controlador = fs.readFileSync(
    path.join(raiz, 'src/modules/google-sheet/google-sheet.controller.ts'),
    'utf8',
  );
  const inicio = controlador.indexOf("@Post('exportar.xlsx')");
  assert.ok(inicio >= 0);
  const segmento = controlador.slice(inicio, inicio + 1100);
  assert.match(segmento, /@Roles\('SUPER_ADMIN'\)/);
  assert.match(segmento, /@HttpCode\(HttpStatus\.OK\)/);
  assert.match(segmento, /Cache-Control', 'no-store'/);
  assert.equal(bucketPara('/api/v1/google-sheet/exportar.xlsx', false, 'POST'), 'importacion');
  assert.equal(bucketPara('/api/v1/google-sheet/exportar.xlsx', false, 'GET'), 'lectura');
});

test('la exportación aplica tope con aviso, neutraliza fórmulas y registra traza sin PII', async () => {
  assert.equal(LIMITE_EXPORTACION, 10_000);
  assert.equal(valorSeguroParaExcel('=HIPERVINCULO()'), "'=HIPERVINCULO()");
  assert.equal(valorSeguroParaExcel('+SUM(A1:A2)'), "'+SUM(A1:A2)");
  assert.equal(valorSeguroParaExcel('@cmd'), "'@cmd");
  assert.equal(valorSeguroParaExcel('Sucre'), 'Sucre');

  const encabezados = ['MUNICIPIO', 'CONSULTA', 'CODIGO'];
  const items = Array.from({ length: LIMITE_EXPORTACION + 2 }, (_, indice) => ({
    campos: [
      { campo: encabezados[0], valor: indice === 0 ? '=1+1' : 'Sucre' },
      { campo: encabezados[1], valor: '2026' },
      { campo: encabezados[2], valor: String(indice) },
    ],
  }));
  const servicio = Object.create(GoogleSheetService.prototype);
  servicio.obtenerExpedientes = async () => items;
  servicio.obtenerEncabezados = async () => encabezados;
  servicio.cacheEncabezados = encabezados;

  const resultado = await servicio.generarExportacionGoogleSheet();
  assert.equal(resultado.filas, LIMITE_EXPORTACION);
  assert.equal(resultado.total, LIMITE_EXPORTACION + 2);
  assert.equal(resultado.truncado, true);
  const hoja = resultado.libro.getWorksheet('Google Sheet sincronizado');
  assert.equal(hoja.rowCount, LIMITE_EXPORTACION + 1);
  assert.equal(hoja.getCell('A2').value, "'=1+1");
  const control = resultado.libro.getWorksheet('Control de exportación');
  assert.match(control.getCell('B6').value, /no fue incluido/);

  let consulta;
  let parametros;
  servicio.dataSource = {
    query: async (sql, params) => {
      consulta = sql;
      parametros = params;
      return [];
    },
  };
  servicio.logger = { error: () => {} };
  await servicio.registrarExportacionGoogleSheet(
    { sub: '11111111-1111-4111-8111-111111111111', email: 'persona@ejemplo.com' },
    { filas: 10, total: 12, truncado: true },
    'req-123',
  );
  assert.match(consulta, /EXPORTACION_GOOGLE_SHEET/);
  assert.match(consulta, /NULL, NULL/);
  assert.ok(!JSON.stringify(parametros).includes('persona@ejemplo.com'));
  assert.match(parametros[2], /"truncado":true/);
});

test('el catálogo público de comunas usa bucket propio, validación y límite', () => {
  const territorio = fs.readFileSync(
    path.join(raiz, 'src/modules/territorio/territorio.module.ts'),
    'utf8',
  );
  assert.match(territorio, /@Get\('catalogo-comunas'\)/);
  assert.match(territorio, /@Type\(\(\) => Number\)/);
  assert.match(territorio, /sigmpp\.catalogo_consultor/);
  assert.match(territorio, /LIMIT 500/);
  assert.equal(bucketPara('/api/v1/territorio/catalogo-comunas', true, 'GET'), 'catalogo');
  assert.equal(bucketPara('/api/v1/territorio/municipios', true, 'GET'), 'auth');
});

test('actualizar lectura del Google Sheet permite roles autenticados y no expone sincronización por webhook', async () => {
  const reflector = {
    getAllAndOverride: () => ROLES,
  };
  const guard = new RolesGuard(reflector);
  for (const rol of ROLES) {
    assert.equal(guard.canActivate(contextoHttp({ user: { rol } })), true);
  }
  assert.throws(() => guard.canActivate(contextoHttp({ user: { rol: 'ROL_INVALIDO' } })), ForbiddenException);
  assert.throws(() => guard.canActivate(contextoHttp({})), ForbiddenException);

  const dto = plainToInstance(ActualizarGoogleSheetDto, { campos: ['inventado'] });
  const errores = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  assert.equal(errores.length, 1);

  const controlador = fs.readFileSync(
    path.join(raiz, 'src/modules/google-sheet/google-sheet.controller.ts'),
    'utf8',
  );
  const bloque = controlador.slice(
    controlador.indexOf("@Post('actualizar')"),
    controlador.indexOf("@Get('config')"),
  );
  assert.match(bloque, /@Roles\(/);
  for (const rol of ROLES) assert.match(bloque, new RegExp(`'${rol}'`));
  assert.ok(!/@Public/.test(bloque));
  assert.match(bloque, /actualizarDatosGoogleSheet\(user\)/);
  assert.ok(!bloque.includes('enviarOverridesSheet'));
  assert.ok(!bloque.includes('registrarSincronizacionSheet'));
  const sincronizar = controlador.slice(controlador.indexOf("@Post('sincronizar')"));
  assert.match(sincronizar.slice(0, 220), /@Roles\('SUPER_ADMIN'\)/);
});

test('ADMIN_CFG puede editar proyectos individuales y baremo sin permisos masivos', () => {
  const googleSheet = fs.readFileSync(
    path.join(raiz, 'src/modules/google-sheet/google-sheet.controller.ts'),
    'utf8',
  );
  const edicionIndividual = googleSheet.slice(
    googleSheet.indexOf("@Patch('actualizar')"),
    googleSheet.indexOf("@Post('actualizar')"),
  );
  assert.match(edicionIndividual, /@Roles\('ADMIN_CFG', 'SUPER_ADMIN'\)/);

  const baremo = fs.readFileSync(
    path.join(raiz, 'src/modules/baremo/baremo.module.ts'),
    'utf8',
  );
  const guardadoBaremo = baremo.slice(
    baremo.indexOf("@Put(':id/baremo')"),
    baremo.indexOf('@AuditActivity', baremo.indexOf("@Put(':id/baremo')")),
  );
  assert.match(guardadoBaremo, /@Roles\('ADMIN_CFG', 'SUPER_ADMIN'\)/);

  const adminActualizaDatos = googleSheet.slice(
    googleSheet.indexOf("@Post('actualizar')"),
    googleSheet.indexOf("@Get('config')"),
  );
  assert.match(adminActualizaDatos, /@Roles\([\s\S]*?'ADMIN_CFG'/);
});

test('el rol genérico CONSULTOR desaparece y quedan tres condiciones válidas', async () => {
  assert.deepEqual(ROLES_CONSULTOR, [
    'CONSULTOR_ESTADAL',
    'CONSULTOR_MUNICIPAL',
    'CONSULTOR_COMUNAL',
  ]);
  const base = {
    nombres: 'Nombre',
    apellidos: 'Apellido',
    cedula: '12345678',
    telefono: '04141234567',
    correo_recuperacion: 'persona@example.test',
    password: 'Abc1!xyz',
  };
  const estadal = plainToInstance(CrearSesionDto, {
    ...base,
    condicion: 'CONSULTOR_ESTADAL',
  });
  assert.deepEqual(await validate(estadal), []);
  const generico = plainToInstance(CrearSesionDto, {
    ...base,
    condicion: 'CONSULTOR',
    municipio_id: 1,
    circuito_comunal: 'Circuito',
    comuna: 'Comuna',
  });
  assert.ok((await validate(generico)).some((error) => error.property === 'condicion'));
  const fuentes = [
    'src/entities/usuario.entity.ts',
    'src/auth/dtos.ts',
    'src/auth/auth.service.ts',
    'src/auth/auth.controller.ts',
    'src/common/scope.service.ts',
    'src/modules/reportes/reportes.module.ts',
    'src/modules/proyectos/proyectos.module.ts',
  ];
  for (const relativo of fuentes) {
    const contenido = fs.readFileSync(path.join(raiz, relativo), 'utf8');
    assert.ok(!/['"]CONSULTOR['"]/.test(contenido), relativo);
  }
  const controlador = fs.readFileSync(
    path.join(raiz, 'src/auth/auth.controller.ts'),
    'utf8',
  );
  assert.ok(!/registro\/consultor|registroConsultor/.test(controlador));
});

test('ScopeService aplica alcance estadal, municipal y comunal fail-closed', async () => {
  const servicio = new ScopeService({ query: async () => [] });
  const usuario = (rol, municipioId, comuna = null) => ({
    sub: '11111111-1111-4111-8111-111111111111',
    email: 'usuario@ejemplo.invalid',
    rol,
    municipioId,
    alcance: { municipio_id: municipioId, municipio_nombre: null, circuito_comunal: null, comuna },
  });
  const estadal = await servicio.resolve(usuario('CONSULTOR_ESTADAL', null));
  assert.equal(estadal.municipioId, null);
  assert.equal(estadal.bloqueado, false);

  const municipal = await servicio.resolve(usuario('CONSULTOR_MUNICIPAL', 7));
  assert.equal(municipal.municipioId, 7);
  assert.equal(municipal.comuna, null);
  assert.equal(municipal.bloqueado, false);

  const comunal = await servicio.resolve(usuario('CONSULTOR_COMUNAL', 7, 'La Rosa'));
  assert.equal(comunal.municipioId, 7);
  assert.equal(comunal.comuna, 'La Rosa');
  assert.equal(comunal.bloqueado, false);

  const comunalSinAlcance = await servicio.resolve(usuario('CONSULTOR_COMUNAL', 7));
  assert.equal(comunalSinAlcance.bloqueado, true);

  const sinMunicipio = await servicio.resolve(usuario('CONSULTOR_MUNICIPAL', null));
  assert.equal(sinMunicipio.bloqueado, true);
});

test('el filtro territorial compara comuna y circuito exactamente sin interpretar comodines', () => {
  const where = [];
  const params = [];
  addTerritorioDetalle(
    where,
    params,
    { comuna: '%', circuitoComunal: '_' },
    { comuna: 'c.nombre', circuito: 'cc.nombre' },
  );

  assert.deepEqual(params, ['%', '_']);
  assert.match(where[0], /unaccent\(lower\(btrim\(c\.nombre\)\)\) =/);
  assert.match(where[1], /unaccent\(lower\(btrim\(cc\.nombre\)\)\) =/);
  assert.ok(where.every((clausula) => !clausula.includes('LIKE')));
});

test('las consultas por alcance comunal no aceptan coincidencias parciales', () => {
  const archivos = [
    'src/modules/opp/opp.module.ts',
    'src/modules/proyectos/proyectos.module.ts',
    'src/modules/geo/geo.module.ts',
    'src/modules/dashboard/dashboard.module.ts',
  ];
  for (const archivo of archivos) {
    const codigo = fs.readFileSync(path.join(raiz, archivo), 'utf8');
    assert.match(codigo, /unaccent\(lower\(btrim\(c\.nombre\)\)\)\s*=\s*unaccent\(lower\(btrim\(/);
    assert.doesNotMatch(
      codigo,
      /unaccent\(lower\(c\.nombre\)\)\s+LIKE\s+unaccent\(lower\(\$\{\s*params\.length\s*\}\)\)/,
    );
  }
  const sheet = fs.readFileSync(
    path.join(raiz, 'src/modules/google-sheet/google-sheet.service.ts'),
    'utf8',
  );
  assert.match(sheet, /normalizarTerritorio\(item\.municipio \?\? ''\) !== normalizarTerritorio\(alcance\.municipioNombre\)/);
  assert.match(sheet, /normalizarTerritorio\(item\.comuna \?\? ''\) !== normalizarTerritorio\(alcance\.comuna\)/);
  const proyectos = fs.readFileSync(
    path.join(raiz, 'src/modules/proyectos/proyectos.module.ts'),
    'utf8',
  );
  assert.match(proyectos, /if \(!actual \|\| actual !== permitida\)/);
  assert.match(proyectos, /COALESCE\(proyecto\.comuna_id, cc\.comuna_id\)/);
});

test('una solicitud pública comunal queda inactiva hasta aprobación de SUPER_ADMIN', async () => {
  const consultas = [];
  const insercionesTransaccion = [];
  const dataSource = {
    query: async (sql, params = []) => {
      consultas.push({ sql, params });
      if (sql.includes('FROM sigmpp.municipio')) return [{ id: 1, nombre: 'Municipio de prueba' }];
      return [];
    },
    transaction: async (operacion) =>
      operacion({
        query: async (sql, params = []) => {
          insercionesTransaccion.push({ sql, params });
          if (sql.includes('INSERT INTO sigmpp.persona')) return [{ id: 'persona-id' }];
          if (sql.includes('INSERT INTO sigmpp.usuario')) {
            return [{
              id: 'usuario-id',
              email: params[0],
              rol: params[3],
              municipio_id: params[6],
              circuito_comunal: params[7],
              comuna: params[8],
            }];
          }
          return [];
        },
      }),
  };
  const servicio = new AuthService(
    { update: async () => { throw new Error('No debe activar la cuenta'); } },
    {},
    dataSource,
    { get: () => undefined },
    {
      blindIndex: () => Buffer.from('hash'),
      maskDocument: () => '1-***78',
      encrypt: () => Buffer.from('cifrado'),
    },
  );
  servicio.enviarNotificacionSesion = async () => true;
  servicio.construirSesion = async () => {
    throw new Error('Una solicitud pendiente no debe obtener JWT');
  };

  const respuesta = await servicio.crearSesion({
    nombres: 'Nombre de prueba',
    apellidos: 'Apellido de prueba',
    cedula: '12345678',
    telefono: '04141234567',
    correo_recuperacion: 'persona@example.test',
    municipio_id: 1,
    circuito_comunal: '',
    comuna: 'Comuna autorizada',
    condicion: 'CONSULTOR_COMUNAL',
    password: 'ClaveFuerte123!',
  });

  const insercionUsuario = insercionesTransaccion.find((item) =>
    item.sql.includes('INSERT INTO sigmpp.usuario'),
  );
  assert.equal(respuesta.pendiente, true);
  assert.equal('access_token' in respuesta, false);
  assert.equal(insercionUsuario.params[5], false);
  assert.ok(consultas.some((item) =>
    item.sql.includes('INSERT INTO sigmpp.aprobacion_sesion_admin'),
  ));
  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '020_revalidacion_consultor_comunal.sql'),
    'utf8',
  );
  assert.match(migracion, /rol = 'CONSULTOR_COMUNAL'/);
  assert.match(migracion, /SET activo = false/);
  assert.match(migracion, /credencial_cambiada_en = now\(\)/);
  assert.match(migracion, /INSERT INTO sigmpp\.aprobacion_sesion_admin/);
});

test('la migración 013 anonimiza cuentas, sustituye el enum y carga el catálogo sin PII', () => {
  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '013_roles_consultores_catalogo.sql'),
    'utf8',
  );
  assert.match(migracion, /ALTER TYPE sigmpp\.rol_usuario RENAME TO rol_usuario_legacy/);
  assert.match(migracion, /'CONSULTOR_ESTADAL'/);
  assert.match(migracion, /'CONSULTOR_MUNICIPAL'/);
  assert.match(migracion, /'CONSULTOR_COMUNAL'/);
  assert.ok(!/'CONSULTOR'::sigmpp\.rol_usuario/.test(migracion));
  assert.match(migracion, /eliminado-' \|\| id \|\| '@invalid\.local'/);
  assert.match(migracion, /USUARIO_ELIMINADO/);
  assert.match(migracion, /CREATE TABLE IF NOT EXISTS sigmpp\.catalogo_consultor/);
  assert.match(migracion, /GRANT SELECT ON sigmpp\.catalogo_consultor TO sigmpp_app/);
  assert.equal((migracion.match(/^\s{2}\(\d+, '/gm) ?? []).length, 842);
});

test('la función de auditoría escribe en sigmpp sin depender del search_path del llamador', () => {
  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '015_auditoria_search_path.sql'),
    'utf8',
  );
  assert.match(migracion, /CREATE OR REPLACE FUNCTION sigmpp\.fn_auditoria\(\)/);
  assert.match(migracion, /SET search_path = sigmpp, public/);
  assert.match(migracion, /INSERT INTO sigmpp\.auditoria/);
  assert.ok(!/INSERT INTO auditoria/.test(migracion));
});

test('los casts de enum están calificados con sigmpp para el search_path del rol app', () => {
  const listarTs = (directorio) =>
    fs.readdirSync(directorio, { withFileTypes: true }).flatMap((entrada) => {
      const ruta = path.join(directorio, entrada.name);
      if (entrada.isDirectory()) return listarTs(ruta);
      return entrada.name.endsWith('.ts') ? [ruta] : [];
    });
  for (const ruta of listarTs(path.join(raiz, 'src'))) {
    const contenido = fs.readFileSync(ruta, 'utf8');
    assert.ok(
      !/::(?:estatus_rendicion|estatus_incidencia|estatus_proyecto|fuente_geo|tipo_opp|estatus_cc|rol_usuario)\b/.test(contenido),
      path.relative(raiz, ruta),
    );
  }
  const proyectos = fs.readFileSync(path.join(raiz, 'src', 'modules', 'proyectos', 'proyectos.module.ts'), 'utf8');
  assert.match(proyectos, /\$2::sigmpp\.estatus_rendicion/);
  assert.match(proyectos, /\$3::sigmpp\.estatus_incidencia/);
});
