import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { Proyecto } from './entities/proyecto.entity';
import { Usuario } from './entities/usuario.entity';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { GeoModule } from './modules/geo/geo.module';
import { GoogleSheetModule } from './modules/google-sheet/google-sheet.module';
import { OppModule } from './modules/opp/opp.module';
import { ProyectosModule } from './modules/proyectos/proyectos.module';
import { ReportesModule } from './modules/reportes/reportes.module';
import { SaludModule } from './modules/salud/salud.module';
import { SalasGobiernoModule } from './modules/salas-gobierno/salas-gobierno.module';
import { TerritorioModule } from './modules/territorio/territorio.module';
import { BaremoModule } from './modules/baremo/baremo.module';
import { DatosTerritorialesModule } from './modules/datos-territoriales/datos-territoriales.module';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.get<string>('DATABASE_URL'),
        schema: 'sigmpp',
        entities: [Usuario, Proyecto],
        synchronize: false,
        logging: false,
        ssl: config.get<string>('DB_SSL') === 'true' ? { rejectUnauthorized: true } : false,
        retryAttempts: 3,
        retryDelay: 1000,
        extra: { max: 2, statement_timeout: 10000, connect_timeout: 5000 },
      }),
    }),
    CommonModule,
    AuthModule,
    AdminModule,
    TerritorioModule,
    DashboardModule,
    GeoModule,
    ProyectosModule,
    OppModule,
    GoogleSheetModule,
    ReportesModule,
    SaludModule,
    SalasGobiernoModule,
    BaremoModule,
    DatosTerritorialesModule,
  ],
})
export class AppModule {}
