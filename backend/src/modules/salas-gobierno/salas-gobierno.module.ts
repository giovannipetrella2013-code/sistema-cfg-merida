import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Logger,
  Module,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import * as ExcelJS from 'exceljs';
import { memoryStorage } from 'multer';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { CurrentUser, AuthUser, Roles } from '../../common/auth-user';
import { AuditActivity } from '../../common/activity-audit';

const FUENTES = {
  'consejos-comunales': {
    nombre: 'Consejos Comunales',
    archivo: 'consejos comunales.xlsx',
    requeridos: ['MUNICIPIO', 'NOMBRE DEL CONSEJO COMUNAL'],
  },
  'salas-gobierno': {
    nombre: 'Salas de Gobierno',
    archivo: 'salas de gobierno.xlsx',
    requeridos: ['MUNICIPIO', 'PARROQUIA', 'NOMBRE_COMUNA'],
  },
} as const;

type FuenteKey = keyof typeof FUENTES;

interface FilaFuente {
  [columna: string]: string;
}

function esFuenteKey(value: string): value is FuenteKey {
  return value in FUENTES;
}

export interface SalaGobierno {
  nro: number;
  estado: string;
  mun: number;
  municipio: string;
  paq: number;
  parroquia: string;
  cod_com: string;
  co_situr: string;
  nombre_comuna: string;
  direccion: string;
  capacidad: number | null;
  responsable: string;
  cedula: string;
  telefono: string;
  correo: string;
  telefono_recibido: string;
  observacion: string;
}

interface ResultadoSyncTerritorial {
  comunas_creadas: number;
  comunas_actualizadas: number;
  circuitos_creados: number;
  circuitos_actualizados: number;
  consejos_creados: number;
  consejos_actualizados: number;
  filas_ignoradas: number;
  advertencias: string[];
}

function texto(valor: unknown): string {
  return String(valueToText(valor)).trim();
}

function valueToText(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean') {
    return String(valor);
  }
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === 'object') {
    const obj = valor as Record<string, unknown>;
    if (typeof obj.text === 'string') return obj.text;
    if (typeof obj.result === 'string' || typeof obj.result === 'number') return String(obj.result);
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((p) => (p && typeof p === 'object' && 'text' in p ? String((p as { text: unknown }).text) : '')).join('');
    }
  }
  return '';
}

