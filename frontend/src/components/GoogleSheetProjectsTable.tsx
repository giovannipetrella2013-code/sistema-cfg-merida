import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Eye, Loader2, Search } from 'lucide-react';
import { api } from '../lib/api';
import {
  COLUMNAS_TABLA_EXPEDIENTES,
  claseEstatusSincronizado,
  valorVariableSincronizada,
} from '../lib/variablesSincronizadas';
import type { ExpedienteGoogleSheet } from '../types';

interface Response {
  items: ExpedienteGoogleSheet[];
  total: number;
  limit: number;
  offset: number;
}

interface Props {
  municipio?: string;
  parroquiaId?: number;
  anio?: number | '';
  consulta?: string;
  onSelect: (expediente: ExpedienteGoogleSheet) => void;
}

const PAGE_SIZE = 12;

export function GoogleSheetProjectsTable({ municipio, parroquiaId, anio, consulta, onSelect }: Props) {
  const [busquedaInput, setBusquedaInput] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (consulta === undefined) return;
    setBusquedaInput(consulta);
    setBusqueda(consulta.trim());
    setOffset(0);
  }, [consulta]);

  useEffect(() => {
    setOffset(0);
  }, [municipio, parroquiaId, anio]);

  const expedientesQuery = useQuery<Response>({
    queryKey: ['google-sheet-proyectos', municipio, parroquiaId, anio, busqueda, offset],
    queryFn: async () =>
      (
        await api.get<Response>('/google-sheet/expedientes', {
          params: {
            municipio,
            parroquia_id: parroquiaId || undefined,
            anio: anio || undefined,
            q: busqueda || undefined,
            limit: PAGE_SIZE,
            offset,
          },
        })
      ).data,
  });

  const response = expedientesQuery.data;
  const items = response?.items ?? [];
  const pagina = Math.floor(offset / PAGE_SIZE) + 1;
  const paginas = Math.max(1, Math.ceil((response?.total ?? 0) / PAGE_SIZE));

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-cfg-900">Proyectos de Google Sheets</h2>
          <p className="text-[11px] text-slate-500">
            Expedientes oficiales y variables de seguimiento del CFG
            {response ? ` · ${response.total.toLocaleString('es-VE')} registros` : ''}
          </p>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setBusqueda(busquedaInput.trim());
            setOffset(0);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <div className="relative w-full min-w-0 sm:w-auto">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={busquedaInput}
              onChange={(event) => setBusquedaInput(event.target.value)}
              placeholder="Código, proyecto, comuna…"
              className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-2 text-xs outline-none focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100 sm:w-56"
            />
          </div>
          <button
            type="submit"
            className="shrink-0 rounded-lg bg-cfg-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cfg-700"
          >
            Buscar
          </button>
        </form>
      </header>

      {expedientesQuery.isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
          <Loader2 size={15} className="animate-spin" /> Cargando expedientes…
        </div>
      ) : expedientesQuery.isError ? (
        <p className="px-4 py-8 text-center text-xs text-rose-700">
          No fue posible cargar los expedientes publicados en Google Sheets.
        </p>
      ) : items.length === 0 ? (
        <p className="px-4 py-8 text-center text-xs text-slate-500">
          No hay expedientes para los filtros seleccionados.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1500px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  {COLUMNAS_TABLA_EXPEDIENTES.map((variable) => (
                    <th key={variable.etiqueta} className="px-3 py-2.5 font-semibold">
                      {variable.etiqueta}
                    </th>
                  ))}
                  <th className="px-3 py-2.5 font-semibold">Registro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.codigo} className="align-top transition hover:bg-cfg-50/50">
                    {COLUMNAS_TABLA_EXPEDIENTES.map((variable) => {
                      const valor = valorVariableSincronizada(item, variable);
                      return (
                        <td
                          key={variable.etiqueta}
                          className={`max-w-[230px] px-3 py-3 text-slate-700 ${variable.campo === 'codigo' ? 'font-mono font-semibold text-cfg-900' : ''}`}
                          title={valor}
                        >
                          {variable.campo === 'estatus' && valor ? (
                            <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${claseEstatusSincronizado(valor)}`}>
                              {valor}
                            </span>
                          ) : (
                            <span className="line-clamp-2 break-words">{valor || '—'}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => onSelect(item)}
                        className="inline-flex items-center gap-1 rounded-md border border-cfg-700 px-2 py-1 text-[10px] font-semibold text-cfg-800 hover:bg-cfg-50"
                      >
                        <Eye size={12} /> Ver variables
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[10px] text-slate-500">
            <span>
              {response?.total
                ? `Mostrando ${offset + 1}–${Math.min(offset + items.length, response.total)} de ${response.total}`
                : 'Sin resultados'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagina <= 1}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                className="rounded border border-slate-200 p-1 disabled:opacity-40"
                aria-label="Página anterior"
              >
                <ChevronLeft size={14} />
              </button>
              <span>
                {pagina} / {paginas}
              </span>
              <button
                type="button"
                disabled={pagina >= paginas}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                className="rounded border border-slate-200 p-1 disabled:opacity-40"
                aria-label="Página siguiente"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </footer>
        </>
      )}
    </section>
  );
}
