import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { RequestConContexto } from './request-context';

const MENSAJES: Record<number, string> = {
  400: 'Solicitud inválida',
  401: 'No autorizado',
  403: 'Acceso denegado',
  404: 'Recurso no encontrado',
  409: 'Ya existe una sesión o solicitud con estos datos. Ingrese con su cuenta o recupere su clave.',
  413: 'Solicitud demasiado grande',
  415: 'Tipo de contenido no admitido',
  429: 'Demasiadas solicitudes',
  500: 'Error interno del servidor',
  503: 'Servicio no disponible',
};

function estadoDe(excepcion: unknown): number {
  if (excepcion instanceof HttpException) {
    return excepcion.getStatus();
  }
  if (excepcion && typeof excepcion === 'object') {
    const candidato = (excepcion as { status?: unknown; statusCode?: unknown }).status ??
      (excepcion as { status?: unknown; statusCode?: unknown }).statusCode;
    if (typeof candidato === 'number' && Number.isInteger(candidato) && candidato in MENSAJES) {
      return candidato;
    }
  }
  return 500;
}

function rutaSegura(request: RequestConContexto): string {
  const base = request.baseUrl ?? '';
  const ruta = request.route?.path ?? '/';
  return `${base}${ruta}`.slice(0, 200);
}

function detallesValidacion(excepcion: unknown): string[] | undefined {
  if (!(excepcion instanceof BadRequestException)) {
    return undefined;
  }
  const respuesta = excepcion.getResponse();
  if (!respuesta || typeof respuesta !== 'object') {
    return undefined;
  }
  const mensaje = (respuesta as { message?: unknown }).message;
  if (!Array.isArray(mensaje)) {
    return undefined;
  }
  const detalles = mensaje.filter(
    (item): item is string =>
      typeof item === 'string' && item.length > 0 && item.length <= 200 && !/[\r\n]/.test(item),
  );
  return detalles.length > 0 ? detalles : undefined;
}

@Catch()
export class ErroresGlobalesFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErroresGlobalesFilter.name);

  catch(excepcion: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<RequestConContexto>();
    const response = http.getResponse<{
      setHeader(name: string, value: string): void;
      status(code: number): { json(body: unknown): void };
    }>();
    const status = estadoDe(excepcion);
    const requestId = request.requestId ?? 'sin-id';
    const mensaje = MENSAJES[status] ?? MENSAJES[500];
    const contexto = `${requestId} ${request.method ?? '?'} ${rutaSegura(request)} -> ${status}`;

    if (status >= 500) {
      const nombre = excepcion instanceof Error ? excepcion.name : 'Error';
      this.logger.error(`${contexto} ${nombre}`);
    } else {
      this.logger.warn(contexto);
    }

    const detalles = status === 400 ? detallesValidacion(excepcion) : undefined;
    if (status === 429 && excepcion instanceof HttpException) {
      const respuesta = excepcion.getResponse() as { retryAfter?: unknown };
      const reintento = Number(respuesta.retryAfter);
      if (Number.isInteger(reintento) && reintento > 0) {
        response.setHeader('Retry-After', String(reintento));
      }
    }
    response.status(status).json({
      statusCode: status,
      message: mensaje,
      requestId,
      ...(detalles ? { details: detalles } : {}),
    });
  }
}
