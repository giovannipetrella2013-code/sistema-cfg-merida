import { z } from 'zod';

export const VENTANAS = [
  '10 s',
  '30 s',
  '1 m',
  '5 m',
  '10 m',
  '15 m',
  '30 m',
  '1 h',
  '6 h',
  '1 d',
] as const;

const VALORES_PLACEHOLDER = new Set([
  'dev-only-secret-change-me-32-characters',
  'change-me-in-production-with-at-least-32-characters',
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  'valor-falso-de-ejemplo-reemplazar-antes-de-usar-000000',
  'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  'REPLACE_ME_WITH_RANDOM_32_PLUS_CHARS_XXXXXXXXXX',
  '0000000000000000000000000000000000000000000000000000000000000000',
  'valor-falso-de-webhook-google-sheets-000000',
]);

const esquema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.url(),
    DB_SSL: z.enum(['true', 'false']).default('false'),
    JWT_SECRET: z.string().min(32),
    JWT_EXPIRES_IN: z.string().min(2).default('15m'),
    ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/),
    CORS_ORIGIN: z.string().min(1),
    API_PUBLIC_URL: z.url(),
    GOOGLE_SHEET_CSV_URL: z.url(),
    DATA_COMUNAS_CSV_URL: z.url(),
    CONSEJOS_COMUNALES_CSV_URL: z.url(),
    GOOGLE_SHEET_WEBHOOK_SECRET: z.string().min(16),
    TRUST_PROXY: z.enum(['true', 'false', '0', '1', '2']).default('false'),
    UPSTASH_REDIS_REST_URL: z.url().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
    RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().positive(),
    RATE_LIMIT_LOGIN_WINDOW: z.enum(VENTANAS),
    RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive(),
    RATE_LIMIT_AUTH_WINDOW: z.enum(VENTANAS),
    RATE_LIMIT_MUTACION_MAX: z.coerce.number().int().positive(),
    RATE_LIMIT_MUTACION_WINDOW: z.enum(VENTANAS),
    RATE_LIMIT_LECTURA_MAX: z.coerce.number().int().positive(),
    RATE_LIMIT_LECTURA_WINDOW: z.enum(VENTANAS),
    RATE_LIMIT_RECUPERACION_MAX: z.coerce.number().int().positive(),
    RATE_LIMIT_RECUPERACION_WINDOW: z.enum(VENTANAS),
    RATE_LIMIT_IMPORTACION_MAX: z.coerce.number().int().positive(),
    RATE_LIMIT_IMPORTACION_WINDOW: z.enum(VENTANAS),
    RATE_LIMIT_CATALOGO_MAX: z.coerce.number().int().positive(),
    RATE_LIMIT_CATALOGO_WINDOW: z.enum(VENTANAS),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: z.enum(['true', 'false']).default('false'),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().optional(),
    SMTP_FROM: z.string().optional(),
    ADMIN_SECURITY_EMAIL: z.string().email().optional(),
    ADMIN_SECURITY_DEV_MODE: z.enum(['true', 'false']).default('false'),
  })
  .superRefine((valor, ctx) => {
    if (VALORES_PLACEHOLDER.has(valor.JWT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'no puede usar un valor de ejemplo',
      });
    }
    if (VALORES_PLACEHOLDER.has(valor.ENCRYPTION_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: ['ENCRYPTION_KEY'],
        message: 'no puede usar un valor de ejemplo',
      });
    }
    if (VALORES_PLACEHOLDER.has(valor.GOOGLE_SHEET_WEBHOOK_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_SHEET_WEBHOOK_SECRET'],
        message: 'no puede usar un valor de ejemplo',
      });
    }
    const urlsHojas = [
      ['GOOGLE_SHEET_CSV_URL', valor.GOOGLE_SHEET_CSV_URL],
      ['DATA_COMUNAS_CSV_URL', valor.DATA_COMUNAS_CSV_URL],
      ['CONSEJOS_COMUNALES_CSV_URL', valor.CONSEJOS_COMUNALES_CSV_URL],
    ] as const;
    for (const [campo, texto] of urlsHojas) {
      const url = new URL(texto);
      if (url.hostname !== 'docs.google.com' || !url.pathname.endsWith('/pub')) {
        ctx.addIssue({
          code: 'custom',
          path: [campo],
          message: 'debe ser una hoja pública de docs.google.com',
        });
      }
    }
    if (valor.NODE_ENV !== 'production') {
      return;
    }
    if (!valor.UPSTASH_REDIS_REST_URL || !valor.UPSTASH_REDIS_REST_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
        message: 'requeridos en producción',
      });
    }
    if (!valor.SMTP_HOST || !valor.SMTP_USER || !valor.SMTP_PASS) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],
        message: 'requeridos en producción',
      });
    }
    const origenes = valor.CORS_ORIGIN.split(',')
      .map((origen) => origen.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    if (origenes.some((origen) => !origen.startsWith('https://') || origen.includes('localhost'))) {
      ctx.addIssue({ code: 'custom', path: ['CORS_ORIGIN'], message: 'debe usar HTTPS y no contener localhost' });
    }
    if (!valor.API_PUBLIC_URL.startsWith('https://')) {
      ctx.addIssue({ code: 'custom', path: ['API_PUBLIC_URL'], message: 'debe usar HTTPS' });
    }
    if (valor.DB_SSL !== 'true') {
      ctx.addIssue({ code: 'custom', path: ['DB_SSL'], message: 'debe ser true en producción' });
    }
    if (valor.SMTP_PORT === 587 && valor.SMTP_SECURE !== 'false') {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_SECURE'],
        message: 'el puerto 587 debe usar STARTTLS',
      });
    }
    if (!['1', '2'].includes(valor.TRUST_PROXY)) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: 'debe declarar saltos explícitos en producción',
      });
    }
    if (valor.ADMIN_SECURITY_DEV_MODE === 'true') {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_SECURITY_DEV_MODE'],
        message: 'debe ser false en producción',
      });
    }
  });

export type Env = z.infer<typeof esquema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const limpio = Object.fromEntries(Object.entries(config).filter(([, valor]) => valor !== ''));
  const resultado = esquema.safeParse(limpio);
  if (resultado.success) {
    return resultado.data;
  }
  const campos = resultado.error.issues
    .map((issue) => issue.path.join('.'))
    .filter(Boolean)
    .join(', ');
  throw new Error(`Configuración de entorno inválida: ${campos || 'esquema'}`);
}

export function origenesPermitidos(corsOrigin: string | undefined): string[] {
  return (corsOrigin ?? '')
    .split(',')
    .map((origen) => origen.trim().replace(/\/+$/, ''))
    .filter((origen) => /^https?:\/\//.test(origen));
}
