import type { BaremoValores, ValorBaremo } from '../lib/baremo';

export type Rol =
  | 'SUPER_ADMIN'
  | 'ADMIN_CFG'
  | 'CONSULTOR_ESTADAL'
  | 'CONSULTOR_MUNICIPAL'
  | 'CONSULTOR_COMUNAL'
  | 'COORDINADOR_MUNICIPAL'
  | 'RESPONSABLE_SALA'
  | 'SISTEMATIZADOR';

export interface AlcanceTerritorial {
  municipio_id: number | null;
  municipio_nombre: string | null;
  circuito_comunal: string | null;
  comuna: string | null;
}

export interface SessionUser {
  id: string;
  email: string;
  rol: Rol;
  municipio_id: number | null;
  nombre?: string | null;
  alcance?: AlcanceTerritorial | null;
}

export interface Municipio {
  id: number;
  codigo: string;
  nombre: string;
}

export interface Parroquia {
  id: number;
  codigo: string | null;
  nombre: string;
  municipio_id: number;
  municipio: string;
}

export interface Kpis {
  alcance: {
    municipio_id: number | null;
    municipio_nombre?: string | null;
    circuito_comunal?: string | null;
    comuna?: string | null;
    parroquia_id: number | null;
    anio: number | null;
    restringido: boolean;
  };
  cc: {
    total: number;
    vigentes: number;
    vencidos: number;
    renovados: number;
    historicos: number;
    indigenas: number;
  };
  comunas: number;
  salas: {
    total: number;
    georreferenciadas: number;
    capacidad_total: number;
  };
  proyectos: {
    total: number;
    en_ejecucion: number;
    culminados: number;
    suspendidos: number;
    monto_desembolsado: number;
    avance_promedio: number;
    rendiciones_pendientes: number;
    incidencias_abiertas: number;
    cargas_excepcionales: number;
  };
  actualizado_en: string;
}

export interface Alerta {
  tipo: 'CC_VENCIDO' | 'RENDICION_PENDIENTE' | 'INCIDENCIA_FINANCIERA';
  id: string;
  nombre: string;
  fecha: string | null;
  detalle: string;
  municipio: string;
}

export interface AlertasResponse {
  items: Alerta[];
  conteos: Array<{ tipo: string; total: number }>;
}

export interface GeoFeature<P = Record<string, unknown>> {
  type: 'Feature';
  geometry: { type: string; coordinates: unknown } | null;
  properties: P;
}

export interface GeoCollection<P = Record<string, unknown>> {
  type: 'FeatureCollection';
  features: Array<GeoFeature<P>>;
  meta: {
    total?: number;
    metrica?: string;
    anio?: number | null;
    maximo?: number;
    total_parroquias?: number;
    generado_en?: string;
  };
}

export interface SalaProps {
  id: string;
  codigo: string;
  nombre: string;
  direccion_exacta: string;
  capacidad: number | null;
  comuna: string;
  parroquia: string;
  municipio: string;
  geom_fuente: string;
  responsable: string;
  telefono: string | null;
}

export interface ConsejoProps {
  id: string;
  codigo_situr: string;
  nombre: string;
  estatus: string;
  estatus_efectivo: string;
  fecha_vencimiento: string | null;
  es_indigena: boolean;
  geom_fuente: string;
  comuna: string | null;
  parroquia: string;
  municipio: string;
}

export interface HeatProps {
  id: number;
  parroquia: string;
  municipio: string;
  proyectos: number;
  monto_total: number;
  avance_promedio: number;
  rendiciones_pendientes: number;
  peso: number;
  valor: number;
}

export interface ObjetivoMapa {
  tipo: 'comuna' | 'consejo' | 'territorio';
  nombre: string;
  codigo?: string;
  municipio?: string;
  parroquia?: string;
  id?: string;
}

export interface Proyecto {
  id: string;
  codigo: string;
  nombre: string;
  consulta: string | null;
  organizacion: string | null;
  culminado: boolean | null;
  digitalizado: boolean | null;
  carga_excepcional: boolean;
  datos_formato?: Record<string, string | Record<string, string>>;
  anio: number;
  estatus: string;
  municipio: string;
  municipio_id: number;
  parroquia: string | null;
  parroquia_id: number | null;
  comuna: string | null;
  consejo_comunal: string | null;
  sala: string | null;
  avance_pct: number | null;
  ultimo_cambio: string | null;
  rendicion: string | null;
  incidencia: string | null;
  convenio: string | null;
  monto_desembolsado: number;
  ultima_fecha: string | null;
  habitantes: number | null;
  votantes: number | null;
  votaron: number | null;
  participacion_pct: number | null;
  version: number;
  actualizado_en: string;
}

