import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PASO_SEGUNDOS = 30;

export function crearSecretoTotp(): string {
  const bytes = randomBytes(20);
  let bits = '';
  for (const byte of bytes) {
    bits += byte.toString(2).padStart(8, '0');
  }
  let secreto = '';
  for (let indice = 0; indice < bits.length; indice += 5) {
    secreto += BASE32[parseInt(bits.slice(indice, indice + 5).padEnd(5, '0'), 2)];
  }
  return secreto;
}

function decodificarBase32(valor: string): Buffer {
  const normalizado = valor.replace(/=+$/g, '').toUpperCase();
  let bits = '';
  for (const caracter of normalizado) {
    const indice = BASE32.indexOf(caracter);
    if (indice < 0) {
      throw new Error('Secreto TOTP inválido');
    }
    bits += indice.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let indice = 0; indice + 8 <= bits.length; indice += 8) {
    bytes.push(parseInt(bits.slice(indice, indice + 8), 2));
  }
  return Buffer.from(bytes);
}

export function codigoTotpParaPaso(secreto: string, paso: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const digest = createHmac('sha1', decodificarBase32(secreto)).update(contador).digest();
  const desplazamiento = digest[digest.length - 1] & 0x0f;
  const valor =
    (digest.readUInt32BE(desplazamiento) & 0x7fffffff) % 1_000_000;
  return String(valor).padStart(6, '0');
}

export function pasoTotpCoincidente(
  secreto: string,
  codigo: string,
  ahora = Date.now(),
  ultimoPasoUsado = -1,
): number | null {
  if (!/^\d{6}$/.test(codigo)) {
    return null;
  }
  const pasoActual = Math.floor(ahora / (PASO_SEGUNDOS * 1000));
  for (const paso of [pasoActual - 1, pasoActual, pasoActual + 1]) {
    if (paso <= ultimoPasoUsado || paso < 0) {
      continue;
    }
    const esperado = Buffer.from(codigoTotpParaPaso(secreto, paso));
    const recibido = Buffer.from(codigo);
    if (timingSafeEqual(esperado, recibido)) {
      return paso;
    }
  }
  return null;
}

export function uriTotp(secreto: string, email: string): string {
  const etiqueta = encodeURIComponent(`SIGMPP:${email}`);
  const parametros = new URLSearchParams({
    secret: secreto,
    issuer: 'SIGMPP',
    algorithm: 'SHA1',
    digits: '6',
    period: String(PASO_SEGUNDOS),
  });
  return `otpauth://totp/${etiqueta}?${parametros.toString()}`;
}

export function crearCodigosRespaldo(cantidad = 10): string[] {
  return Array.from({ length: cantidad }, () => randomBytes(12).toString('hex').toUpperCase());
}

export function normalizarCodigoRespaldo(codigo: string): string {
  return codigo.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
}
