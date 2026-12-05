import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { catchError, concatMap, from, Observable, throwError } from 'rxjs';
import { RequestConContexto } from './request-context';

const AUDIT_ACTIVITY_KEY = 'auditActivity';

interface ActivityDefinition {
  module: string;
  action: string;
  detail: string;
}

export const AuditActivity = (definition: ActivityDefinition) =>
  SetMetadata(AUDIT_ACTIVITY_KEY, definition);

@Injectable()
export class ActivityAuditService {
  constructor(private readonly dataSource: DataSource) {}

  async registrar(
    request: RequestConContexto,
    definition: ActivityDefinition,
    resultado: 'OK' | 'FALLIDO',
  ): Promise<void> {
    const user = request.user;
    if (!user?.sub || !user.sessionId) {
      throw new Error('No se puede auditar una actividad sin sesión autenticada');
    }

    const userAgent = request.headers?.['user-agent'];
    const resourceId =
      typeof request.params?.id === 'string' ? request.params.id.slice(0, 120) : null;

    await this.dataSource.query(
      `INSERT INTO sigmpp.usuario_traza
         (usuario_id, actor_id, accion, resultado, detalle, ip, user_agent,
          sesion_id, request_id, modulo, recurso_id, actor_rol)
       VALUES ($1, $1, $2, $3, $4, $5::inet, $6, $7::uuid, $8::uuid, $9, $10, $11)`,
      [
        user.sub,
        definition.action,
        resultado,
        definition.detail,
        request.ip ?? null,
        typeof userAgent === 'string' ? userAgent.slice(0, 512) : null,
        user.sessionId,
        request.requestId ?? null,
        definition.module,
        resourceId,
        user.rol ?? null,
      ],
    );
  }
}

@Injectable()
export class ActivityAuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: ActivityAuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const definition = this.reflector.getAllAndOverride<ActivityDefinition>(
      AUDIT_ACTIVITY_KEY,
      [context.getHandler()],
    );
    if (!definition) return next.handle();

    const request = context.switchToHttp().getRequest<RequestConContexto>();
    return next.handle().pipe(
      concatMap((response) =>
        from(this.audit.registrar(request, definition, 'OK')).pipe(
          concatMap(() => from([response])),
        ),
      ),
      catchError((error: unknown) =>
        from(this.audit.registrar(request, definition, 'FALLIDO')).pipe(
          concatMap(() => throwError(() => error)),
        ),
      ),
    );
  }
}
