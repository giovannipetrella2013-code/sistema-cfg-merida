import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ROLES_CONSULTOR } from '../entities/usuario.entity';
import { Alcance, AuthUser } from './auth-user';

@Injectable()
export class ScopeService {
  constructor(private readonly dataSource: DataSource) {}

  async resolve(user: AuthUser): Promise<Alcance> {
    if (user.rol === 'ADMIN_CFG' || user.rol === 'SUPER_ADMIN') {
      return {
        municipioId: null,
        municipioNombre: null,
        circuitoComunal: null,
        comuna: null,
        salaIds: [],
        bloqueado: false,
      };
    }

    if (ROLES_CONSULTOR.includes(user.rol)) {
      const esEstadal = user.rol === 'CONSULTOR_ESTADAL';
      const municipioId = esEstadal
        ? null
        : user.alcance?.municipio_id ?? user.municipioId ?? null;
      const comuna = user.rol === 'CONSULTOR_COMUNAL'
        ? user.alcance?.comuna?.trim() || null
        : null;
      let municipioNombre = user.alcance?.municipio_nombre ?? null;
      if (municipioId && !municipioNombre) {
        const [fila] = await this.dataSource.query(
          'SELECT nombre FROM sigmpp.municipio WHERE id = $1',
          [municipioId],
        );
        municipioNombre = fila?.nombre ?? null;
      }
      return {
        municipioId,
        municipioNombre,
        circuitoComunal: null,
        comuna,
        salaIds: [],
        bloqueado:
          !esEstadal &&
          (municipioId === null || (user.rol === 'CONSULTOR_COMUNAL' && comuna === null)),
      };
    }

    if (user.rol === 'COORDINADOR_MUNICIPAL') {
      return {
        municipioId: user.municipioId,
        municipioNombre: null,
        circuitoComunal: null,
        comuna: null,
        salaIds: [],
        bloqueado: user.municipioId === null,
      };
    }

    const rows: Array<{ sala_id: string | null; municipio_id: number | null }> =
      await this.dataSource.query(
        `SELECT ua.sala_id, pr.municipio_id
           FROM sigmpp.usuario_alcance ua
           LEFT JOIN sigmpp.sala_gobierno s ON s.id = ua.sala_id
           LEFT JOIN sigmpp.parroquia pr ON pr.id = s.parroquia_id
          WHERE ua.usuario_id = $1`,
        [user.sub],
      );

    const salaIds = rows.map((row) => row.sala_id).filter((id): id is string => Boolean(id));
    const municipioId = rows.find((row) => row.municipio_id !== null)?.municipio_id ?? user.municipioId;

    return {
      municipioId,
      municipioNombre: null,
      circuitoComunal: null,
      comuna: null,
      salaIds,
      bloqueado: !municipioId && salaIds.length === 0,
    };
  }
}

export function addScope(
  where: string[],
  params: unknown[],
  alcance: Alcance,
  columns: { municipio: string; sala?: string },
): void {
  if (alcance.bloqueado) {
    where.push('false');
    return;
  }
  if (alcance.municipioId !== null) {
    params.push(alcance.municipioId);
    where.push(`${columns.municipio} = $${params.length}`);
  }
  if (alcance.salaIds.length > 0 && columns.sala) {
    params.push(alcance.salaIds);
    where.push(`${columns.sala} = ANY($${params.length}::uuid[])`);
  }
}

export function addTerritorioDetalle(
  where: string[],
  params: unknown[],
  alcance: Alcance,
  columnas: { comuna?: string; circuito?: string },
): void {
  if (alcance.bloqueado) {
    where.push('false');
    return;
  }
  if (alcance.comuna && columnas.comuna) {
    params.push(alcance.comuna.trim());
    where.push(
      `unaccent(lower(btrim(${columnas.comuna}))) = unaccent(lower(btrim($${params.length})))`,
    );
  }
  if (alcance.circuitoComunal && columnas.circuito) {
    params.push(alcance.circuitoComunal.trim());
    where.push(
      `unaccent(lower(btrim(${columnas.circuito}))) = unaccent(lower(btrim($${params.length})))`,
    );
  }
}

export function buildWhere(where: string[]): string {
  return where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
}
