import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  ServiceUnavailableException,
  Body,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { createHash, createHmac, randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { AuthUser, CurrentUser, Roles } from '../../common/auth-user';
import { AuditActivity } from '../../common/activity-audit';
import { parsearCsv } from '../../common/csv';

export const FUENTES_TERRITORIALES = {
  'DATA COMUNAS': {
    nombre: 'DATA COMUNAS',
    variable: 'DATA_COMUNAS_CSV_URL',
    columnas: [
      'N°',
      'SITUR COMUNA',
      'NOMBRE COMUNA',
      'ESTADO CONSEJO COMUNAL',
      'MUNICIPIO CONSEJO COMUNAL',
      'PARROQUIA CONSEJO COMUNAL',
      'SECTOR CONSEJO COMUNAL',
      'TIPO COMUNA',
      'FECHA DE REGISTRO',
      'REGION',
      'SITUR CONSEJO COMUNAL',
      'CONSEJO COMUNAL',
      'ADECUACION',
      'PRE-CARGADAS',
    ],
    columnaClave: 'SITUR COMUNA',
    columnaBusqueda: 'SITUR COMUNA',
    columnaMunicipio: 'MUNICIPIO CONSEJO COMUNAL',
  },
  'COMUNAS CON CONSEJOS COMUNALES': {
    nombre: 'COMUNAS CON CONSEJOS COMUNALES',
    variable: 'CONSEJOS_COMUNALES_CSV_URL',
    columnas: [
      'SITUR COMUNA',
      'NOMBRE COMUNA',
      'ESTADO CONSEJO COMUNAL',
      'MUNICIPIO CONSEJO COMUNAL',
      'PARROQUIA CONSEJO COMUNAL',
      'SECTOR CONSEJO COMUNAL',
      'TIPO COMUNA',
      'FECHA DE REGISTRO',
      'REGION',
      'SITUR CONSEJO COMUNAL ANTIGUO',
      'SITUR CONSEJO COMUNAL NUEVO',
      'CONSEJO COMUNAL',
      'FECHA DE ADECUACION VIGENTE',
    ],
    columnaClave: 'SITUR CONSEJO COMUNAL ANTIGUO',
    columnaBusqueda: 'SITUR CONSEJO COMUNAL ANTIGUO',
    columnaMunicipio: 'MUNICIPIO CONSEJO COMUNAL',
  },
} as const;

export type ClaveFuenteTerritorial = keyof typeof FUENTES_TERRITORIALES;

const CLAVES = Object.keys(FUENTES_TERRITORIALES) as ClaveFuenteTerritorial[];
const CACHE_TTL_MS = 2 * 60 * 1000;
const TIEMPO_ESPERA_MS = 15_000;

export function normalizarTerritorio(valor: string): string {
  return (valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(MP\.|EDO\.|MUNICIPIO)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleUpperCase('es');
}

export function coincideConComuna(datos: Record<string, string>, valor: string): boolean {
  const objetivo = normalizarTerritorio(valor);
  if (!objetivo) return true;
  return [datos['SITUR COMUNA'], datos['NOMBRE COMUNA']].some((candidato) => {
    if (!candidato) return false;
    return normalizarTerritorio(candidato) === objetivo;
  });
}

function hash(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

function esClaveFuente(valor: string): valor is ClaveFuenteTerritorial {
  return CLAVES.includes(valor as ClaveFuenteTerritorial);
}

interface FilaTerritorial {
  id: string;
  datos: Record<string, string>;
  originales: Record<string, string>;
  municipio: string;
  municipioNormalizado: string;
  sincronizado_google: boolean;
  actualizado_por: string | null;
  actualizado_en: string | null;
}

interface EntradaCache {
  filas: FilaTerritorial[];
  hash: string;
  actualizado_en: string;
}

export class ConsultarFilasDto {
  @IsIn(CLAVES)
  clave!: ClaveFuenteTerritorial;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  municipio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  comuna?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 30;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  offset = 0;
}

export class IdFilaDto {
  @Matches(/^[a-f0-9]{64}$/)
  id!: string;
}

export class CampoEdicionDto {
  @IsString()
  @MaxLength(300)
  campo!: string;

  @IsString()
  @MaxLength(2000)
  valor!: string;
}

export class EditarFilaDto {
  @IsIn(CLAVES)
  clave!: ClaveFuenteTerritorial;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CampoEdicionDto)
  campos!: CampoEdicionDto[];
}

export class ConfigurarWebhookDto {
  @IsIn(CLAVES)
  clave!: ClaveFuenteTerritorial;

  @IsString()
  @MaxLength(500)
  url!: string;
}

@Injectable()
export class DatosTerritorialesService {
  private readonly cache = new Map<ClaveFuenteTerritorial, EntradaCache>();
  private readonly urls: Record<ClaveFuenteTerritorial, string>;
  private readonly secretoWebhook: string;

  constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
  ) {
    this.urls = {
      'DATA COMUNAS': this.config.get<string>('DATA_COMUNAS_CSV_URL') ?? '',
      'COMUNAS CON CONSEJOS COMUNALES': this.config.get<string>('CONSEJOS_COMUNALES_CSV_URL') ?? '',
    };
    this.secretoWebhook = this.config.get<string>('GOOGLE_SHEET_WEBHOOK_SECRET') ?? '';
  }

  async fuentes() {
    const webhooks = await this.configuracion();
    const porClave = new Map<ClaveFuenteTerritorial, { webhook_url: string }>(
      webhooks.map((item) => [item.clave_fuente, item]),
    );
    return CLAVES.map((clave) => {
      const definicion = FUENTES_TERRITORIALES[clave];
      const entrada = this.cache.get(clave);
      return {
        clave,
        nombre: definicion.nombre,
        columnas: definicion.columnas,
        total: entrada?.filas.length ?? null,
        actualizado_en: entrada?.actualizado_en ?? null,
        webhook_configurado: Boolean(porClave.get(clave)?.webhook_url),
      };
    });
  }

  async configuracion() {
    const filas = await this.dataSource.query(
      `SELECT clave_fuente, webhook_url, actualizado_en
         FROM sigmpp.datos_territoriales_config`,
    );
    return filas.map((fila: { clave_fuente: ClaveFuenteTerritorial; webhook_url: string; actualizado_en: Date }) => ({
      clave_fuente: fila.clave_fuente,
      webhook_url: fila.webhook_url,
      actualizado_en: new Date(fila.actualizado_en).toISOString(),
    }));
  }

  async configurarWebhook(dto: ConfigurarWebhookDto) {
    const url = dto.url.trim();
    let valida = false;
    try {
      const destino = new URL(url);
      valida = destino.protocol === 'https:' && destino.hostname === 'script.google.com' && destino.pathname.endsWith('/exec');
    } catch {
      valida = false;
    }
    if (!valida) throw new BadRequestException('URL de webhook no válida');
    await this.dataSource.query(
      `UPDATE sigmpp.datos_territoriales_config
          SET webhook_url = $1, actualizado_en = now()
        WHERE clave_fuente = $2`,
      [url, dto.clave],
    );
    return { clave: dto.clave, webhook_configurado: true };
  }

  async resumen() {
    const porClave = new Map<ClaveFuenteTerritorial, FilaTerritorial[]>();
    for (const clave of CLAVES) porClave.set(clave, await this.obtenerFilas(clave));

    const conteos = (clave: ClaveFuenteTerritorial) => {
      const acumulado = new Map<string, { nombre: string; total: number }>();
      for (const fila of porClave.get(clave) ?? []) {
        const actual = acumulado.get(fila.municipioNormalizado);
        if (actual) actual.total += 1;
        else acumulado.set(fila.municipioNormalizado, { nombre: fila.municipio || 'Sin municipio', total: 1 });
      }
      return Array.from(acumulado.values()).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
    };

    const totales = Object.fromEntries(
      CLAVES.map((clave) => [clave, porClave.get(clave)?.length ?? 0]),
    ) as Record<ClaveFuenteTerritorial, number>;

    return {
      totales,
      por_municipio: {
        'DATA COMUNAS': conteos('DATA COMUNAS'),
        'COMUNAS CON CONSEJOS COMUNALES': conteos('COMUNAS CON CONSEJOS COMUNALES'),
      },
      actualizado_en: new Date().toISOString(),
    };
  }

  async buscar(dto: ConsultarFilasDto) {
    const filas = await this.obtenerFilas(dto.clave);
    const term = dto.q?.trim().toLocaleLowerCase('es') ?? '';
    const municipio = dto.municipio ? normalizarTerritorio(dto.municipio) : '';
    const comuna = dto.comuna?.trim() ?? '';
    const filtradas = filas.filter((fila) => {
      if (municipio && fila.municipioNormalizado !== municipio) return false;
      if (comuna && !coincideConComuna(fila.datos, comuna)) return false;
      if (!term) return true;
      return Object.values(fila.datos).some((valor) => valor.toLocaleLowerCase('es').includes(term));
    });
    return {
      items: filtradas.slice(dto.offset, dto.offset + dto.limit),
      total: filtradas.length,
      limit: dto.limit,
      offset: dto.offset,
    };
  }

  async sincronizar() {
    const resultados = await Promise.all(
      CLAVES.map(async (clave) => {
        const filas = await this.obtenerFilas(clave, true);
        return { clave, total: filas.length };
      }),
    );
    return {
      resultados,
      total: resultados.reduce((acc, item) => acc + item.total, 0),
      actualizado_en: new Date().toISOString(),
    };
  }

  async editarFila(id: string, dto: EditarFilaDto, user: AuthUser) {
    const filas = await this.obtenerFilas(dto.clave);
    const fila = filas.find((item) => item.id === id);
    if (!fila) throw new NotFoundException('Registro no encontrado');

    const permitidos = new Set<string>(FUENTES_TERRITORIALES[dto.clave].columnas);
    const campos: Array<{ campo: string; valor: string }> = [];
    for (const item of dto.campos) {
      if (!permitidos.has(item.campo)) throw new BadRequestException('Campo no permitido');
      campos.push({ campo: item.campo, valor: item.valor });
    }

    const configuracion = await this.configuracion();
    const webhook = configuracion.find((item) => item.clave_fuente === dto.clave)?.webhook_url;
    if (!webhook) throw new ServiceUnavailableException('Sincronización no disponible');

    const datos = { ...fila.datos };
    for (const item of campos) datos[item.campo] = item.valor;
    const claveBusqueda = FUENTES_TERRITORIALES[dto.clave].columnaBusqueda;

    await this.enviarWebhook(webhook, {
      accion: 'actualizar_fila',
      clave_fuente: dto.clave,
      CLAVE_BUSQUEDA: claveBusqueda,
      VALOR_BUSQUEDA: fila.datos[claveBusqueda] || fila.id,
      ID_FILA: id,
      CAMPOS: campos,
      registros: [{ ID_FILA: id, CAMPOS: campos }],
      ACTUALIZADO_POR: user.email,
      FECHA: new Date().toISOString(),
    });

    await this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT set_config('app.usuario_id', $1, true)`, [user.sub]);
      await manager.query(
        `INSERT INTO sigmpp.datos_territoriales_fila
           (clave_fuente, id_fila, datos, originales, sincronizado_google, actualizado_por, actualizado_en)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, true, $5, now())
         ON CONFLICT (clave_fuente, id_fila) DO UPDATE
           SET datos = EXCLUDED.datos,
               sincronizado_google = true,
               actualizado_por = EXCLUDED.actualizado_por,
               actualizado_en = now()`,
        [dto.clave, id, JSON.stringify(datos), JSON.stringify(fila.originales), user.email],
      );
    });

    this.cache.delete(dto.clave);
    return {
      id,
      datos,
      sincronizado_google: true,
      actualizado_por: user.email,
      actualizado_en: new Date().toISOString(),
    };
  }

  private async enviarWebhook(url: string, payload: Record<string, unknown>) {
    const cuerpo = JSON.stringify(payload);
    const marca = Date.now().toString();
    const nonce = randomBytes(16).toString('hex');
    const firma = createHmac('sha256', this.secretoWebhook)
      .update(`${marca}.${nonce}.${cuerpo}`)
      .digest('hex');
    const destino = new URL(url);
    destino.searchParams.set('marca', marca);
    destino.searchParams.set('nonce', nonce);
    destino.searchParams.set('firma', firma);
    destino.searchParams.set('idempotencia', nonce);
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), TIEMPO_ESPERA_MS);
    try {
      const respuesta = await fetch(destino.toString(), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'X-Timestamp': marca,
          'X-Nonce': nonce,
          'X-Firma': firma,
          'X-Idempotencia': nonce,
        },
        body: cuerpo,
        signal: controlador.signal,
      });
      if (!respuesta.ok) throw new Error('webhook_rechazo');
      const texto = await respuesta.text();
      let resultado = texto;
      try {
        resultado = String((JSON.parse(texto) as { resultado?: unknown }).resultado ?? texto);
      } catch {
        resultado = texto;
      }
      if (resultado !== 'ENVIADO') throw new Error('webhook_sin_confirmacion');
    } catch {
      throw new ServiceUnavailableException('Sincronización no disponible');
    } finally {
      clearTimeout(temporizador);
    }
  }

  private async descargarCsv(clave: ClaveFuenteTerritorial): Promise<string> {
    const url = this.urls[clave];
    if (!url) throw new ServiceUnavailableException('Fuente no disponible');
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), TIEMPO_ESPERA_MS);
    try {
      const respuesta = await fetch(url, {
        headers: { 'user-agent': 'sigmpp-cfg2026/1.0' },
        signal: controlador.signal,
      });
      if (!respuesta.ok) throw new Error('csv_no_disponible');
      return await respuesta.text();
    } catch {
      throw new ServiceUnavailableException('Fuente no disponible');
    } finally {
      clearTimeout(temporizador);
    }
  }

  private async obtenerFilas(clave: ClaveFuenteTerritorial, forzar = false): Promise<FilaTerritorial[]> {
    const entrada = this.cache.get(clave);
    if (!forzar && entrada && Date.now() - Date.parse(entrada.actualizado_en) < CACHE_TTL_MS) {
      return entrada.filas;
    }

    const texto = await this.descargarCsv(clave);
    const tabla = parsearCsv(texto);
    if (tabla.length < 2) throw new ServiceUnavailableException('Fuente no disponible');
    const cabeceras = tabla[0].map((valor) => valor.trim());
    const definicion = FUENTES_TERRITORIALES[clave];
    if (!definicion.columnas.every((columna) => cabeceras.includes(columna))) {
      throw new ServiceUnavailableException('Fuente no disponible');
    }

    const nuevaHuella = hash(texto);
    const repeticiones = new Map<string, number>();
    const filasBase: FilaTerritorial[] = tabla.slice(1).map((valores) => {
      const datos: Record<string, string> = {};
      cabeceras.forEach((cabecera, posicion) => {
        datos[cabecera] = valores[posicion] ?? '';
      });
      const identificador = [
        clave,
        ...(clave === 'DATA COMUNAS'
          ? ['SITUR COMUNA', 'NOMBRE COMUNA', 'SITUR CONSEJO COMUNAL', 'CONSEJO COMUNAL']
          : ['SITUR COMUNA', 'SITUR CONSEJO COMUNAL ANTIGUO', 'SITUR CONSEJO COMUNAL NUEVO', 'CONSEJO COMUNAL']),
      ]
        .map((campo) => normalizarTerritorio(datos[campo] ?? ''))
        .join('|');
      const municipio = datos[definicion.columnaMunicipio]?.trim() ?? '';
      const idBase = hash(identificador);
      const numero = (repeticiones.get(idBase) ?? 0) + 1;
      repeticiones.set(idBase, numero);
      return {
        id: hash(`${idBase}|${numero}`),
        datos,
        originales: { ...datos },
        municipio,
        municipioNormalizado: normalizarTerritorio(municipio),
        sincronizado_google: true,
        actualizado_por: null,
        actualizado_en: null,
      };
    });

    if (entrada && nuevaHuella === entrada.hash) {
      const fresca = { ...entrada, actualizado_en: new Date().toISOString() };
      this.cache.set(clave, fresca);
      return fresca.filas;
    }

    const overrides = await this.dataSource.query(
      `SELECT id_fila, datos, sincronizado_google, actualizado_por, actualizado_en
         FROM sigmpp.datos_territoriales_fila
        WHERE clave_fuente = $1`,
      [clave],
    );
    const porId = new Map<string, { datos: Record<string, string>; sincronizado_google: boolean; actualizado_por: string | null; actualizado_en: Date }>(
      overrides.map((fila: { id_fila: string; datos: Record<string, string>; sincronizado_google: boolean; actualizado_por: string | null; actualizado_en: Date }) => [
        fila.id_fila,
        fila,
      ]),
    );
    const filas = filasBase.map((fila) => {
      const override = porId.get(fila.id);
      if (!override) return fila;
      return {
        ...fila,
        datos: { ...fila.datos, ...override.datos },
        sincronizado_google: override.sincronizado_google,
        actualizado_por: override.actualizado_por,
        actualizado_en: new Date(override.actualizado_en).toISOString(),
      };
    });
    const actualizado_en = new Date().toISOString();
    this.cache.set(clave, { filas, hash: nuevaHuella, actualizado_en });
    return filas;
  }
}

@Controller('datos-territoriales')
export class DatosTerritorialesController {
  constructor(private readonly service: DatosTerritorialesService) {}

  @Get('fuentes')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  fuentes(@CurrentUser() _user: AuthUser) {
    return this.service.fuentes();
  }

  @Get('config')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  configuracion(@CurrentUser() _user: AuthUser) {
    return this.service.configuracion();
  }

  @Post('config')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'datos-territoriales', action: 'WEBHOOK_TERRITORIAL_CONFIGURADO', detail: 'Configuración de webhook territorial' })
  configurar(@Body() dto: ConfigurarWebhookDto, @CurrentUser() _user: AuthUser) {
    return this.service.configurarWebhook(dto);
  }

  @Get('resumen')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  resumen(@CurrentUser() _user: AuthUser) {
    return this.service.resumen();
  }

  @Get('filas')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  filas(@Query() dto: ConsultarFilasDto, @CurrentUser() _user: AuthUser) {
    return this.service.buscar(dto);
  }

  @Post('sincronizar')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'datos-territoriales', action: 'DATOS_TERRITORIALES_SINCRONIZADOS', detail: 'Sincronización de datos territoriales' })
  sincronizar(@CurrentUser() _user: AuthUser) {
    return this.service.sincronizar();
  }

  @Patch('filas/:id')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'datos-territoriales', action: 'FILA_TERRITORIAL_EDITADA', detail: 'Edición de fila territorial' })
  editar(@Param() params: IdFilaDto, @Body() dto: EditarFilaDto, @CurrentUser() user: AuthUser) {
    return this.service.editarFila(params.id, dto, user);
  }
}

@Module({
  controllers: [DatosTerritorialesController],
  providers: [DatosTerritorialesService],
})
export class DatosTerritorialesModule {}
