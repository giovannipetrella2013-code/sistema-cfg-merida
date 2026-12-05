import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Database,
  Download,
  FileCheck,
  FileSpreadsheet,
  FilterX,
  FolderKanban,
  Info,
  Landmark,
  Loader2,
  MapPinned,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { AlertsPanel } from '../components/AlertsPanel';
import { KpiCard } from '../components/KpiCard';
import { MapPanel } from '../components/MapPanel';
import { MapaCoropleticoProyectos } from '../components/MapaCoropleticoProyectos';
import {
  ReporteGraficoModal,
  type ReporteDataset,
  type ReporteResumenItem,
} from '../components/ReporteGraficoModal';
import { api, apiError } from '../lib/api';
import { ROLES_CONSULTOR, formatBs, formatNumero, formatPorcentaje } from '../lib/format';
import type {
  ConsejoProps,
  GeoCollection,
  HeatProps,
  Kpis,
  GoogleSheetProyectosResumen,
  Municipio,
  Parroquia,
  SalaProps,
} from '../types';

type NumeroFiltro = number | '';

const ANIO_INICIAL = 2026;

interface ConteoTerritorial {
  id: number;
  nombre: string;
  total: number;
  municipio_id?: number;
  municipio?: string;
}

interface ConsultaPopularPeriodo {
  consulta: string;
  periodo: string;
  total: number;
}

interface ConsultasPopularesResponse {
  items: ConsultaPopularPeriodo[];
  total: number;
}

function contarPorParroquia(features: Array<{ properties: { parroquia: string } }>) {
  const conteo = new Map<string, number>();
  features.forEach((feature) => {
    const nombre = feature.properties.parroquia || 'Sin parroquia asociada';
    conteo.set(nombre, (conteo.get(nombre) ?? 0) + 1);
  });
  return Array.from(conteo.entries())
    .map(([nombre, total]) => ({ nombre, total }))
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
}

