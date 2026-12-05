import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Eye,
  FileSearch,
  FileSpreadsheet,
  FolderKanban,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { AlertsPanel } from '../components/AlertsPanel';
import { CreateProjectModal } from '../components/CreateProjectModal';
import { ExpedienteVentanaModal } from '../components/ExpedienteVentanaModal';
import { GoogleSheetSyncModal } from '../components/GoogleSheetSyncModal';
import { GoogleSheetProjectsTable } from '../components/GoogleSheetProjectsTable';
import { KpiCard } from '../components/KpiCard';
import { MapPanel } from '../components/MapPanel';
import { MapaCoropleticoProyectos } from '../components/MapaCoropleticoProyectos';
import { normalizarMunicipio } from '../components/MapaCoropleticoTerritorio';
import { ProjectsTable } from '../components/ProjectsTable';
import { SeguimientoModal } from '../components/SeguimientoModal';
import { api, apiError } from '../lib/api';
import {
  ROLES_CONSULTOR,
  formatBs,
  formatNumero,
  formatPorcentaje,
  normalizarTerritorio,
  ROL_LABEL,
} from '../lib/format';
import {
  COLUMNAS_TABLA_EXPEDIENTES,
  claseEstatusSincronizado,
  valorVariableSincronizada,
} from '../lib/variablesSincronizadas';
import type {
  AlertasGoogleSheetResumen,
  ConsejoProps,
  ExpedienteGoogleSheet,
  GeoCollection,
  GoogleSheetProyectosResumen,
  HeatProps,
  Kpis,
  ListadoProyectos,
  Municipio,
  ObjetivoMapa,
  Parroquia,
  Proyecto,
  SalaProps,
} from '../types';

type NumeroFiltro = number | '';

function valorCampoExpediente(expediente: ExpedienteGoogleSheet, nombre: string): string {
  const buscado = normalizarTerritorio(nombre);
  return (
    expediente.campos?.find(
      (campo) => normalizarTerritorio(campo.campo) === buscado && (campo.valor || '').trim(),
    )?.valor?.trim() ?? ''
  );
}

