const readline = require('node:readline');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');

const LONGITUD_MINIMA = 12;

function leerOculto(pregunta) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('Se requiere una terminal interactiva.'));
      return;
    }
    process.stdout.write(pregunta);
    const entrada = process.stdin;
    entrada.setRawMode(true);
    entrada.resume();
    let valor = '';
    const manejador = (buffer) => {
      const texto = buffer.toString('utf8');
      for (const caracter of texto) {
        if (caracter === '\r' || caracter === '\n') {
          entrada.removeListener('data', manejador);
          entrada.setRawMode(false);
          entrada.pause();
          process.stdout.write('\n');
          resolve(valor);
          return;
        }
        if (caracter === '\u0003') {
          entrada.setRawMode(false);
          process.exit(1);
        }
        if (caracter === '\u007f' || caracter === '\b') {
          valor = valor.slice(0, -1);
        } else {
          valor += caracter;
        }
      }
    };
    entrada.on('data', manejador);
  });
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL no disponible en el entorno del contenedor.');
  }
  if (!process.stdin.isTTY) {
    throw new Error('Ejecute con: docker compose exec -it api npm run reset:password');
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const email = await new Promise((resolve) => rl.question('Email del usuario: ', resolve));
  rl.close();
  process.stdin.pause();

  const clave = await leerOculto('Nueva clave (mínimo 12 caracteres): ');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw new Error('El email no es válido.');
  }
  if (clave.length < LONGITUD_MINIMA) {
    throw new Error(`La clave debe tener al menos ${LONGITUD_MINIMA} caracteres.`);
  }

  const hash = await bcrypt.hash(clave, 12);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const resultado = await client.query(
      `UPDATE sigmpp.usuario
          SET password_hash = $1, activo = true
        WHERE lower(email) = lower($2) AND rol <> 'SUPER_ADMIN'`,
      [hash, email.trim()],
    );
    if (resultado.rowCount !== 1) {
      throw new Error(
        'No se actualizó una cuenta ordinaria. Para SUPER_ADMIN use npm run reset:super-admin.',
      );
    }
    console.log('Contraseña actualizada y cuenta activada.');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
