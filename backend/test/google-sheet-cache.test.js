const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { ForbiddenException } = require('@nestjs/common');

const raiz = path.join(__dirname, '..');
const { GoogleSheetService } = require(path.join(raiz, 'dist/modules/google-sheet/google-sheet.service.js'));
const codigoServicio = fs.readFileSync(
  path.join(raiz, 'src/modules/google-sheet/google-sheet.service.ts'),
  'utf8',
);

const URL_CSV = 'https://docs.google.com/spreadsheets/d/e/ejemplo/pub?output=csv';
const CSV = 'MUNICIPIO,CONSULTA,CODIGO,NOMBRE_PROYECTO\nSucre,Popular,A1,Proyecto uno\n';
const CABECERAS = ['MUNICIPIO', 'CONSULTA', 'CODIGO', 'NOMBRE_PROYECTO'];

function respuestaCsv(csv, etag = null) {
  return {
    ok: true,
    status: 200,
    headers: { get: (nombre) => (nombre === 'etag' ? etag : null) },
    text: async () => csv,
  };
}

function crearServicio(respuesta) {
  const servicio = Object.create(GoogleSheetService.prototype);
  servicio.SHEET_CSV_URL = URL_CSV;
  servicio.cacheExpedientes = [];
  servicio.cacheEncabezados = [];
  servicio.cacheTimestamp = 0;
  servicio.cacheHash = '';
  servicio.cacheEtag = '';
  servicio.cachePromise = null;
  servicio.cacheVersion = 0;
  servicio.CACHE_TTL_MS = 3 * 60 * 1000;
  servicio.FETCH_TIMEOUT_MS = 15_000;
  servicio.dataSource = { query: async () => [] };
  servicio.scope = { resolve: async () => null };
  servicio.config = { get: () => URL_CSV };
  servicio.logger = { error() {}, warn() {}, log() {} };
  const peticiones = [];
  const fetchOriginal = global.fetch;
  global.fetch = async (url, opciones) => {
    peticiones.push({ url, opciones });
    return typeof respuesta === 'function' ? respuesta(peticiones.length) : respuesta;
  };
  return {
    servicio,
    peticiones,
    restaurar: () => {
      global.fetch = fetchOriginal;
    },
  };
}

test('las peticiones concurrentes comparten una sola descarga del Sheet', async () => {
  let resolver;
  const contexto = crearServicio(
    () => new Promise((resolve) => { resolver = resolve; }),
  );
  try {
    const primera = contexto.servicio.obtenerExpedientes(true);
    const segunda = contexto.servicio.obtenerExpedientes(true);
    const tercera = contexto.servicio.obtenerExpedientes();
    assert.equal(contexto.peticiones.length, 1);
    resolver(respuestaCsv(CSV));
    const [a, b, c] = await Promise.all([primera, segunda, tercera]);
    assert.equal(a.length, 1);
    assert.strictEqual(a, b);
    assert.strictEqual(a, c);
    assert.equal(contexto.peticiones.length, 1);
    assert.ok(contexto.peticiones[0].opciones.signal instanceof AbortSignal);
  } finally {
    contexto.restaurar();
  }
});

test('un CSV idéntico reutiliza el snapshot sin volver a parsearlo', async () => {
  const contexto = crearServicio(respuestaCsv(CSV, 'etag-1'));
  const parsear = contexto.servicio.parseCSV.bind(contexto.servicio);
  let parseos = 0;
  contexto.servicio.parseCSV = (texto) => {
    parseos += 1;
    return parsear(texto);
  };
  try {
    const primero = await contexto.servicio.obtenerExpedientes(true);
    contexto.servicio.cacheTimestamp = 0;
    const segundo = await contexto.servicio.obtenerExpedientes();
    assert.equal(contexto.peticiones.length, 2);
    assert.equal(parseos, 1);
    assert.strictEqual(segundo, primero);
    assert.equal(contexto.peticiones[1].opciones.headers['If-None-Match'], 'etag-1');
    assert.ok(Date.now() - contexto.servicio.cacheTimestamp < 1000);
  } finally {
    contexto.restaurar();
  }
});

