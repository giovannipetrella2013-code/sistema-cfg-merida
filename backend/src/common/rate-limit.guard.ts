import { createHash } from 'crypto';
import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from './auth-user';
import { claveRateLimit, Bucket, RateLimitService } from './rate-limit.service';
import { RequestConContexto } from './request-context';

const METODOS_DE_ESCRITURA = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function bucketPara(ruta: string, publico: boolean, metodo: string): Bucket {
  if (ruta.endsWith('/salud')) {
    return 'lectura';
  }
  if (ruta.endsWith('/territorio/catalogo-comunas')) {
    return 'catalogo';
  }
  if (publico && ruta.endsWith('/auth/login')) {
    return 'mutacion';
  }
  if (
    metodo === 'POST' &&
    (ruta.includes('/auth/recuperacion/') ||
      ruta.endsWith('/auth/seguridad/correo') ||
      ruta.endsWith('/auth/seguridad/correo/confirmar'))
  ) {
    return 'recuperacion';
  }
  if (ruta.endsWith('/google-sheet/exportar.xlsx') && metodo === 'POST') {
    return 'importacion';
  }
  if (!publico && ruta.endsWith('/google-sheet/actualizar') && metodo === 'POST') {
    return 'importacion';
  }
  if (!publico && (ruta.includes('/google-sheet/importar') || ruta.includes('/google-sheet/importacion'))) {
    return metodo.toUpperCase() === 'GET' ? 'lectura' : 'importacion';
  }
  if (!publico && ruta.includes('/datos-territoriales/sincronizar')) {
    return 'importacion';
  }
  if (!publico && ruta.includes('/datos-territoriales')) {
    return metodo.toUpperCase() === 'GET' ? 'lectura' : 'mutacion';
  }
  if (publico) {
    return 'auth';
  }
  if (METODOS_DE_ESCRITURA.has(metodo.toUpperCase())) {
    return 'mutacion';
  }
  return 'lectura';
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly service: RateLimitService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<RequestConContexto>();
    const response = http.getResponse<{ setHeader(name: string, value: string): void }>();
    const ruta = `${request.baseUrl ?? ''}${request.route?.path ?? '/'}`.slice(0, 200);
    const publico = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const metodo = (request.method ?? 'GET').toUpperCase();
    const bucket = bucketPara(ruta, publico, metodo);

    const identificador =
      typeof request.body?.identificador === 'string'
        ? request.body.identificador
        : typeof request.body?.cedula === 'string'
          ? request.body.cedula
          : undefined;
    const identificadorHash =
      bucket === 'recuperacion' && identificador
        ? createHash('sha256')
            .update(
              identificador.includes('@')
                ? identificador.trim().toLowerCase()
                : identificador.replace(/\D/g, ''),
            )
            .digest('hex')
            .slice(0, 32)
        : undefined;
    const resultado = await this.service.consumir(
      bucket,
      claveRateLimit(request.ip, request.user?.sub ?? identificadorHash, ruta),
    );
    response.setHeader('X-RateLimit-Limit', String(resultado.limite));
    response.setHeader('X-RateLimit-Remaining', String(resultado.restante));
    response.setHeader('X-RateLimit-Reset', String(Math.ceil(resultado.reinicio / 1000)));

    if (!resultado.permitido) {
      response.setHeader(
        'Retry-After',
        String(Math.max(1, Math.ceil((resultado.reinicio - Date.now()) / 1000))),
      );
      throw new HttpException('Demasiadas solicitudes', 429);
    }
    return true;
  }
}
