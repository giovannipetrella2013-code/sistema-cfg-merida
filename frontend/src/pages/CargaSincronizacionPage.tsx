import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock3,
  Database,
  Download,
  FileSpreadsheet,
  Layers,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatNumero } from '../lib/format';
import { KpiCard } from '../components/KpiCard';

interface Conteo {
  valor: string;
  cantidad: number;
}

interface Resumen {
  total_registros: number;
  municipios: number;
  consultas: number;
  ultima_sincronizacion: string | null;
  verificados_ultimo_lote: number;
  duplicados_ultimo_lote: number;
  duplicados_acumulados: number;
  verificados_acumulados: number;
  conteos_municipio: Conteo[];
  conteos_consulta: Conteo[];
  nuevos_por_municipio: Conteo[];
  duplicados_por_municipio: Conteo[];
}

interface Lote {
  id: string;
  fecha_hora: string;
  origen: string;
  nombre_archivo: string | null;
  filas_recibidas: number;
  filas_verificadas: number;
  filas_duplicadas: number;
  filas_rechazadas: number;
  municipios: number;
  consultas: number;
  estado: string;
  webhook_estado: string;
  usuario: string;
}

interface Historial {
  items: Lote[];
  total: number;
}

interface ResultadoImportacion {
  lote_id: string;
  filas_recibidas: number;
  filas_verificadas: number;
  filas_duplicadas: number;
  filas_rechazadas: number;
  sincronizado_google: boolean;
  webhook_estado: string;
  archivo_depurado: string;
}

