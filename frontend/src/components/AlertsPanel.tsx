import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronRight,
  FileCheck,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AlertasGoogleSheetResumen, ExpedienteGoogleSheet } from '../types';

interface Props {
  municipioNombre?: string;
  onSelectExpediente?: (exp: ExpedienteGoogleSheet) => void;
}

interface ExpedientesResponse {
  items: ExpedienteGoogleSheet[];
  total: number;
  limit: number;
  offset: number;
}

type FiltrosExpediente = {
  consulta: string;
  codigo: string;
  comuna: string;
  organizacion: string;
  convenio: string;
  rendicion: string;
  incidencia: string;
  culminado: string;
  digitalizado: string;
};

const FILTROS_INICIALES: FiltrosExpediente = {
  consulta: '',
  codigo: '',
  comuna: '',
  organizacion: '',
  convenio: '',
  rendicion: '',
  incidencia: '',
  culminado: '',
  digitalizado: '',
};

const CAMPOS_EXPEDIENTE: Array<{ clave: keyof Omit<ExpedienteGoogleSheet, 'campos'>; etiqueta: string }> = [
  { clave: 'consulta', etiqueta: 'Consulta / período' },
  { clave: 'codigo', etiqueta: 'Código' },
  { clave: 'municipio', etiqueta: 'Municipio' },
  { clave: 'nombre_proyecto', etiqueta: 'Nombre del proyecto' },
  { clave: 'comuna', etiqueta: 'Comuna' },
  { clave: 'organizacion', etiqueta: 'Organización' },
  { clave: 'convenio', etiqueta: 'Convenio' },
  { clave: 'rendicion', etiqueta: 'Rendición' },
  { clave: 'incidencia', etiqueta: 'Incidencia' },
  { clave: 'culminado', etiqueta: 'Culminado' },
  { clave: 'digitalizado', etiqueta: 'Digitalizado' },
  { clave: 'severidad_label', etiqueta: 'Clasificación' },
  { clave: 'actualizado_en', etiqueta: 'Última actualización' },
  { clave: 'actualizado_por', etiqueta: 'Actualizado por' },
];

const SEV_CHIPS: Record<string, { bg: string; text: string; label: string }> = {
  CRITICA: { bg: 'bg-rose-100', text: 'text-rose-800', label: 'Crítica' },
  SUBSANABLE: { bg: 'bg-amber-100', text: 'text-amber-800', label: 'Subsanable' },
  TRAMITE: { bg: 'bg-blue-100', text: 'text-blue-800', label: 'En DT' },
  RENDICION_PENDIENTE: { bg: 'bg-orange-100', text: 'text-orange-800', label: 'Rendición Pend.' },
  CONVENIO_PENDIENTE: { bg: 'bg-purple-100', text: 'text-purple-800', label: 'Convenio Pend.' },
  SOLVENTE: { bg: 'bg-emerald-100', text: 'text-emerald-800', label: 'Solvente' },
};

