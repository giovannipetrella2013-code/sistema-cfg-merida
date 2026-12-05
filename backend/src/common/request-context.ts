import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Observable } from 'rxjs';

export interface RequestConContexto {
  requestId?: string;
  sessionId?: string;
  method?: string;
  headers?: Record<string, unknown>;
  ip?: string;
  protocol?: string;
  route?: { path?: string };
  baseUrl?: string;
  params?: Record<string, unknown>;
  body?: Record<string, unknown>;
  user?: { sub?: string; email?: string; rol?: string; sessionId?: string };
}

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<RequestConContexto>();
    const response = http.getResponse<{ setHeader(name: string, value: string): void }>();
    const requestId = request.requestId ?? randomUUID();
    request.requestId = requestId;
    response.setHeader('X-Request-Id', requestId);
    return next.handle();
  }
}