export interface ListadoProyectos {
  items: Proyecto[];
  paginacion: {
    pagina: number;
    limite: number;
    total: number;
    paginas: number;
  };
}

export type SeveridadIncidencia =
  | 'CRITICA'
  | 'SUBSANABLE'
  | 'TRAMITE'
  | 'RENDICION_PENDIENTE'
  | 'CONVENIO_PENDIENTE'
  | 'SOLVENTE';

export interface ExpedienteGoogleSheet {
  codigo: string;
  codigo_original?: string;
  municipio: string;
  consulta: string;
  nombre_proyecto: string;
  monto?: string;
  rif_obpp?: string;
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
  campos?: Array<{ campo: string; valor: string }>;
  baremo_valores?: Record<string, string>;
  variables?: VariableExpediente[];
  severidad: SeveridadIncidencia;
  severidad_label: string;
  baremo?: { items: BaremoItem[]; resumen: BaremoResumen };
  editado_local?: boolean;
  actualizado_en?: string;
  actualizado_por?: string;
  sincronizado_google?: boolean;
  error_sincronizacion?: string;
}

export interface VariableExpediente {
  key: string;
  etiqueta: string;
  seccion: string;
  clasificacion: 'PONDERADO' | 'CONTROL' | 'OPCIONAL' | 'SIN_VALOR';
  peso: number;
  baremoKey?: string | null;
  valor: string;
  marcado: boolean;
}

export interface VariableCatalogo extends VariableExpediente {
  cabecera: string;
  baremoKey?: string;
  enRangoBaremo: boolean;
  valorada: boolean;
}

export interface CatalogoVariables {
  total: number;
  en_rango_baremo: number;
  ponderadas: number;
  peso_total: number;
  variables: VariableCatalogo[];
}

export interface ResumenBaremoDashboard {
  evaluados: number;
  porcentaje_promedio: number;
  completo: number;
  aprobado: number;
  en_proceso: number;
  alerta: number;
  items_totales: number;
  items_cumplidos: number;
  peso_total: number;
  peso_cumplido: number;
}

export interface VariableDashboard {
  key: string;
  etiqueta: string;
  seccion: string;
  clasificacion: string;
  peso: number;
  presentes: number;
  total: number;
  porcentaje: number;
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

export interface GoogleSheetProyectosResumen {
  baremo?: ResumenBaremoDashboard;
  variables?: VariableDashboard[];
  municipios: Array<{ id: number; nombre: string; total: number }>;
  parroquias: Array<{ id: number; nombre: string; municipio_id: number; municipio: string; total: number }>;
  convenios: { si: number; no: number };
  rendiciones: { si: number; no: number };
  incidencias: { si: number; no: number };
  estatus: Array<{ nombre: string; total: number }>;
  estatus_fisico: Array<{ nombre: string; total: number }>;
  sectores: Array<{ nombre: string; total: number }>;
  categorias: Array<{ nombre: string; total: number }>;
  subcategorias: Array<{ nombre: string; total: number }>;
  transformaciones: Array<{ nombre: string; total: number }>;
  evaluaciones_politicas: Array<{ nombre: string; total: number }>;
  indicadores: {
    enviados_dt: number;
    culminados: number;
    digitalizados: number;
    vencidos: number;
    habitantes: number;
    votantes: number;
    votaron: number;
    participacion: number;
    desembolso: number;
    recaudos_presentes: number;
    recaudos_totales: number;
    ponderacion_promedio: number;
  };
  observaciones: number;
  total: number;
}

export type BaremoEstatus = 'COMPLETO' | 'APROBADO' | 'EN_PROCESO' | 'ALERTA';

export interface BaremoItem {
  key: string;
  numero: string;
  nombre: string;
  fuente: string;
  seccion: 'FINANCIAMIENTO' | 'RENDICION';
  peso: number;
  tipo: 'PONDERADO' | 'CONTROL' | 'OPCIONAL';
  variables: string[];
  cumple: boolean;
  valor: ValorBaremo | null;
  observacion: string | null;
  actualizado_en: string | null;
}

export interface BaremoResumen {
  peso_total: number;
  peso_cumplido: number;
  porcentaje: number;
  estatus: BaremoEstatus;
  etiqueta: string;
  color: string;
  accion: string;
  controles_total: number;
  controles_cumplidos: number;
  items_cumplidos: number;
  items_total: number;
}

export interface BaremoProyecto {
  proyecto: { id: string; codigo: string; nombre: string };
  items: BaremoItem[];
  resumen: BaremoResumen;
  valores?: BaremoValores;
}