test('un 304 conserva el snapshot y no lee el cuerpo', async () => {
  const contexto = crearServicio((numero) =>
    numero === 1
      ? respuestaCsv(CSV, 'etag-1')
      : {
          ok: false,
          status: 304,
          headers: { get: () => 'etag-1' },
          text: async () => { throw new Error('El cuerpo no debe leerse en un 304'); },
        },
  );
  try {
    const primero = await contexto.servicio.obtenerExpedientes(true);
    contexto.servicio.cacheTimestamp = 0;
    const segundo = await contexto.servicio.obtenerExpedientes();
    assert.strictEqual(segundo, primero);
    assert.equal(contexto.peticiones.length, 2);
    assert.equal(contexto.peticiones[1].opciones.headers['If-None-Match'], 'etag-1');
    assert.ok(Date.now() - contexto.servicio.cacheTimestamp < 1000);
  } finally {
    contexto.restaurar();
  }
});

test('/campos reutiliza las cabeceras en caché sin descargar el Sheet', async () => {
  const contexto = crearServicio(respuestaCsv(CSV));
  try {
    const expedientes = await contexto.servicio.obtenerExpedientes();
    assert.equal(expedientes.length, 1);
    assert.deepEqual(await contexto.servicio.obtenerEncabezados(), CABECERAS);
    assert.equal(contexto.peticiones.length, 1);
  } finally {
    contexto.restaurar();
  }
});

test('una descarga en curso no publica datos obsoletos tras invalidar la caché', async () => {
  let resolver;
  const contexto = crearServicio(
    () => new Promise((resolve) => { resolver = resolve; }),
  );
  try {
    const descarga = contexto.servicio.obtenerExpedientes(true);
    contexto.servicio.invalidarCache();
    resolver(respuestaCsv(CSV));
    const items = await descarga;
    assert.equal(items.length, 1);
    assert.equal(contexto.servicio.cacheTimestamp, 0);
    assert.equal(contexto.servicio.cacheExpedientes.length, 0);
  } finally {
    contexto.restaurar();
  }
});

test('la invalidación tras importar fuerza una sola descarga completa en la siguiente lectura', async () => {
  const contexto = crearServicio(respuestaCsv(CSV, 'etag-1'));
  const parsear = contexto.servicio.parseCSV.bind(contexto.servicio);
  let parseos = 0;
  contexto.servicio.parseCSV = (texto) => {
    parseos += 1;
    return parsear(texto);
  };
  try {
    await contexto.servicio.obtenerExpedientes(true);
    contexto.servicio.invalidarCache();
    assert.equal(contexto.servicio.cacheTimestamp, 0);
    assert.equal(contexto.servicio.cacheHash, '');
    assert.equal(contexto.servicio.cacheEtag, '');
    assert.equal(contexto.peticiones.length, 1);
    await contexto.servicio.obtenerExpedientes();
    assert.equal(contexto.peticiones.length, 2);
    assert.equal(contexto.peticiones[1].opciones.headers['If-None-Match'], undefined);
    assert.equal(parseos, 2);
  } finally {
    contexto.restaurar();
  }
});

test('importar y actualizar reutilizan el snapshot ya refrescado', () => {
  const bloqueImportar = codigoServicio.slice(
    codigoServicio.indexOf('async importarArchivo'),
    codigoServicio.indexOf('async registrarSincronizacionSheet'),
  );
  assert.equal((bloqueImportar.match(/obtenerExpedientes\(true\)/g) || []).length, 0);
  assert.match(bloqueImportar, /invalidarCache\(\)/);
  const bloqueActualizar = codigoServicio.slice(
    codigoServicio.indexOf('async actualizarExpediente('),
    codigoServicio.indexOf('async actualizarDatosGoogleSheet('),
  );
  assert.equal((bloqueActualizar.match(/obtenerExpedientes\(true\)/g) || []).length, 1);
});

