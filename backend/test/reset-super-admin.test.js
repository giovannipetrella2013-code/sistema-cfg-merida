const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const raiz = path.join(__dirname, '..');
const { restablecerClaveSuperAdmin } = require(path.join(
  raiz,
  'scripts/reset-super-admin.js',
));

test('el restablecimiento opera en transacción, limpia bloqueos y registra auditoría', async () => {
  const consultas = [];
  const client = {
    query: async (sql, parametros = []) => {
      consultas.push({ sql, parametros });
      if (sql.includes('SELECT u.id') && sql.includes("rol = 'SUPER_ADMIN'")) {
        return { rows: [{ id: 'super-admin-id' }] };
      }
      if (sql.includes('UPDATE sigmpp.usuario')) {
        return { rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  };

  await restablecerClaveSuperAdmin(client, 'super@example.test', 'bcrypt-hash');

  assert.equal(consultas[0].sql, 'BEGIN');
  assert.equal(consultas.at(-1).sql, 'COMMIT');
  const actualizacion = consultas.find((consulta) => consulta.sql.includes('UPDATE sigmpp.usuario'));
  assert.match(actualizacion.sql, /credencial_cambiada_en = now\(\)/);
  assert.match(actualizacion.sql, /rol = 'SUPER_ADMIN' AND activo = true/);
  assert.deepEqual(actualizacion.parametros, ['bcrypt-hash', 'super-admin-id']);
  const limpieza = consultas.find((consulta) => consulta.sql.includes('DELETE FROM sigmpp.login_bloqueo'));
  assert.deepEqual(limpieza.parametros, ['super-admin-id']);
  const auditoria = consultas.find((consulta) => consulta.sql.includes('INSERT INTO sigmpp.usuario_traza'));
  assert.match(auditoria.sql, /CLAVE_SUPER_ADMIN_RESTABLECIDA/);
  assert.deepEqual(auditoria.parametros, [
    'super-admin-id',
    'Restablecimiento de emergencia desde consola; sesiones anteriores revocadas.',
  ]);
  assert.equal(consultas.some((consulta) => consulta.sql.includes('usuario_totp')), false);
});

test('el restablecimiento local puede reiniciar TOTP solo con confirmación explícita', async () => {
  const consultas = [];
  const client = {
    query: async (sql, parametros = []) => {
      consultas.push({ sql, parametros });
      if (sql.includes('SELECT u.id') && sql.includes("rol = 'SUPER_ADMIN'")) {
        return { rows: [{ id: 'super-admin-id' }] };
      }
      if (sql.includes('UPDATE sigmpp.usuario')) return { rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
  };

  await restablecerClaveSuperAdmin(client, 'super@example.test', 'bcrypt-hash', undefined, true);

  const limpiarTotp = consultas.find((consulta) => consulta.sql.includes('UPDATE sigmpp.usuario_totp'));
  const limpiarRespaldos = consultas.find((consulta) =>
    consulta.sql.includes('DELETE FROM sigmpp.usuario_totp_codigo_respaldo'),
  );
  const auditoria = consultas.find((consulta) => consulta.sql.includes('INSERT INTO sigmpp.usuario_traza'));
  assert.deepEqual(limpiarTotp.parametros, ['super-admin-id']);
  assert.deepEqual(limpiarRespaldos.parametros, ['super-admin-id']);
  assert.match(auditoria.parametros[1], /TOTP reiniciado/);
});

test('una cuenta no elegible no se modifica y la transacción se revierte', async () => {
  const consultas = [];
  const client = {
    query: async (sql) => {
      consultas.push(sql);
      if (sql.includes('SELECT id')) return { rows: [] };
      return { rows: [], rowCount: 0 };
    },
  };

  await assert.rejects(
    () => restablecerClaveSuperAdmin(client, 'cuenta@example.test', 'bcrypt-hash'),
    /SUPER_ADMIN activa/,
  );
  assert.equal(consultas[0], 'BEGIN');
  assert.equal(consultas.at(-1), 'ROLLBACK');
  assert.equal(consultas.some((sql) => sql.includes('UPDATE sigmpp.usuario')), false);
  assert.equal(consultas.some((sql) => sql.includes('usuario_traza')), false);
});

test('el identificador cédula se busca por índice ciego y no se agrega a la bitácora', async () => {
  const { createHmac } = require('node:crypto');
  const consultas = [];
  const clave = 'a'.repeat(64);
  const cedula = '12345678';
  const client = {
    query: async (sql, parametros = []) => {
      consultas.push({ sql, parametros });
      if (sql.includes('p.cedula_hash')) return { rows: [{ id: 'super-admin-id' }] };
      if (sql.includes('UPDATE sigmpp.usuario')) return { rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
  };

  await restablecerClaveSuperAdmin(client, cedula, 'bcrypt-hash', clave);

  const busqueda = consultas.find((consulta) => consulta.sql.includes('p.cedula_hash'));
  const indiceEsperado = createHmac('sha256', Buffer.from(clave, 'hex'))
    .update(cedula)
    .digest();
  assert.deepEqual(busqueda.parametros[0], indiceEsperado);
  assert.equal(consultas.some((consulta) => consulta.parametros.includes(cedula)), false);
  assert.match(consultas.find((consulta) => consulta.sql.includes('INSERT INTO sigmpp.usuario_traza')).sql,
    /CLAVE_SUPER_ADMIN_RESTABLECIDA/);
});

test('el comando de emergencia falla cerrado sin terminal interactiva', () => {
  const proceso = spawnSync(process.execPath, [path.join(raiz, 'scripts/reset-super-admin.js')], {
    env: { ...process.env, DATABASE_URL: 'postgresql://no-se-conecta.invalid/sigmpp' },
    encoding: 'utf8',
  });

  assert.equal(proceso.status, 1);
  assert.match(proceso.stderr, /docker compose exec -it api npm run reset:super-admin/);
  assert.equal(proceso.stdout, '');
});

test('el comando genérico no puede restablecer una cuenta SUPER_ADMIN', () => {
  const script = fs.readFileSync(path.join(raiz, 'scripts/reset-password.js'), 'utf8');
  const migracion = fs.readFileSync(
    path.join(raiz, '..', 'db', 'migrations', '018_bloqueo_super_admin.sql'),
    'utf8',
  );
  const contenidoPaquete = fs
    .readFileSync(path.join(raiz, 'package.json'), 'utf8')
    .replace(/^\uFEFF/, '');
  const paquete = JSON.parse(contenidoPaquete);

  assert.match(script, /rol <> 'SUPER_ADMIN'/);
  assert.equal(paquete.scripts['reset:super-admin'], 'node scripts/reset-super-admin.js');
  assert.match(migracion, /usuario_id uuid/);
  assert.match(migracion, /ix_login_bloqueo_usuario/);
});
