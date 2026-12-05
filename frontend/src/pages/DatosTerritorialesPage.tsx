import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clipboard,
  Database,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Save,
  Settings2,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { MapaCoropleticoTerritorio, normalizarMunicipio } from '../components/MapaCoropleticoTerritorio';
import { api, apiError } from '../lib/api';
import { SNIPPET_TERRITORIO_APPS_SCRIPT } from '../lib/territorioAppsScript';

type ClaveFuente = 'DATA COMUNAS' | 'COMUNAS CON CONSEJOS COMUNALES';

interface Fuente {
  clave: ClaveFuente;
  nombre: string;
  columnas: string[];
  total: number | null;
  actualizado_en: string | null;
  webhook_configurado: boolean;
}

interface ConteoMunicipio {
  nombre: string;
  total: number;
}

interface Resumen {
  totales: Record<ClaveFuente, number>;
  por_municipio: Record<ClaveFuente, ConteoMunicipio[]>;
  actualizado_en: string;
}

interface FilaTerritorio {
  id: string;
  datos: Record<string, string>;
  municipio: string;
  municipioNormalizado: string;
  sincronizado_google: boolean;
  actualizado_por: string | null;
  actualizado_en: string | null;
}

interface RespuestaFilas {
  items: FilaTerritorio[];
  total: number;
  limit: number;
  offset: number;
}

interface ConfiguracionFuente {
  clave_fuente: ClaveFuente;
  webhook_url: string;
  actualizado_en: string;
}

interface ComunaSeleccionada {
  valor: string;
  nombre: string;
  situr: string;
}

const LIMITE = 30;
const CLAVES: ClaveFuente[] = ['DATA COMUNAS', 'COMUNAS CON CONSEJOS COMUNALES'];

function fecha(value: string | null | undefined): string {
  if (!value) return 'sin datos';
  return new Date(value).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' });
}

function datosComuna(fila: FilaTerritorio): ComunaSeleccionada {
  const situr = (fila.datos['SITUR COMUNA'] ?? '').trim();
  const nombre = (fila.datos['NOMBRE COMUNA'] ?? '').trim();
  return { valor: situr || nombre, nombre: nombre || situr, situr };
}

interface TablaFuenteProps {
  clave: ClaveFuente;
  nombre: string;
  columnas: string[];
  busqueda: string;
  municipio: string;
  comuna?: string;
  puedeEditar: boolean;
  onEditar: (clave: ClaveFuente, fila: FilaTerritorio) => void;
  onSeleccionarComuna?: (fila: FilaTerritorio) => void;
}

