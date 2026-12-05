import { useMemo, useState } from 'react';
import { ClipboardCheck, Star } from 'lucide-react';
import { formatNumero } from '../lib/format';
import type {
  ResumenBaremoDashboard,
  VariableDashboard,
} from '../types';

interface Props {
  baremo?: ResumenBaremoDashboard;
  variables?: VariableDashboard[];
  cargando?: boolean;
}

const ETIQUETAS: Record<string, { texto: string; clase: string }> = {
  COMPLETO: { texto: 'Expediente completo', clase: 'bg-emerald-100 text-emerald-800 ring-emerald-200' },
  APROBADO: { texto: 'Aprobado', clase: 'bg-green-100 text-green-800 ring-green-200' },
  EN_PROCESO: { texto: 'En proceso de regularización', clase: 'bg-amber-100 text-amber-800 ring-amber-200' },
  ALERTA: { texto: 'Alerta / Rechazado', clase: 'bg-rose-100 text-rose-800 ring-rose-200' },
};

function colorClasificacion(clasificacion: string): string {
  if (clasificacion === 'PONDERADO') return 'bg-emerald-50 text-emerald-800 ring-emerald-200';
  if (clasificacion === 'OPCIONAL') return 'bg-sky-50 text-sky-800 ring-sky-200';
  return 'bg-slate-100 text-slate-600 ring-slate-200';
}

export function PanelBaremoVariables({ baremo, variables = [], cargando }: Props) {
  const [soloPonderadas, setSoloPonderadas] = useState(false);

  const filas = useMemo(
    () => (soloPonderadas ? variables.filter((variable) => variable.clasificacion === 'PONDERADO') : variables),
    [soloPonderadas, variables],
  );

  if (!baremo && variables.length === 0) return null;

  const distribucion = baremo
    ? [
        { clave: 'COMPLETO', total: baremo.completo },
        { clave: 'APROBADO', total: baremo.aprobado },
        { clave: 'EN_PROCESO', total: baremo.en_proceso },
        { clave: 'ALERTA', total: baremo.alerta },
      ]
    : [];

  return (
    <section className="rounded-2xl border-2 border-cfg-200 bg-white p-5 shadow-sm sm:p-6">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-cfg-900 sm:text-base">
            <ClipboardCheck size={18} className="text-cfg-700" />
            Baremo de control de expediente de rendición
          </h3>
          <p className="mt-1 text-[11px] text-slate-500">
            Variables del rango CONVENIO → DOCUMENTO REGISTRADO DE COMPRA DE INMUEBLE, valoradas según el baremo CFG.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSoloPonderadas((valor) => !valor)}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold ring-1 transition ${
            soloPonderadas
              ? 'bg-emerald-600 text-white ring-emerald-600'
              : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          <Star size={12} /> Solo ponderadas
        </button>
      </header>

      {baremo && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl bg-cfg-50 p-4 ring-1 ring-cfg-100">
            <p className="text-[10px] font-bold uppercase tracking-wide text-cfg-700">Puntaje ponderado promedio</p>
            <p className="mt-1 text-3xl font-black text-cfg-900">{formatNumero(baremo.porcentaje_promedio)}%</p>
            <div className="mt-2 h-2 overflow-hidden rounded bg-white">
              <div
                className="h-full rounded bg-cfg-600"
                style={{ width: `${Math.min(100, Math.max(0, baremo.porcentaje_promedio))}%` }}
              />
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Expedientes evaluados</p>
            <p className="mt-1 text-3xl font-black text-slate-800">{formatNumero(baremo.evaluados)}</p>
            <p className="mt-1 text-[10px] text-slate-500">
              {formatNumero(baremo.items_cumplidos)} / {formatNumero(baremo.items_totales)} ítems cumplidos
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Puntos obtenidos</p>
            <p className="mt-1 text-3xl font-black text-slate-800">
              {formatNumero(baremo.peso_cumplido)} <span className="text-lg text-slate-400">/ {formatNumero(baremo.peso_total)}</span>
            </p>
            <p className="mt-1 text-[10px] text-slate-500">Escala del baremo de control</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">Distribución por estatus</p>
            <div className="space-y-1.5">
              {distribucion.map(({ clave, total }) => (
                <div key={clave} className="flex items-center justify-between gap-2 text-[10px]">
                  <span className={`rounded px-1.5 py-0.5 font-semibold ring-1 ${ETIQUETAS[clave].clase}`}>
                    {ETIQUETAS[clave].texto}
                  </span>
                  <span className="font-black text-slate-800">{formatNumero(total)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="scrollbar-thin max-h-[360px] overflow-auto rounded-xl border border-slate-200">
        <table className="w-full border-collapse text-left text-[11px]">
          <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2 font-bold">Variable del expediente</th>
              <th className="px-3 py-2 font-bold">Valoración</th>
              <th className="px-3 py-2 text-right font-bold">Peso</th>
              <th className="px-3 py-2 text-right font-bold">Consignadas</th>
              <th className="px-3 py-2 text-right font-bold">%</th>
            </tr>
          </thead>
          <tbody>
            {cargando ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-slate-500">Cargando variables del baremo…</td>
              </tr>
            ) : filas.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-slate-500">Sin variables para mostrar.</td>
              </tr>
            ) : (
              filas.map((variable) => (
                <tr
                  key={variable.key}
                  className={`border-t border-slate-100 ${
                    variable.clasificacion === 'PONDERADO' ? 'bg-emerald-50/40' : ''
                  }`}
                >
                  <td className="px-3 py-2 font-semibold text-slate-700">
                    {variable.clasificacion === 'PONDERADO' && (
                      <Star size={11} className="mr-1 inline text-emerald-600" />
                    )}
                    {variable.etiqueta}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ring-1 ${colorClasificacion(variable.clasificacion)}`}>
                      {variable.clasificacion}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-black text-slate-700">
                    {variable.clasificacion === 'PONDERADO' ? `${variable.peso}%` : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-700">
                    {formatNumero(variable.presentes)} / {formatNumero(variable.total)}
                  </td>
                  <td className="px-3 py-2 text-right font-black text-cfg-800">{formatNumero(variable.porcentaje)}%</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
