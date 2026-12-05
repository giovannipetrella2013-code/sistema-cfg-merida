import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Loader2,
  MapPin,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  claseEstatus,
  ESTATUS_PROYECTO,
  ESTATUS_PROYECTO_LABEL,
  formatBs,
  formatFecha,
} from '../lib/format';
import type { ListadoProyectos, Proyecto } from '../types';

interface Props {
  data?: ListadoProyectos;
  loading: boolean;
  busqueda: string;
  estatus: string;
  onBuscar: (value: string) => void;
  onEstatus: (value: string) => void;
  onPagina: (value: number) => void;
  onConsultar: (proyecto: Proyecto) => void;
  onNuevo: () => void;
  onSeguimiento: (proyecto: Proyecto) => void;
  puedeAdministrar?: boolean;
  onEliminar?: (proyecto: Proyecto) => void;
  onGeorreferenciar?: (proyecto: Proyecto) => void;
}

export function ProjectsTable({
  data,
  loading,
  busqueda,
  estatus,
  onBuscar,
  onEstatus,
  onPagina,
  onConsultar,
  onNuevo,
  onSeguimiento,
  puedeAdministrar = false,
  onEliminar,
  onGeorreferenciar,
}: Props) {
  const [texto, setTexto] = useState(busqueda);

  useEffect(() => {
    setTexto(busqueda);
  }, [busqueda]);

  const items = data?.items ?? [];
  const paginacion = data?.paginacion;

  return (
    <section
      id="proyectos"
      className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-cfg-900">Cartera de proyectos</h2>
          <p className="text-[11px] text-slate-500">
            Seguimiento físico-financiero y trazabilidad de cambios
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onBuscar(texto.trim());
            }}
            className="relative"
          >
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={texto}
              onChange={(event) => setTexto(event.target.value)}
              placeholder="Nombre o código…"
              className="w-48 rounded-lg border border-slate-200 py-1.5 pl-8 pr-2 text-xs outline-none focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100"
            />
          </form>
          <label className="relative">
            <SlidersHorizontal
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <select
              value={estatus}
              onChange={(event) => onEstatus(event.target.value)}
              className="rounded-lg border border-slate-200 py-1.5 pl-7 pr-6 text-xs outline-none focus:border-cfg-600"
            >
              <option value="">Todos los estatus</option>
              {ESTATUS_PROYECTO.map((item) => (
                <option key={item} value={item}>
                  {ESTATUS_PROYECTO_LABEL[item]}
                </option>
              ))}
            </select>
          </label>
          {puedeAdministrar && (
            <button
              type="button"
              onClick={onNuevo}
              className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cfg-700"
            >
              <FolderPlus size={14} /> Nuevo proyecto
            </button>
          )}
        </div>
      </header>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Cargando proyectos…
        </div>
      ) : items.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-cfg-50 text-cfg-700">
            <FolderPlus size={22} />
          </span>
          <p className="mt-3 text-sm font-semibold text-cfg-900">Sin proyectos registrados</p>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            No hay proyectos para los filtros seleccionados. Registre el primer proyecto para
            iniciar el seguimiento físico-financiero y la georreferenciación de la inversión.
          </p>
          {puedeAdministrar && (
            <button
              type="button"
              onClick={onNuevo}
              className="mt-4 rounded-lg bg-cfg-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cfg-700"
            >
              Registrar proyecto
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Proyecto</th>
                <th className="px-3 py-2.5 font-semibold">Territorio</th>
                <th className="px-3 py-2.5 font-semibold">Estatus</th>
                <th className="px-3 py-2.5 font-semibold">Avance</th>
                <th className="px-3 py-2.5 text-right font-semibold">Desembolsado</th>
                <th className="hidden px-3 py-2.5 font-semibold md:table-cell">Rendición</th>
                <th className="hidden px-3 py-2.5 font-semibold lg:table-cell">Actualizado</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((proyecto) => (
                <tr key={proyecto.id} className="transition hover:bg-cfg-50/50">
                  <td className="max-w-[260px] px-4 py-3">
                    <p className="truncate font-semibold text-cfg-900" title={proyecto.nombre}>
                      {proyecto.nombre}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {proyecto.codigo} · {proyecto.anio}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <p className="text-slate-700">{proyecto.municipio}</p>
                    <p className="text-[10px] text-slate-400">{proyecto.parroquia}</p>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${claseEstatus(
                        proyecto.estatus,
                      )}`}
                    >
                      {ESTATUS_PROYECTO_LABEL[proyecto.estatus] ?? proyecto.estatus}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-cfg-700"
                          style={{ width: `${Math.min(100, Number(proyecto.avance_pct ?? 0))}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-slate-600">
                        {Math.round(Number(proyecto.avance_pct ?? 0))}%
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right font-medium text-slate-700">
                    {formatBs(proyecto.monto_desembolsado)}
                  </td>
                  <td className="hidden px-3 py-3 md:table-cell">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${claseEstatus(
                        proyecto.rendicion,
                      )}`}
                    >
                      {proyecto.rendicion ?? 'PENDIENTE'}
                    </span>
                  </td>
                  <td className="hidden px-3 py-3 text-[10px] text-slate-500 lg:table-cell">
                    {formatFecha(proyecto.actualizado_en)}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onConsultar(proyecto)}
                        className="rounded-md border border-cfg-200 bg-cfg-50 px-2 py-1 text-[10px] font-semibold text-cfg-700 transition hover:border-cfg-600 hover:bg-cfg-100"
                      >
                        Consultar
                      </button>
                      {puedeAdministrar ? (
                        <button
                          type="button"
                          onClick={() => onSeguimiento(proyecto)}
                          className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-semibold text-cfg-700 transition hover:border-cfg-600 hover:bg-cfg-50"
                        >
                          Seguimiento
                        </button>
                      ) : null}
                      {puedeAdministrar && onGeorreferenciar ? (
                        <button
                          type="button"
                          onClick={() => onGeorreferenciar(proyecto)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:border-cfg-600 hover:bg-cfg-50"
                        >
                          <MapPin size={11} /> Georreferenciar
                        </button>
                      ) : null}
                      {puedeAdministrar && onEliminar ? (
                        <button
                          type="button"
                          onClick={() => onEliminar(proyecto)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[10px] font-semibold text-rose-700 transition hover:bg-rose-50"
                        >
                          <Trash2 size={11} /> Eliminar
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {paginacion && paginacion.total > 0 ? (
        <footer className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500">
          <span>
            {paginacion.total} proyecto(s) · página {paginacion.pagina} de{' '}
            {Math.max(paginacion.paginas, 1)}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              disabled={paginacion.pagina <= 1}
              onClick={() => onPagina(paginacion.pagina - 1)}
              className="rounded-md border border-slate-200 p-1 transition hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              disabled={paginacion.pagina >= paginacion.paginas}
              onClick={() => onPagina(paginacion.pagina + 1)}
              className="rounded-md border border-slate-200 p-1 transition hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </footer>
      ) : null}
    </section>
  );
}