function TablaFuente({ clave, nombre, columnas, busqueda, municipio, comuna, puedeEditar, onEditar, onSeleccionarComuna }: TablaFuenteProps) {
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    setPagina(1);
  }, [busqueda, municipio, comuna]);

  const consulta = useQuery<RespuestaFilas>({
    queryKey: ['datos-territoriales', 'filas', clave, busqueda, municipio, comuna ?? '', pagina],
    queryFn: async () => {
      const parametros = new URLSearchParams({
        clave,
        limit: String(LIMITE),
        offset: String((pagina - 1) * LIMITE),
      });
      if (busqueda.trim()) parametros.set('q', busqueda.trim());
      if (municipio.trim()) parametros.set('municipio', municipio.trim());
      if (comuna?.trim()) parametros.set('comuna', comuna.trim());
      return (await api.get<RespuestaFilas>(`/datos-territoriales/filas?${parametros.toString()}`)).data;
    },
  });

  const filas = consulta.data?.items ?? [];
  const total = consulta.data?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / LIMITE));

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <FileSpreadsheet size={15} className="text-emerald-700" />
          <div>
            <h3 className="text-xs font-bold text-cfg-900">{nombre}</h3>
            <p className="text-[10px] text-slate-500">
              {total.toLocaleString('es-VE')} filas coincidentes · {columnas.length} columnas · fuente pública
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {municipio && (
            <span className="rounded-full border border-cfg-200 bg-cfg-50 px-2 py-1 text-[10px] font-bold text-cfg-800">
              Consultando: {municipio}
            </span>
          )}
          {comuna && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-800">
              Comuna: {comuna}
            </span>
          )}
        </div>
      </header>

      {consulta.isLoading ? (
        <div className="flex items-center justify-center gap-2 p-12 text-xs text-slate-500"><Loader2 size={15} className="animate-spin" />Cargando lista…</div>
      ) : consulta.isError ? (
        <p className="p-8 text-center text-xs text-rose-600">No se pudo consultar esta fuente de datos.</p>
      ) : filas.length === 0 ? (
        <p className="p-10 text-center text-xs text-slate-500">No hay filas para los filtros seleccionados.</p>
      ) : (
        <>
          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full min-w-[1200px] text-left text-[11px]">
              <thead className="sticky top-0 bg-cfg-950 text-[9px] uppercase tracking-wide text-white">
                <tr>
                  {columnas.map((columna) => <th key={columna} className="px-3 py-2.5">{columna}</th>)}
                  <th className="px-3 py-2.5">Estado</th>
                  <th className="px-3 py-2.5">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filas.map((fila) => (
                  <tr key={fila.id} className="hover:bg-slate-50">
                    {columnas.map((columna) => (
                      <td key={columna} className="max-w-[220px] px-3 py-2 text-slate-700" title={fila.datos[columna] ?? ''}>
                        <span className="line-clamp-2 break-words [overflow-wrap:anywhere]">{fila.datos[columna] || '—'}</span>
                      </td>
                    ))}
                    <td className="px-3 py-2">
                      {fila.actualizado_por ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">Editada</span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Hoja</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {onSeleccionarComuna && (
                          <button
                            type="button"
                            onClick={() => onSeleccionarComuna(fila)}
                            className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            Ver consejos
                          </button>
                        )}
                        {puedeEditar && (
                          <button
                            type="button"
                            onClick={() => onEditar(clave, fila)}
                            className="rounded border border-cfg-300 px-2 py-1 text-[10px] font-semibold text-cfg-800 hover:bg-cfg-50"
                          >
                            Editar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[10px] text-slate-500">
            <span>{total.toLocaleString('es-VE')} registros coincidentes</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={pagina <= 1} onClick={() => setPagina((valor) => valor - 1)} className="rounded border border-slate-200 px-2 py-1 disabled:opacity-40">Anterior</button>
              <span>{pagina} / {paginas}</span>
              <button type="button" disabled={pagina >= paginas} onClick={() => setPagina((valor) => valor + 1)} className="rounded border border-slate-200 px-2 py-1 disabled:opacity-40">Siguiente</button>
            </div>
          </footer>
        </>
      )}
    </section>
  );
}

export function DatosTerritorialesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [busqueda, setBusqueda] = useState('');
  const [municipio, setMunicipio] = useState('');
  const [comuna, setComuna] = useState<ComunaSeleccionada | null>(null);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [editando, setEditando] = useState<{ clave: ClaveFuente; fila: FilaTerritorio } | null>(null);
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const [configAbierta, setConfigAbierta] = useState(false);
  const [configClave, setConfigClave] = useState<ClaveFuente>('DATA COMUNAS');
  const [configUrl, setConfigUrl] = useState('');
  const [copiado, setCopiado] = useState(false);

  const fuentesQuery = useQuery<Fuente[]>({
    queryKey: ['datos-territoriales', 'fuentes'],
    queryFn: async () => (await api.get<Fuente[]>('/datos-territoriales/fuentes')).data,
  });
  const resumenQuery = useQuery<Resumen>({
    queryKey: ['datos-territoriales', 'resumen'],
    queryFn: async () => (await api.get<Resumen>('/datos-territoriales/resumen')).data,
    refetchInterval: 60_000,
  });
  const configQuery = useQuery<ConfiguracionFuente[]>({
    queryKey: ['datos-territoriales', 'config'],
    queryFn: async () => (await api.get<ConfiguracionFuente[]>('/datos-territoriales/config')).data,
  });

  const sincronizar = useMutation({
    mutationFn: async () => (await api.post<{ total: number }>('/datos-territoriales/sincronizar')).data,
    onSuccess: async (respuesta) => {
      setError('');
      setMensaje(`Fuentes sincronizadas: ${respuesta.total.toLocaleString('es-VE')} filas.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['datos-territoriales'] }),
      ]);
    },
    onError: (err) => {
      setMensaje('');
      setError(apiError(err));
    },
  });

  const guardarFila = useMutation({
    mutationFn: async ({ clave: fuente, id, campos }: { clave: ClaveFuente; id: string; campos: Array<{ campo: string; valor: string }> }) =>
      (await api.patch(`/datos-territoriales/filas/${id}`, { clave: fuente, campos })).data,
    onSuccess: async () => {
      setMensaje('Cambio enviado y guardado correctamente.');
      setError('');
      setEditando(null);
      setBorrador({});
      await queryClient.invalidateQueries({ queryKey: ['datos-territoriales'] });
    },
    onError: (err) => {
      setMensaje('');
      setError(apiError(err));
    },
  });

  const guardarWebhook = useMutation({
    mutationFn: async () => (await api.post('/datos-territoriales/config', { clave: configClave, url: configUrl })).data,
    onSuccess: async () => {
      setMensaje('Webhook configurado.');
      setError('');
      setConfigAbierta(false);
      await queryClient.invalidateQueries({ queryKey: ['datos-territoriales'] });
    },
    onError: (err) => {
      setMensaje('');
      setError(apiError(err));
    },
  });

  const columnasEdicion = editando
    ? fuentesQuery.data?.find((item) => item.clave === editando.clave)?.columnas ?? []
    : [];

  function totalEnMunicipio(fuente: ClaveFuente): number {
    if (!municipio) return 0;
    const normalizado = normalizarMunicipio(municipio);
    return resumenQuery.data?.por_municipio[fuente].find(
      (item) => normalizarMunicipio(item.nombre) === normalizado,
    )?.total ?? 0;
  }

  useEffect(() => {
    if (configAbierta) {
      setConfigUrl(configQuery.data?.find((item) => item.clave_fuente === configClave)?.webhook_url ?? '');
      setCopiado(false);
    }
  }, [configAbierta, configClave, configQuery.data]);

  function abrirEditor(fuente: ClaveFuente, fila: FilaTerritorio) {
    setEditando({ clave: fuente, fila });
    setBorrador({ ...fila.datos });
    setMensaje('');
    setError('');
  }

  function guardarEdicion() {
    if (!editando) return;
    const campos = columnasEdicion
      .filter((campo) => (borrador[campo] ?? '') !== (editando.fila.datos[campo] ?? ''))
      .map((campo) => ({ campo, valor: borrador[campo] ?? '' }));
    if (campos.length === 0) {
      setMensaje('No hay cambios para guardar.');
      setEditando(null);
      return;
    }
    guardarFila.mutate({ clave: editando.clave, id: editando.fila.id, campos });
  }

  function seleccionarMunicipio(nombre: string) {
    const normalizado = normalizarMunicipio(nombre);
    if (normalizarMunicipio(municipio) === normalizado) {
      setMunicipio('');
      setComuna(null);
      return;
    }
    const encontrado = CLAVES.flatMap((fuente) => resumenQuery.data?.por_municipio[fuente] ?? []).find(
      (item) => normalizarMunicipio(item.nombre) === normalizado,
    );
    setMunicipio(encontrado?.nombre ?? nombre);
    setComuna(null);
    setBusqueda('');
    setEditando(null);
    setMensaje('');
    setError('');
  }

  function seleccionarComuna(fila: FilaTerritorio) {
    setComuna(datosComuna(fila));
    setMensaje('');
    setError('');
  }

  async function copiarSnippet() {
    try {
      await navigator.clipboard.writeText(SNIPPET_TERRITORIO_APPS_SCRIPT);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-cfg-100 text-cfg-800">
              <Database size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-cfg-900">Datos territoriales</h2>
              <p className="mt-0.5 max-w-3xl text-[11px] text-slate-500">
                Las dos hojas públicas de Google Sheets son la fuente de verdad. Los cambios se envían con firma HMAC al Apps
                Script de cada hoja y luego se guardan en la base como espejo.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void fuentesQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={13} className={fuentesQuery.isFetching ? 'animate-spin' : ''} />
              Recargar
            </button>
            <button
              type="button"
              onClick={() => sincronizar.mutate()}
              disabled={sincronizar.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cfg-800 px-3 py-2 text-xs font-semibold text-white hover:bg-cfg-700 disabled:opacity-60"
            >
              {sincronizar.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              Sincronizar ahora
            </button>
            {user?.rol === 'SUPER_ADMIN' && (
              <button
                type="button"
                onClick={() => setConfigAbierta(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cfg-300 bg-cfg-50 px-3 py-2 text-xs font-semibold text-cfg-800 hover:bg-cfg-100"
              >
                <Settings2 size={14} />
                Configurar webhooks
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 grid gap-2 lg:grid-cols-2">
          {CLAVES.map((fuente) => {
            const definicion = fuentesQuery.data?.find((item) => item.clave === fuente);
            const conteos = resumenQuery.data?.por_municipio[fuente] ?? [];
            return (
              <article key={fuente} className="rounded-lg border border-slate-200/70 bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-cfg-800">{definicion?.nombre ?? fuente}</p>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-slate-500">Filas vigentes</p>
                    <p className="mt-0.5 text-lg font-extrabold text-cfg-900">{(resumenQuery.data?.totales[fuente] ?? 0).toLocaleString('es-VE')}</p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-slate-500">Municipios</p>
                    <p className="mt-0.5 text-lg font-extrabold text-cfg-900">{conteos.length}</p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-slate-500">Webhook</p>
                    <p className={`mt-0.5 text-xs font-bold ${definicion?.webhook_configurado ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {definicion?.webhook_configurado ? 'Configurado' : 'Pendiente'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-wide text-slate-500">Última carga</p>
                    <p className="mt-0.5 text-[11px] font-bold text-cfg-900">{fecha(definicion?.actualizado_en)}</p>
                  </div>
                </div>
                {municipio && (
                  <p className="mt-2 text-[10px] font-semibold text-cfg-700">
                    En {municipio}: {totalEnMunicipio(fuente).toLocaleString('es-VE')} filas
                  </p>
                )}
              </article>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            value={busqueda}
            onChange={(event) => setBusqueda(event.target.value)}
            placeholder="Buscar en ambas listas…"
            className="min-w-0 flex-1 rounded-md border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-cfg-600 sm:w-72"
          />
          {municipio && (
            <button
              type="button"
              onClick={() => {
                setMunicipio('');
                setComuna(null);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-cfg-300 bg-cfg-50 px-2 py-1.5 text-[11px] font-semibold text-cfg-800"
            >
              {municipio}
              <X size={12} />
            </button>
          )}
          {comuna && (
            <button
              type="button"
              onClick={() => setComuna(null)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-800"
            >
              Comuna: {comuna.nombre || comuna.situr}
              <X size={12} />
            </button>
          )}
        </div>

        {municipio && (
          <div className="mt-3 rounded-lg border border-cfg-200 bg-cfg-50 px-3 py-2 text-[11px] text-cfg-900">
            <span className="font-bold">Municipio sincronizado: {municipio}.</span>{' '}
            Ambos mapas resaltan el mismo municipio, hacen zoom sobre él y ambas listas están siendo consultadas con ese filtro.
          </div>
        )}

        {comuna && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
            <span className="font-bold">Comuna seleccionada: {comuna.nombre || comuna.situr}.</span>{' '}
            La lista de COMUNAS CON CONSEJOS COMUNALES muestra los consejos comunales de esa comuna.
          </div>
        )}

        {(mensaje || error) && (
          <div className={`mt-3 flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`}>
            {error ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
            {error || mensaje}
          </div>
        )}
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <MapaCoropleticoTerritorio
          titulo="Filas de DATA COMUNAS por municipio"
          conteos={resumenQuery.data?.por_municipio['DATA COMUNAS'] ?? []}
          seleccion={municipio}
          onSeleccionar={seleccionarMunicipio}
          cargando={resumenQuery.isFetching}
        />
        <MapaCoropleticoTerritorio
          titulo="Filas de COMUNAS CON CONSEJOS COMUNALES por municipio"
          conteos={resumenQuery.data?.por_municipio['COMUNAS CON CONSEJOS COMUNALES'] ?? []}
          seleccion={municipio}
          onSeleccionar={seleccionarMunicipio}
          cargando={resumenQuery.isFetching}
        />
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2 px-1">
          <FileSpreadsheet size={15} className="text-emerald-700" />
          <h3 className="text-xs font-bold uppercase tracking-wide text-cfg-900">Listas por fuente</h3>
          <span className="text-[10px] text-slate-500">cada lista conserva su paginación </span>
        </div>
        {CLAVES.map((fuente) => {
          const definicion = fuentesQuery.data?.find((item) => item.clave === fuente);
          return (
            <TablaFuente
              key={fuente}
              clave={fuente}
              nombre={definicion?.nombre ?? fuente}
              columnas={definicion?.columnas ?? []}
              busqueda={busqueda}
              municipio={municipio}
              comuna={fuente === 'COMUNAS CON CONSEJOS COMUNALES' ? comuna?.valor : undefined}
              puedeEditar={user?.rol === 'SUPER_ADMIN'}
              onEditar={abrirEditor}
              onSeleccionarComuna={fuente === 'DATA COMUNAS' ? seleccionarComuna : undefined}
            />
          );
        })}
      </section>

      {editando && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/50 p-3" role="dialog" aria-modal="true">
          <div className="max-h-[92vh] w-full max-w-4xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-cfg-900">Editar fila · {editando.clave}</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">El cambio se escribe primero en Google Sheets y luego en la base de datos.</p>
              </div>
              <button type="button" onClick={() => setEditando(null)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Cerrar editor">
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {columnasEdicion.map((columna) => (
                <label key={columna} className="flex min-w-0 flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {columna}
                  <input
                    value={borrador[columna] ?? ''}
                    onChange={(event) => setBorrador((actual) => ({ ...actual, [columna]: event.target.value }))}
                    maxLength={2000}
                    className="rounded-md border border-slate-200 px-2 py-1.5 text-[11px] font-normal normal-case tracking-normal text-slate-800 outline-none focus:border-cfg-600"
                  />
                </label>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => setEditando(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cancelar</button>
              <button
                type="button"
                onClick={guardarEdicion}
                disabled={guardarFila.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cfg-800 px-4 py-2 text-xs font-semibold text-white hover:bg-cfg-700 disabled:opacity-60"
              >
                {guardarFila.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Guardar en la hoja
              </button>
            </div>
          </div>
        </div>
      )}

      {configAbierta && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/50 p-3" role="dialog" aria-modal="true">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-cfg-900">Configuración de webhooks territoriales</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">Cada hoja necesita su propia URL de Apps Script desplegada como Web app.</p>
              </div>
              <button type="button" onClick={() => setConfigAbierta(false)} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Cerrar configuración">
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Fuente
                <select
                  value={configClave}
                  onChange={(event) => setConfigClave(event.target.value as ClaveFuente)}
                  className="rounded-md border border-slate-200 px-2 py-2 text-xs font-normal normal-case tracking-normal text-slate-800"
                >
                  {CLAVES.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <span className={`mb-2 text-[11px] font-semibold ${configUrl ? 'text-emerald-700' : 'text-amber-700'}`}>
                {configUrl ? 'Configurado' : 'Pendiente'}
              </span>
            </div>
            <label className="mt-3 flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              URL del Web app (https://script.google.com/.../exec)
              <input
                value={configUrl}
                onChange={(event) => setConfigUrl(event.target.value)}
                maxLength={500}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="rounded-md border border-slate-200 px-2 py-2 text-xs font-normal normal-case tracking-normal text-slate-800 outline-none focus:border-cfg-600"
              />
            </label>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => guardarWebhook.mutate()}
                disabled={guardarWebhook.isPending || !configUrl.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cfg-800 px-4 py-2 text-xs font-semibold text-white hover:bg-cfg-700 disabled:opacity-60"
              >
                {guardarWebhook.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Guardar webhook
              </button>
            </div>
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-cfg-900">Snippet de Apps Script</p>
                <button type="button" onClick={() => void copiarSnippet()} className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100">
                  <Clipboard size={12} />
                  {copiado ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <p className="mt-1 text-[10px] text-slate-500">
                En cada hoja: Extensiones → Apps Script, pegue el código, configure la propiedad <code>SECRETO_WEBHOOK</code> con el mismo valor de <code>GOOGLE_SHEET_WEBHOOK_SECRET</code>, despliegue como Web app y pegue la URL aquí.
              </p>
              <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-[10px] leading-relaxed text-slate-100">{SNIPPET_TERRITORIO_APPS_SCRIPT}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
