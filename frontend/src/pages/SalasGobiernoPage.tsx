import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Mail,
  MapPin,
  Phone,
  Search,
  Users,
  X,
} from "lucide-react";
import { api } from "../lib/api";

interface SalaGobierno {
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

interface SalasResponse {
  items: SalaGobierno[];
  total: number;
  pagina: number;
  limite: number;
  paginas: number;
}

function decodeMuni(s: string) {
  try {
    return s
      .replace(/MP\.\s*/i, "")
      .replace(/PQ\.\s*/i, "")
      .replace(/EDO\.\s*/i, "")
      .trim();
  } catch {
    return s;
  }
}

function SalaDetalleModal({
  sala,
  onClose,
}: {
  sala: SalaGobierno | null;
  onClose: () => void;
}) {
  if (!sala) return null;
  return (
    <div
      className="fixed inset-0 z-[10000] flex items-start justify-center overflow-y-auto bg-black/40 p-3 backdrop-blur-[2px] sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="relative my-3 flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl sm:my-4 sm:max-h-[calc(100dvh-2rem)]">
        {/* Header */}
        <div className="flex shrink-0 items-start gap-4 rounded-t-2xl bg-gradient-to-r from-cfg-950 to-cfg-800 p-5 text-white">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
            <Building2 size={22} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-white/60">Sala de Gobierno Popular</p>
            <h2 className="text-base font-bold leading-snug">{sala.nombre_comuna}</h2>
            <p className="mt-0.5 text-xs text-white/70">
              {decodeMuni(sala.municipio)} · {decodeMuni(sala.parroquia)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            <Campo label="Código Comunal" value={sala.cod_com} />
            <Campo label="CO. SITUR" value={sala.co_situr} />
            <Campo label="Capacidad (personas)" value={sala.capacidad != null ? String(sala.capacidad) : "—"} />
            <Campo label="Estado" value={sala.estado} />
            <Campo label="Municipio N°" value={String(sala.mun)} />
            <Campo label="Parroquia N°" value={String(sala.paq)} />
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-3">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Ubicación</h3>
            <div className="flex items-start gap-2 text-sm text-slate-800">
              <MapPin size={15} className="mt-0.5 shrink-0 text-cfg-700" />
              <span>{sala.direccion || "—"}</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-3">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Responsable</h3>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <div className="flex items-center gap-2 text-sm text-slate-800">
                <Users size={14} className="shrink-0 text-cfg-700" />
                <span>{sala.responsable || "—"}</span>
              </div>
              <Campo label="Cédula" value={sala.cedula} inline />
              <div className="flex items-center gap-2 text-sm text-slate-800">
                <Phone size={14} className="shrink-0 text-cfg-700" />
                <span>{sala.telefono || sala.telefono_recibido || "—"}</span>
              </div>
              {sala.correo && (
                <div className="flex items-center gap-2 text-sm text-slate-800">
                  <Mail size={14} className="shrink-0 text-cfg-700" />
                  <a href={`mailto:${sala.correo}`} className="text-cfg-700 hover:underline truncate">
                    {sala.correo}
                  </a>
                </div>
              )}
            </div>
          </div>

          {sala.observacion && sala.observacion.trim() && (
            <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
              <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600 mb-1">Observación</p>
              <p className="text-sm text-amber-900 whitespace-pre-wrap">{sala.observacion}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Campo({
  label,
  value,
  inline,
}: {
  label: string;
  value: string;
  inline?: boolean;
}) {
  if (inline) {
    return (
      <p className="text-sm text-slate-700">
        <span className="font-medium text-slate-500">{label}: </span>
        {value || "—"}
      </p>
    );
  }
  return (
    <div>
      <p className="text-[9px] uppercase tracking-wider text-slate-400">{label}</p>
      <p className="text-sm font-medium text-slate-800">{value || "—"}</p>
    </div>
  );
}

export function SalasGobiernoPage() {
  const [q, setQ] = useState("");
  const [municipio, setMunicipio] = useState("");
  const [pagina, setPagina] = useState(1);
  const [seleccionada, setSeleccionada] = useState<SalaGobierno | null>(null);

  const LIMITE = 20;

  const params = useMemo(
    () => ({ q: q || undefined, municipio: municipio || undefined, page: pagina, limit: LIMITE }),
    [q, municipio, pagina],
  );

  const { data, isLoading } = useQuery<SalasResponse>({
    queryKey: ["salas-gobierno", params],
    queryFn: async () => (await api.get<SalasResponse>("/salas-gobierno", { params })).data,
  });

  const { data: municipios } = useQuery<string[]>({
    queryKey: ["salas-gobierno-municipios"],
    queryFn: async () => (await api.get<string[]>("/salas-gobierno/municipios")).data,
  });

  function cambiarFiltro(fn: () => void) {
    setPagina(1);
    fn();
  }

  const total = data?.total ?? 0;
  const paginas = data?.paginas ?? 1;
  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      {/* Encabezado */}
      <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-cfg-100 text-cfg-800">
              <Building2 size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-cfg-900">Base de Datos: Salas de Gobierno Popular</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Registro de Salas de Gobierno del Estado Mérida · {total} registros
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {/* Filtro municipio */}
            <select
              value={municipio}
              onChange={(e) => cambiarFiltro(() => setMunicipio(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm focus:border-cfg-600 focus:outline-none focus:ring-2 focus:ring-cfg-100"
            >
              <option value="">Todos los municipios</option>
              {(municipios ?? []).map((m) => (
                <option key={m} value={m}>{decodeMuni(m)}</option>
              ))}
            </select>

            {/* Búsqueda */}
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => cambiarFiltro(() => setQ(e.target.value))}
                placeholder="Buscar por comuna, responsable, código..."
                className="w-full max-w-full rounded-lg border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-700 shadow-sm focus:border-cfg-600 focus:outline-none focus:ring-2 focus:ring-cfg-100 sm:w-72"
              />
              {q && (
                <button
                  onClick={() => cambiarFiltro(() => setQ(""))}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Tabla */}
      <section className="rounded-xl border border-slate-200/70 bg-white shadow-card">
        <div className="overflow-x-auto rounded-xl">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="bg-gradient-to-r from-cfg-950 to-cfg-800 text-[10px] uppercase tracking-wide text-white">
              <tr>
                <th className="px-4 py-3">N°</th>
                <th className="px-4 py-3">Municipio</th>
                <th className="px-4 py-3">Parroquia</th>
                <th className="px-4 py-3">Nombre de la Comuna / Sala</th>
                <th className="px-4 py-3">Código Comunal</th>
                <th className="px-4 py-3">Responsable</th>
                <th className="px-4 py-3 text-center">Capacidad</th>
                <th className="px-4 py-3 text-center">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-cfg-300 border-t-cfg-700" />
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[11px] text-slate-400">
                    No se encontraron registros
                  </td>
                </tr>
              ) : (
                items.map((sala, idx) => (
                  <tr
                    key={`${sala.cod_com}-${idx}`}
                    className="cursor-pointer transition hover:bg-cfg-50"
                    onClick={() => setSeleccionada(sala)}
                  >
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-400">{sala.nro}</td>
                    <td className="px-4 py-3 font-medium text-slate-700">{decodeMuni(sala.municipio)}</td>
                    <td className="px-4 py-3 text-slate-600">{decodeMuni(sala.parroquia)}</td>
                    <td className="max-w-[260px] break-words px-4 py-3 font-semibold text-cfg-900">{sala.nombre_comuna}</td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{sala.cod_com}</td>
                    <td className="max-w-[180px] truncate px-4 py-3 text-slate-600">{sala.responsable || "—"}</td>
                    <td className="px-4 py-3 text-center">
                      {sala.capacidad != null ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-cfg-100 px-2 py-0.5 text-[10px] font-bold text-cfg-800">
                          <Users size={9} />
                          {sala.capacidad}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setSeleccionada(sala); }}
                        className="rounded-lg bg-cfg-800 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-cfg-700"
                      >
                        Ver campos
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        {paginas > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
            <p className="text-[11px] text-slate-500">
              Mostrando {(pagina - 1) * LIMITE + 1}–{Math.min(pagina * LIMITE, total)} de {total}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                disabled={pagina === 1}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft size={14} />
              </button>
              {Array.from({ length: Math.min(paginas, 7) }, (_, i) => {
                const p = pagina <= 4 ? i + 1 : pagina - 3 + i;
                if (p < 1 || p > paginas) return null;
                return (
                  <button
                    key={p}
                    onClick={() => setPagina(p)}
                    className={`flex h-7 w-7 items-center justify-center rounded-lg border text-[11px] font-semibold ${
                      p === pagina
                        ? "border-cfg-700 bg-cfg-800 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
              <button
                onClick={() => setPagina((p) => Math.min(paginas, p + 1))}
                disabled={pagina === paginas}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>

      <SalaDetalleModal sala={seleccionada} onClose={() => setSeleccionada(null)} />
    </div>
  );
}