function GraficoBarras({
  titulo,
  filas,
  seleccionado,
  onSeleccionar,
  cargando,
  error,
  deshabilitarSeleccion,
}: {
  titulo: string;
  filas: ConteoTerritorial[];
  seleccionado?: number | '';
  onSeleccionar: (fila: ConteoTerritorial) => void;
  cargando?: boolean;
  error?: boolean;
  deshabilitarSeleccion?: boolean;
}) {
  const maximo = Math.max(1, ...filas.map((fila) => fila.total));
  const totalProyectos = filas.reduce((total, fila) => total + fila.total, 0);
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm hover:shadow-md transition-shadow">
      <header className="mb-4 flex items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
        <h3 className="text-sm sm:text-base font-extrabold text-cfg-900">{titulo}</h3>
        <span className="text-xs font-semibold text-slate-500">
          {filas.length} territorios · {formatNumero(totalProyectos)} proyectos
        </span>
      </header>
      {cargando ? (
        <p className="py-8 text-center text-xs font-medium text-slate-500">Cargando datos territoriales…</p>
      ) : error ? (
        <p className="py-8 text-center text-xs font-semibold text-rose-600">No se pudo cargar este gráfico.</p>
      ) : filas.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500">Sin proyectos con estos filtros.</p>
      ) : (
        <div className="scrollbar-thin max-h-[440px] space-y-3 overflow-y-auto pr-1">
          {filas.map((fila, index) => (
            <button
              type="button"
              key={fila.id}
              disabled={fila.id < 1 || deshabilitarSeleccion}
              onClick={() => onSeleccionar(fila)}
              title={`${fila.nombre}: ${formatNumero(fila.total)} proyectos`}
              className="group grid w-full grid-cols-[auto_minmax(0,1fr)_minmax(0,1.6fr)_auto] items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50 disabled:cursor-default"
            >
              <span className="text-right text-xs font-bold tabular-nums text-slate-400">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span
                className={`min-w-0 truncate text-xs sm:text-[13px] ${
                  seleccionado === fila.id ? 'font-black text-cfg-900' : 'font-medium text-slate-700 group-hover:text-cfg-800'
                }`}
              >
                {fila.nombre}
              </span>
              <span className="h-3 min-w-0 overflow-hidden rounded-full bg-slate-100">
                <span
                  className="block h-full rounded-full bg-gradient-to-r from-cfg-700 to-cfg-800 transition-[width]"
                  style={{ width: `${Math.max(3, (fila.total / maximo) * 100)}%` }}
                />
              </span>
              <span className="text-right text-xs sm:text-sm font-extrabold tabular-nums text-slate-800">
                {formatNumero(fila.total)}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function GraficoCircular({
  titulo,
  etiquetaSi,
  etiquetaNo,
  valorSi,
  valorNo,
  colorSi,
  cargando,
  error,
  seleccionado,
  onSeleccionarSi,
  onSeleccionarNo,
  deshabilitarSeleccion,
}: {
  titulo: string;
  etiquetaSi: string;
  etiquetaNo: string;
  valorSi: number;
  valorNo: number;
  colorSi: string;
  cargando: boolean;
  error: boolean;
  seleccionado: 'SI' | 'NO' | undefined;
  onSeleccionarSi: () => void;
  onSeleccionarNo: () => void;
  deshabilitarSeleccion?: boolean;
}) {
  const total = valorSi + valorNo;
  const porcentajeSi = total ? (valorSi / total) * 100 : 0;
  const porcentajeNo = 100 - porcentajeSi;
  const posicionEtiqueta = (inicio: number, porcentaje: number) => {
    const angulo = ((inicio + (porcentaje * 360) / 2 - 90) * Math.PI) / 180;
    return { x: 70 + Math.cos(angulo) * 46, y: 70 + Math.sin(angulo) * 46 };
  };
  const etiquetaSiPosicion = posicionEtiqueta(0, porcentajeSi);
  const etiquetaNoPosicion = posicionEtiqueta(porcentajeSi, porcentajeNo);
  const mostrarEtiquetaSi = porcentajeSi >= 9;
  const mostrarEtiquetaNo = porcentajeNo >= 9;
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm hover:shadow-md transition-shadow">
      <header className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <h3 className="text-sm sm:text-base font-extrabold text-cfg-900">{titulo}</h3>
        {cargando && <span className="text-[11px] font-semibold text-cfg-700">Actualizando…</span>}
      </header>
      {error ? (
        <p className="py-8 text-center text-xs font-semibold text-rose-600">
          No se pudieron consultar los datos del gráfico.
        </p>
      ) : (
        <div className="mt-3 flex flex-col sm:flex-row items-center gap-6">
          <svg
            role="group"
            aria-label={`${titulo}: ${etiquetaSi} ${formatNumero(valorSi)} (${porcentajeSi.toFixed(1)}%), ${etiquetaNo} ${formatNumero(valorNo)} (${porcentajeNo.toFixed(1)}%)`}
            viewBox="0 0 140 140"
            className={`h-36 w-36 sm:h-44 sm:w-44 shrink-0 overflow-visible transition-opacity duration-300 ${
              cargando ? 'opacity-60' : 'opacity-100'
            }`}
          >
            <circle cx="70" cy="70" r="46" fill="none" stroke="#e2e8f0" strokeWidth="20" />
            {total > 0 && (
              <circle
                cx="70"
                cy="70"
                r="46"
                fill="none"
                stroke={colorSi}
                strokeWidth="20"
                strokeDasharray={`${(porcentajeSi / 100) * 289.03} 289.03`}
                transform="rotate(-90 70 70)"
                strokeLinecap="round"
                className="transition-[stroke-dasharray] duration-700 ease-out"
              />
            )}
            {mostrarEtiquetaSi && (
              <text
                x={etiquetaSiPosicion.x}
                y={etiquetaSiPosicion.y}
                textAnchor="middle"
                dominantBaseline="central"
                fill="white"
                stroke={colorSi}
                strokeWidth="2"
                paintOrder="stroke"
                fontSize="11"
                fontWeight="800"
                role={deshabilitarSeleccion ? undefined : 'button'}
                tabIndex={deshabilitarSeleccion ? undefined : 0}
                aria-label={`Filtrar por ${etiquetaSi}: ${formatNumero(valorSi)}`}
                aria-pressed={seleccionado === 'SI'}
                className={deshabilitarSeleccion ? '' : 'cursor-pointer'}
                onClick={deshabilitarSeleccion ? undefined : onSeleccionarSi}
                onKeyDown={(event) => {
                  if (!deshabilitarSeleccion && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onSeleccionarSi();
                  }
                }}
              >
                {formatNumero(valorSi)}
              </text>
            )}
            {total > 0 && mostrarEtiquetaNo && (
              <text
                x={etiquetaNoPosicion.x}
                y={etiquetaNoPosicion.y}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#1e293b"
                stroke="#cbd5e1"
                strokeWidth="2"
                paintOrder="stroke"
                fontSize="11"
                fontWeight="800"
                role={deshabilitarSeleccion ? undefined : 'button'}
                tabIndex={deshabilitarSeleccion ? undefined : 0}
                aria-label={`Filtrar por ${etiquetaNo}: ${formatNumero(valorNo)}`}
                aria-pressed={seleccionado === 'NO'}
                className={deshabilitarSeleccion ? '' : 'cursor-pointer'}
                onClick={deshabilitarSeleccion ? undefined : onSeleccionarNo}
                onKeyDown={(event) => {
                  if (!deshabilitarSeleccion && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onSeleccionarNo();
                  }
                }}
              >
                {formatNumero(valorNo)}
              </text>
            )}
            <circle cx="70" cy="70" r="34" fill="white" />
            <text x="70" y="66" textAnchor="middle" fill="#062a4a" fontSize="18" fontWeight="900">
              {formatNumero(total)}
            </text>
            <text x="70" y="82" textAnchor="middle" fill="#64748b" fontSize="9" fontWeight="700">
              proyectos
            </text>
          </svg>
          <div className="min-w-0 flex-1 space-y-2.5 w-full">
            <button
              type="button"
              aria-pressed={seleccionado === 'SI'}
              onClick={onSeleccionarSi}
              disabled={deshabilitarSeleccion}
              className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition disabled:cursor-default disabled:opacity-100 ${
                seleccionado === 'SI' ? 'bg-cfg-50 ring-2 ring-cfg-600 shadow-sm' : 'hover:bg-slate-50 ring-1 ring-slate-200'
              }`}
            >
              <span className="h-3.5 w-3.5 shrink-0 rounded-md" style={{ background: colorSi }} />
              <span className="min-w-0 flex-1 truncate text-xs sm:text-[13px] font-semibold text-slate-700">
                {etiquetaSi}
              </span>
              <span className="font-extrabold text-xs sm:text-sm tabular-nums text-slate-900">
                {formatNumero(valorSi)} · {total ? `${Math.round(porcentajeSi)}%` : '0%'}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={seleccionado === 'NO'}
              onClick={onSeleccionarNo}
              disabled={deshabilitarSeleccion}
              className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition disabled:cursor-default disabled:opacity-100 ${
                seleccionado === 'NO' ? 'bg-cfg-50 ring-2 ring-cfg-600 shadow-sm' : 'hover:bg-slate-50 ring-1 ring-slate-200'
              }`}
            >
              <span className="h-3.5 w-3.5 shrink-0 rounded-md bg-slate-400" />
              <span className="min-w-0 flex-1 truncate text-xs sm:text-[13px] font-semibold text-slate-700">
                {etiquetaNo}
              </span>
              <span className="font-extrabold text-xs sm:text-sm tabular-nums text-slate-900">
                {formatNumero(valorNo)} · {total ? `${Math.round(porcentajeNo)}%` : '0%'}
              </span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const puedeAdministrar = user?.rol === 'ADMIN_CFG' || user?.rol === 'SUPER_ADMIN';
  const esConsultor = ROLES_CONSULTOR.includes(user?.rol as (typeof ROLES_CONSULTOR)[number]);
  const puedeExportarReportes = puedeAdministrar || esConsultor;
  const alcance = user?.alcance;
  const municipioFijado =
    esConsultor || user?.rol === 'COORDINADOR_MUNICIPAL'
      ? alcance?.municipio_id ?? user?.municipio_id ?? null
      : null;
  const alcanceEtiqueta = esConsultor
    ? alcance?.municipio_nombre ?? 'el municipio asignado'
    : 'Alcance estadal';

  const [municipioId, setMunicipioId] = useState<NumeroFiltro>(() => municipioFijado ?? '');
  const [parroquiaId, setParroquiaId] = useState<NumeroFiltro>('');
  const [anio, setAnio] = useState<NumeroFiltro>(ANIO_INICIAL);
  const [filtroConvenio, setFiltroConvenio] = useState<'SI' | 'NO'>();
  const [filtroIncidencia, setFiltroIncidencia] = useState<'SI' | 'NO'>();
  const [exportando, setExportando] = useState(false);
  const [errorExport, setErrorExport] = useState<string | null>(null);
  const [exportandoProyectos, setExportandoProyectos] = useState(false);
  const [errorExportProyectos, setErrorExportProyectos] = useState<string | null>(null);
  const [reporteAbierto, setReporteAbierto] = useState(false);

  const municipiosQuery = useQuery<Municipio[]>({
    queryKey: ['municipios'],
    queryFn: async () => (await api.get<Municipio[]>('/territorio/municipios')).data,
  });

  const municipios = useMemo(() => {
    const lista = municipiosQuery.data ?? [];
    if (municipioFijado) {
      return lista.filter((municipio) => municipio.id === municipioFijado);
    }
    return lista;
  }, [municipiosQuery.data, municipioFijado]);

  const municipioNombreSeleccionado = useMemo(
    () => municipios.find((municipio) => municipio.id === municipioId)?.nombre,
    [municipios, municipioId],
  );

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

  const parroquiaNombreSeleccionado = useMemo(
    () => parroquiasQuery.data?.find((parroquia) => parroquia.id === parroquiaId)?.nombre,
    [parroquiaId, parroquiasQuery.data],
  );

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
    queryFn: async () =>
      (await api.get<Kpis>('/dashboard/kpis', { params: paramsBase })).data,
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
    queryKey: ['proyectos-por-territorio', paramsBase, filtroConvenio, filtroIncidencia],
    queryFn: async () =>
      (await api.get<GoogleSheetProyectosResumen>('/google-sheet/dashboard-resumen', {
        params: {
          municipio: municipioNombreSeleccionado,
          parroquia_id: parroquiaId || undefined,
          anio: anio || undefined,
          convenio: filtroConvenio,
          incidencia: filtroIncidencia,
        },
      })).data,
    refetchInterval: 60_000,
  });

  const consultasPopularesQuery = useQuery<ConsultasPopularesResponse>({
    queryKey: ['consultas-populares', municipioNombreSeleccionado, anio],
    queryFn: async () =>
      (await api.get<ConsultasPopularesResponse>('/google-sheet/consultas-populares', {
        params: { municipio: municipioNombreSeleccionado, anio: anio || undefined },
      })).data,
  });

  const kpis = kpisQuery.data;
  const totalCC = kpis?.cc.total ?? 0;
  const consultasGrafico = useMemo<ConteoTerritorial[]>(
    () =>
      (consultasPopularesQuery.data?.items ?? []).map((item, index) => ({
        id: index + 1,
        nombre: item.consulta,
        total: item.total,
      })),
    [consultasPopularesQuery.data],
  );

  const datasetsReporte = useMemo<ReporteDataset[]>(() => {
    const datos = territorioQuery.data;
    const lista: ReporteDataset[] = [
      {
        id: 'municipios',
        titulo: 'Proyectos por municipio',
        filas: datos?.municipios ?? [],
      },
      {
        id: 'parroquias',
        titulo: 'Proyectos por parroquia',
        filas: (datos?.parroquias ?? []).map((fila) => ({
          nombre: `${fila.nombre} · ${fila.municipio}`,
          total: fila.total,
        })),
      },
      {
        id: 'consultas',
        titulo: 'Proyectos por consulta popular',
        filas: (consultasPopularesQuery.data?.items ?? []).map((fila) => ({
          nombre: fila.consulta,
          total: fila.total,
        })),
      },
      {
        id: 'estatus',
        titulo: 'Proyectos por estatus',
        filas: datos?.estatus ?? [],
      },
      {
        id: 'convenios',
        titulo: 'Proyectos con y sin convenio',
        filas: [
          { nombre: 'Con convenio', total: datos?.convenios.si ?? 0 },
          { nombre: 'Sin convenio / sin dato', total: datos?.convenios.no ?? 0 },
        ],
      },
      {
        id: 'incidencias',
        titulo: 'Proyectos con y sin incidencias',
        filas: [
          { nombre: 'Con incidencia o pendiente', total: datos?.incidencias.si ?? 0 },
          { nombre: 'Sin incidencia', total: datos?.incidencias.no ?? 0 },
        ],
      },
      {
        id: 'consejos_estatus',
        titulo: 'Consejos comunales por estatus',
        filas: [
          { nombre: 'Vigentes', total: kpis?.cc.vigentes ?? 0 },
          { nombre: 'Vencidos', total: kpis?.cc.vencidos ?? 0 },
          { nombre: 'Históricos', total: kpis?.cc.historicos ?? 0 },
        ],
      },
      {
        id: 'consejos_mapa',
        titulo: 'Consejos comunales por parroquia (mapa)',
        filas: contarPorParroquia(consejosQuery.data?.features ?? []),
      },
      {
        id: 'salas_mapa',
        titulo: 'Salas de gobierno por parroquia (mapa)',
        filas: contarPorParroquia(salasQuery.data?.features ?? []),
      },
      {
        id: 'inversion',
        titulo: 'Inversión por parroquia',
        formato: 'bs',
        filas: (heatmapQuery.data?.features ?? [])
          .map((feature) => ({
            nombre: feature.properties.parroquia,
            total: Number(feature.properties.monto_total ?? 0),
          }))
          .filter((fila) => fila.total > 0),
      },
    ];
    return lista.filter((dataset) => dataset.filas.some((fila) => fila.total > 0));
  }, [consultasPopularesQuery.data, consejosQuery.data, heatmapQuery.data, kpis, salasQuery.data, territorioQuery.data]);

  const resumenReporte = useMemo<ReporteResumenItem[]>(() => {
    const items: ReporteResumenItem[] = [];
    if (kpis) {
      items.push(
        { etiqueta: 'Consejos comunales', valor: formatNumero(kpis.cc.total) },
        { etiqueta: 'CC vigentes', valor: formatNumero(kpis.cc.vigentes) },
        { etiqueta: 'CC vencidos', valor: formatNumero(kpis.cc.vencidos) },
        { etiqueta: 'CC renovados 2026', valor: formatNumero(kpis.cc.renovados) },
        { etiqueta: 'Comunas / circuitos', valor: formatNumero(kpis.comunas) },
        { etiqueta: 'Salas de gobierno', valor: formatNumero(kpis.salas.total) },
        { etiqueta: 'Salas georreferenciadas', valor: formatNumero(kpis.salas.georreferenciadas) },
        { etiqueta: 'Capacidad de salas', valor: formatNumero(kpis.salas.capacidad_total) },
        { etiqueta: 'Proyectos registrados', valor: formatNumero(kpis.proyectos.total) },
        { etiqueta: 'Proyectos en ejecución', valor: formatNumero(kpis.proyectos.en_ejecucion) },
        { etiqueta: 'Proyectos culminados', valor: formatNumero(kpis.proyectos.culminados) },
        { etiqueta: 'Inversión desembolsada', valor: formatBs(kpis.proyectos.monto_desembolsado) },
        { etiqueta: 'Avance físico promedio', valor: `${Math.round(Number(kpis.proyectos.avance_promedio ?? 0))} %` },
      );
    }
    const datos = territorioQuery.data;
    if (datos) {
      items.push(
        { etiqueta: 'Proyectos en Google Sheets', valor: formatNumero(datos.total) },
        { etiqueta: 'Enviados a DT', valor: formatNumero(datos.indicadores.enviados_dt) },
        { etiqueta: 'Culminados (hoja)', valor: formatNumero(datos.indicadores.culminados) },
        { etiqueta: 'Digitalizados', valor: formatNumero(datos.indicadores.digitalizados) },
        { etiqueta: 'Vencidos (hoja)', valor: formatNumero(datos.indicadores.vencidos) },
        { etiqueta: 'Desembolso (hoja)', valor: formatBs(datos.indicadores.desembolso) },
        {
          etiqueta: 'Recaudos consignados',
          valor: `${formatNumero(datos.indicadores.recaudos_presentes)} / ${formatNumero(datos.indicadores.recaudos_totales)}`,
        },
        { etiqueta: 'Participación', valor: `${formatNumero(datos.indicadores.participacion)} %` },
        { etiqueta: 'Ponderación promedio', valor: formatNumero(datos.indicadores.ponderacion_promedio) },
        { etiqueta: 'Proyectos con observaciones', valor: formatNumero(datos.observaciones) },
      );


    }
    return items;
  }, [kpis, territorioQuery.data]);

  const filtrosReporte = useMemo(
    () => [
      `Municipio: ${municipioNombreSeleccionado ?? 'Todos los municipios'}`,
      `Parroquia: ${parroquiaNombreSeleccionado ?? 'Todas las parroquias'}`,
      `Año fiscal: ${anio || 'Todos'}`,
      `Convenio: ${
        filtroConvenio === 'SI' ? 'Con convenio' : filtroConvenio === 'NO' ? 'Sin convenio' : 'Todos'
      }`,
      `Incidencia: ${
        filtroIncidencia === 'SI' ? 'Con incidencia' : filtroIncidencia === 'NO' ? 'Sin incidencia' : 'Todas'
      }`,
    ],
    [anio, filtroConvenio, filtroIncidencia, municipioNombreSeleccionado, parroquiaNombreSeleccionado],
  );

  const alcanceReporte = esConsultor
    ? `Alcance: ${municipioNombreSeleccionado ?? alcanceEtiqueta}`
    : kpis?.alcance.restringido || municipioFijado
      ? 'Alcance restringido'
      : 'Alcance estadal';

  const cargandoMapa =
    salasQuery.isLoading || consejosQuery.isLoading || heatmapQuery.isLoading;

  function cambiarMunicipio(valor: string) {
    const siguiente = valor ? Number(valor) : '';
    if (municipioFijado && siguiente !== municipioFijado) {
      return;
    }
    setMunicipioId(siguiente);
    setParroquiaId('');
  }

  function cambiarParroquia(valor: string) {
    setParroquiaId(valor ? Number(valor) : '');
  }

  function seleccionarParroquiaGrafico(fila: ConteoTerritorial) {
    if (fila.id < 1) return;
    if (fila.municipio_id && !municipioFijado) setMunicipioId(fila.municipio_id);
    if (municipioFijado && fila.municipio_id && fila.municipio_id !== municipioFijado) return;
    setParroquiaId(fila.id);
  }

  function cambiarAnio(valor: string) {
    setAnio(valor ? Number(valor) : '');
  }

  function limpiarFiltros() {
    setMunicipioId(municipioFijado ?? '');
    setParroquiaId('');
    setAnio(ANIO_INICIAL);
    setFiltroConvenio(undefined);
    setFiltroIncidencia(undefined);
  }

  function alternarFiltro(
    actual: 'SI' | 'NO' | undefined,
    setFiltro: (valor: 'SI' | 'NO' | undefined) => void,
    valor: 'SI' | 'NO',
  ) {
    setFiltro(actual === valor ? undefined : valor);
  }

  async function descargarMatriz() {
    setExportando(true);
    setErrorExport(null);
    try {
      const response = await api.get<Blob>('/reportes/matriz-estatus.xlsx', {
        params: {
          municipio_id: paramsBase.municipio_id,
          parroquia_id: paramsBase.parroquia_id,
        },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(response.data);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `matriz-estatus-cc-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorExport(apiError(err));
    } finally {
      setExportando(false);
    }
  }

  async function descargarReporteProyectos() {
    setExportandoProyectos(true);
    setErrorExportProyectos(null);
    try {
      const response = await api.get<Blob>('/reportes/proyectos-google-sheet.xlsx', {
        params: {
          municipio_id: paramsBase.municipio_id,
          parroquia_id: paramsBase.parroquia_id,
          anio: paramsBase.anio,
          convenio: filtroConvenio,
          incidencia: filtroIncidencia,
        },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(response.data);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `reporte-proyectos-cfg-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorExportProyectos(apiError(err));
    } finally {
      setExportandoProyectos(false);
    }
  }

  const selectClass =
    'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100 disabled:bg-slate-50 disabled:text-slate-400';

  return (
    <div className="space-y-6">
      <section id="panel" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-cfg-900">
              Dashboard territorial
            </h2>
            <p className="mt-1 text-xs sm:text-sm font-medium text-slate-500">
              Consejos Comunales, Comunas/Circuitos Comunales, Salas de Gobierno, proyectos e inversión del Estado Bolivariano de Mérida
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-cfg-800 ring-1 ring-slate-200 shadow-xs">
              <ShieldCheck size={14} className="text-gold" />
              {esConsultor
                ? `Municipio: ${municipioNombreSeleccionado ?? alcanceEtiqueta}`
                : kpis?.alcance.restringido
                  ? 'Alcance restringido'
                  : 'Alcance estadal'}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              Actualizado:{' '}
              {kpis
                ? new Date(kpis.actualizado_en).toLocaleTimeString('es-VE', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—'}
            </span>
            <button
              type="button"
              onClick={() => setReporteAbierto(true)}
              className="flex items-center gap-2 rounded-xl border border-cfg-700 bg-white px-3.5 py-2 text-xs font-bold text-cfg-800 shadow-xs transition hover:bg-cfg-50"
            >
              <BarChart3 size={14} />
              Reporte gráfico
            </button>
            {puedeAdministrar && (
              <button
                type="button"
                onClick={descargarMatriz}
                disabled={exportando}
                className="flex items-center gap-2 rounded-xl bg-cfg-800 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-cfg-700 disabled:opacity-60"
              >
                {exportando ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                Matriz de estatus
              </button>
            )}
            {puedeExportarReportes && (
              <button
                type="button"
                onClick={descargarReporteProyectos}
                disabled={exportandoProyectos}
                className="flex items-center gap-2 rounded-xl border border-cfg-700 bg-white px-3.5 py-2 text-xs font-bold text-cfg-800 shadow-xs transition hover:bg-cfg-50 disabled:opacity-60"
              >
                {exportandoProyectos ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                Reporte de proyectos
              </button>
            )}
            {esConsultor && errorExportProyectos ? (
              <p className="w-full text-[11px] font-semibold text-rose-700">{errorExportProyectos}</p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-sm">
          <label className="min-w-[170px] flex-1">
            <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Municipio
            </span>
            <select
              value={municipioId}
              onChange={(event) => cambiarMunicipio(event.target.value)}
              disabled={esConsultor}
              className={selectClass}
            >
              <option value="">Todos los municipios</option>
              {municipios.map((municipio) => (
                <option key={municipio.id} value={municipio.id}>
                  {municipio.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-[170px] flex-1">
            <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Parroquia
            </span>
            <select
              value={parroquiaId}
              onChange={(event) => cambiarParroquia(event.target.value)}
              disabled={!municipioId || parroquiasQuery.isLoading}
              className={selectClass}
            >
              <option value="">Todas las parroquias</option>
              {(parroquiasQuery.data ?? []).map((parroquia) => (
                <option key={parroquia.id} value={parroquia.id}>
                  {parroquia.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="w-[150px]">
            <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">
              Año fiscal
            </span>
            <select value={anio} onChange={(event) => cambiarAnio(event.target.value)} className={selectClass}>
              <option value="">Todos</option>
              <option value={2027}>2027</option>
              <option value={2026}>2026</option>
              <option value={2025}>2025</option>
              <option value={2024}>2024</option>
            </select>
          </label>
          <button
            type="button"
            onClick={limpiarFiltros}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
          >
            <FilterX size={14} /> Limpiar
          </button>
        </div>

        {esConsultor && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-cfg-900">
              Estadística territorial de {municipioNombreSeleccionado ?? alcanceEtiqueta}
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              KPIs del municipio registrado en su usuario
            </span>
          </div>
        )}

        {kpisQuery.isLoading ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(340px,0.95fr)_minmax(0,1.35fr)] 2xl:grid-cols-[minmax(380px,0.9fr)_minmax(0,1.5fr)]">
            <div className="min-h-[520px] animate-pulse rounded-2xl bg-slate-900/20" />
            <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {Array.from({ length: esConsultor ? 5 : 8 }).map((_, index) => (
                <div key={index} className="min-h-[132px] animate-pulse rounded-2xl bg-slate-200/60" />
              ))}
            </div>
          </div>
        ) : kpisQuery.isError ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-semibold text-rose-700">
            No fue posible cargar los indicadores. Verifique la conexión con el servicio y vuelva a
            intentar.
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(340px,0.95fr)_minmax(0,1.35fr)] 2xl:grid-cols-[minmax(380px,0.9fr)_minmax(0,1.5fr)]">
            <MapaCoropleticoProyectos
              conteos={territorioQuery.data?.municipios ?? []}
              seleccionado={municipioId}
              seleccionNombre={municipioNombreSeleccionado}
              onSeleccionar={(id) => cambiarMunicipio(municipioId === id ? '' : String(id))}
              deshabilitarSeleccion={esConsultor}
              cargando={territorioQuery.isFetching}
            />
            <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            <KpiCard
              label="Consejos Comunales"
              value={formatNumero(totalCC)}
              hint={`${formatNumero(kpis?.comunas)} comunas o circuitos ${
                esConsultor ? `en ${municipioNombreSeleccionado ?? alcanceEtiqueta}` : 'en el Estado'
              }`}
              icon={Landmark}
              tone="azul"
            />
            <KpiCard
              label="Vigentes"
              value={formatNumero(kpis?.cc.vigentes)}
              hint={`${formatPorcentaje(kpis?.cc.vigentes, totalCC)} del total · ${formatNumero(
                kpis?.cc.renovados,
              )} renovados 2026`}
              icon={CheckCircle2}
              tone="verde"
              progress={totalCC ? ((kpis?.cc.vigentes ?? 0) / totalCC) * 100 : 0}
            />
            <KpiCard
              label="Vencidos"
              value={formatNumero(kpis?.cc.vencidos)}
              hint={`${formatPorcentaje(kpis?.cc.vencidos, totalCC)} requieren renovación`}
              icon={AlertTriangle}
              tone="rojo"
              progress={totalCC ? ((kpis?.cc.vencidos ?? 0) / totalCC) * 100 : 0}
            />
            <KpiCard
              label="Comunas / circuitos"
              value={formatNumero(kpis?.comunas)}
              hint={`${formatNumero(kpis?.cc.indigenas)} consejos indígenas`}
              icon={Users}
              tone="neutral"
            />
            <KpiCard
              label="Salas de Gobierno"
              value={formatNumero(kpis?.salas.total)}
              hint={`${formatNumero(
                kpis?.salas.georreferenciadas,
              )} georreferenciadas · ${formatNumero(kpis?.salas.capacidad_total)} puestos instalados`}
              icon={Building2}
              tone="azul"
            />
            {!esConsultor && (
              <>
                <KpiCard
                  label="Proyectos registrados"
                  value={formatNumero(kpis?.proyectos.total)}
                  hint={`${formatNumero(kpis?.proyectos.en_ejecucion)} en ejecución · ${formatNumero(
                    kpis?.proyectos.culminados,
                  )} culminados`}
                  icon={FolderKanban}
                  tone="azul"
                />
                <KpiCard
                  label="Carga Excepcional"
                  value={formatNumero(kpis?.proyectos.cargas_excepcionales)}
                  hint="Proyectos cargados como excepción"
                  icon={FileSpreadsheet}
                  tone="neutral"
                />
                <KpiCard
                  label="Inversión desembolsada"
                  value={formatBs(kpis?.proyectos.monto_desembolsado)}
                  hint={`${formatNumero(
                    kpis?.proyectos.rendiciones_pendientes,
                  )} rendiciones pendientes`}
                  icon={Wallet}
                  tone="ambar"
                />
                <KpiCard
                  label="Avance físico promedio"
                  value={`${Math.round(Number(kpis?.proyectos.avance_promedio ?? 0))} %`}
                  hint={`${formatNumero(
                    kpis?.proyectos.incidencias_abiertas,
                  )} incidencias financieras abiertas`}
                  icon={TrendingUp}
                  tone="verde"
                  progress={Number(kpis?.proyectos.avance_promedio ?? 0)}
                />
              </>
            )}
            </div>
          </div>
        )}
      </section>

      {!esConsultor && (
      <>
      <section className="grid gap-4 xl:grid-cols-3">
        <GraficoBarras
          titulo="Total de proyectos por municipio"
          filas={territorioQuery.data?.municipios ?? []}
          seleccionado={municipioId}
          cargando={territorioQuery.isLoading}
          error={territorioQuery.isError}
          onSeleccionar={(fila) => cambiarMunicipio(municipioId === fila.id ? '' : String(fila.id))}
        />
        <GraficoBarras
          titulo="Total de proyectos por parroquia"
          filas={territorioQuery.data?.parroquias ?? []}
          seleccionado={parroquiaId}
          cargando={territorioQuery.isLoading}
          error={territorioQuery.isError}
          onSeleccionar={(fila) => seleccionarParroquiaGrafico(fila)}
        />
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm hover:shadow-md transition-shadow">
          <header className="mb-4 flex items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm sm:text-base font-extrabold text-cfg-900">Proyectos por consulta popular</h3>
            <span className="text-xs font-semibold text-slate-500">{formatNumero(consultasPopularesQuery.data?.total)} proyectos</span>
          </header>
          {consultasPopularesQuery.isLoading ? (
            <p className="py-8 text-center text-xs font-medium text-slate-500">Cargando períodos…</p>
          ) : (consultasPopularesQuery.data?.items.length ?? 0) === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">Sin consultas para los filtros seleccionados.</p>
          ) : (
            <div className="scrollbar-thin max-h-[440px] space-y-3 overflow-y-auto pr-1">
              {consultasPopularesQuery.data?.items.map((consulta, index) => {
                const maximo = Math.max(1, ...(consultasPopularesQuery.data?.items.map((item) => item.total) ?? []));
                return (
                  <div key={consulta.consulta} className="grid grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1.8fr)_auto] items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50" title={`${consulta.consulta}: ${consulta.total} proyectos`}>
                    <span className="text-right text-xs font-bold tabular-nums text-slate-400">{String(index + 1).padStart(2, '0')}</span>
                    <span className="min-w-0 truncate text-xs sm:text-[13px] font-semibold text-slate-700">{consulta.consulta}</span>
                    <span className="h-3 min-w-0 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-700 transition-[width]" style={{ width: `${Math.max(3, (consulta.total / maximo) * 100)}%` }} /></span>
                    <span className="text-right text-xs sm:text-sm font-extrabold tabular-nums text-slate-800">{formatNumero(consulta.total)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <KpiCard
          label="Proyectos en Google Sheets"
          value={formatNumero(territorioQuery.data?.total)}
          hint="Registros publicados en el formato CFG"
          icon={FileSpreadsheet}
          tone="azul"
        />
        <KpiCard
          label="Enviados a DT"
          value={formatNumero(territorioQuery.data?.indicadores.enviados_dt)}
          hint="Según la columna ENVIADO A DT"
          icon={CheckCircle2}
          tone="verde"
        />
        <KpiCard
          label="Culminados"
          value={formatNumero(territorioQuery.data?.indicadores.culminados)}
          hint={`${formatNumero(territorioQuery.data?.indicadores.digitalizados)} digitalizados`}
          icon={FolderKanban}
          tone="azul"
        />
        <KpiCard
          label="Participación"
          value={`${formatNumero(territorioQuery.data?.indicadores.participacion)}%`}
          hint={`${formatNumero(territorioQuery.data?.indicadores.votaron)} de ${formatNumero(
            territorioQuery.data?.indicadores.votantes,
          )} votantes`}
          icon={Users}
          tone="verde"
          progress={territorioQuery.data?.indicadores.participacion}
        />
        <KpiCard
          label="Desembolso en la hoja"
          value={formatBs(territorioQuery.data?.indicadores.desembolso)}
          hint={`${formatNumero(territorioQuery.data?.indicadores.vencidos)} vencidos registrados`}
          icon={Wallet}
          tone="ambar"
        />
        <KpiCard
          label="Recaudos consignados"
          value={formatNumero(territorioQuery.data?.indicadores.recaudos_presentes)}
          hint={`${formatNumero(territorioQuery.data?.indicadores.recaudos_presentes)} de ${formatNumero(
            territorioQuery.data?.indicadores.recaudos_totales,
          )} campos documentales marcados`}
          icon={FileCheck}
          tone="verde"
          progress={territorioQuery.data?.indicadores.recaudos_totales
            ? (territorioQuery.data.indicadores.recaudos_presentes / territorioQuery.data.indicadores.recaudos_totales) * 100
            : 0}
        />
        <KpiCard
          label="Ponderación promedio"
          value={formatNumero(territorioQuery.data?.indicadores.ponderacion_promedio)}
          hint="Según la variable PONDERACIÓN de la hoja"
          icon={TrendingUp}
          tone="neutral"
        />
        <KpiCard
          label="Proyectos con observaciones"
          value={formatNumero(territorioQuery.data?.observaciones)}
          hint={`De ${formatNumero(territorioQuery.data?.total)} proyectos en Google Sheets`}
          icon={Info}
          tone="ambar"
        />
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <GraficoCircular
          titulo="Proyectos con y sin convenio"
          etiquetaSi="Con convenio"
          etiquetaNo="Sin convenio / sin dato"
          valorSi={territorioQuery.data?.convenios.si ?? 0}
          valorNo={territorioQuery.data?.convenios.no ?? 0}
          colorSi="#0f766e"
          cargando={territorioQuery.isFetching}
          error={territorioQuery.isError}
          seleccionado={filtroConvenio}
          onSeleccionarSi={() =>
            alternarFiltro(filtroConvenio, setFiltroConvenio, 'SI')
          }
          onSeleccionarNo={() =>
            alternarFiltro(filtroConvenio, setFiltroConvenio, 'NO')
          }
        />
        <GraficoCircular
          titulo="Proyectos con y sin incidencias"
          etiquetaSi="Con incidencia o pendiente"
          etiquetaNo="Sin incidencia"
          valorSi={territorioQuery.data?.incidencias.si ?? 0}
          valorNo={territorioQuery.data?.incidencias.no ?? 0}
          colorSi="#c2414b"
          cargando={territorioQuery.isFetching}
          error={territorioQuery.isError}
          seleccionado={filtroIncidencia}
          onSeleccionarSi={() =>
            alternarFiltro(filtroIncidencia, setFiltroIncidencia, 'SI')
          }
          onSeleccionarNo={() =>
            alternarFiltro(filtroIncidencia, setFiltroIncidencia, 'NO')
          }
        />
      </section>

      {(filtroConvenio || filtroIncidencia) && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-cfg-100 bg-cfg-50 p-3 text-xs">
          <span className="font-bold text-cfg-900">Filtros de gráficos activos:</span>
          {filtroConvenio && (
            <span className="rounded-full bg-white px-2.5 py-1 font-bold text-cfg-800 ring-1 ring-cfg-200">
              Convenio: {filtroConvenio === 'SI' ? 'Con convenio' : 'Sin convenio'}
            </span>
          )}
          {filtroIncidencia && (
            <span className="rounded-full bg-white px-2.5 py-1 font-bold text-cfg-800 ring-1 ring-cfg-200">
              Incidencias: {filtroIncidencia === 'SI' ? 'Con incidencia' : 'Sin incidencia'}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setFiltroConvenio(undefined);
              setFiltroIncidencia(undefined);
            }}
            className="ml-auto font-bold text-cfg-700 underline-offset-2 hover:underline"
          >
            Quitar filtros de gráficos
          </button>
        </div>
      )}

      {(territorioQuery.data?.estatus ?? []).length > 0 && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {(territorioQuery.data?.estatus ?? []).map((item) => (
            <KpiCard
              key={item.nombre}
              label={`Estatus: ${item.nombre}`}
              value={formatNumero(item.total)}
              hint="Proyectos en Google Sheets"
              icon={FolderKanban}
              tone="azul"
            />
          ))}
        </section>
      )}
      </>
      )}

      {esConsultor && (
        <section className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <MapaCoropleticoProyectos
              conteos={territorioQuery.data?.municipios ?? []}
              seleccionado={municipioId}
              seleccionNombre={municipioNombreSeleccionado}
              deshabilitarSeleccion
              cargando={territorioQuery.isFetching}
            />
          </div>
          <GraficoBarras
            titulo="Cantidad de proyectos por parroquia"
            filas={territorioQuery.data?.parroquias ?? []}
            onSeleccionar={() => undefined}
            cargando={territorioQuery.isLoading}
            error={territorioQuery.isError}
            deshabilitarSeleccion
          />
          <GraficoBarras
            titulo={`Cantidad de proyectos por consulta · año fiscal ${anio || 'todos'}`}
            filas={consultasGrafico}
            onSeleccionar={() => undefined}
            cargando={consultasPopularesQuery.isLoading}
            error={consultasPopularesQuery.isError}
            deshabilitarSeleccion
          />
          <GraficoCircular
            titulo="Proyectos con y sin convenio (Google Sheet)"
            etiquetaSi="Con convenio"
            etiquetaNo="Sin convenio / sin dato"
            valorSi={territorioQuery.data?.convenios.si ?? 0}
            valorNo={territorioQuery.data?.convenios.no ?? 0}
            colorSi="#0f766e"
            cargando={territorioQuery.isFetching}
            error={territorioQuery.isError}
            seleccionado={undefined}
            onSeleccionarSi={() => undefined}
            onSeleccionarNo={() => undefined}
            deshabilitarSeleccion
          />
          <GraficoCircular
            titulo="Proyectos con y sin rendición (Google Sheet)"
            etiquetaSi="Con rendición"
            etiquetaNo="Sin rendición / sin dato"
            valorSi={territorioQuery.data?.rendiciones.si ?? 0}
            valorNo={territorioQuery.data?.rendiciones.no ?? 0}
            colorSi="#2563eb"
            cargando={territorioQuery.isFetching}
            error={territorioQuery.isError}
            seleccionado={undefined}
            onSeleccionarSi={() => undefined}
            onSeleccionarNo={() => undefined}
            deshabilitarSeleccion
          />
        </section>
      )}

      <div className={`grid items-start gap-4 ${puedeAdministrar ? 'xl:grid-cols-[minmax(0,1.45fr)_minmax(350px,0.9fr)]' : ''}`}>
        <MapPanel
          salas={salasQuery.data}
          consejos={consejosQuery.data}
          heatmap={heatmapQuery.data}
          loading={cargandoMapa}
        />
        {puedeAdministrar && (
          <AlertsPanel municipioNombre={municipioNombreSeleccionado} />
        )}
      </div>

      {puedeAdministrar && (
      <section id="reportes" className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
        <div className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-cfg-100 text-cfg-800">
                <FileSpreadsheet size={19} />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-cfg-900">
                  Matriz de estatus de Consejos Comunales
                </h2>
                <p className="mt-0.5 max-w-xl text-[11px] leading-relaxed text-slate-500">
                  Exportación en Excel con municipio, parroquia, comuna, código SITUR, RIF, estatus
                  registrado y efectivo, fechas de vencimiento y georreferenciación. Respeta los
                  filtros territoriales activos y el alcance del usuario.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={descargarMatriz}
              disabled={exportando}
              className="flex items-center gap-1.5 rounded-lg border border-cfg-700 px-3 py-2 text-[11px] font-semibold text-cfg-700 transition hover:bg-cfg-50 disabled:opacity-60"
            >
              {exportando ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              Descargar XLSX
            </button>
          </div>
          {errorExport ? (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
              {errorExport}
            </p>
          ) : null}
          {errorExportProyectos ? (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
              {errorExportProyectos}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-3 border-t border-slate-100 pt-3 text-[10px] text-slate-500">
            <span className="flex items-center gap-1">
              <MapPinned size={12} className="text-cfg-700" /> Coordenadas estimadas en la capital
              municipal
            </span>
            <span className="flex items-center gap-1">
              <Database size={12} className="text-cfg-700" /> Fuente: XLSX oficiales CFG 2026
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
            <Info size={14} /> Notas sobre la calidad de los datos
          </h3>
          <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-amber-800">
            <li>
              Las coordenadas son <strong>estimadas</strong> (capital municipal con dispersión
              determinista): deben capturarse en campo antes de usarse para decisiones operativas.
            </li>
            <li>
              El RIF solo está disponible para una parte de los consejos comunales cargados; el
              resto queda pendiente de validación con la fuente oficial.
            </li>
            <li>
              Los estatus <em>Renovados 2026</em>, <em>VENCIDO</em> e <em>HISTORICO</em> se
              normalizaron desde los archivos originales y deben ratificarse por municipio.
            </li>
          </ul>
        </div>
      </section>
      )}

      <ReporteGraficoModal
        open={reporteAbierto}
        onClose={() => setReporteAbierto(false)}
        filtros={filtrosReporte}
        alcance={alcanceReporte}
        datasets={datasetsReporte}
        resumen={resumenReporte}
        salas={salasQuery.data}
        consejos={consejosQuery.data}
        heatmap={heatmapQuery.data}
        municipio={esConsultor ? municipioNombreSeleccionado ?? alcanceEtiqueta : undefined}
      />

    </div>
  );
}
