import type { ExpedienteGoogleSheet } from '../types';

type CampoExpediente = { campo: string; valor: string };

export type DatosVariablesSincronizadas = Partial<ExpedienteGoogleSheet> & {
  campos?: CampoExpediente[];
};

export type CampoVariableSincronizada =
  | 'codigo'
  | 'municipio'
  | 'consulta'
  | 'nombre_proyecto'
  | 'monto'
  | 'rif_obpp'
  | 'comuna'
  | 'organizacion'
  | 'convenio'
  | 'rendicion'
  | 'estatus'
  | 'observaciones'
  | 'analista_actualizacion'
  | 'fecha_ultima_actualizacion'
  | 'datos_actualizados';

export interface VariableSincronizada {
  etiqueta: string;
  encabezados: string[];
  campo: CampoVariableSincronizada;
}

export const VARIABLES_SINCRONIZADAS: VariableSincronizada[] = [
  { etiqueta: 'CODIGO', encabezados: ['CODIGO'], campo: 'codigo' },
  { etiqueta: 'MUNICIPIO', encabezados: ['MUNICIPIO'], campo: 'municipio' },
  { etiqueta: 'PROYECTO', encabezados: ['NOMBRE DEL PROYECTO'], campo: 'nombre_proyecto' },
  { etiqueta: 'NOMBRE DEL PROYECTO', encabezados: ['NOMBRE DEL PROYECTO'], campo: 'nombre_proyecto' },
  {
    etiqueta: 'MONTO DEL PROYECTO (Bs)',
    encabezados: ['MONTO DEL PROYECTO (Bs)', 'MONTO DEL PROYECTO', 'MONTO'],
    campo: 'monto',
  },
  {
    etiqueta: 'RIF DE LA OBPP',
    encabezados: ['RIF DE LA OBPP'],
    campo: 'rif_obpp',
  },
  { etiqueta: 'COMUNA', encabezados: ['COMUNA'], campo: 'comuna' },
  {
    etiqueta: 'ORGANIZACIÓN (ENTE EJECUTOR)',
    encabezados: ['ORGANIZACIÓN (ENTE EJECUTOR)', 'ORGANIZACIÓN'],
    campo: 'organizacion',
  },
  {
    etiqueta: 'EXPEDIENTE CONVENIO',
    encabezados: ['EXPEDIENTE DE CONVENIO', 'EXPEDIENTE CONVENIO', 'CONVENIO'],
    campo: 'convenio',
  },
  {
    etiqueta: 'EXPEDIENTE RENDICIÓN',
    encabezados: ['EXPEDIENTE DE RENDICION', 'EXPEDIENTE DE RENDICIÓN', 'EXPEDIENTE RENDICIÓN', 'RENDICION', 'RENDICIÓN'],
    campo: 'rendicion',
  },
  { etiqueta: 'ESTATUS', encabezados: ['ESTATUS'], campo: 'estatus' },
  { etiqueta: 'OBSERVACIONES', encabezados: ['OBSERVACIONES'], campo: 'observaciones' },
  {
    etiqueta: 'ANALISTA QUE REALIZÓ ACTUALIZACIÓN',
    encabezados: ['ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS', 'ANALISTA QUE REALIZO ACTUALIZACION DE DATOS'],
    campo: 'analista_actualizacion',
  },
  {
    etiqueta: 'FECHA DE ÚLTIMA ACTUALIZACIÓN',
    encabezados: ['FECHA DE ULTIMA ACTUALIZACIÓN', 'FECHA DE ULTIMA ACTUALIZACION', 'FECHA ULTIMA ACTUALIZACION'],
    campo: 'fecha_ultima_actualizacion',
  },
  {
    etiqueta: 'QUÉ DATOS SE ACTUALIZARON',
    encabezados: ['QUE DATOS SE ACTUALIZARON'],
    campo: 'datos_actualizados',
  },
];

export const COLUMNAS_TABLA_EXPEDIENTES: VariableSincronizada[] = [
  VARIABLES_SINCRONIZADAS[0],
  VARIABLES_SINCRONIZADAS[1],
  { etiqueta: 'CONSULTA', encabezados: ['CONSULTA'], campo: 'consulta' },
  ...VARIABLES_SINCRONIZADAS.slice(2),
];

export function normalizarEncabezadoVariable(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

export function indiceVariableSincronizada(
  campos: CampoExpediente[] | undefined,
  variable: VariableSincronizada,
): number {
  if (!campos?.length) return -1;
  for (const encabezado of variable.encabezados) {
    const normalizado = normalizarEncabezadoVariable(encabezado);
    const indice = campos.findIndex((campo) => normalizarEncabezadoVariable(campo.campo) === normalizado);
    if (indice >= 0) return indice;
  }
  return -1;
}

export function valorVariableSincronizada(
  datos: DatosVariablesSincronizadas,
  variable: VariableSincronizada,
): string {
  for (const encabezado of variable.encabezados) {
    const normalizado = normalizarEncabezadoVariable(encabezado);
    const campo = datos.campos?.find(
      (item) => normalizarEncabezadoVariable(item.campo) === normalizado && (item.valor || '').trim() !== '',
    );
    if (campo) return campo.valor;
  }
  return datos[variable.campo] || '';
}

export function claseEstatusSincronizado(valor: string): string {
  const normalizado = normalizarEncabezadoVariable(valor || '');
  if (normalizado === 'SOLVENTE') return 'bg-emerald-100 text-emerald-800';
  if (normalizado.includes('REVISION')) return 'bg-amber-100 text-amber-800';
  if (normalizado.includes('NOSOLVENTE')) return 'bg-rose-100 text-rose-800';
  return 'bg-slate-100 text-slate-600';
}
