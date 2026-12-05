import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomUUID } from 'crypto';
import * as path from 'path';
import * as ExcelJS from 'exceljs';
import { DataSource } from 'typeorm';
import { Alcance, AuthUser } from '../../common/auth-user';
import { ScopeService } from '../../common/scope.service';
import { esXlsLegacy, parsearXlsLegacy } from '../../common/xls-legacy.parser';
import { calcularBaremoDesdeCampos } from '../baremo/baremo.module';
import {
  validarCamposGoogleSheet,
  valoresBaremoDesdeCamposSheet,
} from '../baremo/nuevo-baremo-sheet';
import {
  CATALOGO_VARIABLES,
  VARIABLES_RANGO_BAREMO,
  variablesEnRango,
} from '../baremo/variables-catalog';

export interface ExpedienteGoogleSheet {
  codigo: string;
  codigo_original: string;
  municipio: string;
  consulta: string;
  nombre_proyecto: string;
  monto: string;
  rif_obpp: string;
  comuna: string;
  organizacion: string;
  convenio: string;
  rendicion: string;
  estatus: string;
  incidencia: string;
  observaciones: string;
  culminado: string;
  digitalizado: string;
  analista_actualizacion?: string;
  fecha_ultima_actualizacion?: string;
  datos_actualizados?: string;
  campos: Array<{ campo: string; valor: string }>;
  baremo_valores?: Record<string, string>;
  variables: Array<{
    key: string;
    etiqueta: string;
    seccion: string;
    clasificacion: string;
    peso: number;
    baremoKey: string | null;
    valor: string;
    marcado: boolean;
  }>;
  severidad: 'CRITICA' | 'SUBSANABLE' | 'TRAMITE' | 'RENDICION_PENDIENTE' | 'CONVENIO_PENDIENTE' | 'SOLVENTE';
  severidad_label: string;
  baremo?: ReturnType<typeof calcularBaremoDesdeCampos>;
  editado_local?: boolean;
  actualizado_en?: string;
  actualizado_por?: string;
  sincronizado_google?: boolean;
  error_sincronizacion?: string;
}

export interface AlertasGoogleSheetResumen {
  totales: {
    total: number;
    criticas: number;
    subsanables: number;
    rendicion_pendiente: number;
    convenio_pendiente: number;
    en_tramite: number;
    solventes: number;
  };
  por_municipio: Record<string, { total: number; criticas: number; subsanables: number }>;
  items: ExpedienteGoogleSheet[];
}

export function clasificarIncidencia(
  incidenciaRaw: string,
  rendicionRaw: string,
  convenioRaw: string,
): {
  severidad: ExpedienteGoogleSheet['severidad'];
  severidad_label: string;
} {
  const inc = (incidenciaRaw || '').trim().toUpperCase();
  const rend = (rendicionRaw || '').trim().toUpperCase();
  const conv = (convenioRaw || '').trim().toUpperCase();

  // Críticas: Falta de convenio o rendición, o expediente inexistente o devuelto
  if (
    inc.includes('FALTA RENDICION') ||
    inc.includes('FALTA CONVENIO') ||
    inc.includes('CARECE DEL EXPEDIENTE') ||
    inc.includes('SIN EXPEDIENTE') ||
    inc.includes('NO REPOSA EN CARPETA') ||
    inc.includes('DEVUELTO POR DT')
  ) {
    return { severidad: 'CRITICA', severidad_label: 'Incidencia Crítica' };
  }

  // Subsanables / Requisitos administrativos
  if (
    inc.includes('SELLO') ||
    inc.includes('SELLOS') ||
    inc.includes('ACTA DE POSTULACION') ||
    inc.includes('CERTIFICADO DEL CC') ||
    inc.includes('SOPORTE URE') ||
    inc.includes('ACTA DE RENDICION')
  ) {
    return { severidad: 'SUBSANABLE', severidad_label: 'Requisito Subsanable' };
  }

  // En trámite hacia o desde DT
  if (inc.includes('ENVIAR A DT') || inc.includes('SE ENVIO A DT') || inc.includes('ENVIAR RENDICION')) {
    return { severidad: 'TRAMITE', severidad_label: 'En Trámite DT' };
  }

  // Pendiente de rendición según columna RENDICION
  if (rend === 'NO') {
    return { severidad: 'RENDICION_PENDIENTE', severidad_label: 'Rendición Pendiente (NO)' };
  }

  // Pendiente de convenio según columna CONVENIO
  if (conv === 'NO') {
    return { severidad: 'CONVENIO_PENDIENTE', severidad_label: 'Convenio Pendiente (NO)' };
  }

  // Incidencia vacía pero rendición o convenio no confirmados
  if (!inc && (rend !== 'SI' || conv !== 'SI')) {
    return { severidad: 'SUBSANABLE', severidad_label: 'Revisión Requerida' };
  }

  if (inc === 'DOCUMENTACION COMPLETA' || (!inc && rend === 'SI' && conv === 'SI')) {
    return { severidad: 'SOLVENTE', severidad_label: 'Documentación Conforme' };
  }

  // Por defecto cualquier otra incidencia marcada
  if (inc) {
    return { severidad: 'SUBSANABLE', severidad_label: 'Incidencia Notificada' };
  }

  return { severidad: 'SOLVENTE', severidad_label: 'Solvente' };
}

