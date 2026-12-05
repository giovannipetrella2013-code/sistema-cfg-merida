const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');

const raiz = path.join(__dirname, '..');
const { parsearCsv } = require(path.join(raiz, 'dist/common/csv.js'));
const { bucketPara } = require(path.join(raiz, 'dist/common/rate-limit.guard.js'));
const { validateEnv } = require(path.join(raiz, 'dist/config/env.validation.js'));
const {
  ConsultarFilasDto,
  EditarFilaDto,
  IdFilaDto,
  ConfigurarWebhookDto,
  FUENTES_TERRITORIALES,
  normalizarTerritorio,
  coincideConComuna,
} = require(path.join(raiz, 'dist/modules/datos-territoriales/datos-territoriales.module.js'));

function entornoBase() {
  return {
    NODE_ENV: 'test',
    PORT: '3001',
    DATABASE_URL: 'postgresql://usuario:clave@localhost:5432/base',
    DB_SSL: 'false',
    JWT_SECRET: 'a'.repeat(40),
    JWT_EXPIRES_IN: '15m',
    ENCRYPTION_KEY: '9'.repeat(64),
    CORS_ORIGIN: 'http://localhost:8081',
    API_PUBLIC_URL: 'http://localhost:3001',
    GOOGLE_SHEET_CSV_URL: 'https://docs.google.com/spreadsheets/expedientes/pub?output=csv',
    DATA_COMUNAS_CSV_URL: 'https://docs.google.com/spreadsheets/comunas/pub?output=csv',
    CONSEJOS_COMUNALES_CSV_URL: 'https://docs.google.com/spreadsheets/consejos/pub?output=csv',
    GOOGLE_SHEET_WEBHOOK_SECRET: 'c'.repeat(32),
    TRUST_PROXY: 'false',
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

test('el parser CSV respeta comas y saltos de línea dentro de comillas', () => {
  const filas = parsearCsv('A,B\n"x,y","linea1\nlinea2"\n');
  assert.deepEqual(filas, [
    ['A', 'B'],
    ['x,y', 'linea1\nlinea2'],
  ]);
});

test('el catálogo territorial conserva las 14 y 13 cabeceras exactas de las hojas', () => {
  const comunas = FUENTES_TERRITORIALES['DATA COMUNAS'];
  const consejos = FUENTES_TERRITORIALES['COMUNAS CON CONSEJOS COMUNALES'];
  assert.equal(comunas.columnas.length, 14);
  assert.equal(consejos.columnas.length, 13);
  assert.equal(comunas.columnas[0], 'N°');
  assert.equal(comunas.columnas[1], 'SITUR COMUNA');
  assert.equal(comunas.columnas[13], 'PRE-CARGADAS');
  assert.equal(consejos.columnas[9], 'SITUR CONSEJO COMUNAL ANTIGUO');
  assert.equal(consejos.columnas[12], 'FECHA DE ADECUACION VIGENTE');
  assert.equal(comunas.columnaBusqueda, 'SITUR COMUNA');
  assert.equal(consejos.columnaBusqueda, 'SITUR CONSEJO COMUNAL ANTIGUO');
});

test('la normalización territorial unifica mayúsculas y tildes de los 23 municipios', () => {
  assert.equal(normalizarTerritorio('CAMPO ELíAS'), normalizarTerritorio('CAMPO ELÍAS'));
  assert.equal(normalizarTerritorio('Aricagua'), 'ARICAGUA');
  assert.equal(normalizarTerritorio('MUNICIPIO ANDRÉS BELLO'), normalizarTerritorio('Andres Bello'));
  assert.equal(normalizarTerritorio('  LIBERTADOR   '), 'LIBERTADOR');
});

test('los DTO territoriales rechazan fuentes, límites, ids y campos no permitidos', () => {
  const consulta = plainToInstance(ConsultarFilasDto, { clave: 'OTRA', limit: '101' });
  assert.ok(validateSync(consulta).length >= 2);
  const id = plainToInstance(IdFilaDto, { id: 'no-es-hash' });
  assert.ok(validateSync(id).length > 0);
  const edicion = plainToInstance(EditarFilaDto, {
    clave: 'DATA COMUNAS',
    campos: [{ campo: 'NOMBRE COMUNA', valor: 'Nuevo nombre' }],
  });
  assert.equal(validateSync(edicion).length, 0);
  const webhook = plainToInstance(ConfigurarWebhookDto, { clave: 'DATA COMUNAS', url: 'http://ejemplo.test/exec' });
  assert.equal(validateSync(webhook).length, 0);
});

test('el filtro por comuna usa el SITUR exacto o el nombre normalizado y valida su tamaño', () => {
  const consulta = plainToInstance(ConsultarFilasDto, {
    clave: 'COMUNAS CON CONSEJOS COMUNALES',
    comuna: '14-06-2000',
  });
  assert.equal(validateSync(consulta).length, 0);
  const demasiadoLarga = plainToInstance(ConsultarFilasDto, {
    clave: 'COMUNAS CON CONSEJOS COMUNALES',
    comuna: 'x'.repeat(121),
  });
  assert.ok(validateSync(demasiadoLarga).length > 0);
  assert.equal(coincideConComuna({ 'SITUR COMUNA': '14-06-2000' }, '14-06-2000'), true);
  assert.equal(coincideConComuna({ 'NOMBRE COMUNA': 'ANA ROSA SOTO LOBO' }, 'ana rosa soto lobo'), true);
  assert.equal(coincideConComuna({ 'SITUR COMUNA': '14-06-2000' }, 'OTRA COMUNA'), false);
});

test('el limitador usa lectura, importación y mutación según la ruta territorial', () => {
  assert.equal(bucketPara('/api/v1/datos-territoriales/filas', false, 'GET'), 'lectura');
  assert.equal(bucketPara('/api/v1/datos-territoriales/sincronizar', false, 'POST'), 'importacion');
  assert.equal(bucketPara('/api/v1/datos-territoriales/filas/abc', false, 'PATCH'), 'mutacion');
});

test('el entorno exige las dos URL públicas nuevas y rechaza hosts ajenos', () => {
  assert.equal(validateEnv(entornoBase()).DATA_COMUNAS_CSV_URL.includes('comunas'), true);
  const sinUrls = entornoBase();
  delete sinUrls.DATA_COMUNAS_CSV_URL;
  delete sinUrls.CONSEJOS_COMUNALES_CSV_URL;
  assert.throws(() => validateEnv(sinUrls), /DATA_COMUNAS_CSV_URL|CONSEJOS_COMUNALES_CSV_URL/);
  const hostInvalido = entornoBase();
  hostInvalido.DATA_COMUNAS_CSV_URL = 'https://ejemplo.test/pub?output=csv';
  assert.throws(() => validateEnv(hostInvalido), /DATA_COMUNAS_CSV_URL/);
});

test('la migración 016 crea el espejo, la configuración y concede DML al rol de app', () => {
  const sql = fs.readFileSync(path.join(raiz, '..', 'db', 'migrations', '016_datos_territoriales.sql'), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS sigmpp\.datos_territoriales_fila/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS sigmpp\.datos_territoriales_config/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp\.datos_territoriales_fila TO sigmpp_app/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON sigmpp\.datos_territoriales_config TO sigmpp_app/);
  assert.match(sql, /EXECUTE FUNCTION sigmpp\.fn_auditoria\('id_fila'\)/);
});

test('el snippet territorial verifica HMAC, anti-replay e idempotencia sin secretos fijos', () => {
  const snippet = fs.readFileSync(
    path.join(raiz, '..', 'frontend', 'src', 'lib', 'territorioAppsScript.ts'),
    'utf8',
  );
  assert.match(snippet, /SECRETO_WEBHOOK/);
  assert.match(snippet, /computeHmacSha256Signature/);
  assert.match(snippet, /Math\.abs\(Date\.now\(\) - Number\(marca\)\) > 300000/);
  assert.match(snippet, /600000/);
  assert.match(snippet, /resultado: 'ENVIADO'/);
  assert.doesNotMatch(snippet, /[a-f0-9]{64}/);
});
