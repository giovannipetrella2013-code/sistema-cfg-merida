const readline = require('node:readline');
const bcrypt = require('bcryptjs');
const { createHmac } = require('node:crypto');
const { Client } = require('pg');

const LONGITUD_MINIMA = 12;
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CEDULA_VALIDA = /^\d{6,10}$/;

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
      for (const caracter of buffer.toString('utf8')) {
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

function buscarSuperAdmin(client, identificador, encryptionKey) {
  const valor = identificador.trim();
  if (valor.includes('@')) {
    if (!EMAIL_VALIDO.test(valor)) {
      throw new Error('El identificador no es válido.');
    }
    return client.query(
      `SELECT u.id
         FROM sigmpp.usuario u
        WHERE lower(u.email) = lower($1)
          AND u.rol = 'SUPER_ADMIN'
          AND u.activo = true
        FOR UPDATE`,
      [valor],
    );
  }

  const cedula = valor.replace(/\D/g, '');
  if (!CEDULA_VALIDA.test(cedula)) {
    throw new Error('El identificador debe ser un correo válido o una cédula de 6 a 10 dígitos.');
  }
  if (!/^[0-9a-f]{64}$/i.test(encryptionKey || '')) {
    throw new Error('ENCRYPTION_KEY no está disponible para buscar por cédula.');
  }
  const indice = createHmac('sha256', Buffer.from(encryptionKey, 'hex'))
    .update(cedula.trim().toUpperCase())
    .digest();
  return client.query(
    `SELECT u.id
       FROM sigmpp.usuario u
       JOIN sigmpp.persona p ON p.id = u.persona_id
      WHERE p.cedula_hash = $1
        AND u.rol = 'SUPER_ADMIN'
        AND u.activo = true
      FOR UPDATE OF u`,
    [indice],
  );
}

async function restablecerClaveSuperAdmin(client, identificador, passwordHash, encryptionKey, restablecerTotp = false) {
  await client.query('BEGIN');
  try {
    const { rows } = await buscarSuperAdmin(client, identificador, encryptionKey);
    const usuario = rows[0];
    if (!usuario) {
      throw new Error('No se encontró una cuenta SUPER_ADMIN activa para el identificador indicado.');
    }

    const actualizacion = await client.query(
      `UPDATE sigmpp.usuario
          SET password_hash = $1, credencial_cambiada_en = now()
        WHERE id = $2 AND rol = 'SUPER_ADMIN' AND activo = true`,
      [passwordHash, usuario.id],
    );
    if (actualizacion.rowCount !== 1) {
      throw new Error('La cuenta ya no cumple las condiciones para el restablecimiento.');
    }

    await client.query(`DELETE FROM sigmpp.login_bloqueo WHERE usuario_id = $1`, [usuario.id]);
    if (restablecerTotp) {
      await client.query(
        `UPDATE sigmpp.usuario_totp
            SET secreto = NULL,
                secreto_pendiente = NULL,
                pendiente_expira_en = NULL,
                habilitado_en = NULL,
                ultimo_paso_usado = NULL,
                actualizado_en = now()
          WHERE usuario_id = $1`,
        [usuario.id],
      );
      await client.query(
        `DELETE FROM sigmpp.usuario_totp_codigo_respaldo WHERE usuario_id = $1`,
        [usuario.id],
      );
    }
    await client.query(
      `INSERT INTO sigmpp.usuario_traza
         (usuario_id, accion, resultado, detalle, modulo)
       VALUES ($1, 'CLAVE_SUPER_ADMIN_RESTABLECIDA', 'OK',
         $2,
         'seguridad')`,
      [
        usuario.id,
        restablecerTotp
          ? 'Restablecimiento de emergencia desde consola; sesiones revocadas y TOTP reiniciado.'
          : 'Restablecimiento de emergencia desde consola; sesiones anteriores revocadas.',
      ],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL no disponible en el entorno del contenedor.');
  }
  if (!process.stdin.isTTY) {
    throw new Error('Ejecute con: docker compose exec -it api npm run reset:super-admin');
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const identificador = await new Promise((resolve) =>
    rl.question('Correo o cédula de la cuenta SUPER_ADMIN: ', resolve),
  );
  const resetearTotpRespuesta = await new Promise((resolve) =>
    rl.question('¿También perdió su TOTP y sus códigos de respaldo? Reiniciar TOTP (s/N): ', resolve),
  );
  rl.close();
  process.stdin.pause();
  const identificadorLimpio = identificador.trim();
  if (identificadorLimpio.includes('@')) {
    if (!EMAIL_VALIDO.test(identificadorLimpio)) {
      throw new Error('El email no es válido.');
    }
  } else if (!CEDULA_VALIDA.test(identificadorLimpio.replace(/\D/g, ''))) {
    throw new Error('Ingrese un correo válido o una cédula de 6 a 10 dígitos.');
  }

  const clave = await leerOculto('Nueva clave (mínimo 12 caracteres): ');
  const confirmacion = await leerOculto('Confirme la nueva clave: ');
  if (clave.length < LONGITUD_MINIMA) {
    throw new Error(`La clave debe tener al menos ${LONGITUD_MINIMA} caracteres.`);
  }
  if (clave !== confirmacion) {
    throw new Error('Las claves no coinciden.');
  }
  const restablecerTotp = /^(s|si|sí)$/i.test(resetearTotpRespuesta.trim());

  const passwordHash = await bcrypt.hash(clave, 12);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await restablecerClaveSuperAdmin(
      client,
      identificadorLimpio,
      passwordHash,
      process.env.ENCRYPTION_KEY,
      restablecerTotp,
    );
    console.log(
      restablecerTotp
        ? 'Clave restablecida; TOTP reiniciado, sesiones revocadas y evento auditado.'
        : 'Clave restablecida; sesiones anteriores revocadas y evento auditado.',
    );
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { restablecerClaveSuperAdmin };
