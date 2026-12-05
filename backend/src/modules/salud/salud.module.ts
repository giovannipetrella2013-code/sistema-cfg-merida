import { Controller, Get, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Public } from '../../common/auth-user';

@Controller('salud')
class SaludController {
  constructor(private readonly dataSource: DataSource) {}

  @Public()
  @Get()
  async check() {
    const [db] = await this.dataSource.query(
      `SELECT current_database() AS base, PostGIS_Version() AS postgis, now() AS fecha`,
    );
    return {
      estado: 'ok',
      servicio: 'SIGMPP-Mérida API',
      base_datos: db.base,
      postgis: db.postgis,
      fecha: db.fecha,
    };
  }
}

@Module({ controllers: [SaludController] })
export class SaludModule {}
