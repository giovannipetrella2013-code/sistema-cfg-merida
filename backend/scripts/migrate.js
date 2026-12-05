const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

async function main() {
  const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  const password = process.env.DB_APP_PASSWORD;
  if (!url || !password) {
    console.error('Se requieren MIGRATION_DATABASE_URL y DB_APP_PASSWORD.');
    process.exitCode = 1;
    return;
  }

  const directorio = path.join(__dirname, '..', '..', 'db', 'migrations');
  const archivos = fs
    .readdirSync(directorio)
    .filter((nombre) => nombre.endsWith('.sql'))
    .sort();
  const cliente = new Client({ connectionString: url, connectionTimeoutMillis: 10000 });
  await cliente.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(
      `CREATE TABLE IF NOT EXISTS sigmpp.migracion_aplicada (
         nombre text PRIMARY KEY,
         aplicado_en timestamptz NOT NULL DEFAULT now()
       )`,
    );
    for (const nombre of archivos) {
      const aplicada = await cliente.query(
        `SELECT 1 FROM sigmpp.migracion_aplicada WHERE nombre = $1`,
        [nombre],
      );
      if (aplicada.rowCount > 0) {
        continue;
      }
      const sql = fs
        .readFileSync(path.join(directorio, nombre), 'utf8')
        .replace(/^\uFEFF/, '')
        .replaceAll('__DB_APP_PASSWORD__', password.replace(/'/g, "''"));
      await cliente.query(sql);
      await cliente.query(`INSERT INTO sigmpp.migracion_aplicada (nombre) VALUES ($1)`, [nombre]);
      console.log(`Aplicada: ${nombre}`);
    }
    await cliente.query('COMMIT');
  } catch (error) {
    await cliente.query('ROLLBACK');
    console.error(
      `Falló la migración: ${error instanceof Error ? error.message : 'Error'}`,
    );
    process.exitCode = 1;
  } finally {
    await cliente.end();
  }
}

main().catch((error) => {
  console.error(`Falló la migración: ${error instanceof Error ? error.message : 'Error'}`);
  process.exitCode = 1;
});