test('actualizar datos solo refresca la caché y respeta el alcance sin enviar overrides', async () => {
  const csv = [
    'MUNICIPIO,CONSULTA,CODIGO,NOMBRE_PROYECTO',
    'Sucre,Popular,A1,Proyecto uno',
    'Sucre,Popular,A2,Proyecto dos',
    'Miranda,Otro,A3,Proyecto tres',
    '',
  ].join('\n');
  const contexto = crearServicio(respuestaCsv(csv, 'etag-1'));
  let envios = 0;
  contexto.servicio.enviarOverridesSheet = async () => {
    envios += 1;
  };
  contexto.servicio.scope = {
    resolve: async () => ({
      bloqueado: false,
      municipioId: 1,
      municipioNombre: 'Sucre',
      comuna: null,
      circuitoComunal: null,
    }),
  };
  try {
    await contexto.servicio.obtenerExpedientes(true);
    const respuesta = await contexto.servicio.actualizarDatosGoogleSheet({
      rol: 'CONSULTOR_MUNICIPAL',
    });
    assert.equal(respuesta.status, 'ok');
    assert.equal(respuesta.total, 2);
    assert.equal(respuesta.municipios, 1);
    assert.equal(respuesta.consultas, 1);
    assert.ok(!JSON.stringify(respuesta).includes('Proyecto'));
    assert.equal(contexto.peticiones.length, 2);
    assert.equal(envios, 0);
  } finally {
    contexto.restaurar();
  }
});

test('la edición individual de expedientes permite ADMIN_CFG y rechaza roles de consulta', async () => {
  const contexto = crearServicio(respuestaCsv(CSV));
  const escrituras = [];
  contexto.servicio.dataSource = {
    query: async (sql, parametros) => {
      escrituras.push({ sql, parametros });
      return [];
    },
  };
  contexto.servicio.getWebhookUrl = async () => '';
  try {
    await assert.rejects(
      contexto.servicio.actualizarExpediente(
        { codigo: 'A1' },
        { rol: 'CONSULTOR_MUNICIPAL', email: 'consulta@example.test', sub: 'usuario-consulta' },
      ),
      ForbiddenException,
    );
    assert.equal(escrituras.length, 0);

    const actualizado = await contexto.servicio.actualizarExpediente(
      { codigo: 'A1' },
      { rol: 'ADMIN_CFG', email: 'admin@example.test', sub: 'usuario-admin' },
    );
    assert.equal(actualizado.codigo, 'A1');
    const escritura = escrituras.find(({ sql }) => sql.includes('INSERT INTO sigmpp.google_sheet_override'));
    assert.ok(escritura);
    assert.equal(escritura.parametros[14], 'admin@example.test');
  } finally {
    contexto.restaurar();
  }
});

test('sincronizar overrides envía todas las filas devueltas por la consulta', async () => {
  const contexto = crearServicio(respuestaCsv(CSV));
  const filas = [
    { codigo: 'A1', campos: [{ campo: 'ESTATUS', valor: 'Solvente' }] },
    { codigo: 'A2', campos: '[{"campo":"ESTATUS","valor":"En Revisión"}]' },
  ];
  let consulta;
  let envio;
  contexto.servicio.dataSource = {
    query: async (sql, parametros) => {
      if (sql.includes('google_sheet_override')) {
        consulta = { sql, parametros };
        return filas;
      }
      return [];
    },
  };
  contexto.servicio.enviarPayloadWebhook = async (carga, idempotencia) => {
    envio = { carga, idempotencia };
    return { estado: 'ENVIADO' };
  };
  try {
    const resultado = await contexto.servicio.enviarOverridesSheet('req-123');
    assert.deepEqual(resultado, { total: 2, estado: 'ENVIADO' });
    assert.equal(consulta.parametros[0], 100);
    assert.equal(envio.carga.accion, 'sincronizar_overrides');
    assert.deepEqual(envio.carga.registros, [
      { CODIGO: 'A1', CAMPOS: [{ campo: 'ESTATUS', valor: 'Solvente' }] },
      { CODIGO: 'A2', CAMPOS: [{ campo: 'ESTATUS', valor: 'En Revisión' }] },
    ]);
    assert.equal(envio.idempotencia, 'overrides-req-123');
  } finally {
    contexto.restaurar();
  }
});
