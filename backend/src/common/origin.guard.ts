import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { origenesPermitidos } from '../config/env.validation';
import { RequestConContexto } from './request-context';

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class OriginGuard implements CanActivate {
  private readonly origenes: Set<string>;

  constructor(config: ConfigService) {
    this.origenes = new Set(origenesPermitidos(config.get<string>('CORS_ORIGIN')));
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestConContexto>();
    const metodo = (request.method ?? 'GET').toUpperCase();
    if (METODOS_SEGUROS.has(metodo)) {
      return true;
    }
    const cabecera = request.headers?.origin;
    const origen = Array.isArray(cabecera) ? cabecera[0] : cabecera;
    if (typeof origen !== 'string') {
      throw new ForbiddenException('Origen no permitido');
    }
    const valor = origen.replace(/\/+$/, '');
    const host = request.headers?.host;
    const local = typeof host === 'string' && /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
    const esquema = request.protocol ?? (local ? 'http' : 'https');
    const mismoOrigen = typeof host === 'string' && host ? `${esquema}://${host}` : '';
    if (valor === mismoOrigen || this.origenes.has(valor)) {
      return true;
    }
    throw new ForbiddenException('Origen no permitido');
  }
}
