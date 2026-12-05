import type { Rol } from '../types';

const moneda = new Intl.NumberFormat('es-VE', {
  style: 'currency',
  currency: 'VES',
  maximumFractionDigits: 0,
});

const numero = new Intl.NumberFormat('es-VE');

export function formatBs(value: number | null | undefined): string {
  return moneda.format(Number(value ?? 0));
}

export function formatNumero(value: number | null | undefined): string {
  return numero.format(Number(value ?? 0));
}

export function formatFecha(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatPorcentaje(value: number | null | undefined, total: number): string {
  if (!total) {
    return '0 %';
  }
  return `${Math.round((Number(value ?? 0) / total) * 100)} %`;
}

export const ROL_LABEL: Record<Rol, string> = {
  SUPER_ADMIN: 'Super Usuario',
  ADMIN_CFG: 'Admin CFG (Estadal)',
  CONSULTOR_ESTADAL: 'Consultor Estadal',
  CONSULTOR_MUNICIPAL: 'Consultor Municipal',
  CONSULTOR_COMUNAL: 'Consultor Comunal',
  COORDINADOR_MUNICIPAL: 'Coordinador Municipal',
  RESPONSABLE_SALA: 'Responsable de Sala',
  SISTEMATIZADOR: 'Sistematizador',
};

export const ROL_PRIVILEGIOS: Record<Rol, string> = {
  SUPER_ADMIN: 'Supervisión global: gestión de cuentas, aprobaciones, datos y bitácora del sistema.',
  ADMIN_CFG: 'Acceso administrativo estadal: consulta los registros y gestiona cuentas no privilegiadas.',
  CONSULTOR_ESTADAL: 'Solo consulta e impresión en los 23 municipios; sin edición ni sincronización.',
  CONSULTOR_MUNICIPAL: 'Solo consulta e impresión en un municipio y sus parroquias; sin edición ni sincronización.',
  CONSULTOR_COMUNAL: 'Solo consulta e impresión de la comuna asignada; sin edición ni sincronización.',
  COORDINADOR_MUNICIPAL: 'Acceso municipal: consulta y actualiza datos autorizados de su municipio; sin configuración global.',
  RESPONSABLE_SALA: 'Acceso restringido a sus salas asignadas; gestiona proyectos dentro de ese alcance.',
  SISTEMATIZADOR: 'Registra y actualiza proyectos de su alcance; no consulta fuentes ni administra sincronizaciones globales.',
};

export const ROLES_CONSULTOR: Rol[] = [
  'CONSULTOR_ESTADAL',
  'CONSULTOR_MUNICIPAL',
  'CONSULTOR_COMUNAL',
];

export const ESTATUS_PROYECTO = [
  'REGISTRADO',
  'EN_EJECUCION',
  'SUSPENDIDO',
  'CULMINADO',
  'LIQUIDADO',
] as const;

export const ESTATUS_RENDICION = ['PENDIENTE', 'ENTREGADA', 'APROBADA', 'OBSERVADA'] as const;

export const ESTATUS_INCIDENCIA = ['NINGUNA', 'ABIERTA', 'EN_PROCESO', 'CERRADA'] as const;

export const ESTATUS_PROYECTO_LABEL: Record<string, string> = {
  REGISTRADO: 'Registrado',
  EN_EJECUCION: 'En ejecución',
  SUSPENDIDO: 'Suspendido',
  CULMINADO: 'Culminado',
  LIQUIDADO: 'Liquidado',
};

export const ESTATUS_RENDICION_LABEL: Record<string, string> = {
  PENDIENTE: 'Pendiente',
  ENTREGADA: 'Entregada',
  APROBADA: 'Aprobada',
  OBSERVADA: 'Observada',
};

export const ALERTA_LABEL: Record<string, string> = {
  CC_VENCIDO: 'Consejo comunal vencido',
  RENDICION_PENDIENTE: 'Rendición pendiente',
  INCIDENCIA_FINANCIERA: 'Incidencia financiera',
};

export const COLOR_ESTATUS_CC: Record<string, string> = {
  VIGENTE: '#2e7d32',
  VENCIDO: '#c62828',
  RENOVADO_2026: '#f9a825',
  HISTORICO: '#6b7280',
};

export function claseEstatus(estatus: string | null | undefined): string {
  switch (estatus) {
    case 'EN_EJECUCION':
      return 'bg-sky-50 text-sky-700 ring-sky-200';
    case 'CULMINADO':
    case 'APROBADA':
      return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
    case 'SUSPENDIDO':
    case 'OBSERVADA':
      return 'bg-amber-50 text-amber-700 ring-amber-200';
    case 'LIQUIDADO':
      return 'bg-slate-100 text-slate-600 ring-slate-200';
    case 'PENDIENTE':
      return 'bg-rose-50 text-rose-700 ring-rose-200';
    default:
      return 'bg-cfg-50 text-cfg-800 ring-cfg-100';
  }
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function normalizarTerritorio(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(MUNICIPIO|COMUNA|CONSEJO COMUNAL)\s+/i, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}