function normalizarClave(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

@Injectable()
export class SalasGobiernoService {
  private readonly logger = new Logger(SalasGobiernoService.name);
  private salas: SalaGobierno[] = [];
  private fuentes: Record<FuenteKey, FilaFuente[]> = {
    'consejos-comunales': [],
    'salas-gobierno': [],
  };

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit() {
    for (const clave of Object.keys(FUENTES) as FuenteKey[]) {
      const [guardada] = await this.dataSource.query(
        'SELECT filas FROM sigmpp.datos_fuente_excel WHERE clave = $1',
        [clave],
      );
      if (guardada) {
        this.fuentes[clave] = guardada.filas;
      } else {
        const cargada = await this.leerExcelInicial(FUENTES[clave].archivo);
        if (cargada.length > 0) {
          await this.guardarFuente(clave, cargada, 'carga inicial');
        }
      }
    }
    await this.cargarDesdeExcel();
  }

  private async leerExcelInicial(archivo: string): Promise<FilaFuente[]> {
    const rutas = [
      path.resolve(process.cwd(), 'variables', archivo),
      path.resolve(process.cwd(), '..', 'variables', archivo),
    ];
    try {
      const workbook = new ExcelJS.Workbook();
      let leido = false;
      for (const xlsxPath of rutas) {
        try {
          await workbook.xlsx.readFile(xlsxPath);
          leido = true;
          break;
        } catch {
          continue;
        }
      }
      if (!leido) return [];
      const ws = workbook.worksheets[0];
      return this.extraerFilas(ws);
    } catch (_err) {
      return [];
    }
  }

  private extraerFilas(ws: ExcelJS.Worksheet): FilaFuente[] {
    const headers = ws.getRow(1).values as Array<ExcelJS.CellValue | undefined>;
    const columnas = headers.map((value) => texto(value));
    const filas: FilaFuente[] = [];
    ws.eachRow((row, rowIndex) => {
      if (rowIndex === 1) return;
      const fila: FilaFuente = {};
      columnas.forEach((header, index) => {
        if (!header) return;
        fila[header] = texto(row.getCell(index).value);
      });
      if (Object.values(fila).some(Boolean)) filas.push(fila);
    });
    return filas;
  }

  private async guardarFuente(clave: FuenteKey, filas: FilaFuente[], actualizadoPor: string) {
    const fuente = FUENTES[clave];
    await this.dataSource.query(
      `INSERT INTO sigmpp.datos_fuente_excel (clave, nombre, archivo, filas, actualizado_en, actualizado_por)
       VALUES ($1, $2, $3, $4::jsonb, now(), $5)
       ON CONFLICT (clave) DO UPDATE SET nombre = EXCLUDED.nombre, archivo = EXCLUDED.archivo,
         filas = EXCLUDED.filas, actualizado_en = now(), actualizado_por = EXCLUDED.actualizado_por`,
      [clave, fuente.nombre, fuente.archivo, JSON.stringify(filas), actualizadoPor],
    );
    this.fuentes[clave] = filas;
  }

  async listarFuentes() {
    return (Object.keys(FUENTES) as FuenteKey[]).map((clave) => ({
      clave,
      nombre: FUENTES[clave].nombre,
      archivo: FUENTES[clave].archivo,
      total: this.fuentes[clave].length,
    }));
  }

  async obtenerFuente(clave: string) {
    if (!esFuenteKey(clave)) throw new BadRequestException('Fuente de datos no reconocida');
    const [metadata] = await this.dataSource.query(
      'SELECT actualizado_en, actualizado_por FROM sigmpp.datos_fuente_excel WHERE clave = $1',
      [clave],
    );
    return {
      clave,
      nombre: FUENTES[clave].nombre,
      archivo: FUENTES[clave].archivo,
      total: this.fuentes[clave].length,
      actualizado_en: metadata?.actualizado_en ?? null,
      actualizado_por: metadata?.actualizado_por ?? null,
      items: this.fuentes[clave],
    };
  }

  async importarFuente(clave: string, buffer: Buffer, usuario: string) {
    if (!esFuenteKey(clave)) throw new BadRequestException('Fuente de datos no reconocida');
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer as never);
    } catch {
      throw new BadRequestException('El archivo no es un Excel XLSX válido');
    }
    const worksheet = workbook.worksheets[0];
    if (!worksheet || worksheet.rowCount < 2) {
      throw new BadRequestException('El Excel debe incluir encabezados y al menos una fila de datos');
    }
    const filas = this.extraerFilas(worksheet);
    if (filas.length === 0) throw new BadRequestException('No se encontraron filas de datos');
    const encabezados = Object.keys(filas[0]);
    const faltantes = FUENTES[clave].requeridos.filter((r) => !encabezados.includes(r));
    if (faltantes.length > 0) {
      throw new BadRequestException(`Faltan columnas requeridas: ${faltantes.join(', ')}`);
    }

    let sync: ResultadoSyncTerritorial | null = null;
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      await qr.query(
        `INSERT INTO sigmpp.datos_fuente_excel (clave, nombre, archivo, filas, actualizado_en, actualizado_por)
         VALUES ($1, $2, $3, $4::jsonb, now(), $5)
         ON CONFLICT (clave) DO UPDATE SET nombre = EXCLUDED.nombre, archivo = EXCLUDED.archivo,
           filas = EXCLUDED.filas, actualizado_en = now(), actualizado_por = EXCLUDED.actualizado_por`,
        [clave, FUENTES[clave].nombre, FUENTES[clave].archivo, JSON.stringify(filas), usuario],
      );
      if (clave === 'consejos-comunales') {
        sync = await this.sincronizarTerritorioDesdeConsejos(qr, filas);
      }
      await qr.commitTransaction();
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }

    this.fuentes[clave] = filas;
    if (clave === 'salas-gobierno') await this.cargarDesdeExcel();
    this.logger.log(
      JSON.stringify({
        evento: 'importacion_fuente',
        clave,
        filas: filas.length,
        usuario: 'ADMIN_CFG',
        sync,
      }),
    );
    return { clave, total: filas.length, actualizado_en: new Date().toISOString(), sync };
  }

  private async sincronizarTerritorioDesdeConsejos(qr: any, filas: FilaFuente[]): Promise<ResultadoSyncTerritorial> {
    const resultado: ResultadoSyncTerritorial = {
      comunas_creadas: 0,
      comunas_actualizadas: 0,
      circuitos_creados: 0,
      circuitos_actualizados: 0,
      consejos_creados: 0,
      consejos_actualizados: 0,
      filas_ignoradas: 0,
      advertencias: [],
    };

    const municipios = await qr.query(`SELECT id, codigo_cne, nombre FROM sigmpp.municipio`);
    const parroquias = await qr.query(`SELECT id, municipio_id, nombre FROM sigmpp.parroquia`);
    const municipioPorCodigo = new Map<string, { id: number; nombre: string }>();
    const municipioPorNombre = new Map<string, { id: number; nombre: string }>();
    for (const m of municipios) {
      municipioPorCodigo.set(String(m.codigo_cne).trim(), { id: m.id, nombre: m.nombre });
      municipioPorNombre.set(normalizarClave(m.nombre), { id: m.id, nombre: m.nombre });
    }
    const parroquiaPorMunicipio = new Map<number, Array<{ id: number; nombre: string }>>();
    for (const p of parroquias) {
      const lista = parroquiaPorMunicipio.get(p.municipio_id) ?? [];
      lista.push({ id: p.id, nombre: p.nombre });
      parroquiaPorMunicipio.set(p.municipio_id, lista);
    }

    const comunasVistas = new Map<string, { nombre: string; municipioId: number; parroquiaId: number; tipo: 'COMUNA' | 'CIRCUITO' }>();
    const circuitosVistos = new Map<string, { nombre: string; municipioId: number; comunaCodigo: string | null }>();
    const consejosVistos = new Map<string, { nombre: string; codigoComuna: string | null; municipioId: number; esIndigena: boolean }>();

    for (const fila of filas) {
      const munCodigo = texto(fila['MUN']);
      const munNombre = texto(fila['MUNICIPIO']).replace(/^MP\.\s*/i, '').trim();
      const municipio = municipioPorCodigo.get(munCodigo) || municipioPorNombre.get(normalizarClave(munNombre));
      if (!municipio) {
        resultado.filas_ignoradas += 1;
        if (resultado.advertencias.length < 20) resultado.advertencias.push(`Municipio no reconocido: ${munCodigo} ${munNombre}`);
        continue;
      }
      const parroquiaDefault = (parroquiaPorMunicipio.get(municipio.id) ?? [])[0];
      if (!parroquiaDefault) {
        resultado.filas_ignoradas += 1;
        continue;
      }

      const codigoComuna = texto(fila['CODIGO COMUNA CNE']);
      const nombreCircuito = texto(fila['NOMBRE DE CIRCUITO COMUNAL']);
      const codigoCircuito = texto(fila['CODIGO CIRCUITO COMUNAL']);
      const codigoConsejo = texto(fila['CODIGO DEL CONSEJO COMUNAL']);
      const nombreConsejo = texto(fila['NOMBRE DEL CONSEJO COMUNAL']);
      const tipo = normalizarClave(texto(fila['TIPO'])) === 'CIRCUITO' ? 'CIRCUITO' : 'COMUNA';
      const esIndigena = ['SI', 'SÍ', 'TRUE', '1', 'X'].includes(normalizarClave(texto(fila['CC INDIGENA'])));

      if (/^COM_\d{9}$/.test(codigoComuna) && nombreCircuito) {
        const actual = comunasVistas.get(codigoComuna);
        if (!actual) {
          comunasVistas.set(codigoComuna, { nombre: nombreCircuito, municipioId: municipio.id, parroquiaId: parroquiaDefault.id, tipo });
        }
      }

      if (codigoCircuito && nombreCircuito) {
        const actual = circuitosVistos.get(codigoCircuito);
        if (!actual) {
          circuitosVistos.set(codigoCircuito, { nombre: nombreCircuito, municipioId: municipio.id, comunaCodigo: /^COM_\d{9}$/.test(codigoComuna) ? codigoComuna : null });
        }
      }

      if (codigoConsejo && nombreConsejo) {
        consejosVistos.set(codigoConsejo, {
          nombre: nombreConsejo,
          codigoComuna: /^COM_\d{9}$/.test(codigoComuna) ? codigoComuna : null,
          municipioId: municipio.id,
          esIndigena,
        });
      }
    }

    for (const [codigo, c] of comunasVistas) {
      const existente = await qr.query(`SELECT id, parroquia_id FROM sigmpp.comuna WHERE cod_com_cne = $1`, [codigo]);
      if (existente.length > 0) {
        await qr.query(
          `UPDATE sigmpp.comuna SET nombre = $2, tipo = $3::sigmpp.tipo_opp, actualizado_en = now() WHERE cod_com_cne = $1`,
          [codigo, c.nombre, c.tipo],
        );
        resultado.comunas_actualizadas += 1;
      } else {
        await qr.query(
          `INSERT INTO sigmpp.comuna (cod_com_cne, nombre, tipo, parroquia_id, geom_fuente)
           VALUES ($1, $2, $3::sigmpp.tipo_opp, $4, 'ESTIMADO')`,
          [codigo, c.nombre, c.tipo, c.parroquiaId],
        );
        resultado.comunas_creadas += 1;
      }
    }

    for (const [codigo, c] of circuitosVistos) {
      const existente = await qr.query(`SELECT id FROM sigmpp.circuito_comunal WHERE codigo = $1`, [codigo]);
      if (existente.length > 0) {
        await qr.query(
          `UPDATE sigmpp.circuito_comunal SET nombre = $2, municipio_id = $3, comuna_codigo = $4, actualizado_en = now() WHERE codigo = $1`,
          [codigo, c.nombre, c.municipioId, c.comunaCodigo],
        );
        resultado.circuitos_actualizados += 1;
      } else {
        await qr.query(
          `INSERT INTO sigmpp.circuito_comunal (codigo, nombre, municipio_id, comuna_codigo)
           VALUES ($1, $2, $3, $4)`,
          [codigo, c.nombre, c.municipioId, c.comunaCodigo],
        );
        resultado.circuitos_creados += 1;
      }
    }

    for (const [codigo, c] of consejosVistos) {
      let comunaId: string | null = null;
      let parroquiaId: number | null = null;
      if (c.codigoComuna) {
        const [comuna] = await qr.query(`SELECT id, parroquia_id FROM sigmpp.comuna WHERE cod_com_cne = $1`, [c.codigoComuna]);
        if (comuna) {
          comunaId = comuna.id;
          parroquiaId = comuna.parroquia_id;
        }
      }
      if (!parroquiaId) {
        parroquiaId = (parroquiaPorMunicipio.get(c.municipioId) ?? [])[0]?.id ?? null;
      }
      if (!parroquiaId) {
        resultado.filas_ignoradas += 1;
        continue;
      }
      const existente = await qr.query(`SELECT id FROM sigmpp.consejo_comunal WHERE codigo_situr = $1`, [codigo]);
      if (existente.length > 0) {
        await qr.query(
          `UPDATE sigmpp.consejo_comunal
              SET nombre = $2,
                  comuna_id = COALESCE($3::uuid, comuna_id),
                  es_indigena = $4,
                  actualizado_en = now()
            WHERE codigo_situr = $1`,
          [codigo, c.nombre, comunaId, c.esIndigena],
        );
        resultado.consejos_actualizados += 1;
      } else {
        await qr.query(
          `INSERT INTO sigmpp.consejo_comunal (codigo_situr, nombre, comuna_id, parroquia_id, estatus, es_indigena, geom_fuente)
           VALUES ($1, $2, $3, $4, 'VIGENTE', $5, 'ESTIMADO')`,
          [codigo, c.nombre, comunaId, parroquiaId, c.esIndigena],
        );
        resultado.consejos_creados += 1;
      }
    }

    return resultado;
  }

  private async cargarDesdeExcel() {
    const rows = this.fuentes['salas-gobierno'];
    const valor = (row: FilaFuente, key: string) => row[key] ?? '';
    this.salas = rows.map((row, index) => {
      const numero = (key: string) => Number(valor(row, key)) || 0;
      const capacidad = Number(valor(row, 'CANTIDAD DE PERSONAS QUE CUENTA PARA SALA DE GOBIERNO POPULAR'));
      return {
        nro: Number(valor(row, 'N°')) || index + 1,
        estado: valor(row, 'ESTADO'),
        mun: numero('MUN'),
        municipio: valor(row, 'MUNICIPIO'),
        paq: numero('PAQ'),
        parroquia: valor(row, 'PARROQUIA'),
        cod_com: valor(row, 'COD_COM'),
        co_situr: valor(row, 'CO_SITUR'),
        nombre_comuna: valor(row, 'NOMBRE_COMUNA'),
        direccion: valor(row, 'DIRECCION EXACTA DE LA SALA DE GOBIERNO POPULAR'),
        capacidad: Number.isFinite(capacidad) ? capacidad : null,
        responsable: valor(row, 'NOMBRE Y APELLIDO DEL RESPONSABLE SALA DE GOBIERNO POPULAR'),
        cedula: valor(row, 'CEDULA DEL RESPONSABLE SALA DE GOBIERNO POPULAR'),
        telefono: valor(row, 'TELEFONO DEL RESPONSABLE SALA DE GOBIERNO POPULAR'),
        correo: valor(row, 'CORREO DEL RESPONSABLE SALA DE GOBIERNO POPULAR'),
        telefono_recibido: valor(row, 'TELEFONO RECIBIDO'),
        observacion: valor(row, 'OBSERVACION'),
      };
    });
  }

  buscar(
    q?: string,
    municipio?: string,
    parroquia?: string,
    page = 1,
    limit = 50,
  ): { items: SalaGobierno[]; total: number; pagina: number; limite: number; paginas: number } {
    const textoBusqueda = (q || '').trim().toLowerCase();
    const mun = (municipio || '').trim().toLowerCase();
    const parr = (parroquia || '').trim().toLowerCase();

    let filtrado = this.salas;
    if (textoBusqueda) {
      filtrado = filtrado.filter(
        (s) =>
          s.nombre_comuna.toLowerCase().includes(textoBusqueda) ||
          s.municipio.toLowerCase().includes(textoBusqueda) ||
          s.parroquia.toLowerCase().includes(textoBusqueda) ||
          s.responsable.toLowerCase().includes(textoBusqueda) ||
          s.co_situr.toLowerCase().includes(textoBusqueda) ||
          s.cod_com.toLowerCase().includes(textoBusqueda) ||
          s.direccion.toLowerCase().includes(textoBusqueda),
      );
    }
    if (mun) filtrado = filtrado.filter((s) => s.municipio.toLowerCase().includes(mun));
    if (parr) filtrado = filtrado.filter((s) => s.parroquia.toLowerCase().includes(parr));

    const total = filtrado.length;
    const paginas = Math.max(1, Math.ceil(total / limit));
    const inicio = (page - 1) * limit;
    const items = filtrado.slice(inicio, inicio + limit);
    return { items, total, pagina: page, limite: limit, paginas };
  }

  municipios(): string[] {
    const set = new Set(this.salas.map((s) => s.municipio).filter(Boolean));
    return Array.from(set).sort();
  }
}