export function ProyectosPage() {
  const { user } = useAuth();
  const puedeAdministrar = user?.rol === 'SUPER_ADMIN';
  const puedeActualizarDatos = Boolean(user);
  const puedeEditarExpediente = puedeAdministrar || user?.rol === 'ADMIN_CFG';
  const esConsultor = ROLES_CONSULTOR.includes(user?.rol as (typeof ROLES_CONSULTOR)[number]);
  const puedeConsultarDatos =
    puedeAdministrar || user?.rol === 'ADMIN_CFG' || esConsultor;
  const queryClient = useQueryClient();

  const [municipioId, setMunicipioId] = useState<NumeroFiltro>(() =>
    user?.rol === 'COORDINADOR_MUNICIPAL' && user?.municipio_id ? user.municipio_id : '',
  );
  const [parroquiaId, setParroquiaId] = useState<NumeroFiltro>('');
  const [anio, setAnio] = useState<NumeroFiltro>('');
  const [pagina, setPagina] = useState(1);
  const [busqueda, setBusqueda] = useState('');
  const [estatusProyecto, setEstatusProyecto] = useState('');
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [seleccionado, setSeleccionado] = useState<Proyecto | null>(null);
  const [geoProyecto, setGeoProyecto] = useState<Proyecto | null>(null);
  const [geoLat, setGeoLat] = useState('');
  const [geoLon, setGeoLon] = useState('');
  const [geoGuardando, setGeoGuardando] = useState(false);
  const [geoError, setGeoError] = useState('');

  // Estados de consulta y ventana detallada
  const [consultaTerm, setConsultaTerm] = useState('');
  const [consultaTablaSheet, setConsultaTablaSheet] = useState<string>();
  const [consultaRes, setConsultaRes] = useState<any>(null);
  const [consultaError, setConsultaError] = useState<string | null>(null);
  const [avisoActualizacion, setAvisoActualizacion] = useState<string | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [municipioConsultaNombre, setMunicipioConsultaNombre] = useState<string>();
  const [focoMapa, setFocoMapa] = useState(0);
  const [objetivoMapa, setObjetivoMapa] = useState<ObjetivoMapa | null>(null);
  const [focoObjetivoMapa, setFocoObjetivoMapa] = useState(0);

  // Estados para modales de ventana y sincronización
  const [ventanaAbierta, setVentanaAbierta] = useState(false);
  const [ventanaExpediente, setVentanaExpediente] = useState<ExpedienteGoogleSheet | null>(null);
  const [ventanaProyecto, setVentanaProyecto] = useState<Proyecto | null>(null);
  const [syncModalAbierto, setSyncModalAbierto] = useState(false);

  const municipiosQuery = useQuery<Municipio[]>({
    queryKey: ['municipios'],
    queryFn: async () => (await api.get<Municipio[]>('/territorio/municipios')).data,
  });

  const municipios = useMemo(() => {
    const lista = municipiosQuery.data ?? [];
    if (user?.rol === 'COORDINADOR_MUNICIPAL' && user?.municipio_id) {
      return lista.filter((m) => m.id === user.municipio_id);
    }
    return lista;
  }, [municipiosQuery.data, user]);

  const municipioNombreSeleccionado = useMemo(() => {
    if (!municipioId) return undefined;
    return municipios.find((m) => m.id === municipioId)?.nombre;
  }, [municipios, municipioId]);

  const nombreMunicipioMapas = municipioConsultaNombre ?? municipioNombreSeleccionado;

  const parroquiasQuery = useQuery<Parroquia[]>({
    queryKey: ['parroquias', municipioId],
    queryFn: async () =>
      (
        await api.get<Parroquia[]>('/territorio/parroquias', {
          params: { municipio_id: municipioId || undefined },
        })
      ).data,
    enabled: Boolean(municipioId),
  });

  const paramsBase = useMemo(
    () => ({
      municipio_id: municipioId || undefined,
      parroquia_id: parroquiaId || undefined,
      anio: anio || undefined,
    }),
    [municipioId, parroquiaId, anio],
  );

  const kpisQuery = useQuery<Kpis>({
    queryKey: ['kpis', paramsBase],
    queryFn: async () => (await api.get<Kpis>('/dashboard/kpis', { params: paramsBase })).data,
  });

  const sheetAlertasQuery = useQuery<AlertasGoogleSheetResumen>({
    queryKey: ['google-sheet-alertas-kpi', municipioNombreSeleccionado],
    queryFn: async () =>
      (
        await api.get<AlertasGoogleSheetResumen>('/google-sheet/alertas', {
          params: { municipio: municipioNombreSeleccionado },
        })
      ).data,
    enabled: puedeConsultarDatos,
  });

  const salasQuery = useQuery<GeoCollection<SalaProps>>({
    queryKey: ['geo-salas', municipioId, parroquiaId],
    queryFn: async () =>
      (
        await api.get<GeoCollection<SalaProps>>('/geo/salas', {
          params: {
            municipio_id: municipioId || undefined,
            parroquia_id: parroquiaId || undefined,
          },
        })
      ).data,
  });

  const consejosQuery = useQuery<GeoCollection<ConsejoProps>>({
    queryKey: ['geo-consejos', municipioId, parroquiaId],
    queryFn: async () =>
      (
        await api.get<GeoCollection<ConsejoProps>>('/geo/consejos-comunales', {
          params: {
            municipio_id: municipioId || undefined,
            parroquia_id: parroquiaId || undefined,
          },
        })
      ).data,
  });

  const heatmapQuery = useQuery<GeoCollection<HeatProps>>({
    queryKey: ['geo-heatmap', paramsBase],
    queryFn: async () =>
      (
        await api.get<GeoCollection<HeatProps>>('/geo/inversion/heatmap', {
          params: paramsBase,
        })
      ).data,
  });

  const territorioQuery = useQuery<GoogleSheetProyectosResumen>({
    queryKey: ['proyectos-por-territorio', 'pagina-proyectos', parroquiaId, anio],
    queryFn: async () =>
      (
        await api.get<GoogleSheetProyectosResumen>('/google-sheet/dashboard-resumen', {
          params: {
            parroquia_id: parroquiaId || undefined,
            anio: anio || undefined,
          },
        })
      ).data,
    refetchInterval: 60_000,
  });

  const proyectosQuery = useQuery<ListadoProyectos>({
    queryKey: [
      'proyectos',
      paramsBase.municipio_id,
      paramsBase.parroquia_id,
      paramsBase.anio,
      busqueda,
      estatusProyecto,
      pagina,
    ],
    queryFn: async () =>
      (
        await api.get<ListadoProyectos>('/proyectos', {
          params: {
            ...paramsBase,
            q: busqueda || undefined,
            estatus: estatusProyecto || undefined,
            page: pagina,
            limit: 12,
          },
        })
      ).data,
  });

  const actualizarDatos = useMutation({
    mutationFn: async () => {
      const respuesta = await api.post<{
        total: number;
        municipios: number;
        consultas: number;
      }>('/google-sheet/actualizar', {});
      return respuesta.data;
    },
    onSuccess: async (datos) => {
      await queryClient.invalidateQueries();
      if (consultaTerm.trim()) {
        await buscarConsulta({ preventDefault: () => {} } as React.FormEvent);
      }
      setAvisoActualizacion(
        `Datos actualizados: ${datos.total} registros, ${datos.municipios} municipios y ${datos.consultas} consultas.`,
      );
    },
    onError: (err: unknown) => {
      setAvisoActualizacion(null);
      setConsultaError(apiError(err));
    },
  });

  const kpis = kpisQuery.data;
  const totalCC = kpis?.cc.total ?? 0;
  const cargandoMapa = salasQuery.isLoading || consejosQuery.isLoading || heatmapQuery.isLoading;

  function refrescar() {
    void queryClient.invalidateQueries();
  }

  async function eliminarProyecto(proyecto: Proyecto) {
    if (
      !window.confirm(
        `¿Eliminar definitivamente el proyecto ${proyecto.codigo} · ${proyecto.nombre}? Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }
    try {
      await api.delete(`/proyectos/${proyecto.id}`);
      refrescar();
    } catch (err) {
      window.alert(apiError(err));
    }
  }

  function abrirGeorreferencia(proyecto: Proyecto) {
    setGeoProyecto(proyecto);
    setGeoLat('');
    setGeoLon('');
    setGeoError('');
  }

  async function guardarGeorreferencia(event: React.FormEvent) {
    event.preventDefault();
    if (!geoProyecto) return;
    const latitud = Number(geoLat);
    const longitud = Number(geoLon);
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) {
      setGeoError('Ingrese coordenadas válidas.');
      return;
    }
    setGeoGuardando(true);
    setGeoError('');
    try {
      await api.patch(`/proyectos/${geoProyecto.id}/georreferencia`, {
        latitud,
        longitud,
        geom_fuente: 'CAMPO',
      });
      setGeoProyecto(null);
      refrescar();
    } catch (err) {
      setGeoError(apiError(err));
    } finally {
      setGeoGuardando(false);
    }
  }

  function cambiarMunicipio(v: string) {
    setMunicipioConsultaNombre(undefined);
    setObjetivoMapa(null);
    setMunicipioId(v ? Number(v) : '');
    setParroquiaId('');
    setPagina(1);
    setFocoMapa((foco) => foco + 1);
    setFocoObjetivoMapa((foco) => foco + 1);
  }

  function cambiarParroquia(v: string) {
    setParroquiaId(v ? Number(v) : '');
    setPagina(1);
  }

  async function buscarConsulta(e: React.FormEvent) {
    e.preventDefault();
    const t = consultaTerm.trim();
    if (t.length < 2) {
      setConsultaError('Ingrese al menos 2 caracteres');
      return;
    }
    setConsultaTablaSheet(t);
    setConsultando(true);
    setConsultaError(null);
    setAvisoActualizacion(null);
    setConsultaRes(null);
    try {
      const [local, remoteSheet] = await Promise.allSettled([
        api.get('/opp/consulta', { params: { q: t } }),
        puedeConsultarDatos
          ? api.get<any>('/google-sheet/expedientes', { params: { q: t, limit: 30 } })
          : Promise.resolve({ data: { items: [] } }),
      ]);
      const res: any = { tipo: 'unificado', comuna: null, consejo: null, proyectos: [], expedientes: [] };
      if (local.status === 'fulfilled') {
        res.comuna = local.value.data.comuna;
        res.consejo = local.value.data.consejo;
        res.proyectos = local.value.data.proyectos || [];
        if (local.value.data.expedientes && local.value.data.expedientes.length > 0) {
          res.expedientes = local.value.data.expedientes;
        }
      }
      if (remoteSheet.status === 'fulfilled' && remoteSheet.value.data?.items) {
        res.expedientes = remoteSheet.value.data.items;
      }

      if (
        res.proyectos.length === 0 &&
        (!res.expedientes || res.expedientes.length === 0) &&
        !res.comuna &&
        !res.consejo
      ) {
        setConsultaError('Sin resultados en el sistema ni en los expedientes de Google Sheet');
      } else {
        setConsultaRes(res);

        const consultaNormalizada = normalizarTerritorio(t);
        const nombreConsejo = normalizarTerritorio(res.consejo?.nombre);
        const codigoConsejo = normalizarTerritorio(res.consejo?.codigo_situr);
        const consejoDirecto =
          Boolean(res.consejo) &&
          (nombreConsejo === consultaNormalizada ||
            codigoConsejo === consultaNormalizada ||
            (consultaNormalizada.length >= 4 && nombreConsejo.includes(consultaNormalizada)));

        let objetivo: ObjetivoMapa | null = null;
        if (consejoDirecto) {
          objetivo = {
            tipo: 'consejo',
            nombre: res.consejo.nombre,
            codigo: res.consejo.codigo_situr,
            municipio: res.consejo.municipio_nombre,
            parroquia: res.consejo.parroquia_nombre,
            id: String(res.consejo.id ?? ''),
          };
        } else if (res.comuna) {
          objetivo = {
            tipo: 'comuna',
            nombre: res.comuna.nombre,
            codigo: res.comuna.codigo || res.comuna.co_situr,
            municipio: res.comuna.municipio_nombre,
            parroquia: res.comuna.parroquia_nombre,
            id: String(res.comuna.id ?? ''),
          };
        } else if (res.consejo) {
          objetivo = {
            tipo: 'consejo',
            nombre: res.consejo.nombre,
            codigo: res.consejo.codigo_situr,
            municipio: res.consejo.municipio_nombre,
            parroquia: res.consejo.parroquia_nombre,
            id: String(res.consejo.id ?? ''),
          };
        } else {
          const expedienteTerritorio = res.expedientes?.find(
            (exp: ExpedienteGoogleSheet) => (exp.comuna || valorCampoExpediente(exp, 'COMUNA')).trim(),
          );
          if (expedienteTerritorio) {
            objetivo = {
              tipo: 'comuna',
              nombre: valorCampoExpediente(expedienteTerritorio, 'COMUNA') || expedienteTerritorio.comuna || t,
              municipio: expedienteTerritorio.municipio,
            };
          } else {
            objetivo = { tipo: 'territorio', nombre: t };
          }
        }
        setObjetivoMapa(objetivo);
        setFocoObjetivoMapa((foco) => foco + 1);

        const nombreMunicipioConsultado =
          res.comuna?.municipio_nombre ??
          res.consejo?.municipio_nombre ??
          objetivo?.municipio ??
          res.expedientes?.find((exp: ExpedienteGoogleSheet) => exp.municipio)?.municipio;
        const municipioCoincidente = nombreMunicipioConsultado
          ? municipios.find(
              (m) => normalizarMunicipio(m.nombre) === normalizarMunicipio(nombreMunicipioConsultado),
            )
          : undefined;
        const idMunicipioConsultado = Number(
          res.comuna?.municipio_id ?? res.consejo?.municipio_id ?? municipioCoincidente?.id ?? 0,
        );
        if (nombreMunicipioConsultado) {
          setMunicipioConsultaNombre(municipioCoincidente?.nombre ?? nombreMunicipioConsultado);
          if (idMunicipioConsultado > 0 && municipios.some((m) => m.id === idMunicipioConsultado)) {
            setMunicipioId(idMunicipioConsultado);
            setParroquiaId('');
            setPagina(1);
          }
          setFocoMapa((foco) => foco + 1);
        }
        // Si hay una sola coincidencia exacta de código o único expediente, abrir de inmediato la ventana por campos
        if (res.expedientes?.length === 1) {
          abrirVentanaExpediente(res.expedientes[0]);
        } else if (
          res.expedientes?.length > 1 &&
          res.expedientes[0].codigo.toUpperCase() === t.toUpperCase()
        ) {
          abrirVentanaExpediente(res.expedientes[0]);
        }
      }
    } catch (err) {
      setConsultaError(apiError(err));
    } finally {
      setConsultando(false);
    }
  }

  function abrirVentanaExpediente(exp: ExpedienteGoogleSheet) {
    setVentanaExpediente(exp);
    setVentanaProyecto(null);
    setVentanaAbierta(true);
  }

  function abrirVentanaProyecto(p: Proyecto) {
    setVentanaProyecto(p);
    setVentanaExpediente(null);
    setVentanaAbierta(true);
  }

  const selectClass =
    'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100 disabled:bg-slate-50 disabled:text-slate-400';

  return (
    <div className="space-y-4">
      {/* Sección Superior y Filtros */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-cfg-900">Proyectos - Registro, Monitoreo y Edición Google Sheet</h2>
            <p className="text-[11px] text-slate-500">
              Sistema integrado del Consejo Federal de Gobierno con Google Sheet · Estado Bolivariano de Mérida
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {puedeAdministrar && (
              <button
                type="button"
                onClick={() => setSyncModalAbierto(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-cfg-800 shadow-xs transition hover:bg-slate-50"
              >
                <FileSpreadsheet size={14} className="text-emerald-600" />
                <span>Sincronización Google Sheet</span>
                <span className="h-2 w-2 rounded-full bg-emerald-500" title="Activo" />
              </button>
            )}
            {puedeActualizarDatos && (
              <button
                type="button"
                onClick={() => actualizarDatos.mutate()}
                disabled={actualizarDatos.isPending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-xs transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                title="Actualizar la caché desde el CSV publicado, sin escribir cambios ni llamar al webhook"
              >
                {actualizarDatos.isPending ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <RefreshCw size={14} />
                )}
                <span>Sincronizar y actualizar datos</span>
              </button>
            )}

            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-cfg-700 ring-1 ring-slate-200">
              <FolderKanban size={12} />
              {user ? ROL_LABEL[user.rol] : ''}
            </span>

            {puedeAdministrar && (
              <button
                type="button"
                onClick={() => setNuevoAbierto(true)}
                className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-cfg-700"
              >
                <Plus size={13} /> Registrar nuevo proyecto
              </button>
            )}
          </div>
        </div>

        {/* Filtros territoriales */}
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200/70 bg-white p-3 shadow-card">
          <label className="min-w-[150px] flex-1">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Municipio</span>
            <select value={municipioId} onChange={(e) => cambiarMunicipio(e.target.value)} className={selectClass}>
              <option value="">Todos los municipios</option>
              {municipios.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-[150px] flex-1">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Parroquia</span>
            <select
              value={parroquiaId}
              onChange={(e) => cambiarParroquia(e.target.value)}
              disabled={!municipioId || parroquiasQuery.isLoading}
              className={selectClass}
            >
              <option value="">Todas las parroquias</option>
              {(parroquiasQuery.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="w-[120px]">
            <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Año</span>
            <select
              value={anio}
              onChange={(e) => setAnio(e.target.value ? Number(e.target.value) : '')}
              className={selectClass}
            >
              <option value="">Todos</option>
              <option value={2027}>2027</option>
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
              <option value={2024}>2024</option>
            </select>
          </label>
        </div>

        {/* Tarjetas KPI */}
        {kpisQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-[104px] animate-pulse rounded-xl bg-slate-200/60" />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Consejos Comunales"
              value={formatNumero(totalCC)}
              hint={`${formatNumero(kpis?.comunas)} comunas/circuitos`}
              icon={FolderKanban}
              tone="azul"
            />
            <KpiCard
              label="Vigentes"
              value={formatNumero(kpis?.cc.vigentes)}
              hint={`${formatPorcentaje(kpis?.cc.vigentes, totalCC)} del total`}
              icon={FolderKanban}
              tone="verde"
              progress={totalCC ? ((kpis?.cc.vigentes ?? 0) / totalCC) * 100 : 0}
            />
            {puedeConsultarDatos && (
              <KpiCard
                label="Incidencias Google Sheet"
                value={formatNumero(
                  (sheetAlertasQuery.data?.totales.criticas ?? 0) +
                    (sheetAlertasQuery.data?.totales.subsanables ?? 0),
                )}
                hint={`${formatNumero(sheetAlertasQuery.data?.totales.criticas ?? 0)} críticas · ${formatNumero(
                  sheetAlertasQuery.data?.totales.subsanables ?? 0,
                )} subsanables`}
                icon={FileSpreadsheet}
                tone={(sheetAlertasQuery.data?.totales.criticas ?? 0) > 0 ? 'rojo' : 'ambar'}
              />
            )}
            <KpiCard
              label="Inversión desembolsada"
              value={formatBs(kpis?.proyectos.monto_desembolsado)}
              hint={`${formatNumero(kpis?.proyectos.rendiciones_pendientes)} rendiciones pendientes`}
              icon={FolderKanban}
              tone="ambar"
            />
          </div>
        )}
      </section>

      {/* SECCIÓN: CONSULTA UNIFICADA CON EXTRACCIÓN EN VENTANA Y EDICIÓN */}
      <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-cfg-100 text-cfg-800">
              <FileSearch size={19} />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-cfg-900">
                Consulta y Extracción de Información por Campos
              </h3>
              <p className="text-[11px] text-slate-500">
                Consulte cualquier código CCO, nombre de proyecto, comuna o consejo comunal. Se extrae toda la
                información estructurada en una ventana con función de edición directa en Google Sheet.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={buscarConsulta} className="mt-3 flex flex-wrap gap-2">
          <div className="relative w-full min-w-0 flex-1 sm:min-w-[280px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={consultaTerm}
              onChange={(e) => setConsultaTerm(e.target.value)}
              placeholder="Ejemplo: CCO-24-12-01-90030, El Ceibal, Alberto Adriani, Comuna..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100"
            />
          </div>
          <button
            type="submit"
            disabled={consultando}
            className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-4 py-2 text-[11px] font-semibold text-white transition hover:bg-cfg-700 disabled:opacity-60"
          >
            {consultando ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
            <span>Consultar y Extraer</span>
          </button>
        </form>

        {consultaError && (
          <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">{consultaError}</p>
        )}
        {avisoActualizacion && (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
            {avisoActualizacion}
          </p>
        )}

        {/* Resultados de la Consulta */}
        {consultaRes && (
          <div className="mt-4 space-y-3">
            {/* Tarjetas de Coincidencia */}
            <div className="grid gap-3 lg:grid-cols-2">
              {/* Datos territoriales encontrados */}
              {(consultaRes.comuna || consultaRes.consejo) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                    <p className="text-xs font-bold text-cfg-900">Entidad Territorial Localizada</p>
                    <button
                      type="button"
                      onClick={() => {
                        setVentanaProyecto(null);
                        setVentanaExpediente(null);
                        setVentanaAbierta(true);
                      }}
                      className="flex items-center gap-1 text-[11px] font-bold text-cfg-700 hover:underline"
                    >
                      <Eye size={12} /> Abrir ventana por campos
                    </button>
                  </div>
                  <div className="mt-2 space-y-1 text-xs text-slate-700">
                    {consultaRes.comuna && (
                      <p>
                        <span className="font-semibold text-slate-500">Comuna:</span> {consultaRes.comuna.nombre} (
                        {consultaRes.comuna.codigo})
                      </p>
                    )}
                    {consultaRes.consejo && (
                      <>
                        <p>
                          <span className="font-semibold text-slate-500">Consejo Comunal:</span>{' '}
                          {consultaRes.consejo.nombre}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-500">Código SITUR:</span>{' '}
                          {consultaRes.consejo.codigo_situr || '—'} ·{' '}
                          <span className="font-semibold text-slate-500">Estatus:</span>{' '}
                          {consultaRes.consejo.estatus || '—'}
                        </p>
                      </>
                    )}
                    <p className="pt-1 text-[10px] font-semibold text-cfg-700">
                      Los mapas resaltan la entidad, muestran su geolocalización y centran el municipio al que pertenece.
                    </p>
                  </div>
                </div>
              )}

              {/* Proyectos asociados encontrados en BD */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <p className="text-xs font-bold text-cfg-900">
                    Proyectos en Base SIGMPP ({consultaRes.proyectos?.length || 0})
                  </p>
                </div>
                <div className="mt-2 max-h-[360px] divide-y divide-slate-100 overflow-y-auto">
                  {(consultaRes.proyectos || []).length === 0 ? (
                    <p className="py-2 text-[11px] text-slate-500">No hay proyectos directos en base PostgreSQL.</p>
                  ) : (
                    consultaRes.proyectos.map((p: any) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 px-1 py-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-cfg-900" title={p.nombre}>
                            {p.nombre}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-slate-500">
                            {p.codigo} · {p.municipio_nombre || p.municipio} · Año {p.anio}
                          </p>
                          <p className="mt-0.5 text-[10px] text-slate-600">
                            Estatus: {p.estatus || '—'} · Avance: {p.avance_pct ?? 0}%
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => abrirVentanaProyecto(p as Proyecto)}
                          className="shrink-0 rounded bg-cfg-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-cfg-700"
                        >
                          Ver en ventana
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* TABLA DE EXPEDIENTES DE GOOGLE SHEET ENCONTRADOS */}
            {consultaRes.expedientes && consultaRes.expedientes.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <h4 className="text-xs font-bold text-cfg-900">
                      Expedientes Extraídos desde Google Sheet ({consultaRes.expedientes.length})
                    </h4>
                    <p className="text-[10px] text-slate-500">
                      Haga clic en cualquier fila para extraer toda la información por campos o editar directamente en el
                      Google Sheet.
                    </p>
                  </div>
                </div>

                <div className="mt-2 max-h-[300px] overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[1400px] text-left text-[11px]">
                    <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                      <tr>
                        {COLUMNAS_TABLA_EXPEDIENTES.map((variable) => (
                          <th key={variable.etiqueta} className="px-2.5 py-1.5">
                            {variable.etiqueta}
                          </th>
                        ))}
                        <th className="px-2.5 py-1.5 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {consultaRes.expedientes.map((exp: ExpedienteGoogleSheet, idx: number) => (
                        <tr key={idx} className="transition hover:bg-slate-50">
                          {COLUMNAS_TABLA_EXPEDIENTES.map((variable) => {
                            const valor = valorVariableSincronizada(exp, variable);
                            return (
                              <td
                                key={variable.etiqueta}
                                className={`max-w-[220px] truncate px-2.5 py-2 ${variable.campo === 'codigo' ? 'font-mono font-bold text-cfg-900' : 'text-slate-700'}`}
                                title={valor}
                              >
                                {variable.campo === 'estatus' && valor ? (
                                  <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${claseEstatusSincronizado(valor)}`}>
                                    {valor}
                                  </span>
                                ) : (
                                  valor || '—'
                                )}
                              </td>
                            );
                          })}
                          <td className="px-2.5 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => abrirVentanaExpediente(exp)}
                              className="flex items-center gap-1 rounded bg-cfg-800 px-2.5 py-1 text-[10px] font-semibold text-white shadow-xs hover:bg-cfg-700"
                            >
                              <Eye size={11} /> Extraer en Ventana
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Grid de mapas territoriales y panel de alertas */}
      <div
        className={`grid gap-4 ${
          puedeConsultarDatos
            ? 'xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(300px,1fr)]'
            : 'xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'
        }`}
      >
        <MapPanel
          salas={salasQuery.data}
          consejos={consejosQuery.data}
          heatmap={heatmapQuery.data}
          loading={cargandoMapa}
          objetivo={objetivoMapa}
          focoObjetivo={focoObjetivoMapa}
        />
        <div className="flex h-[min(65vh,560px)] min-h-[360px] flex-col sm:h-[560px] sm:min-h-[560px]">
          <MapaCoropleticoProyectos
            conteos={territorioQuery.data?.municipios ?? []}
            seleccionado={municipioId}
            seleccionNombre={nombreMunicipioMapas}
            foco={focoMapa}
            onSeleccionar={(id) => cambiarMunicipio(municipioId === id ? '' : String(id))}
            deshabilitarSeleccion={user?.rol === 'COORDINADOR_MUNICIPAL'}
            cargando={territorioQuery.isFetching}
          />
        </div>
        {puedeConsultarDatos && (
          <AlertsPanel
            municipioNombre={municipioNombreSeleccionado}
            onSelectExpediente={abrirVentanaExpediente}
          />
        )}
      </div>

      {puedeConsultarDatos && (
        <GoogleSheetProjectsTable
          municipio={municipioNombreSeleccionado}
          parroquiaId={parroquiaId || undefined}
          anio={anio}
          consulta={consultaTablaSheet}
          onSelect={abrirVentanaExpediente}
        />
      )}

      {/* Tabla de Proyectos del Sistema */}
      <ProjectsTable
        data={proyectosQuery.data}
        loading={proyectosQuery.isLoading}
        busqueda={busqueda}
        estatus={estatusProyecto}
        onBuscar={(v) => {
          setBusqueda(v);
          setPagina(1);
        }}
        onEstatus={(v) => {
          setEstatusProyecto(v);
          setPagina(1);
        }}
        onPagina={setPagina}
        onConsultar={abrirVentanaProyecto}
        onNuevo={() => setNuevoAbierto(true)}
        onSeguimiento={setSeleccionado}
        puedeAdministrar={puedeAdministrar}
        onEliminar={(proyecto) => void eliminarProyecto(proyecto)}
        onGeorreferenciar={abrirGeorreferencia}
      />

      {/* Modal de Registro de Proyecto */}
      <CreateProjectModal
        open={nuevoAbierto}
        municipios={municipios}
        onClose={() => setNuevoAbierto(false)}
        onCreated={() => {
          refrescar();
          setPagina(1);
        }}
      />

      {/* Modal de Seguimiento */}
      <SeguimientoModal
        proyecto={seleccionado}
        onClose={() => setSeleccionado(null)}
        onUpdated={refrescar}
      />

      {/* VENTANA DE EXTRACCIÓN DETALLADA POR CAMPOS Y EDICIÓN GOOGLE SHEET */}
      <ExpedienteVentanaModal
        open={ventanaAbierta}
        expediente={ventanaExpediente}
        proyecto={ventanaProyecto}
        consejo={consultaRes?.consejo}
        comuna={consultaRes?.comuna}
        municipios={municipios}
        puedeEditarExpediente={puedeEditarExpediente}
        onClose={() => setVentanaAbierta(false)}
        onSaved={(act) => {
          setVentanaExpediente(act);
          refrescar();
        }}
        onSeguimiento={
          puedeAdministrar
            ? (p) => {
                setVentanaAbierta(false);
                setSeleccionado(p);
              }
            : undefined
        }
      />

      {/* MODAL DE CONFIGURACIÓN Y SINCRONIZACIÓN GOOGLE SHEET */}
      {geoProyecto ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[10000] flex items-start justify-center overflow-y-auto bg-slate-950/50 p-3 backdrop-blur-sm sm:p-4"
          onClick={(event) => event.target === event.currentTarget && setGeoProyecto(null)}
        >
          <form
            onSubmit={guardarGeorreferencia}
            className="my-3 max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 shadow-2xl sm:my-4 sm:max-h-[calc(100dvh-2rem)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-cfg-900">
                  <MapPin size={15} className="text-cfg-700" /> Georreferenciar proyecto
                </h3>
                <p className="mt-1 font-mono text-[10px] text-slate-500">
                  {geoProyecto.codigo} · {geoProyecto.nombre}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGeoProyecto(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
                aria-label="Cerrar"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-slate-700">
                Latitud
                <input
                  type="number"
                  step="any"
                  min={-90}
                  max={90}
                  required
                  value={geoLat}
                  onChange={(event) => setGeoLat(event.target.value)}
                  placeholder="8.5897"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Longitud
                <input
                  type="number"
                  step="any"
                  min={-180}
                  max={180}
                  required
                  value={geoLon}
                  onChange={(event) => setGeoLon(event.target.value)}
                  placeholder="-71.1561"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                />
              </label>
            </div>

            {geoError ? (
              <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">{geoError}</p>
            ) : null}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGeoProyecto(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={geoGuardando}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cfg-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cfg-700 disabled:opacity-60"
              >
                {geoGuardando ? <Loader2 size={13} className="animate-spin" /> : <MapPin size={13} />}
                Guardar coordenadas
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <GoogleSheetSyncModal
        open={syncModalAbierto}
        onClose={() => setSyncModalAbierto(false)}
        onSynced={refrescar}
      />
    </div>
  );
}
