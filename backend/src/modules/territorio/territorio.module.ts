import { Controller, Get, Module, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { Public } from '../../common/auth-user';

class CatalogoComunasDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  municipio_id: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}

@Controller('territorio')
class TerritorioController {
  constructor(private readonly dataSource: DataSource) {}

  @Public()
  @Get('municipios')
  async municipios() {
    return this.dataSource.query(
      `SELECT id, codigo_cne AS codigo, nombre
         FROM sigmpp.municipio
        ORDER BY nombre`,
    );
  }

  @Public()
  @Get('catalogo-comunas')
  async catalogoComunas(@Query() query: CatalogoComunasDto) {
    const patron = query.q?.trim() ? `%${query.q.trim()}%` : null;
    return this.dataSource.query(
      `SELECT DISTINCT ON (c.comuna, c.ente_ejecutor)
              c.comuna, c.ente_ejecutor
         FROM sigmpp.catalogo_consultor c
        WHERE c.municipio_id = $1
          AND ($2::text IS NULL
               OR unaccent(lower(c.comuna)) LIKE unaccent(lower($2))
               OR unaccent(lower(c.ente_ejecutor)) LIKE unaccent(lower($2)))
        ORDER BY c.comuna, c.ente_ejecutor
        LIMIT 500`,
      [query.municipio_id, patron],
    );
  }

  @Public()
  @Get('parroquias')
  async parroquias(@Query('municipio_id') municipioId?: string) {
    const id = Number(municipioId);
    if (!Number.isInteger(id) || id <= 0) {
      return this.dataSource.query(
        `SELECT p.id, p.codigo_cne AS codigo, p.nombre, p.municipio_id, m.nombre AS municipio
           FROM sigmpp.parroquia p
           JOIN sigmpp.municipio m ON m.id = p.municipio_id
          ORDER BY m.nombre, p.nombre`,
      );
    }
    return this.dataSource.query(
      `SELECT p.id, p.codigo_cne AS codigo, p.nombre, p.municipio_id, m.nombre AS municipio
         FROM sigmpp.parroquia p
         JOIN sigmpp.municipio m ON m.id = p.municipio_id
        WHERE p.municipio_id = $1
        ORDER BY p.nombre`,
        [id],
      );
  }


  @Public()
  @Get('comunas')
  async comunas(@Query('municipio_id') municipioId?: string) {
    const id = Number(municipioId);
    const filtro = Number.isInteger(id) && id > 0 ? 'WHERE m.id = $1' : '';
    const params = filtro ? [id] : [];
    return this.dataSource.query(
      `SELECT c.id, c.cod_com_cne AS codigo, c.nombre,
              p.id AS parroquia_id, p.nombre AS parroquia,
              m.id AS municipio_id, m.nombre AS municipio
         FROM sigmpp.comuna c
         JOIN sigmpp.parroquia p ON p.id = c.parroquia_id
         JOIN sigmpp.municipio m ON m.id = p.municipio_id
         ${filtro}
        ORDER BY c.nombre`,
      params,
    );
  }

  @Public()
  @Get('circuitos-comunales')
  async circuitosComunales(@Query('municipio_id') municipioId?: string) {
    const id = Number(municipioId);
    const params: unknown[] = [];
    let filtro = '';
    if (Number.isInteger(id) && id > 0) {
      params.push(id);
      filtro = 'WHERE cc.municipio_id = $1';
    }
    const rows = await this.dataSource.query(
      `SELECT cc.codigo, cc.nombre, m.codigo_cne AS municipio_codigo
         FROM sigmpp.circuito_comunal cc
         JOIN sigmpp.municipio m ON m.id = cc.municipio_id
        ${filtro}
        ORDER BY cc.nombre`,
      params,
    ).catch(async () => {
      const paramsFallback: unknown[] = [];
      let filtroFallback = `AND COALESCE(elem->>'CODIGO CIRCUITO COMUNAL', '') <> ''`;
      if (Number.isInteger(id) && id > 0) {
        paramsFallback.push(id);
        filtroFallback += ` AND elem->>'MUN' = (SELECT codigo_cne FROM sigmpp.municipio WHERE id = $${paramsFallback.length})`;
      }
      return this.dataSource.query(
        `SELECT DISTINCT
                elem->>'CODIGO CIRCUITO COMUNAL' AS codigo,
                elem->>'NOMBRE DE CIRCUITO COMUNAL' AS nombre,
                elem->>'MUN' AS municipio_codigo
           FROM sigmpp.datos_fuente_excel d
           CROSS JOIN jsonb_array_elements(d.filas) elem
          WHERE d.clave = 'consejos-comunales'
            ${filtroFallback}
          ORDER BY nombre`,
        paramsFallback,
      );
    });
    return rows;
  }
}

@Module({ controllers: [TerritorioController] })
export class TerritorioModule {}
