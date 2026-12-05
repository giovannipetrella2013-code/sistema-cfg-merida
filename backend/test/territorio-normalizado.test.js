const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const ExcelJS = require('exceljs');

const raiz = path.join(__dirname, '..');

async function xlsxBuffer(filas) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Datos');
  const cols = Object.keys(filas[0]);
  ws.addRow(cols);
  for (const f of filas) ws.addRow(cols.map((c) => f[c] ?? ''));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test('importación consejos-comunales sincroniza tablas normalizadas por upsert en transacción', async () => {
  const { SalasGobiernoService } = require(path.join(raiz, 'dist/modules/salas-gobierno/salas-gobierno.module.js'));
  const qrCalls = [];
  const qr = {
    connect: async () => {},
    startTransaction: async () => { qrCalls.push(['begin']); },
    commitTransaction: async () => { qrCalls.push(['commit']); },
    rollbackTransaction: async () => { qrCalls.push(['rollback']); },
    release: async () => { qrCalls.push(['release']); },
    query: async (sql, params) => {
      qrCalls.push([sql.trim().slice(0, 60), params]);
      if (sql.includes('FROM sigmpp.municipio')) return [{ id: 1, codigo_cne: '1', nombre: 'Alberto Adriani' }];
      if (sql.includes('FROM sigmpp.parroquia')) return [{ id: 10, municipio_id: 1, nombre: 'Gabriel Picón G.' }];
      if (sql.includes('SELECT id, parroquia_id FROM sigmpp.comuna WHERE cod_com_cne')) return [];
      if (sql.includes('INSERT INTO sigmpp.comuna')) return [];
      if (sql.includes('FROM sigmpp.circuito_comunal WHERE codigo')) return [];
      if (sql.includes('INSERT INTO sigmpp.circuito_comunal')) return [];
      if (sql.includes('FROM sigmpp.consejo_comunal WHERE codigo_situr')) return [];
      if (sql.includes('INSERT INTO sigmpp.consejo_comunal')) return [];
      if (sql.includes('SELECT id, parroquia_id FROM sigmpp.comuna WHERE cod_com_cne = $1')) return [{ id: '11111111-1111-4111-8111-111111111111', parroquia_id: 10 }];
      return [];
    },
  };
  const dataSource = {
    query: async (sql) => {
      if (sql.includes('SELECT filas FROM sigmpp.datos_fuente_excel')) return [];
      return [];
    },
    createQueryRunner: () => qr,
  };

  const svc = new SalasGobiernoService(dataSource);
  svc.fuentes = { 'consejos-comunales': [], 'salas-gobierno': [] };
  svc.salas = [];
  const buffer = await xlsxBuffer([{
    MUN: '1',
    MUNICIPIO: 'MP. ALBERTO ADRIANI',
    'CODIGO COMUNA CNE': 'COM_120101001',
    'CODIGO CIRCUITO COMUNAL': 'C-MIX-2015-06-0002',
    'NOMBRE DE CIRCUITO COMUNAL': 'AGRO-ARTESANAL TODOS SOMOS CHAVEZ',
    'CODIGO DEL CONSEJO COMUNAL': 'R-CCO-12-01-01-019104',
    'NOMBRE DEL CONSEJO COMUNAL': 'AGUA LINDA',
    TIPO: 'COMUNA',
    'CC INDIGENA': 'NO',
  }]);

  const res = await svc.importarFuente('consejos-comunales', buffer, 'admin@cfg.local');
  assert.equal(res.total, 1);
  assert.equal(res.sync.comunas_creadas, 1);
  assert.equal(res.sync.circuitos_creados, 1);
  assert.equal(res.sync.consejos_creados, 1);
  assert.ok(qrCalls.some((c) => c[0] === 'begin'));
  assert.ok(qrCalls.some((c) => c[0] === 'commit'));
  assert.ok(!qrCalls.some((c) => c[0] === 'rollback'));
});

test('importación rechaza fuente inválida y no abre transacción', async () => {
  const { SalasGobiernoService } = require(path.join(raiz, 'dist/modules/salas-gobierno/salas-gobierno.module.js'));
  let tx = false;
  const dataSource = {
    query: async () => [],
    createQueryRunner: () => ({ connect: async () => { tx = true; } }),
  };
  const svc = new SalasGobiernoService(dataSource);
  await assert.rejects(() => svc.importarFuente('no-existe', Buffer.from('x'), 'admin@cfg.local'), /Fuente de datos no reconocida/);
  assert.equal(tx, false);
});