export function AlertsPanel({
  municipioNombre,
  onSelectExpediente,
}: Props) {
  const [filtroSeveridad, setFiltroSeveridad] = useState<string>('TODAS');
  const [filtros, setFiltros] = useState<FiltrosExpediente>(FILTROS_INICIALES);
  const [seleccionado, setSeleccionado] = useState<ExpedienteGoogleSheet | null>(null);

  // Consulta de Alertas desde el Google Sheet
  const googleSheetAlertas = useQuery<AlertasGoogleSheetResumen>({
    queryKey: ['google-sheet-alertas', municipioNombre],
    queryFn: async () => {
      const res = await api.get<AlertasGoogleSheetResumen>('/google-sheet/alertas', {
        params: { municipio: municipioNombre || undefined },
      });
      return res.data;
    },
    refetchInterval: 60000,
  });

  const expedientesQuery = useQuery<ExpedientesResponse>({
    queryKey: ['google-sheet-expedientes-alertas', municipioNombre],
    queryFn: async () => (await api.get<ExpedientesResponse>('/google-sheet/expedientes', {
      params: { municipio: municipioNombre || undefined, limit: 5000 },
    })).data,
    refetchInterval: 60000,
  });

  const sheetResumen = googleSheetAlertas.data;
  const sheetItems = sheetResumen?.items || [];
  const todosExpedientes = expedientesQuery.data?.items ?? [];

  function opciones(clave: 'consulta' | 'comuna' | 'organizacion' | 'convenio' | 'rendicion' | 'culminado' | 'digitalizado') {
    return [...new Set(todosExpedientes.map((item) => item[clave].trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  }

  const itemsFiltrados = todosExpedientes.filter((item) => {
    if (filtroSeveridad !== 'TODAS' && item.severidad !== filtroSeveridad) {
      return false;
    }
    const incluye = (valor: string, filtro: string) => !filtro || valor.toLocaleLowerCase('es').includes(filtro.toLocaleLowerCase('es'));
    return incluye(item.consulta, filtros.consulta) &&
      incluye(item.codigo, filtros.codigo) &&
      incluye(item.comuna, filtros.comuna) &&
      incluye(item.organizacion, filtros.organizacion) &&
      incluye(item.convenio, filtros.convenio) &&
      incluye(item.rendicion, filtros.rendicion) &&
      incluye(item.incidencia, filtros.incidencia) &&
      incluye(item.culminado, filtros.culminado) &&
      incluye(item.digitalizado, filtros.digitalizado);
  });

  const totalSheetAlertas =
    (sheetResumen?.totales.criticas || 0) +
    (sheetResumen?.totales.subsanables || 0) +
    (sheetResumen?.totales.rendicion_pendiente || 0);

  return (
    <section
      id="alertas"
      className="flex h-[560px] min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card"
    >
      {/* Encabezado con pestañas */}
      <header className="border-b border-slate-100 px-4 pt-3 pb-2">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-cfg-900">Alertas de monitoreo</h2>
            <p className="text-[10px] text-slate-500">
              {municipioNombre ? `Municipio: ${municipioNombre}` : 'Estado Bolivariano de Mérida'}
            </p>
          </div>
          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
            {totalSheetAlertas}
          </span>
        </div>
        <p className="mt-2.5 text-[10px] font-semibold text-slate-500">
          Incidencias Google Sheet ({sheetItems.length})
        </p>
      </header>

      {/* CONTENIDO PESTAÑA: INCIDENCIAS GOOGLE SHEET */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Métricas / Pills de Severidad */}
          <div className="grid grid-cols-4 gap-1.5 border-b border-slate-100 bg-slate-50/50 p-2 text-center">
            <button
              type="button"
              onClick={() => setFiltroSeveridad(filtroSeveridad === 'CRITICA' ? 'TODAS' : 'CRITICA')}
              className={`rounded-lg p-1 transition ${
                filtroSeveridad === 'CRITICA' ? 'bg-rose-100 ring-2 ring-rose-400' : 'bg-white hover:bg-rose-50'
              }`}
            >
              <p className="text-sm font-bold text-rose-700">{sheetResumen?.totales.criticas || 0}</p>
              <p className="text-[8px] font-bold uppercase text-slate-500">Críticas</p>
            </button>

            <button
              type="button"
              onClick={() => setFiltroSeveridad(filtroSeveridad === 'SUBSANABLE' ? 'TODAS' : 'SUBSANABLE')}
              className={`rounded-lg p-1 transition ${
                filtroSeveridad === 'SUBSANABLE' ? 'bg-amber-100 ring-2 ring-amber-400' : 'bg-white hover:bg-amber-50'
              }`}
            >
              <p className="text-sm font-bold text-amber-700">{sheetResumen?.totales.subsanables || 0}</p>
              <p className="text-[8px] font-bold uppercase text-slate-500">Sellos/Doc</p>
            </button>

            <button
              type="button"
              onClick={() =>
                setFiltroSeveridad(filtroSeveridad === 'RENDICION_PENDIENTE' ? 'TODAS' : 'RENDICION_PENDIENTE')
              }
              className={`rounded-lg p-1 transition ${
                filtroSeveridad === 'RENDICION_PENDIENTE'
                  ? 'bg-orange-100 ring-2 ring-orange-400'
                  : 'bg-white hover:bg-orange-50'
              }`}
            >
              <p className="text-sm font-bold text-orange-700">{sheetResumen?.totales.rendicion_pendiente || 0}</p>
              <p className="text-[8px] font-bold uppercase text-slate-500">Sin Rend.</p>
            </button>

            <button
              type="button"
              onClick={() => setFiltroSeveridad(filtroSeveridad === 'TRAMITE' ? 'TODAS' : 'TRAMITE')}
              className={`rounded-lg p-1 transition ${
                filtroSeveridad === 'TRAMITE' ? 'bg-blue-100 ring-2 ring-blue-400' : 'bg-white hover:bg-blue-50'
              }`}
            >
              <p className="text-sm font-bold text-blue-700">{sheetResumen?.totales.en_tramite || 0}</p>
              <p className="text-[8px] font-bold uppercase text-slate-500">En DT</p>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 border-b border-slate-100 p-2 sm:grid-cols-3">
            <label className="min-w-0">
              <span className="mb-0.5 block text-[8px] font-semibold uppercase text-slate-500">Consulta</span>
              <select value={filtros.consulta} onChange={(event) => setFiltros((actual) => ({ ...actual, consulta: event.target.value }))} className="w-full truncate rounded border border-slate-200 bg-white px-1.5 py-1 text-[9px]">
                <option value="">Todas</option>{opciones('consulta').map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="min-w-0">
              <span className="mb-0.5 block text-[8px] font-semibold uppercase text-slate-500">Código</span>
              <input value={filtros.codigo} onChange={(event) => setFiltros((actual) => ({ ...actual, codigo: event.target.value }))} placeholder="Buscar código" className="w-full rounded border border-slate-200 px-1.5 py-1 text-[9px]" />
            </label>
            <label className="min-w-0">
              <span className="mb-0.5 block text-[8px] font-semibold uppercase text-slate-500">Comuna</span>
              <select value={filtros.comuna} onChange={(event) => setFiltros((actual) => ({ ...actual, comuna: event.target.value }))} className="w-full truncate rounded border border-slate-200 bg-white px-1.5 py-1 text-[9px]">
                <option value="">Todas</option>{opciones('comuna').map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="min-w-0">
              <span className="mb-0.5 block text-[8px] font-semibold uppercase text-slate-500">Organización</span>
              <select value={filtros.organizacion} onChange={(event) => setFiltros((actual) => ({ ...actual, organizacion: event.target.value }))} className="w-full truncate rounded border border-slate-200 bg-white px-1.5 py-1 text-[9px]">
                <option value="">Todas</option>{opciones('organizacion').map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            {(['convenio', 'rendicion'] as const).map((clave) => (
              <label className="min-w-0" key={clave}>
                <span className="mb-0.5 block text-[8px] font-semibold uppercase text-slate-500">{clave}</span>
                <select value={filtros[clave]} onChange={(event) => setFiltros((actual) => ({ ...actual, [clave]: event.target.value }))} className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-[9px]">
                  <option value="">Todos</option>{opciones(clave).map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            ))}
            <label className="min-w-0">
              <span className="mb-0.5 block text-[8px] font-semibold uppercase text-slate-500">Incidencia</span>
              <input value={filtros.incidencia} onChange={(event) => setFiltros((actual) => ({ ...actual, incidencia: event.target.value }))} placeholder="Buscar incidencia" className="w-full rounded border border-slate-200 px-1.5 py-1 text-[9px]" />
            </label>
            {(['culminado', 'digitalizado'] as const).map((clave) => (
              <label className="min-w-0" key={clave}>
                <span className="mb-0.5 block text-[8px] font-semibold uppercase text-slate-500">{clave}</span>
                <select value={filtros[clave]} onChange={(event) => setFiltros((actual) => ({ ...actual, [clave]: event.target.value }))} className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-[9px]">
                  <option value="">Todos</option>{opciones(clave).map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            ))}
            <button type="button" onClick={() => { setFiltros(FILTROS_INICIALES); setFiltroSeveridad('TODAS'); }} className="self-end rounded border border-slate-200 px-2 py-1 text-[9px] font-semibold text-slate-600 hover:bg-slate-50">Limpiar filtros</button>
          </div>

          {/* Lista de incidencias */}
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {expedientesQuery.isLoading ? (
              <div className="space-y-2 p-3">
                {[0, 1, 2, 3].map((item) => (
                  <div key={item} className="h-14 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : itemsFiltrados.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                <FileCheck size={24} className="mx-auto mb-1.5 text-emerald-500 opacity-60" />
                <p className="font-semibold text-slate-700">Sin incidencias pendientes</p>
                <p className="text-[10px] text-slate-400">Todos los expedientes con el filtro actual están conformes.</p>
              </div>
            ) : (
              <>
              <p className="px-3 py-1 text-[9px] text-slate-500">{itemsFiltrados.length} registros · mostrando los primeros 10; desplácese para continuar</p>
              <ul className="divide-y divide-slate-100">
                {itemsFiltrados.map((exp) => {
                  const sevInfo = SEV_CHIPS[exp.severidad] || SEV_CHIPS.SUBSANABLE;
                  return (
                    <li
                      key={exp.codigo}
                      className="group flex items-start justify-between gap-2.5 p-2.5 transition hover:bg-slate-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold text-cfg-900">{exp.codigo}</span>
                          <span className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${sevInfo.bg} ${sevInfo.text}`}>
                            {sevInfo.label}
                          </span>
                          <span className="text-[10px] text-slate-400">· {exp.municipio}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-slate-800">
                          {exp.nombre_proyecto || exp.organizacion}
                        </p>
                        <p className="mt-0.5 text-[10px] font-semibold text-rose-700">
                          ⚠ {exp.incidencia || (exp.rendicion === 'NO' ? 'Falta Rendición' : 'Revisión requerida')}
                        </p>
                      </div>
                      <button type="button" onClick={() => { setSeleccionado(exp); onSelectExpediente?.(exp); }} className="mt-1 inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-cfg-700 hover:underline">
                        Ver campos <ChevronRight size={12} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              </>
            )}
          </div>
        </div>
      {seleccionado && (
        <div role="dialog" aria-modal="true" aria-labelledby="expediente-alerta-titulo" className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onClick={(event) => event.target === event.currentTarget && setSeleccionado(null)}>
          <section className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="min-w-0"><h3 id="expediente-alerta-titulo" className="text-sm font-bold text-cfg-900">Ficha del expediente</h3><p className="truncate font-mono text-[10px] text-slate-500">{seleccionado.codigo} · {seleccionado.severidad_label}</p></div>
              <button type="button" onClick={() => setSeleccionado(null)} aria-label="Cerrar ficha" className="rounded p-1.5 text-slate-500 hover:bg-slate-100"><X size={16} /></button>
            </header>
            <div className="scrollbar-thin grid min-h-0 gap-x-5 gap-y-3 overflow-y-auto p-4 sm:grid-cols-2">
              {CAMPOS_EXPEDIENTE.map(({ clave, etiqueta }) => {
                const valor = seleccionado[clave];
                const texto = typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean'
                  ? String(valor)
                  : valor == null ? '-' : JSON.stringify(valor);
                return (
                  <div key={clave} className="min-w-0 border-b border-slate-100 pb-2">
                    <p className="text-[9px] font-semibold uppercase text-slate-400">{etiqueta}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-800">{texto || '-'}</p>
                  </div>
                );
              })}
            </div>
            <footer className="flex justify-end border-t border-slate-100 px-4 py-2"><button type="button" onClick={() => setSeleccionado(null)} className="rounded border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Cerrar</button></footer>
          </section>
        </div>
      )}
    </section>
  );
}
