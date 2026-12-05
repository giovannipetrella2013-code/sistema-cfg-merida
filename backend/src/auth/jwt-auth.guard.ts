import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { IS_PUBLIC_KEY, JwtPayload } from '../common/auth-user';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token de acceso requerido');
    }

    try {
      const payload = this.jwtService.verify<JwtPayload>(header.slice(7));
      if (!payload.sid) {
        throw new UnauthorizedException('La sesión debe volver a autenticarse');
      }
      const [usuario] = await this.dataSource.query(
        `SELECT u.activo, u.rol::text AS rol, u.credencial_cambiada_en
           FROM sigmpp.usuario u
           JOIN sigmpp.usuario_sesion s
             ON s.id = $2::uuid
            AND s.usuario_id = u.id
          WHERE u.id = $1
            AND s.cerrada_en IS NULL
            AND s.revocada_en IS NULL
            AND s.expira_en > now()`,
        [payload.sub, payload.sid],
      );
      if (!usuario || !usuario.activo || usuario.rol !== payload.rol) {
        throw new UnauthorizedException('Cuenta inactiva o cambios en el perfil');
      }
      if (
        typeof payload.iat === 'number' &&
        usuario.credencial_cambiada_en &&
        new Date(usuario.credencial_cambiada_en).getTime() > payload.iat * 1000
      ) {
        throw new UnauthorizedException('La credencial fue cambiada; inicie sesión nuevamente');
      }
      request.user = {
        sub: payload.sub,
        email: payload.email,
        rol: payload.rol,
        municipioId: payload.municipio_id ?? null,
        sessionId: payload.sid,
        alcance: payload.alcance ?? null,
      };
      request.sessionId = payload.sid;
      await this.dataSource.query(
        `UPDATE sigmpp.usuario_sesion
            SET ultima_actividad_en = now()
          WHERE id = $1::uuid
            AND ultima_actividad_en < now() - interval '1 minute'`,
        [payload.sid],
      );
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException('Token inválido o expirado');
    }
  }
}