function fechaHora(valor: string | null | undefined): string {
  if (!valor) return '—';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return '—';
  return fecha.toLocaleString('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function TablaConteos({ titulo, filas }: { titulo: string; filas: Conteo[] }) {
  return (
    <section className="min-w-0 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <h3 className="mb-3 text-sm font-bold text-cfg-800">{titulo}</h3>
      {filas.length === 0 ? (
        <p className="text-sm text-slate-500">Sin datos para mostrar.</p>
      ) : (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full min-w-[16rem] text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-2 py-2">Valor</th>
                <th className="px-2 py-2 text-right">Cantidad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filas.map((fila) => (
                <tr key={fila.valor}>
                  <td className="break-words px-2 py-2 text-slate-700">{fila.valor}</td>
                  <td className="px-2 py-2 text-right font-semibold text-slate-900">
                    {formatNumero(fila.cantidad)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function GraficoBarras({
  titulo,
  filas,
  color,
  etiqueta,
}: {
  titulo: string;
  filas: Conteo[];
  color: string;
  etiqueta: string;
}) {
  const maximo = Math.max(1, ...filas.map((fila) => fila.cantidad));
  const total = filas.reduce((suma, fila) => suma + fila.cantidad, 0);

  return (
    <section className="min-w-0 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-bold text-cfg-800">{titulo}</h3>
        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600">
          {formatNumero(total)} {etiqueta}
        </span>
      </div>
      {filas.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Sin datos para mostrar.</p>
      ) : (
        <div
          className="mt-4 max-h-72 space-y-3 overflow-y-auto"
          role="img"
          aria-label={`${titulo}: ${filas.map((fila) => `${fila.valor}, ${fila.cantidad}`).join('; ')}`}
        >
          {filas.map((fila) => (
            <div key={fila.valor} className="min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-sm text-slate-700" title={fila.valor}>
                  {fila.valor}
                </span>
                <span className="shrink-0 text-sm font-bold text-slate-900">
                  {formatNumero(fila.cantidad)}
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${color}`}
                  style={{ width: `${Math.max(2, (fila.cantidad / maximo) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function CargaSincronizacionPage() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const limite = 20;
  const [offset, setOffset] = useState(0);
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null);

  const resumen = useQuery<Resumen>({
    queryKey: ['google-sheet', 'importacion', 'resumen'],
    queryFn: async () => (await api.get('/google-sheet/importacion/resumen')).data,
  });

  const historial = useQuery<Historial>({
    queryKey: ['google-sheet', 'importacion', 'historial', limite, offset],
    queryFn: async () =>
      (await api.get('/google-sheet/importacion/historial', { params: { limit: limite, offset } }))
        .data,
  });

  const importar = useMutation({
    mutationFn: async (seleccion: File) => {
      const formData = new FormData();
      formData.append('archivo', seleccion);
      return (await api.post('/google-sheet/importar', formData)).data as ResultadoImportacion;
    },
    onSuccess: (datos) => {
      setResultado(datos);
      void queryClient.invalidateQueries({ queryKey: ['google-sheet', 'importacion'] });
      void queryClient.invalidateQueries({ queryKey: ['proyectos'] });
    },
  });

  const seleccionar = (evento: ChangeEvent<HTMLInputElement>) => {
    setArchivo(evento.target.files?.[0] ?? null);
    setResultado(null);
  };

  const exportar = useMutation({
    mutationFn: async () => {
      const respuesta = await api.post('/google-sheet/exportar.xlsx', {}, { responseType: 'blob' });
      return respuesta.data as Blob;
    },
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `google-sheet-sincronizado-${new Date().toISOString().slice(0, 10)}.xlsx`;
      enlace.click();
      URL.revokeObjectURL(url);
    },
  });

  const descargarDepurado = () => {
    if (!resultado) return;
    const binario = atob(resultado.archivo_depurado);
    const bytes = new Uint8Array(binario.length);
    for (let indice = 0; indice < binario.length; indice += 1) {
      bytes[indice] = binario.charCodeAt(indice);
    }
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'sinco_project_depurado.xlsx';
    enlace.click();
    URL.revokeObjectURL(url);
  };

  const datos = resumen.data;
  const totalHistorial = historial.data?.total ?? 0;

  return (
    <div className="space-y-6 pb-24">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight text-cfg-900">
            Carga y sincronización
          </h1>
          <p className="mt-1 max-w-3xl break-words text-sm text-slate-600">
            Analice el XLS local, omita los códigos ya presentes en el Google Sheet, revise los
            conteos y registre cada sincronización.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportar.isPending}
            title="Descarga hasta 10.000 filas del Google Sheet sincronizado; el Excel indica si se truncó"
            onClick={() => exportar.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-cfg-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-cfg-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={16} /> {exportar.isPending ? 'Generando…' : 'Descargar Excel del Sheet'}
          </button>
          <button
            type="button"
            onClick={() => {
              void resumen.refetch();
              void historial.refetch();
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-cfg-800 ring-1 ring-slate-200 transition hover:ring-cfg-400"
          >
            <RefreshCw size={16} /> Actualizar
          </button>
        </div>
      </header>

      {(resumen.isError || historial.isError || importar.isError || exportar.isError) && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-red-200">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" />
          <span className="break-words">
            No fue posible completar la operación. Verifique su sesión e intente de nuevo.
          </span>
        </div>
      )}

      <section className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Registros vigentes"
          value={formatNumero(datos?.total_registros)}
          hint="Registros activos del CSV publicado"
          icon={Database}
          tone="verde"
        />
        <KpiCard
          label="Duplicados"
          value={formatNumero(resultado?.filas_duplicadas ?? datos?.duplicados_ultimo_lote ?? 0)}
          hint="Códigos ya presentes en el Sheet"
          icon={ShieldAlert}
          tone="ambar"
        />
        <KpiCard
          label="Municipios"
          value={formatNumero(datos?.municipios)}
          hint={`${formatNumero(datos?.consultas)} consultas populares`}
          icon={Layers}
          tone="azul"
        />
        <KpiCard
          label="Última sincronización"
          value={fechaHora(datos?.ultima_sincronizacion)}
          hint="Lote completado más reciente"
          icon={Clock3}
          tone="neutral"
        />
      </section>

      <section className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
        <article className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="flex items-center gap-2 text-lg font-bold text-cfg-800">
            <FileSpreadsheet size={20} /> Analizar archivo local
          </h2>
          <p className="mt-2 break-words text-sm text-slate-600">
            Acepte <strong>.xls</strong>, <strong>.xlsx</strong> o <strong>.csv</strong> (máximo 5 MB).
            El archivo original no se modifica; se genera una copia depurada descargable.
          </p>
          <input
            ref={inputRef}
            type="file"
            accept=".xls,.xlsx,.csv"
            onChange={seleccionar}
            className="mt-4 block w-full min-w-0 text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-cfg-50 file:px-3 file:py-2 file:text-sm file:font-bold file:text-cfg-800"
          />
          <button
            type="button"
            disabled={!archivo || importar.isPending}
            onClick={() => archivo && importar.mutate(archivo)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-cfg-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-cfg-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {importar.isPending ? 'Procesando…' : 'Analizar y cargar'}
          </button>
        </article>

        <article className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="text-lg font-bold text-cfg-800">Estado de las fuentes</h2>
          <dl className="mt-3 space-y-3 text-sm">
            <div className="min-w-0">
              <dt className="font-semibold text-slate-500">Google Sheet</dt>
              <dd className="break-all text-cfg-800">
                {datos ? (
                  <a
                    href="https://docs.google.com/spreadsheets/d/e/2PACX-1vTaxWW6P0XNsAtx3Ps6Zh8Mo74Vt9zI6TKBFSEJxtSkcIz9fTAdZ80hYL9XQdeVv8JaomDIY_cM-zIL/pub?output=csv"
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    CSV publicado (lectura)
                  </a>
                ) : (
                  'Cargando…'
                )}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Lotes registrados</dt>
              <dd className="text-slate-900">{formatNumero(totalHistorial)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Verificados acumulados</dt>
              <dd className="text-slate-900">{formatNumero(datos?.verificados_acumulados)}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-500">Duplicados acumulados</dt>
              <dd className="text-slate-900">{formatNumero(datos?.duplicados_acumulados)}</dd>
            </div>
          </dl>
        </article>
      </section>

      {resultado && (
        <section className="space-y-4 rounded-2xl bg-emerald-50 p-5 ring-1 ring-emerald-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-900">
              <CheckCircle2 size={20} /> Carga completada
            </h2>
            {resultado.archivo_depurado ? (
              <button
                type="button"
                onClick={descargarDepurado}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-800"
              >
                <Download size={16} /> Descargar XLSX depurado
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-emerald-900">
            <span>Recibidas: <strong>{formatNumero(resultado.filas_recibidas)}</strong></span>
            <span>Verificadas: <strong>{formatNumero(resultado.filas_verificadas)}</strong></span>
            <span>Duplicados: <strong>{formatNumero(resultado.filas_duplicadas)}</strong></span>
            <span>Rechazadas: <strong>{formatNumero(resultado.filas_rechazadas)}</strong></span>
            <span>Webhook: <strong>{resultado.webhook_estado}</strong></span>
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-cfg-800">
          Control de datos por municipio: nuevos cargados y sincronizados con la base de datos
        </h2>
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <GraficoBarras
            titulo="Datos nuevos cargados por municipio"
            filas={datos?.nuevos_por_municipio ?? []}
            color="bg-emerald-500"
            etiqueta="nuevos"
          />
          <GraficoBarras
            titulo="Duplicados contabilizados por municipio"
            filas={datos?.duplicados_por_municipio ?? []}
            color="bg-amber-500"
            etiqueta="duplicados"
          />
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-cfg-800">
          Total de proyectos identificados en base de datos por municipios y consulta popular
        </h2>
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <TablaConteos titulo="Conteo por municipio" filas={datos?.conteos_municipio ?? []} />
          <TablaConteos titulo="Conteo por consulta" filas={datos?.conteos_consulta ?? []} />
        </div>
      </section>

      <section className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-bold text-cfg-800">Historial de sincronización</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Fecha y hora</th>
                <th className="px-3 py-2">Origen</th>
                <th className="px-3 py-2">Archivo</th>
                <th className="px-3 py-2 text-right">Recibidas</th>
                <th className="px-3 py-2 text-right">Verificadas</th>
                <th className="px-3 py-2 text-right">Duplicadas</th>
                <th className="px-3 py-2">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(historial.data?.items ?? []).map((lote) => (
                <tr key={lote.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                    {fechaHora(lote.fecha_hora)}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{lote.origen}</td>
                  <td className="break-all px-3 py-2 text-slate-500">
                    {lote.nombre_archivo ?? 'Google Sheet'}
                  </td>
                  <td className="px-3 py-2 text-right">{formatNumero(lote.filas_recibidas)}</td>
                  <td className="px-3 py-2 text-right">{formatNumero(lote.filas_verificadas)}</td>
                  <td className="px-3 py-2 text-right">{formatNumero(lote.filas_duplicadas)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-700">{lote.estado}</td>
                </tr>
              ))}
              {!historial.isLoading && (historial.data?.items.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-500">
                    Aún no hay sincronizaciones registradas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <span>
            {formatNumero(totalHistorial)} registros · {fechaHora(datos?.ultima_sincronizacion)}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - limite))}
              className="rounded-lg bg-slate-100 px-3 py-1.5 font-bold text-slate-700 disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={offset + limite >= totalHistorial}
              onClick={() => setOffset(offset + limite)}
              className="rounded-lg bg-slate-100 px-3 py-1.5 font-bold text-slate-700 disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