function normalizarEncabezado(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

const VARIABLES_SINCRONIZADAS_SHEET: Array<{ clave: string; encabezados: string[] }> = [
  { clave: 'CODIGO', encabezados: ['CODIGO'] },
  { clave: 'MUNICIPIO', encabezados: ['MUNICIPIO'] },
  { clave: 'PROYECTO', encabezados: ['NOMBRE DEL PROYECTO'] },
  { clave: 'NOMBRE DEL PROYECTO', encabezados: ['NOMBRE DEL PROYECTO'] },
  {
    clave: 'MONTO',
    encabezados: ['MONTO DEL PROYECTO (Bs)', 'MONTO DEL PROYECTO', 'MONTO'],
  },
  {
    clave: 'RIF DE LA OBPP',
    encabezados: ['RIF DE LA OBPP'],
  },
  { clave: 'COMUNA', encabezados: ['COMUNA'] },
  { clave: 'ORGANIZACIÓN (ENTE EJECUTOR)', encabezados: ['ORGANIZACIÓN (ENTE EJECUTOR)', 'ORGANIZACIÓN'] },
  {
    clave: 'EXPEDIENTE DE CONVENIO',
    encabezados: ['EXPEDIENTE DE CONVENIO', 'EXPEDIENTE CONVENIO', 'CONVENIO'],
  },
  {
    clave: 'EXPEDIENTE DE RENDICION',
    encabezados: ['EXPEDIENTE DE RENDICION', 'EXPEDIENTE DE RENDICIÓN', 'EXPEDIENTE RENDICIÓN', 'RENDICION', 'RENDICIÓN'],
  },
  { clave: 'ESTATUS', encabezados: ['ESTATUS'] },
  { clave: 'OBSERVACIONES', encabezados: ['OBSERVACIONES'] },
  {
    clave: 'ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS',
    encabezados: ['ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS', 'ANALISTA QUE REALIZO ACTUALIZACION DE DATOS'],
  },
  {
    clave: 'FECHA DE ULTIMA ACTUALIZACIÓN',
    encabezados: ['FECHA DE ULTIMA ACTUALIZACIÓN', 'FECHA DE ULTIMA ACTUALIZACION', 'FECHA ULTIMA ACTUALIZACION'],
  },
  {
    clave: 'QUE DATOS SE ACTUALIZARON',
    encabezados: ['QUE DATOS SE ACTUALIZARON'],
  },
];

const LIMITE_OVERRIDES_SYNC = 100;

function valorVariableSincronizadaSheet(
  campos: Array<{ campo: string; valor: string }>,
  encabezados: string[],
): string {
  for (const encabezado of encabezados) {
    const normalizado = normalizarEncabezado(encabezado);
    const valor = campos.find((campo) => normalizarEncabezado(campo.campo) === normalizado)?.valor;
    if (valor !== undefined && valor !== '') return valor;
  }
  return '';
}

function normalizarTerritorio(value: string): string {
  return normalizarEncabezado(value).replace(
    /^(MUNICIPIO|ESTADO|CIRCUITOCOMUNAL|CIRCUITO|COMUNA|CC|MP|EDO|MUN)+/,
    '',
  );
}

const ALIAS_CAMPOS: Record<string, string[]> = {
  municipio: ['MUNICIPIO', 'MUNICIPIOMUNICIPIO'],
  consulta: ['CONSULTA'],
  codigo: ['CODIGO', 'CODIGODELPROYECTO', 'CODIGOPROYECTO'],
  nombre: ['NOMBREDELPROYECTO', 'NOMBREPROYECTO'],
  comuna: ['COMUNA'],
};

const ETIQUETAS_CAMPOS: Record<string, string> = {
  municipio: 'Municipio/Municipio',
  consulta: 'consulta',
  codigo: 'Código del proyecto',
  nombre: 'Nombre del proyecto',
  comuna: 'comuna',
};

export const LIMITE_EXPORTACION = 10_000;

export function valorSeguroParaExcel(valor: string): string {
  const texto = typeof valor === 'string' ? valor : '';
  return /^[\s]*[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}

export interface RegistroImportado {
  municipio: string;
  consulta: string;
  codigo: string;
  nombre: string;
  comuna: string;
}

export interface ResumenImportacion {
  total_registros: number;
  municipios: number;
  consultas: number;
  ultima_sincronizacion: string | null;
  verificados_ultimo_lote: number;
  duplicados_ultimo_lote: number;
  duplicados_acumulados: number;
  verificados_acumulados: number;
  conteos_municipio: Array<{ valor: string; cantidad: number }>;
  conteos_consulta: Array<{ valor: string; cantidad: number }>;
  nuevos_por_municipio: Array<{ valor: string; cantidad: number }>;
  duplicados_por_municipio: Array<{ valor: string; cantidad: number }>;
}

export interface HistorialImportacion {
  total: number;
  items: Array<{
    id: string;
    fecha_hora: string;
    origen: string;
    nombre_archivo: string | null;
    filas_recibidas: number;
    filas_verificadas: number;
    filas_duplicadas: number;
    filas_rechazadas: number;
    municipios: number;
    consultas: number;
    estado: string;
    webhook_estado: string;
    usuario: string;
  }>;
}

function coincideTexto(valor: string | undefined | null, esperado: string | null): boolean {
  if (!esperado) return true;
  const actual = normalizarTerritorio(valor ?? '');
  const buscado = normalizarTerritorio(esperado);
  if (!actual || !buscado) return false;
  return (
    actual === buscado ||
    (buscado.length >= 4 && actual.includes(buscado)) ||
    (actual.length >= 4 && buscado.includes(actual))
  );
}

function cumpleAlcance(item: ExpedienteGoogleSheet, alcance: Alcance | null): boolean {
  if (!alcance) return true;
  const sinRestriccion =
    !alcance.bloqueado &&
    alcance.municipioId === null &&
    !alcance.municipioNombre &&
    !alcance.comuna &&
    !alcance.circuitoComunal;
  if (sinRestriccion) return true;
  if (alcance.bloqueado) return false;
  if (alcance.municipioId !== null && !alcance.municipioNombre) return false;
  if (
    alcance.municipioNombre &&
    normalizarTerritorio(item.municipio ?? '') !== normalizarTerritorio(alcance.municipioNombre)
  ) {
    return false;
  }
  if (
    alcance.comuna &&
    normalizarTerritorio(item.comuna ?? '') !== normalizarTerritorio(alcance.comuna)
  ) {
    return false;
  }
  if (alcance.circuitoComunal) {
    const camposCircuito = item.campos.filter((campo) => {
      const encabezado = normalizarEncabezado(campo.campo);
      return encabezado.includes('CIRCUITOCOMUNAL') && !encabezado.includes('RENDICION');
    });
    if (
      camposCircuito.length > 0 &&
      !camposCircuito.some((campo) => coincideTexto(campo.valor, alcance.circuitoComunal))
    ) {
      return false;
    }
  }
  return true;
}

@Injectable()
export class GoogleSheetService {
  private readonly logger = new Logger(GoogleSheetService.name);
  private readonly SHEET_CSV_URL: string;

  private cacheExpedientes: ExpedienteGoogleSheet[] = [];
  private cacheEncabezados: string[] = [];
  private cacheTimestamp = 0;
  private cacheHash = '';
  private cacheEtag = '';
  private cachePromise: Promise<ExpedienteGoogleSheet[]> | null = null;
  private cacheVersion = 0;
  private readonly CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutos
  private readonly FETCH_TIMEOUT_MS = 15_000;

  constructor(
    private readonly dataSource: DataSource,
    private readonly scope: ScopeService,
    private readonly config: ConfigService,
  ) {
    this.SHEET_CSV_URL = this.config.get<string>('GOOGLE_SHEET_CSV_URL') ?? '';
  }

  private async resolveAlcance(user?: AuthUser): Promise<Alcance | null> {
    return user ? this.scope.resolve(user) : null;
  }

  private parseCSV(csvText: string): string[][] {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i++) {
      const char = csvText[i];
      const nextChar = csvText[i + 1];

      if (char === '"') {
        if (inQuotes && nextChar === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if ((char === '\r' || char === '\n') && !inQuotes) {
        if (char === '\r' && nextChar === '\n') i++;
        currentRow.push(currentField.trim());
        if (currentRow.some((c) => c !== '')) rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }
    if (currentField || currentRow.length > 0) {
      currentRow.push(currentField.trim());
      if (currentRow.some((c) => c !== '')) rows.push(currentRow);
    }
    return rows;
  }

  async obtenerEncabezados(): Promise<string[]> {
    if (this.cacheEncabezados.length > 0) return this.cacheEncabezados;
    await this.obtenerExpedientes();
    return this.cacheEncabezados;
  }

  obtenerCatalogoVariables() {
    return CATALOGO_VARIABLES;
  }

  async getWebhookUrl(): Promise<string> {
    try {
      const [row] = await this.dataSource.query(
        `SELECT valor FROM sigmpp.google_sheet_config WHERE clave = 'webhook_url'`,
      );
      return row?.valor || process.env.GOOGLE_SHEET_WEBAPP_URL || '';
    } catch {
      return process.env.GOOGLE_SHEET_WEBAPP_URL || '';
    }
  }

  getSheetUrl(): string {
    return this.SHEET_CSV_URL;
  }

  private validarCamposParaSheet(
    campos: Array<{ campo: string; valor: string }>,
    cabecerasHoja: string[],
  ): void {
    try {
      validarCamposGoogleSheet(campos, cabecerasHoja);
    } catch {
      throw new BadRequestException('Los campos enviados no son válidos');
    }
  }

  async setWebhookUrl(url: string): Promise<void> {
    const destino = url.trim();
    if (destino) this.validarUrlWebhook(destino);
    await this.dataSource.query(
      `INSERT INTO sigmpp.google_sheet_config (clave, valor, actualizado_en)
       VALUES ('webhook_url', $1, now())
       ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`,
      [destino],
    );
  }

  private validarUrlWebhook(url: string): URL {
    let destino: URL;
    try {
      destino = new URL(url);
    } catch {
      throw new BadRequestException('La URL del webhook no es válida');
    }
    if (destino.protocol !== 'https:' || destino.hostname !== 'script.google.com') {
      throw new BadRequestException('El webhook debe pertenecer a script.google.com');
    }
    return destino;
  }

  async obtenerExpedientes(forzar = false): Promise<ExpedienteGoogleSheet[]> {
    if (this.cachePromise) return this.cachePromise;
    if (
      !forzar &&
      this.cacheExpedientes.length > 0 &&
      Date.now() - this.cacheTimestamp < this.CACHE_TTL_MS
    ) {
      return this.cacheExpedientes;
    }

    this.cachePromise = this.actualizarExpedientes();
    try {
      return await this.cachePromise;
    } finally {
      this.cachePromise = null;
    }
  }

  private publicarCache(
    version: number,
    items: ExpedienteGoogleSheet[],
    datos: { cabeceras?: string[]; hash?: string; etag?: string } = {},
  ): ExpedienteGoogleSheet[] {
    if (version !== this.cacheVersion) return items;
    if (datos.cabeceras) this.cacheEncabezados = datos.cabeceras;
    if (datos.hash !== undefined) this.cacheHash = datos.hash;
    if (datos.etag !== undefined) this.cacheEtag = datos.etag;
    this.cacheExpedientes = items;
    this.cacheTimestamp = Date.now();
    return items;
  }

  private invalidarCache(): void {
    this.cacheVersion += 1;
    this.cacheTimestamp = 0;
    this.cacheHash = '';
    this.cacheEtag = '';
  }

  private async actualizarExpedientes(): Promise<ExpedienteGoogleSheet[]> {
    const version = this.cacheVersion;
    try {
      const cabecerasPeticion: Record<string, string> = { 'User-Agent': 'SIGMPP-Merida/1.0' };
      if (this.cacheEtag) cabecerasPeticion['If-None-Match'] = this.cacheEtag;
      const resp = await fetch(this.SHEET_CSV_URL, {
        headers: cabecerasPeticion,
        signal: AbortSignal.timeout(this.FETCH_TIMEOUT_MS),
      });
      if (resp.status === 304 && this.cacheExpedientes.length > 0) {
        return this.publicarCache(version, this.cacheExpedientes);
      }
      if (!resp.ok) {
        throw new Error(`Error HTTP al descargar Google Sheet: ${resp.status}`);
      }
      const csvText = await resp.text();
      const etag = resp.headers.get('etag') || '';
      const hash = createHash('sha256').update(csvText).digest('hex');
      if (hash === this.cacheHash && this.cacheExpedientes.length > 0) {
        return this.publicarCache(version, this.cacheExpedientes, {
          etag: etag || this.cacheEtag,
        });
      }
      const parsedRows = this.parseCSV(csvText);

      if (parsedRows.length === 0) {
        return this.publicarCache(version, this.cacheExpedientes);
      }

      const headers = parsedRows[0].map((h) => h.trim());
      if (parsedRows.length < 2) {
        return this.publicarCache(version, this.cacheExpedientes, { cabeceras: headers, hash, etag });
      }
      const buscarColumna = (nombre: string) =>
        headers.findIndex((header) => normalizarEncabezado(header) === normalizarEncabezado(nombre));
      const colIdx = {
        municipio: buscarColumna('MUNICIPIO'),
        consulta: buscarColumna('CONSULTA'),
        codigo: buscarColumna('CODIGO'),
        nombre: headers.findIndex((h) => normalizarEncabezado(h).includes('NOMBRE')),
        monto: headers.findIndex((h) => normalizarEncabezado(h).includes('MONTODELPROYECTO')),
        rif_obpp: headers.findIndex((h) => normalizarEncabezado(h) === 'RIFDELAOBPP'),
        comuna: buscarColumna('COMUNA'),
        organizacion: headers.findIndex((h) => normalizarEncabezado(h).includes('ORGANIZAC')),
        convenio: buscarColumna('CONVENIO'),
        rendicion: buscarColumna('RENDICION'),
        estatus: buscarColumna('ESTATUS'),
        incidencia: buscarColumna('INCIDENCIA'),
        observaciones: buscarColumna('OBSERVACIONES'),
        culminado: buscarColumna('CULMINADO'),
        digitalizado: buscarColumna('DIGITALIZADO'),
        analista_actualizacion: headers.findIndex(
          (h) => normalizarEncabezado(h) === 'ANALISTAQUEREALIZOACTUALIZACIONDEDATOS',
        ),
        fecha_ultima_actualizacion: headers.findIndex(
          (h) => normalizarEncabezado(h) === 'FECHADEULTIMAACTUALIZACION',
        ),
        datos_actualizados: headers.findIndex(
          (h) => normalizarEncabezado(h) === 'QUEDATOSSEACTUALIZARON',
        ),
      };

      // Cargar overrides locales de la base de datos
      const overrides: Record<string, any> = {};
      try {
        const rows = await this.dataSource.query(
          `SELECT codigo, municipio, consulta, nombre_proyecto, comuna, organizacion,
                  convenio, rendicion, estatus, incidencia, observaciones, culminado, digitalizado,
                  campos,
                  actualizado_por, actualizado_en
             FROM sigmpp.google_sheet_override`,
        );
        for (const row of rows) {
          overrides[row.codigo.toUpperCase().trim()] = row;
        }
      } catch (err) {
        this.logger.warn('No se pudieron leer overrides de BD', err);
      }

      const items: ExpedienteGoogleSheet[] = [];

      for (let i = 1; i < parsedRows.length; i++) {
        const r = parsedRows[i];
        const codigoOriginal = (r[colIdx.codigo] || '').trim();
        if (!codigoOriginal) continue;
        let codigo = codigoOriginal;

        let municipio = r[colIdx.municipio] || '';
        let consulta = r[colIdx.consulta] || '';
        let nombre_proyecto = r[colIdx.nombre] || '';
        let monto = r[colIdx.monto] || '';
        let rif_obpp = r[colIdx.rif_obpp] || '';
        let comuna = r[colIdx.comuna] || '';
        let organizacion = r[colIdx.organizacion] || '';
        let convenio = r[colIdx.convenio] || '';
        let rendicion = r[colIdx.rendicion] || '';
        let estatus = r[colIdx.estatus] || '';
        let incidencia = r[colIdx.incidencia] || '';
        let observaciones = r[colIdx.observaciones] || '';
        let culminado = r[colIdx.culminado] || '';
        let digitalizado = r[colIdx.digitalizado] || '';
        let editado_local = false;
        let actualizado_en: string | undefined = undefined;
        let actualizado_por: string | undefined = undefined;

        const ov = overrides[codigoOriginal.toUpperCase().trim()];
        if (ov) {
          editado_local = true;
          if (ov.municipio !== undefined && ov.municipio !== null) municipio = ov.municipio;
          if (ov.consulta !== undefined && ov.consulta !== null) consulta = ov.consulta;
          if (ov.nombre_proyecto !== undefined && ov.nombre_proyecto !== null) nombre_proyecto = ov.nombre_proyecto;
          if (ov.comuna !== undefined && ov.comuna !== null) comuna = ov.comuna;
          if (ov.organizacion !== undefined && ov.organizacion !== null) organizacion = ov.organizacion;
          if (ov.convenio !== undefined && ov.convenio !== null) convenio = ov.convenio;
          if (ov.rendicion !== undefined && ov.rendicion !== null) rendicion = ov.rendicion;
          if (ov.estatus !== undefined && ov.estatus !== null) estatus = ov.estatus;
          if (ov.incidencia !== undefined && ov.incidencia !== null) incidencia = ov.incidencia;
          if (ov.observaciones !== undefined && ov.observaciones !== null) observaciones = ov.observaciones;
          if (ov.culminado !== undefined && ov.culminado !== null) culminado = ov.culminado;
          if (ov.digitalizado !== undefined && ov.digitalizado !== null) digitalizado = ov.digitalizado;
          actualizado_en = ov.actualizado_en ? new Date(ov.actualizado_en).toISOString() : undefined;
          actualizado_por = ov.actualizado_por || undefined;
        }

        const valoresActualizados = new Map<number, string>();
        const asignacionesCampos: Array<[number, string]> = [
          [colIdx.municipio, municipio],
          [colIdx.consulta, consulta],
          [colIdx.codigo, codigoOriginal],
          [colIdx.nombre, nombre_proyecto],
          [colIdx.monto, monto],
          [colIdx.rif_obpp, rif_obpp],
          [colIdx.comuna, comuna],
          [colIdx.organizacion, organizacion],
          [colIdx.convenio, convenio],
          [colIdx.rendicion, rendicion],
          [colIdx.estatus, estatus],
          [colIdx.incidencia, incidencia],
          [colIdx.observaciones, observaciones],
          [colIdx.culminado, culminado],
          [colIdx.digitalizado, digitalizado],
          [colIdx.analista_actualizacion, ''],
          [colIdx.fecha_ultima_actualizacion, ''],
          [colIdx.datos_actualizados, ''],
        ];
        for (const [indice, valor] of asignacionesCampos) {
          if (indice >= 0) valoresActualizados.set(indice, valor);
        }

        if (ov?.campos) {
          const camposOverride = Array.isArray(ov.campos)
            ? ov.campos
            : typeof ov.campos === 'string'
              ? JSON.parse(ov.campos)
              : [];
          const porNombre = new Map<string, string>();
          for (const campo of camposOverride) {
            if (campo && typeof campo.campo === 'string' && typeof campo.valor === 'string') {
              porNombre.set(normalizarEncabezado(campo.campo), campo.valor);
            }
          }
          headers.forEach((cabecera, indice) => {
            const valor = porNombre.get(normalizarEncabezado(cabecera));
            if (valor !== undefined) valoresActualizados.set(indice, valor);
          });
        }

        const valorEnColumna = (indice: number, alternativo: string) =>
          indice >= 0 ? valoresActualizados.get(indice) ?? r[indice] ?? alternativo : alternativo;
        codigo = valorEnColumna(colIdx.codigo, codigoOriginal).trim();
        municipio = valorEnColumna(colIdx.municipio, municipio);
        consulta = valorEnColumna(colIdx.consulta, consulta);
        nombre_proyecto = valorEnColumna(colIdx.nombre, nombre_proyecto);
        monto = valorEnColumna(colIdx.monto, monto);
        rif_obpp = valorEnColumna(colIdx.rif_obpp, rif_obpp);
        comuna = valorEnColumna(colIdx.comuna, comuna);
        organizacion = valorEnColumna(colIdx.organizacion, organizacion);
        convenio = valorEnColumna(colIdx.convenio, convenio);
        rendicion = valorEnColumna(colIdx.rendicion, rendicion);
        estatus = valorEnColumna(colIdx.estatus, estatus);
        incidencia = valorEnColumna(colIdx.incidencia, incidencia);
        observaciones = valorEnColumna(colIdx.observaciones, observaciones);
        culminado = valorEnColumna(colIdx.culminado, culminado);
        digitalizado = valorEnColumna(colIdx.digitalizado, digitalizado);
        const analista_actualizacion = valorEnColumna(colIdx.analista_actualizacion, '');
        const fecha_ultima_actualizacion = valorEnColumna(colIdx.fecha_ultima_actualizacion, '');
        const datos_actualizados = valorEnColumna(colIdx.datos_actualizados, '');
        const camposItem = headers.map((campo, indice) => ({
          campo,
          valor: valorEnColumna(indice, ''),
        }));
        const clasificacion = clasificarIncidencia(incidencia, rendicion, convenio);
        const variables = variablesEnRango(camposItem).map((variable) => ({
          key: variable.key,
          etiqueta: variable.etiqueta,
          seccion: variable.seccion,
          clasificacion: variable.clasificacion,
          peso: variable.peso,
          baremoKey: variable.baremoKey ?? null,
          valor: variable.valor,
          marcado: variable.marcado,
        }));
        const baremo = calcularBaremoDesdeCampos(camposItem, { convenio, rendicion });

        items.push({
          codigo,
          codigo_original: codigoOriginal,
          municipio,
          consulta,
          nombre_proyecto,
          monto,
          rif_obpp,
          comuna,
          organizacion,
          convenio,
          rendicion,
          estatus,
          incidencia,
          observaciones,
          culminado,
          digitalizado,
          analista_actualizacion,
          fecha_ultima_actualizacion,
          datos_actualizados,
          campos: camposItem,
          baremo_valores: valoresBaremoDesdeCamposSheet(camposItem),
          variables,
          severidad: clasificacion.severidad,
          severidad_label: clasificacion.severidad_label,
          baremo,
          editado_local,
          actualizado_en,
          actualizado_por,
        });
      }

      return this.publicarCache(version, items, { cabeceras: headers, hash, etag });
    } catch (error) {
      this.logger.error('Error al sincronizar Google Sheet', error);
      return this.cacheExpedientes;
    }
  }

  async consultarExpedientes(filtros: {
    q?: string;
    municipio?: string;
    comuna?: string;
    circuito?: string;
    parroquiaId?: number;
    anio?: string;
    severidad?: string;
    rendicion?: string;
    convenio?: string;
    incidencia?: string;
    limit?: number;
    offset?: number;
  }, user?: AuthUser) {
    const alcance = await this.resolveAlcance(user);
    const todos = await this.obtenerExpedientes();
    let filtrados = todos.filter((item) => cumpleAlcance(item, alcance));

    if (filtros.municipio && filtros.municipio.trim()) {
      const munNorm = filtros.municipio.trim();
      filtrados = filtrados.filter((item) => normalizarEncabezado(item.municipio).includes(normalizarEncabezado(munNorm)));
    }

    if (filtros.comuna && filtros.comuna.trim()) {
      filtrados = filtrados.filter((item) => coincideTexto(item.comuna, filtros.comuna!.trim()));
    }

    if (filtros.circuito && filtros.circuito.trim()) {
      const circuito = filtros.circuito.trim();
      const conCircuito = filtrados.filter((item) => {
        const valores = item.campos
          .filter((campo) => {
            const encabezado = normalizarEncabezado(campo.campo);
            return encabezado.includes('CIRCUITOCOMUNAL') && !encabezado.includes('RENDICION');
          })
          .map((campo) => campo.valor);
        return valores.some((valor) => coincideTexto(valor, circuito));
      });
      if (conCircuito.length > 0) filtrados = conCircuito;
    }

    if (filtros.anio?.trim()) {
      filtrados = filtrados.filter((item) => item.consulta.includes(filtros.anio!.trim()));
    }

    if (filtros.parroquiaId) {
      const comunas = await this.dataSource.query(
        `SELECT c.nombre AS comuna, m.nombre AS municipio
           FROM sigmpp.comuna c
           JOIN sigmpp.parroquia pr ON pr.id = c.parroquia_id
           JOIN sigmpp.municipio m ON m.id = pr.municipio_id
          WHERE pr.id = $1`,
        [filtros.parroquiaId],
      );
      const territorios = new Set(
        comunas.map((item: { comuna: string; municipio: string }) =>
          `${normalizarEncabezado(item.municipio)}|${normalizarEncabezado(item.comuna)}`,
        ),
      );
      filtrados = filtrados.filter((item) =>
        territorios.has(
          `${normalizarEncabezado(item.municipio)}|${normalizarEncabezado(item.comuna)}`,
        ),
      );
    }

    if (filtros.severidad && filtros.severidad.trim()) {
      const sev = filtros.severidad.trim().toUpperCase();
      filtrados = filtrados.filter((item) => item.severidad === sev);
    }

    if (filtros.rendicion && filtros.rendicion.trim()) {
      const rend = filtros.rendicion.trim().toUpperCase();
      filtrados = filtrados.filter((item) => item.rendicion.toUpperCase() === rend);
    }

    if (filtros.convenio && filtros.convenio.trim()) {
      const conv = filtros.convenio.trim().toUpperCase();
      filtrados = filtrados.filter((item) => item.convenio.toUpperCase() === conv);
    }

    if (filtros.incidencia === 'SI' || filtros.incidencia === 'NO') {
      const tieneIncidencia = filtros.incidencia === 'SI';
      filtrados = filtrados.filter((item) => (item.severidad !== 'SOLVENTE') === tieneIncidencia);
    }

    if (filtros.q && filtros.q.trim()) {
      const term = filtros.q.trim().toUpperCase();
      filtrados = filtrados.filter(
        (item) =>
          item.codigo.toUpperCase().includes(term) ||
          item.nombre_proyecto.toUpperCase().includes(term) ||
          item.consulta.toUpperCase().includes(term) ||
          item.comuna.toUpperCase().includes(term) ||
          item.organizacion.toUpperCase().includes(term) ||
          item.incidencia.toUpperCase().includes(term) ||
          item.municipio.toUpperCase().includes(term) ||
          item.campos?.some((campo) => campo.valor.toUpperCase().includes(term)),
      );
    }

    const total = filtrados.length;
    const limit = Math.min(Math.max(Number(filtros.limit) || 50, 1), 5000);
    const offset = Math.max(Number(filtros.offset) || 0, 0);
    const paginados = filtrados.slice(offset, offset + limit);

    return {
      items: paginados,
      total,
      limit,
      offset,
    };
  }

  async resumenDashboard(
    municipio?: string,
    parroquiaId?: number,
    anio?: string,
    convenio?: 'SI' | 'NO',
    incidencia?: 'SI' | 'NO',
    user?: AuthUser,
  ) {
    const alcance = await this.resolveAlcance(user);
    const [expedientes, comunas, municipios] = await Promise.all([
      this.obtenerExpedientes(),
      this.dataSource.query(
        `SELECT c.nombre AS comuna, pr.id AS parroquia_id, pr.nombre AS parroquia,
                m.id AS municipio_id, m.nombre AS municipio
           FROM sigmpp.comuna c
           JOIN sigmpp.parroquia pr ON pr.id = c.parroquia_id
           JOIN sigmpp.municipio m ON m.id = pr.municipio_id`,
      ),
      this.dataSource.query('SELECT id, nombre FROM sigmpp.municipio'),
    ]);
    const normalizar = (texto: string) => texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/^(MP\.|EDO\.|MUNICIPIO)\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLocaleLowerCase('es');
    const comunasPorNombre = new Map<string, typeof comunas>();
    for (const comuna of comunas) {
      const clave = `${normalizar(comuna.municipio)}|${normalizar(comuna.comuna)}`;
      comunasPorNombre.set(clave, [...(comunasPorNombre.get(clave) ?? []), comuna]);
    }

    const municipioFiltro = municipio ? normalizar(municipio) : '';
    const anioFiltro = anio?.trim() ?? '';
    const filas = expedientes.filter((item) => {
      if (!cumpleAlcance(item, alcance)) return false;
      if (municipioFiltro && normalizar(item.municipio) !== municipioFiltro) return false;
      if (anioFiltro && !item.consulta.includes(anioFiltro)) return false;
      if (parroquiaId) {
        const asignaciones = comunasPorNombre.get(`${normalizar(item.municipio)}|${normalizar(item.comuna)}`) ?? [];
        if (!asignaciones.some((comuna) => Number(comuna.parroquia_id) === parroquiaId)) return false;
      }
      if (convenio && (item.convenio.trim().toUpperCase() === 'SI') !== (convenio === 'SI')) return false;
      if (incidencia && (item.severidad !== 'SOLVENTE') !== (incidencia === 'SI')) return false;
      return true;
    });

    const municipiosPorNombre = new Map(municipios.map((item: { id: number; nombre: string }) => [normalizar(item.nombre), item]));
    const conteoMunicipios = new Map<string, { id: number; nombre: string; total: number }>();
    const conteoParroquias = new Map<number, { id: number; nombre: string; municipio_id: number; municipio: string; total: number }>();
    let convenioSi = 0;
    let convenioNo = 0;
    let rendicionSi = 0;
    let rendicionNo = 0;
    let incidenciaSi = 0;
    let incidenciaNo = 0;
    let parroquiaNoAsociada = 0;
    let observacionesTotal = 0;
    const estatuses = new Map<string, number>();
    const estatusesFisicos = new Map<string, number>();
    const sectores = new Map<string, number>();
    const categorias = new Map<string, number>();
    const subcategorias = new Map<string, number>();
    const transformaciones = new Map<string, number>();
    const evaluacionesPoliticas = new Map<string, number>();
    let enviadosDt = 0;
    let culminados = 0;
    let digitalizados = 0;
    let vencidos = 0;
    let habitantes = 0;
    let votantes = 0;
    let votaron = 0;
    let desembolso = 0;
    let ponderacionTotal = 0;
    let ponderacionRegistros = 0;
    let recaudosPresentes = 0;
    let recaudosTotales = 0;
    let porcentajeBaremoTotal = 0;
    const baremo = {
      evaluados: 0,
      porcentaje_promedio: 0,
      completo: 0,
      aprobado: 0,
      en_proceso: 0,
      alerta: 0,
      items_totales: 0,
      items_cumplidos: 0,
      peso_total: 0,
      peso_cumplido: 0,
    };
    const conteoVariables = new Map<string, { key: string; etiqueta: string; seccion: string; clasificacion: string; peso: number; presentes: number }>();
    for (const def of VARIABLES_RANGO_BAREMO) {
      conteoVariables.set(def.key, {
        key: def.key,
        etiqueta: def.etiqueta,
        seccion: def.seccion,
        clasificacion: def.clasificacion,
        peso: def.peso,
        presentes: 0,
      });
    }

    const obtenerCampo = (item: ExpedienteGoogleSheet, nombre: string) =>
      item.campos.find((campo) => normalizarEncabezado(campo.campo) === normalizarEncabezado(nombre))?.valor.trim() ?? '';
    const marcadoSi = (value: string) => ['SI', 'SÍ', 'YES', 'TRUE', '1', 'X'].includes(value.trim().toUpperCase());
    const numeroHoja = (value: string) => {
      const limpio = value.replace(/[^\d,.-]/g, '').trim();
      if (!limpio) return 0;
      const normalizado = limpio.includes(',')
        ? limpio.replace(/\./g, '').replace(',', '.')
        : limpio;
      const valor = Number(normalizado);
      return Number.isFinite(valor) ? valor : 0;
    };
    const sumarGrupo = (conteo: Map<string, number>, valor: string) => {
      const etiqueta = valor.trim() || 'Sin dato';
      conteo.set(etiqueta, (conteo.get(etiqueta) ?? 0) + 1);
    };

    for (const item of filas) {
      const estatus = item.estatus.trim() || 'SIN ESTATUS';
      estatuses.set(estatus, (estatuses.get(estatus) ?? 0) + 1);
      if (item.baremo?.resumen) {
        const resumen = item.baremo.resumen;
        baremo.evaluados += 1;
        porcentajeBaremoTotal += resumen.porcentaje;
        baremo.items_totales += resumen.items_total;
        baremo.items_cumplidos += resumen.items_cumplidos;
        baremo.peso_total += resumen.peso_total;
        baremo.peso_cumplido += resumen.peso_cumplido;
        if (resumen.estatus === 'COMPLETO') baremo.completo += 1;
        else if (resumen.estatus === 'APROBADO') baremo.aprobado += 1;
        else if (resumen.estatus === 'EN_PROCESO') baremo.en_proceso += 1;
        else baremo.alerta += 1;
      }
      for (const variable of item.variables ?? []) {
        if (!variable.marcado) continue;
        const actual = conteoVariables.get(variable.key);
        if (actual) actual.presentes += 1;
      }
      if (item.observaciones.trim()) observacionesTotal += 1;
      sumarGrupo(estatusesFisicos, obtenerCampo(item, 'ESTATUS DEL PROYECTO FISICO'));
      sumarGrupo(sectores, obtenerCampo(item, 'SECTOR DE INVERSIÓN'));
      sumarGrupo(categorias, obtenerCampo(item, 'CATEGORÍA'));
      sumarGrupo(subcategorias, obtenerCampo(item, 'SUB-CATEGORÍA'));
      sumarGrupo(transformaciones, obtenerCampo(item, 'TRANSFORMACIÓN'));
      sumarGrupo(evaluacionesPoliticas, obtenerCampo(item, 'EVALUACION POLITICA'));
      const documentos = item.campos.filter((campo) =>
        /^(ACTA|CERTIFICADO|CODIGOSITUR|RIFOBPP|CEDULAS|CERTIFICACION|INFORME|COMISION|ADENDUM|CONVENIO|RENDICIONANTE|COPIASDEFACTURAS|LISTADEBENEFICIARIOS|AUTORIZACION|ESTADODECUENTAFINAL)/.test(
          normalizarEncabezado(campo.campo),
        ),
      );
      recaudosTotales += documentos.length;
      recaudosPresentes += documentos.filter((campo) => marcadoSi(campo.valor)).length;
      if (marcadoSi(obtenerCampo(item, 'ENVIADO A DT'))) enviadosDt += 1;
      if (marcadoSi(item.culminado)) culminados += 1;
      if (marcadoSi(item.digitalizado)) digitalizados += 1;
      vencidos += numeroHoja(obtenerCampo(item, 'VENCIDOS'));
      habitantes += numeroHoja(obtenerCampo(item, 'HABITANTES'));
      votantes += numeroHoja(obtenerCampo(item, 'VOTANTES'));
      votaron += numeroHoja(obtenerCampo(item, 'VOTARON'));
      desembolso += numeroHoja(obtenerCampo(item, 'DESEMBOLSO'));
      const ponderacion = obtenerCampo(item, 'PONDERACION');
      if (ponderacion) {
        ponderacionTotal += numeroHoja(ponderacion);
        ponderacionRegistros += 1;
      }

      const municipioKey = normalizar(item.municipio);
      const municipioDb = municipiosPorNombre.get(municipioKey) as { id: number; nombre: string } | undefined;
      const key = municipioDb ? String(municipioDb.id) : municipioKey;
      const actualMunicipio = conteoMunicipios.get(key) ?? {
        id: municipioDb?.id ?? conteoMunicipios.size + 1,
        nombre: municipioDb?.nombre ?? (item.municipio || 'Sin municipio'),
        total: 0,
      };
      actualMunicipio.total += 1;
      conteoMunicipios.set(key, actualMunicipio);

      const asignaciones = comunasPorNombre.get(`${municipioKey}|${normalizar(item.comuna)}`) ?? [];
      if (asignaciones.length > 0) {
        const territorio = asignaciones[0];
        const parroquia = conteoParroquias.get(Number(territorio.parroquia_id)) ?? {
          id: Number(territorio.parroquia_id),
          nombre: territorio.parroquia,
          municipio_id: Number(territorio.municipio_id),
          municipio: territorio.municipio,
          total: 0,
        };
        parroquia.total += 1;
        conteoParroquias.set(parroquia.id, parroquia);
      } else {
        parroquiaNoAsociada += 1;
      }

      if (item.convenio.trim().toUpperCase() === 'SI') convenioSi += 1;
      else convenioNo += 1;
      if (marcadoSi(item.rendicion)) rendicionSi += 1;
      else rendicionNo += 1;
      if (item.severidad === 'SOLVENTE') incidenciaNo += 1;
      else incidenciaSi += 1;
    }

    const parroquias = [...conteoParroquias.values()];
    if (!parroquiaId && parroquiaNoAsociada > 0) {
      parroquias.push({
        id: -1,
        nombre: 'Sin parroquia asociada',
        municipio_id: 0,
        municipio: 'Sin asociación territorial',
        total: parroquiaNoAsociada,
      });
    }
    const ordenar = <T extends { total: number; nombre: string }>(items: T[]) => items.sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
    baremo.porcentaje_promedio = baremo.evaluados
      ? Number((porcentajeBaremoTotal / baremo.evaluados).toFixed(2))
      : 0;
    const variables = [...conteoVariables.values()]
      .map((variable) => ({
        ...variable,
        total: filas.length,
        porcentaje: filas.length ? Number(((variable.presentes / filas.length) * 100).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.peso - a.peso || a.etiqueta.localeCompare(b.etiqueta, 'es'));
    return {
      baremo,
      variables,
      municipios: ordenar([...conteoMunicipios.values()]),
      parroquias: ordenar(parroquias),
      convenios: { si: convenioSi, no: convenioNo },
      rendiciones: { si: rendicionSi, no: rendicionNo },
      incidencias: { si: incidenciaSi, no: incidenciaNo },
      estatus: [...estatuses.entries()]
        .map(([nombre, total]) => ({ nombre, total }))
        .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es')),
      estatus_fisico: [...estatusesFisicos.entries()]
        .map(([nombre, total]) => ({ nombre, total }))
        .filter((item) => item.nombre !== 'Sin dato')
        .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es')),
      sectores: [...sectores.entries()]
        .map(([nombre, total]) => ({ nombre, total }))
        .filter((item) => item.nombre !== 'Sin dato')
        .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es')),
      categorias: [...categorias.entries()]
        .map(([nombre, total]) => ({ nombre, total }))
        .filter((item) => item.nombre !== 'Sin dato')
        .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es')),
      subcategorias: [...subcategorias.entries()]
        .map(([nombre, total]) => ({ nombre, total }))
        .filter((item) => item.nombre !== 'Sin dato')
        .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es')),
      transformaciones: [...transformaciones.entries()]
        .map(([nombre, total]) => ({ nombre, total }))
        .filter((item) => item.nombre !== 'Sin dato')
        .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es')),
      evaluaciones_politicas: [...evaluacionesPoliticas.entries()]
        .map(([nombre, total]) => ({ nombre, total }))
        .filter((item) => item.nombre !== 'Sin dato')
        .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es')),
      indicadores: {
        enviados_dt: enviadosDt,
        culminados,
        digitalizados,
        vencidos,
        habitantes,
        votantes,
        votaron,
        participacion: votantes > 0 ? Number(((votaron / votantes) * 100).toFixed(2)) : 0,
        desembolso: Number(desembolso.toFixed(2)),
        recaudos_presentes: recaudosPresentes,
        recaudos_totales: recaudosTotales,
        ponderacion_promedio: ponderacionRegistros
          ? Number((ponderacionTotal / ponderacionRegistros).toFixed(2))
          : 0,
      },
      observaciones: observacionesTotal,
      total: filas.length,
    };
  }

  async obtenerAlertas(municipio?: string, user?: AuthUser): Promise<AlertasGoogleSheetResumen> {
    const alcance = await this.resolveAlcance(user);
    const todos = await this.obtenerExpedientes();
    let items = todos.filter((item) => cumpleAlcance(item, alcance));

    if (municipio && municipio.trim()) {
      const mNorm = municipio.trim().toLowerCase();
      items = items.filter((i) => i.municipio.toLowerCase().includes(mNorm));
    }

    const totales = {
      total: items.length,
      criticas: 0,
      subsanables: 0,
      rendicion_pendiente: 0,
      convenio_pendiente: 0,
      en_tramite: 0,
      solventes: 0,
    };

    const por_municipio: Record<string, { total: number; criticas: number; subsanables: number }> = {};

    for (const item of items) {
      const mun = item.municipio || 'Sin Municipio';
      if (!por_municipio[mun]) {
        por_municipio[mun] = { total: 0, criticas: 0, subsanables: 0 };
      }
      por_municipio[mun].total++;

      switch (item.severidad) {
        case 'CRITICA':
          totales.criticas++;
          por_municipio[mun].criticas++;
          break;
        case 'SUBSANABLE':
          totales.subsanables++;
          por_municipio[mun].subsanables++;
          break;
        case 'RENDICION_PENDIENTE':
          totales.rendicion_pendiente++;
          break;
        case 'CONVENIO_PENDIENTE':
          totales.convenio_pendiente++;
          break;
        case 'TRAMITE':
          totales.en_tramite++;
          break;
        case 'SOLVENTE':
          totales.solventes++;
          break;
      }
    }

    // Filtrar para retornar en `items` las que representan alertas activas (no solventes)
    const alertasActivas = items.filter((i) => i.severidad !== 'SOLVENTE');

    return {
      totales,
      por_municipio,
      items: alertasActivas,
    };
  }

  async obtenerConsultasPopulares(municipio?: string, anio?: string, user?: AuthUser) {
    const alcance = await this.resolveAlcance(user);
    let items = (await this.obtenerExpedientes()).filter((item) => cumpleAlcance(item, alcance));
    if (municipio?.trim()) {
      const municipioNormalizado = municipio.trim().toLocaleLowerCase('es');
      items = items.filter((item) => item.municipio.toLocaleLowerCase('es').includes(municipioNormalizado));
    }
    if (anio?.trim()) {
      const anioSeleccionado = anio.trim();
      items = items.filter((item) => new RegExp(`\\b${anioSeleccionado}[-\\s]`).test(item.consulta));
    }

    const agrupadas = new Map<string, { consulta: string; periodo: string; total: number }>();
    for (const item of items) {
      const consulta = item.consulta.trim() || 'Periodo no especificado';
      const periodo = consulta.match(/20\d{2}(?:-\d{2}|-[^\s]+)?/)?.[0] ?? 'Periodo no especificado';
      const existente = agrupadas.get(consulta);
      if (existente) existente.total += 1;
      else agrupadas.set(consulta, { consulta, periodo, total: 1 });
    }

    const resultado = [...agrupadas.values()].sort((a, b) => {
      const porPeriodo = a.periodo.localeCompare(b.periodo, 'es', { numeric: true });
      return porPeriodo || a.consulta.localeCompare(b.consulta, 'es', { numeric: true });
    });
    return { items: resultado, total: items.length };
  }

  async actualizarExpediente(
    payload: {
      codigo: string;
      municipio?: string;
      consulta?: string;
      nombre_proyecto?: string;
      monto?: string;
      rif_obpp?: string;
      comuna?: string;
      organizacion?: string;
      convenio?: string;
      rendicion?: string;
      estatus?: string;
      incidencia?: string;
      observaciones?: string;
      culminado?: string;
      digitalizado?: string;
      analista_actualizacion?: string;
      fecha_ultima_actualizacion?: string;
      datos_actualizados?: string;
      campos?: Array<{ campo: string; valor: string }>;
    },
    user: AuthUser,
  ): Promise<ExpedienteGoogleSheet> {
    if (user.rol !== 'ADMIN_CFG' && user.rol !== 'SUPER_ADMIN') {
      throw new ForbiddenException('No tiene permisos para editar expedientes');
    }

    const codigo = (payload.codigo || '').trim();
    if (!codigo) {
      throw new Error('El código del proyecto es obligatorio para actualizar');
    }

    const camposActualizados = payload.campos ? [...payload.campos] : [];
    const setCampoActualizado = (nombre: string, valor?: string) => {
      if (valor !== undefined && valor !== null) {
        const norm = normalizarEncabezado(nombre);
        const idx = camposActualizados.findIndex((c) => normalizarEncabezado(c.campo) === norm);
        if (idx >= 0) {
          camposActualizados[idx] = { campo: camposActualizados[idx].campo, valor };
        } else {
          camposActualizados.push({ campo: nombre, valor });
        }
      }
    };
    if (payload.analista_actualizacion !== undefined) {
      setCampoActualizado('ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS', payload.analista_actualizacion);
    }
    if (payload.fecha_ultima_actualizacion !== undefined) {
      setCampoActualizado('FECHA DE ULTIMA ACTUALIZACIÓN', payload.fecha_ultima_actualizacion);
    }
    if (payload.datos_actualizados !== undefined) {
      setCampoActualizado('QUE DATOS SE ACTUALIZARON', payload.datos_actualizados);
    }
    if (camposActualizados.length > 0) {
      payload.campos = camposActualizados;
    }

    if (payload.campos) {
      const cabeceras = await this.obtenerEncabezados();
      this.validarCamposParaSheet(payload.campos, cabeceras);
    }

    // Guardar en la base de datos PostgreSQL
    await this.dataSource.query(
      `INSERT INTO sigmpp.google_sheet_override (
         codigo, municipio, consulta, nombre_proyecto, comuna, organizacion,
         convenio, rendicion, estatus, incidencia, observaciones, culminado, digitalizado,
         campos, actualizado_por, actualizado_en
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, now())
       ON CONFLICT (codigo) DO UPDATE SET
         municipio = COALESCE(EXCLUDED.municipio, sigmpp.google_sheet_override.municipio),
         consulta = COALESCE(EXCLUDED.consulta, sigmpp.google_sheet_override.consulta),
         nombre_proyecto = COALESCE(EXCLUDED.nombre_proyecto, sigmpp.google_sheet_override.nombre_proyecto),
         comuna = COALESCE(EXCLUDED.comuna, sigmpp.google_sheet_override.comuna),
         organizacion = COALESCE(EXCLUDED.organizacion, sigmpp.google_sheet_override.organizacion),
         convenio = COALESCE(EXCLUDED.convenio, sigmpp.google_sheet_override.convenio),
         rendicion = COALESCE(EXCLUDED.rendicion, sigmpp.google_sheet_override.rendicion),
         estatus = COALESCE(EXCLUDED.estatus, sigmpp.google_sheet_override.estatus),
         incidencia = COALESCE(EXCLUDED.incidencia, sigmpp.google_sheet_override.incidencia),
         observaciones = COALESCE(EXCLUDED.observaciones, sigmpp.google_sheet_override.observaciones),
         culminado = COALESCE(EXCLUDED.culminado, sigmpp.google_sheet_override.culminado),
         digitalizado = COALESCE(EXCLUDED.digitalizado, sigmpp.google_sheet_override.digitalizado),
         campos = COALESCE(EXCLUDED.campos, sigmpp.google_sheet_override.campos),
         actualizado_por = EXCLUDED.actualizado_por,
         actualizado_en = now()`,
      [
        codigo,
        payload.municipio ?? null,
        payload.consulta ?? null,
        payload.nombre_proyecto ?? null,
        payload.comuna ?? null,
        payload.organizacion ?? null,
        payload.convenio ?? null,
        payload.rendicion ?? null,
        payload.estatus ?? null,
        payload.incidencia ?? null,
        payload.observaciones ?? null,
        payload.culminado ?? null,
        payload.digitalizado ?? null,
        payload.campos ? JSON.stringify(payload.campos) : null,
        user.email || 'usuario_sistema',
      ],
    );

    // Si hay un proyecto en sigmpp.proyecto con ese código, actualizar también incidencia/rendicion en DB
    try {
      await this.dataSource.query(
        `UPDATE sigmpp.proyecto_financiero fin
            SET incidencia = CASE
                               WHEN $2 ILIKE '%DOCUMENTACION COMPLETA%' THEN 'CERRADA'::sigmpp.estatus_incidencia
                               WHEN $2 IS NOT NULL AND $2 != '' THEN 'EN_PROCESO'::sigmpp.estatus_incidencia
                               ELSE fin.incidencia
                             END,
                incidencia_detalle = COALESCE($2, fin.incidencia_detalle),
                rendicion = CASE
                              WHEN $3 = 'SI' THEN 'ENTREGADA'::sigmpp.estatus_rendicion
                              WHEN $3 = 'NO' THEN 'PENDIENTE'::sigmpp.estatus_rendicion
                              ELSE fin.rendicion
                            END,
                actualizado_en = now()
           FROM sigmpp.proyecto p
          WHERE fin.proyecto_id = p.id
            AND p.codigo = $1`,
        [codigo, payload.incidencia || null, payload.rendicion || null],
      );
    } catch (err) {
      this.logger.warn('No se pudo sincronizar proyecto interno con código ' + codigo, err);
    }

    // Disparar sincronización hacia Google Apps Script si está configurado
    const webhookUrl = await this.getWebhookUrl();
    let sincronizadoGoogle = false;
    let errorSincronizacion: string | undefined;
    if (webhookUrl && webhookUrl.startsWith('http')) {
      const campos = payload.campos ?? [];
      const valoresWebhook = Object.fromEntries(campos.map(({ campo, valor }) => [campo, valor]));
      const envio = await this.enviarPayloadWebhook(
        {
          ...valoresWebhook,
          ...Object.fromEntries(
            VARIABLES_SINCRONIZADAS_SHEET.map(({ clave, encabezados }) => [
              clave,
              valorVariableSincronizadaSheet(campos, encabezados),
            ]),
          ),
          accion: 'actualizar',
          CODIGO: campos.find((campo) => normalizarEncabezado(campo.campo) === 'CODIGO')?.valor ?? codigo,
          CODIGO_ORIGINAL: codigo,
          CAMPOS: campos,
          MUNICIPIO: payload.municipio,
          CONSULTA: payload.consulta,
          'NOMBRE DEL PROYECTO': payload.nombre_proyecto,
          MONTO:
            payload.monto ??
            valorVariableSincronizadaSheet(campos, ['MONTO DEL PROYECTO (Bs)', 'MONTO DEL PROYECTO', 'MONTO']),
          'RIF DE LA OBPP':
            payload.rif_obpp ?? valorVariableSincronizadaSheet(campos, ['RIF DE LA OBPP']),
          COMUNA: payload.comuna,
          ORGANIZACIÓN: payload.organizacion,
          CONVENIO: payload.convenio,
          RENDICION: payload.rendicion,
          ESTATUS: payload.estatus,
          INCIDENCIA: payload.incidencia,
          OBSERVACIONES: payload.observaciones,
          CULMINADO: payload.culminado,
          DIGITALIZADO: payload.digitalizado,
          ACTUALIZADO_POR: user.email || 'SIGMPP',
          FECHA: new Date().toISOString(),
        },
        `actualizar-${normalizarEncabezado(codigo)}-${Date.now()}`,
      );
      sincronizadoGoogle = envio.estado === 'ENVIADO';
      if (!sincronizadoGoogle) {
        errorSincronizacion = 'No se pudo sincronizar con Google Sheets';
        this.logger.warn('Error al disparar webhook a Google Sheet: ' + envio.estado);
      }
    }

    // Invalidar cache y retornar el objeto actualizado
    const actualizados = await this.obtenerExpedientes(true);
    const encontrado = actualizados.find(
      (item) =>
        item.codigo_original.toUpperCase() === codigo.toUpperCase() ||
        item.codigo.toUpperCase() === codigo.toUpperCase(),
    );

    if (!encontrado) {
      const clasificacion = clasificarIncidencia(
        payload.incidencia || '',
        payload.rendicion || '',
        payload.convenio || '',
      );
      const campoActualizado = (nombre: string, alternativo?: string) =>
        payload.campos?.find((campo) => normalizarEncabezado(campo.campo) === normalizarEncabezado(nombre))?.valor ??
        alternativo ??
        '';
      return {
        codigo: campoActualizado('CODIGO', codigo),
        codigo_original: codigo,
        municipio: campoActualizado('MUNICIPIO', payload.municipio),
        consulta: campoActualizado('CONSULTA', payload.consulta),
        nombre_proyecto: campoActualizado('NOMBRE DEL PROYECTO', payload.nombre_proyecto),
        monto: campoActualizado('MONTO DEL PROYECTO (Bs)', payload.monto),
        rif_obpp: campoActualizado('RIF DE LA OBPP', payload.rif_obpp),
        comuna: campoActualizado('COMUNA', payload.comuna),
        organizacion: campoActualizado('ORGANIZACIÓN', payload.organizacion),
        convenio: campoActualizado('CONVENIO', payload.convenio),
        rendicion: campoActualizado('RENDICION', payload.rendicion),
        estatus: campoActualizado('ESTATUS', payload.estatus),
        incidencia: campoActualizado('INCIDENCIA', payload.incidencia),
        observaciones: campoActualizado('OBSERVACIONES', payload.observaciones),
        culminado: campoActualizado('CULMINADO', payload.culminado),
        digitalizado: campoActualizado('DIGITALIZADO', payload.digitalizado),
        analista_actualizacion: campoActualizado('ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS', payload.analista_actualizacion),
        fecha_ultima_actualizacion: campoActualizado('FECHA DE ULTIMA ACTUALIZACIÓN', payload.fecha_ultima_actualizacion),
        datos_actualizados: campoActualizado('QUE DATOS SE ACTUALIZARON', payload.datos_actualizados),
        campos: payload.campos ?? [],
        baremo_valores: valoresBaremoDesdeCamposSheet(payload.campos ?? []),
        variables: variablesEnRango(payload.campos ?? []).map((variable) => ({
          key: variable.key,
          etiqueta: variable.etiqueta,
          seccion: variable.seccion,
          clasificacion: variable.clasificacion,
          peso: variable.peso,
          baremoKey: variable.baremoKey ?? null,
          valor: variable.valor,
          marcado: variable.marcado,
        })),
        severidad: clasificacion.severidad,
        severidad_label: clasificacion.severidad_label,
        editado_local: true,
        actualizado_en: new Date().toISOString(),
        actualizado_por: user.email || 'usuario',
        sincronizado_google: sincronizadoGoogle,
        ...(errorSincronizacion ? { error_sincronizacion: errorSincronizacion } : {}),
      };
    }

    return {
      ...encontrado,
      sincronizado_google: sincronizadoGoogle,
      ...(errorSincronizacion ? { error_sincronizacion: errorSincronizacion } : {}),
    };
  }

  private normalizarCodigo(valor: string): string {
    return String(valor ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, ' ');
  }

  private async parsearArchivo(buffer: Buffer, nombre: string): Promise<string[][]> {
    const extension = path.extname(nombre).toLowerCase();
    if (extension === '.xls') {
      if (!esXlsLegacy(buffer)) throw new BadRequestException('El archivo XLS no es válido');
      try {
        return parsearXlsLegacy(buffer);
      } catch {
        throw new BadRequestException('No fue posible leer el archivo XLS');
      }
    }
    if (extension === '.xlsx') {
      const libro = new ExcelJS.Workbook();
      try {
        await libro.xlsx.load(buffer as never);
      } catch {
        throw new BadRequestException('El archivo XLSX no es válido');
      }
      const hoja = libro.worksheets[0];
      if (!hoja) throw new BadRequestException('El archivo XLSX no contiene hojas');
      const filas: string[][] = [];
      hoja.eachRow({ includeEmpty: false }, (fila, numero) => {
        const valores = (fila.values ?? []) as unknown[];
        filas[numero - 1] = valores.slice(1).map((valor) => (valor == null ? '' : String(valor)));
      });
      return filas.map((fila) => fila ?? []);
    }
    if (extension === '.csv') {
      return this.parseCSV(buffer.toString('utf8'));
    }
    throw new BadRequestException('Formato no soportado. Use .xls, .xlsx o .csv');
  }

  private indiceCampos(encabezados: string[]): Record<keyof RegistroImportado, number> {
    const normalizados = encabezados.map((encabezado) => normalizarEncabezado(encabezado));
    const buscar = (alias: string[]) => normalizados.findIndex((valor) => alias.includes(valor));
    const indices: Record<keyof RegistroImportado, number> = {
      municipio: buscar(ALIAS_CAMPOS.municipio),
      consulta: buscar(ALIAS_CAMPOS.consulta),
      codigo: buscar(ALIAS_CAMPOS.codigo),
      nombre: buscar(ALIAS_CAMPOS.nombre),
      comuna: buscar(ALIAS_CAMPOS.comuna),
    };
    const faltantes = (Object.keys(indices) as Array<keyof RegistroImportado>)
      .filter((clave) => indices[clave] < 0)
      .map((clave) => ETIQUETAS_CAMPOS[clave]);
    if (faltantes.length > 0) {
      throw new BadRequestException(`Faltan columnas requeridas: ${faltantes.join(', ')}`);
    }
    return indices;
  }

  private contar(valores: string[]): Map<string, number> {
    const conteo = new Map<string, number>();
    for (const valor of valores) {
      const limpio = valor.trim();
      if (!limpio) continue;
      conteo.set(limpio, (conteo.get(limpio) ?? 0) + 1);
    }
    return conteo;
  }

  private mapearConteos(conteo: Map<string, number>): Array<{ valor: string; cantidad: number }> {
    return [...conteo.entries()]
      .map(([valor, cantidad]) => ({ valor, cantidad }))
      .sort((a, b) => b.cantidad - a.cantidad || a.valor.localeCompare(b.valor, 'es'));
  }

  private async contextoExpedientes(forzar: boolean) {
    const items = await this.obtenerExpedientes(forzar);
    const codigos = new Set<string>();
    const municipios: string[] = [];
    const consultas: string[] = [];
    for (const item of items) {
      const codigo = this.normalizarCodigo(item.codigo_original || item.codigo);
      if (codigo) codigos.add(codigo);
      if (item.municipio) municipios.push(item.municipio);
      if (item.consulta) consultas.push(item.consulta);
    }
    return {
      items,
      codigos,
      conteosM: this.contar(municipios),
      conteosC: this.contar(consultas),
    };
  }

  async actualizarDatosGoogleSheet(user: AuthUser): Promise<{
    status: 'ok';
    total: number;
    municipios: number;
    consultas: number;
    mensaje: string;
  }> {
    while (this.cachePromise) {
      await this.cachePromise.catch(() => undefined);
    }
    this.invalidarCache();
    const items = await this.obtenerExpedientes(true);
    const alcance = await this.resolveAlcance(user);
    const visibles = items.filter((item) => cumpleAlcance(item, alcance));
    const municipios = new Set<string>();
    const consultas = new Set<string>();
    for (const item of visibles) {
      const municipio = item.municipio?.trim();
      const consulta = item.consulta?.trim();
      if (municipio) municipios.add(municipio);
      if (consulta) consultas.add(consulta);
    }
    return {
      status: 'ok',
      total: visibles.length,
      municipios: municipios.size,
      consultas: consultas.size,
      mensaje: 'Datos actualizados desde Google Sheet',
    };
  }

  private async crearLote(datos: {
    usuarioId: string;
    origen: 'ARCHIVO' | 'GOOGLE_SHEET';
    nombreArchivo: string | null;
    hashArchivo: string | null;
    filasRecibidas: number;
    filasVerificadas: number;
    filasDuplicadas: number;
    filasRechazadas: number;
    municipios: number;
    consultas: number;
    requestId?: string;
  }): Promise<string> {
    const [fila] = await this.dataSource.query(
      `INSERT INTO sigmpp.importacion_lote (
         usuario_id, origen, nombre_archivo, hash_archivo, filas_recibidas, filas_verificadas,
         filas_duplicadas, filas_rechazadas, municipios, consultas, estado, webhook_estado, request_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'PROCESANDO', 'PENDIENTE', $11)
       RETURNING id`,
      [
        datos.usuarioId,
        datos.origen,
        datos.nombreArchivo,
        datos.hashArchivo,
        datos.filasRecibidas,
        datos.filasVerificadas,
        datos.filasDuplicadas,
        datos.filasRechazadas,
        datos.municipios,
        datos.consultas,
        datos.requestId ?? null,
      ],
    );
    return fila.id as string;
  }

  private async finalizarLote(
    id: string,
    estado: 'COMPLETADO' | 'FALLIDO',
    webhookEstado: string,
    detalle?: string,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE sigmpp.importacion_lote
          SET estado = $2, webhook_estado = $3, detalle_error = $4, finalizado_en = now()
        WHERE id = $1`,
      [id, estado, webhookEstado, detalle ?? null],
    );
  }

  private async guardarDuplicados(
    loteId: string,
    duplicados: Array<{
      codigo: string;
      consulta: string;
      municipio: string;
      comuna: string;
      motivo: string;
    }>,
  ): Promise<void> {
    for (const duplicado of duplicados) {
      await this.dataSource.query(
        `INSERT INTO sigmpp.importacion_duplicado
           (lote_id, codigo, consulta, municipio, comuna, motivo)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          loteId,
          duplicado.codigo,
          duplicado.consulta,
          duplicado.municipio,
          duplicado.comuna,
          duplicado.motivo,
        ],
      );
    }
  }

  private async guardarConteos(
    loteId: string,
    municipios: Map<string, number>,
    consultas: Map<string, number>,
  ): Promise<void> {
    for (const [valor, cantidad] of municipios.entries()) {
      await this.dataSource.query(
        `INSERT INTO sigmpp.importacion_conteo (lote_id, tipo, valor, cantidad)
         VALUES ($1, 'MUNICIPIO', $2, $3)
         ON CONFLICT (lote_id, tipo, valor) DO UPDATE SET cantidad = EXCLUDED.cantidad`,
        [loteId, valor, cantidad],
      );
    }
    for (const [valor, cantidad] of consultas.entries()) {
      await this.dataSource.query(
        `INSERT INTO sigmpp.importacion_conteo (lote_id, tipo, valor, cantidad)
         VALUES ($1, 'CONSULTA', $2, $3)
         ON CONFLICT (lote_id, tipo, valor) DO UPDATE SET cantidad = EXCLUDED.cantidad`,
        [loteId, valor, cantidad],
      );
    }
  }

  private async guardarRegistro(registro: RegistroImportado, usuarioId: string): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO sigmpp.google_sheet_override
         (codigo, municipio, consulta, nombre_proyecto, comuna, campos, actualizado_por, actualizado_en)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, now())
       ON CONFLICT (codigo) DO UPDATE SET
         municipio = EXCLUDED.municipio,
         consulta = EXCLUDED.consulta,
         nombre_proyecto = EXCLUDED.nombre_proyecto,
         comuna = EXCLUDED.comuna,
         campos = EXCLUDED.campos,
         actualizado_por = EXCLUDED.actualizado_por,
         actualizado_en = now()`,
      [
        registro.codigo,
        registro.municipio,
        registro.consulta,
        registro.nombre,
        registro.comuna,
        JSON.stringify(registro),
        usuarioId,
      ],
    );
  }

  private valorParaEncabezado(campo: string, registro: RegistroImportado): string {
    const normalizado = normalizarEncabezado(campo);
    for (const [clave, alias] of Object.entries(ALIAS_CAMPOS)) {
      if (alias.includes(normalizado)) {
        return registro[clave as keyof RegistroImportado];
      }
    }
    return '';
  }

  private async generarXlsxLimpio(registros: RegistroImportado[]): Promise<string> {
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Proyectos depurados');
    hoja.columns = [
      { header: ETIQUETAS_CAMPOS.municipio, key: 'municipio', width: 30 },
      { header: ETIQUETAS_CAMPOS.consulta, key: 'consulta', width: 48 },
      { header: ETIQUETAS_CAMPOS.codigo, key: 'codigo', width: 24 },
      { header: ETIQUETAS_CAMPOS.nombre, key: 'nombre', width: 60 },
      { header: ETIQUETAS_CAMPOS.comuna, key: 'comuna', width: 36 },
    ];
    for (const registro of registros) hoja.addRow(registro);
    const contenido = await libro.xlsx.writeBuffer();
    return Buffer.from(contenido).toString('base64');
  }

  private async enviarPayloadWebhook(
    payload: object,
    idempotencia: string,
  ): Promise<{ estado: string }> {
    const url = await this.getWebhookUrl();
    if (!url) return { estado: 'SIN_CONFIGURAR' };
    try {
      this.validarUrlWebhook(url);
      const secreto = this.config.get<string>('GOOGLE_SHEET_WEBHOOK_SECRET') ?? '';
      if (!secreto) throw new Error('Secreto de webhook no configurado');
      const marca = Date.now().toString();
      const nonce = randomUUID();
      const cuerpo = JSON.stringify(payload);
      const firma = createHmac('sha256', secreto)
        .update(`${marca}.${nonce}.${cuerpo}`)
        .digest('hex');
      const respuesta = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Timestamp': marca,
          'X-Nonce': nonce,
          'X-Firma': firma,
          'X-Idempotencia': idempotencia,
        },
        body: cuerpo,
        signal: AbortSignal.timeout(15000),
      });
      if (!respuesta.ok) throw new Error('Respuesta HTTP inválida del webhook');
      return { estado: 'ENVIADO' };
    } catch {
      return { estado: 'ERROR' };
    }
  }

  private async enviarRegistros(
    loteId: string,
    registros: RegistroImportado[],
  ): Promise<{ estado: string }> {
    if (registros.length === 0) return { estado: 'SIN_REGISTROS' };
    const encabezados = await this.obtenerEncabezados();
    return this.enviarPayloadWebhook(
      {
        accion: 'insertar_registros',
        lote_id: loteId,
        total: registros.length,
        fecha: new Date().toISOString(),
        registros: registros.map((registro) => ({
          ...registro,
          CAMPOS: encabezados.map((campo) => ({
            campo,
            valor: this.valorParaEncabezado(campo, registro),
          })),
        })),
      },
      loteId,
    );
  }

  async importarArchivo(
    buffer: Buffer,
    nombre: string,
    user: AuthUser,
    requestId?: string,
  ): Promise<{
    lote_id: string;
    filas_recibidas: number;
    filas_verificadas: number;
    filas_duplicadas: number;
    filas_rechazadas: number;
    sincronizado_google: boolean;
    webhook_estado: string;
    archivo_depurado: string;
  }> {
    const filas = await this.parsearArchivo(buffer, nombre);
    const encabezados = (filas[0] ?? []).map((valor) => String(valor).trim());
    const indices = this.indiceCampos(encabezados);
    const datos: RegistroImportado[] = filas
      .slice(1)
      .map((fila) => ({
        municipio: String(fila[indices.municipio] ?? '').trim(),
        consulta: String(fila[indices.consulta] ?? '').trim(),
        codigo: this.normalizarCodigo(String(fila[indices.codigo] ?? '')),
        nombre: String(fila[indices.nombre] ?? '').trim(),
        comuna: String(fila[indices.comuna] ?? '').trim(),
      }))
      .filter((registro) => Object.values(registro).some((valor) => valor !== ''));
    if (datos.length === 0) {
      throw new BadRequestException('El archivo no contiene filas de datos');
    }
    const hash = createHash('sha256').update(buffer).digest('hex');
    const loteId = await this.crearLote({
      usuarioId: user.sub,
      origen: 'ARCHIVO',
      nombreArchivo: path.basename(nombre).slice(0, 255),
      hashArchivo: hash,
      filasRecibidas: datos.length,
      filasVerificadas: 0,
      filasDuplicadas: 0,
      filasRechazadas: 0,
      municipios: 0,
      consultas: 0,
      requestId,
    });
    try {
      const contexto = await this.contextoExpedientes(true);
      const vistosArchivo = new Set<string>();
      const registros: RegistroImportado[] = [];
      const duplicados: Array<{
        codigo: string;
        consulta: string;
        municipio: string;
        comuna: string;
        motivo: string;
      }> = [];
      let rechazadas = 0;
      for (const registro of datos) {
        if (!registro.codigo) {
          rechazadas += 1;
          continue;
        }
        const motivo = contexto.codigos.has(registro.codigo)
          ? 'YA_EXISTE_EN_SHEET'
          : vistosArchivo.has(registro.codigo)
            ? 'REPETIDO_EN_ARCHIVO'
            : null;
        if (motivo) {
          duplicados.push({ ...registro, motivo });
          continue;
        }
        vistosArchivo.add(registro.codigo);
        registros.push(registro);
      }
      const conteosM = this.contar(registros.map((registro) => registro.municipio));
      const conteosC = this.contar(registros.map((registro) => registro.consulta));
      await this.guardarDuplicados(loteId, duplicados);
      await this.guardarConteos(loteId, conteosM, conteosC);
      for (const registro of registros) {
        await this.guardarRegistro(registro, user.email || user.sub);
      }
      this.invalidarCache();
      const envio = await this.enviarRegistros(loteId, registros);
      await this.finalizarLote(loteId, 'COMPLETADO', envio.estado);
      const archivo = await this.generarXlsxLimpio(registros);
      return {
        lote_id: loteId,
        filas_recibidas: datos.length,
        filas_verificadas: registros.length,
        filas_duplicadas: duplicados.length,
        filas_rechazadas: rechazadas,
        sincronizado_google: envio.estado === 'ENVIADO',
        webhook_estado: envio.estado,
        archivo_depurado: archivo,
      };
    } catch (error) {
      await this.finalizarLote(loteId, 'FALLIDO', 'ERROR', 'Error durante la importación').catch(() => undefined);
      throw error instanceof BadRequestException
        ? error
        : new BadRequestException('No fue posible completar la importación');
    }
  }

  private async enviarOverridesSheet(requestId?: string): Promise<{ total: number; estado: string }> {
    const filas = await this.dataSource.query(
      `SELECT codigo, campos
         FROM sigmpp.google_sheet_override
        ORDER BY actualizado_en DESC
        LIMIT $1`,
      [LIMITE_OVERRIDES_SYNC],
    );
    const registros = filas.map((fila: { codigo: string; campos: unknown }) => {
      let campos: unknown = fila.campos;
      if (typeof campos === 'string') {
        try {
          campos = JSON.parse(campos);
        } catch {
          campos = [];
        }
      }
      return { CODIGO: fila.codigo, CAMPOS: Array.isArray(campos) ? campos : [] };
    });
    if (registros.length === 0) return { total: 0, estado: 'SIN_REGISTROS' };
    const envio = await this.enviarPayloadWebhook(
      {
        accion: 'sincronizar_overrides',
        total: registros.length,
        fecha: new Date().toISOString(),
        registros,
      },
      `overrides-${requestId || randomUUID()}`,
    );
    return { total: registros.length, estado: envio.estado };
  }

  async registrarSincronizacionSheet(user: AuthUser, requestId?: string) {
    const contexto = await this.contextoExpedientes(true);
    const loteId = await this.crearLote({
      usuarioId: user.sub,
      origen: 'GOOGLE_SHEET',
      nombreArchivo: null,
      hashArchivo: null,
      filasRecibidas: contexto.items.length,
      filasVerificadas: contexto.items.length,
      filasDuplicadas: 0,
      filasRechazadas: 0,
      municipios: contexto.conteosM.size,
      consultas: contexto.conteosC.size,
      requestId,
    });
    await this.guardarConteos(loteId, contexto.conteosM, contexto.conteosC);
    const envio = await this.enviarOverridesSheet(requestId);
    await this.finalizarLote(loteId, 'COMPLETADO', envio.estado);
    return {
      lote_id: loteId,
      total: contexto.items.length,
      overrides_enviados: envio.total,
      webhook_estado: envio.estado,
    };
  }

  async resumenImportacion(): Promise<ResumenImportacion> {
    const contexto = await this.contextoExpedientes(false);
    const [agregados] = await this.dataSource.query(
      `SELECT COALESCE(SUM(filas_verificadas), 0)::int AS verificados,
              COALESCE(SUM(filas_duplicadas), 0)::int AS duplicados
         FROM sigmpp.importacion_lote
        WHERE estado = 'COMPLETADO'`,
    );
    const [ultimo] = await this.dataSource.query(
      `SELECT filas_verificadas, filas_duplicadas, creado_en
         FROM sigmpp.importacion_lote
        WHERE estado = 'COMPLETADO'
        ORDER BY creado_en DESC
        LIMIT 1`,
    );
    const [nuevosMunicipio, duplicadosMunicipio] = await Promise.all([
      this.dataSource.query(
        `SELECT c.valor, SUM(c.cantidad)::int AS cantidad
           FROM sigmpp.importacion_conteo c
           JOIN sigmpp.importacion_lote l ON l.id = c.lote_id
          WHERE c.tipo = 'MUNICIPIO'
            AND l.estado = 'COMPLETADO'
          GROUP BY c.valor
          ORDER BY cantidad DESC, c.valor ASC`,
      ),
      this.dataSource.query(
        `SELECT COALESCE(NULLIF(BTRIM(d.municipio), ''), 'Sin municipio') AS valor,
                COUNT(*)::int AS cantidad
           FROM sigmpp.importacion_duplicado d
           JOIN sigmpp.importacion_lote l ON l.id = d.lote_id
          WHERE l.estado = 'COMPLETADO'
          GROUP BY valor
          ORDER BY cantidad DESC, valor ASC`,
      ),
    ]);
    const mapearFilas = (filas: Array<Record<string, unknown>>) =>
      filas.map((fila) => ({
        valor: String(fila.valor),
        cantidad: Number(fila.cantidad),
      }));
    return {
      total_registros: contexto.items.length,
      municipios: contexto.conteosM.size,
      consultas: contexto.conteosC.size,
      ultima_sincronizacion: ultimo?.creado_en ? new Date(ultimo.creado_en).toISOString() : null,
      verificados_ultimo_lote: Number(ultimo?.filas_verificadas ?? 0),
      duplicados_ultimo_lote: Number(ultimo?.filas_duplicadas ?? 0),
      duplicados_acumulados: Number(agregados?.duplicados ?? 0),
      verificados_acumulados: Number(agregados?.verificados ?? 0),
      conteos_municipio: this.mapearConteos(contexto.conteosM),
      conteos_consulta: this.mapearConteos(contexto.conteosC),
      nuevos_por_municipio: mapearFilas(nuevosMunicipio),
      duplicados_por_municipio: mapearFilas(duplicadosMunicipio),
    };
  }

  async historialImportacion(limit: number, offset: number): Promise<HistorialImportacion> {
    const filas = await this.dataSource.query(
      `SELECT id, creado_en, origen, nombre_archivo, filas_recibidas, filas_verificadas,
              filas_duplicadas, filas_rechazadas, municipios, consultas, estado, webhook_estado, usuario_id
         FROM sigmpp.importacion_lote
        ORDER BY creado_en DESC
        LIMIT $1 OFFSET $2`,
      [limit, offset],
    );
    const [total] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total FROM sigmpp.importacion_lote`,
    );
    return {
      total: Number(total?.total ?? 0),
      items: filas.map((fila: Record<string, unknown>) => ({
        id: String(fila.id),
        fecha_hora: new Date(fila.creado_en as string).toISOString(),
        origen: String(fila.origen),
        nombre_archivo: fila.nombre_archivo ? String(fila.nombre_archivo) : null,
        filas_recibidas: Number(fila.filas_recibidas),
        filas_verificadas: Number(fila.filas_verificadas),
        filas_duplicadas: Number(fila.filas_duplicadas),
        filas_rechazadas: Number(fila.filas_rechazadas),
        municipios: Number(fila.municipios),
        consultas: Number(fila.consultas),
        estado: String(fila.estado),
        webhook_estado: String(fila.webhook_estado),
        usuario: String(fila.usuario_id).slice(0, 8),
      })),
    };
  }

  async generarExportacionGoogleSheet(): Promise<{
    libro: ExcelJS.Workbook;
    filas: number;
    total: number;
    truncado: boolean;
  }> {
    const todos = await this.obtenerExpedientes();
    const encabezados = this.cacheEncabezados.length > 0
      ? this.cacheEncabezados
      : await this.obtenerEncabezados();
    const exportados = todos.slice(0, LIMITE_EXPORTACION);
    const total = todos.length;
    const truncado = total > exportados.length;

    const libro = new ExcelJS.Workbook();
    libro.creator = 'SIGMPP-Mérida';
    const hoja = libro.addWorksheet('Google Sheet sincronizado');
    hoja.columns = encabezados.map((header, indice) => ({
      header,
      key: `campo_${indice}`,
      width: Math.min(Math.max(header.length + 3, 14), 36),
    }));
    hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hoja.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0B3B6F' },
    };
    hoja.getRow(1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    hoja.views = [{ state: 'frozen', ySplit: 1 }];

    for (const item of exportados) {
      const fila: Record<string, string> = {};
      item.campos.forEach((campo, indice) => {
        fila[`campo_${indice}`] = valorSeguroParaExcel(campo.valor);
      });
      hoja.addRow(fila);
    }

    const control = libro.addWorksheet('Control de exportación');
    control.columns = [
      { header: 'Indicador', key: 'indicador', width: 32 },
      { header: 'Valor', key: 'valor', width: 52 },
    ];
    control.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    control.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0B3B6F' },
    };
    control.addRow({ indicador: 'Origen', valor: 'Google Sheet sincronizado' });
    control.addRow({ indicador: 'Registros disponibles', valor: String(total) });
    control.addRow({ indicador: 'Registros exportados', valor: String(exportados.length) });
    control.addRow({ indicador: 'Tope por hoja', valor: String(LIMITE_EXPORTACION) });
    control.addRow({
      indicador: 'Aviso de límite',
      valor: truncado
        ? `Se exportaron solo ${LIMITE_EXPORTACION} de ${total} filas. El resto no fue incluido en este archivo.`
        : 'Se exportaron todos los registros disponibles.',
    });
    control.addRow({ indicador: 'Generado en', valor: new Date().toISOString() });

    return { libro, filas: exportados.length, total, truncado };
  }

  async registrarExportacionGoogleSheet(
    user: AuthUser,
    datos: { filas: number; total: number; truncado: boolean },
    requestId?: string,
  ): Promise<void> {
    try {
      await this.dataSource.query(
        `INSERT INTO sigmpp.usuario_traza
           (usuario_id, actor_id, email, nombre, accion, resultado, detalle)
         VALUES ($1, $2, NULL, NULL, 'EXPORTACION_GOOGLE_SHEET', 'OK', $3)`,
        [
          user.sub,
          user.sub,
          JSON.stringify({
            filas: datos.filas,
            total: datos.total,
            truncado: datos.truncado,
            requestId: requestId ?? null,
          }),
        ],
      );
    } catch (error) {
      this.logger.error(
        `No se pudo registrar la traza de exportación: ${
          error instanceof Error ? error.name : 'Error'
        }`,
      );
    }
  }
}
