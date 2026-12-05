import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Rol } from '../entities/usuario.entity';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';

export interface AlcanceTerritorial {
  municipio_id: number | null;
  municipio_nombre: string | null;
  circuito_comunal: string | null;
  comuna: string | null;
}

export interface AuthUser {
  sub: string;
  email: string;
  rol: Rol;
  municipioId: number | null;
  sessionId: string;
  alcance?: AlcanceTerritorial | null;
}

export interface JwtPayload {
  sub: string;
  email: string;
  rol: Rol;
  municipio_id: number | null;
  sid: string;
  alcance?: AlcanceTerritorial | null;
  iat?: number;
  exp?: number;
}

export interface Alcance {
  municipioId: number | null;
  municipioNombre: string | null;
  circuitoComunal: string | null;
  comuna: string | null;
  salaIds: string[];
  bloqueado: boolean;
}

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const request = context.switchToHttp().getRequest();
    return request.user as AuthUser;
  },
);
