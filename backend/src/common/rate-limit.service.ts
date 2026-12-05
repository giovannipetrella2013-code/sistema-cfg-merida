import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { createHash } from 'crypto';
import { VENTANAS } from '../config/env.validation';

export type Bucket =
  | 'login'
  | 'auth'
  | 'mutacion'
  | 'lectura'
  | 'recuperacion'
  | 'importacion'
  | 'catalogo';
export type Ventana = (typeof VENTANAS)[number];

export interface ResultadoLimite {
  permitido: boolean;
  limite: number;
  restante: number;
  reinicio: number;
}

const MULTIPLICADORES: Record<string, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export function duracionVentana(ventana: Ventana): number {
  const [cantidad, unidad] = ventana.split(' ');
  return Number(cantidad) * MULTIPLICADORES[unidad];
}

export function claveRateLimit(ip: string | undefined, usuario: string | undefined, ruta: string): string {
  return `${ip ?? 'ip-desconocida'}|${usuario ?? 'anonimo'}|${ruta}`.slice(0, 512);
}

@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);
  private readonly limiters = new Map<Bucket, Ratelimit>();
  private readonly memorias = new Map<string, { conteo: number; reinicio: number }>();
  private readonly usaRedis: boolean;
  private readonly configuracion: Record<Bucket, { max: number; window: Ventana }>;

  constructor(config: ConfigService) {
    const url = config.get<string>('UPSTASH_REDIS_REST_URL');
    const token = config.get<string>('UPSTASH_REDIS_REST_TOKEN');
    this.usaRedis = Boolean(url && token);
    this.configuracion = {
      login: {
        max: Number(config.get('RATE_LIMIT_LOGIN_MAX')),
        window: config.get<Ventana>('RATE_LIMIT_LOGIN_WINDOW') ?? '15 m',
      },
      auth: {
        max: Number(config.get('RATE_LIMIT_AUTH_MAX')),
        window: config.get<Ventana>('RATE_LIMIT_AUTH_WINDOW') ?? '15 m',
      },
      mutacion: {
        max: Number(config.get('RATE_LIMIT_MUTACION_MAX')),
        window: config.get<Ventana>('RATE_LIMIT_MUTACION_WINDOW') ?? '15 m',
      },
      lectura: {
        max: Number(config.get('RATE_LIMIT_LECTURA_MAX')),
        window: config.get<Ventana>('RATE_LIMIT_LECTURA_WINDOW') ?? '15 m',
      },
      recuperacion: {
        max: Number(config.get('RATE_LIMIT_RECUPERACION_MAX')),
        window: config.get<Ventana>('RATE_LIMIT_RECUPERACION_WINDOW') ?? '15 m',
      },
      importacion: {
        max: Number(config.get('RATE_LIMIT_IMPORTACION_MAX')),
        window: config.get<Ventana>('RATE_LIMIT_IMPORTACION_WINDOW') ?? '15 m',
      },
      catalogo: {
        max: Number(config.get('RATE_LIMIT_CATALOGO_MAX')),
        window: config.get<Ventana>('RATE_LIMIT_CATALOGO_WINDOW') ?? '15 m',
      },
    };

    if (!this.usaRedis) {
      this.logger.warn('Rate limit en memoria: usar solo en desarrollo');
      return;
    }

    const redis = new Redis({ url, token });
    for (const bucket of Object.keys(this.configuracion) as Bucket[]) {
      const { max, window } = this.configuracion[bucket];
      this.limiters.set(
        bucket,
        new Ratelimit({
          redis,
          limiter: Ratelimit.slidingWindow(max, window),
          prefix: `sigmpp:rl:${bucket}`,
          analytics: false,
        }),
      );
    }
  }

  async consumir(bucket: Bucket, clave: string): Promise<ResultadoLimite> {
    const hash = createHash('sha256').update(clave).digest('hex');
    if (!this.usaRedis) {
      return this.consumirEnMemoria(bucket, hash);
    }
    try {
      const resultado = await this.limiters.get(bucket)!.limit(hash);
      return {
        permitido: resultado.success,
        limite: resultado.limit,
        restante: resultado.remaining,
        reinicio: resultado.reset,
      };
    } catch (error) {
      this.logger.error(
        `Fallo del rate limit distribuido: ${error instanceof Error ? error.name : 'Error'}`,
      );
      return { permitido: false, limite: 0, restante: 0, reinicio: Date.now() + 10_000 };
    }
  }

  private consumirEnMemoria(bucket: Bucket, hash: string): ResultadoLimite {
    const { max, window } = this.configuracion[bucket];
    const ahora = Date.now();
    const clave = `${bucket}:${hash}`;
    const actual = this.memorias.get(clave);
    if (!actual || actual.reinicio <= ahora) {
      const reinicio = ahora + duracionVentana(window);
      this.memorias.set(clave, { conteo: 1, reinicio });
      return { permitido: true, limite: max, restante: max - 1, reinicio };
    }
    actual.conteo += 1;
    return {
      permitido: actual.conteo <= max,
      limite: max,
      restante: Math.max(max - actual.conteo, 0),
      reinicio: actual.reinicio,
    };
  }
}