@Controller('salas-gobierno')
export class SalasGobiernoController {
  constructor(private readonly service: SalasGobiernoService) {}

  @Get()
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  listar(
    @CurrentUser() _user: AuthUser,
    @Query('q') q?: string,
    @Query('municipio') municipio?: string,
    @Query('parroquia') parroquia?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.buscar(
      q,
      municipio,
      parroquia,
      Number(page) || 1,
      Math.min(Number(limit) || 50, 200),
    );
  }

  @Get('municipios')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  municipios(@CurrentUser() _user: AuthUser) {
    return this.service.municipios();
  }

  @Get('datos')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  fuentes() {
    return this.service.listarFuentes();
  }

  @Get('datos/:clave')
  @Roles('ADMIN_CFG', 'SUPER_ADMIN')
  obtenerFuente(@Param('clave') clave: string) {
    return this.service.obtenerFuente(clave);
  }

  @Post('datos/:clave/importar')
  @Roles('SUPER_ADMIN')
  @AuditActivity({ module: 'salas-gobierno', action: 'FUENTE_SALAS_IMPORTADA', detail: 'Importación de fuente de salas o consejos comunales' })
  @UseInterceptors(FileInterceptor('archivo', {
    storage: memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 },
  }))
  importarFuente(
    @Param('clave') clave: string,
    @UploadedFile() archivo: { originalname: string; buffer: Buffer } | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    if (!archivo || !archivo.originalname.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException('Seleccione un archivo .xlsx');
    }
    return this.service.importarFuente(clave, archivo.buffer, user.email);
  }
}

@Module({
  controllers: [SalasGobiernoController],
  providers: [SalasGobiernoService],
})
export class SalasGobiernoModule {}



