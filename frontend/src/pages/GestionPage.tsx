import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Loader2,
  Mail,
  MessageSquare,
  Save,
  Send,
  Settings2,
} from 'lucide-react';
import { api, apiError } from '../lib/api';
import type { ListadoProyectos } from '../types';

interface AlertasConfig {
  dias_aviso_entrega: number;
  alertar_documentos_faltantes: boolean;
  alertar_firmas_faltantes: boolean;
  correo_sistematizador: string;
  actualizado_en: string;
}

interface Incidencia {
  id: string;
  proyecto_id: string | null;
  proyecto_codigo: string | null;
  proyecto: string | null;
  tipo: string;
  descripcion: string;
  prioridad: string;
  estatus: string;
  creado_en: string;
  creado_por: string | null;
}

interface Mensaje {
  id: string;
  proyecto_id: string | null;
  proyecto_codigo: string | null;
  proyecto: string | null;
  asunto: string;
  mensaje: string;
  creado_en: string;
  enviado_por: string | null;
}

const TIPOS_INCIDENCIA = [
  { value: 'FALTA_DOCUMENTO', label: 'Falta de documento' },
  { value: 'FALTA_FIRMA', label: 'Falta de firma' },
  { value: 'RETRASO_ENTREGA', label: 'Retraso en la entrega' },
  { value: 'RENDICION', label: 'Rendición pendiente' },
  { value: 'CONVENIO', label: 'Convenio pendiente' },
  { value: 'OTRO', label: 'Otro' },
] as const;

const PRIORIDADES = ['BAJA', 'MEDIA', 'ALTA', 'CRITICA'] as const;
const ESTATUS_INCIDENCIA = ['ABIERTA', 'EN_PROCESO', 'CERRADA'] as const;

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100';

export function GestionPage() {
  const queryClient = useQueryClient();
  const [mensajeExito, setMensajeExito] = useState('');
  const [errorOperacion, setErrorOperacion] = useState('');

  const configQuery = useQuery<AlertasConfig>({
    queryKey: ['admin-alertas-config'],
    queryFn: async () => (await api.get<AlertasConfig>('/admin/alertas-config')).data,
  });
  const incidenciasQuery = useQuery<Incidencia[]>({
    queryKey: ['admin-incidencias'],
    queryFn: async () => (await api.get<Incidencia[]>('/admin/incidencias')).data,
  });
  const mensajesQuery = useQuery<Mensaje[]>({
    queryKey: ['admin-mensajes'],
    queryFn: async () => (await api.get<Mensaje[]>('/admin/mensajes')).data,
  });
  const proyectosQuery = useQuery<ListadoProyectos>({
    queryKey: ['admin-proyectos-selector'],
    queryFn: async () => (await api.get<ListadoProyectos>('/proyectos', { params: { limit: 100 } })).data,
  });

  const [config, setConfig] = useState({
    dias_aviso_entrega: 7,
    alertar_documentos_faltantes: true,
    alertar_firmas_faltantes: true,
    correo_sistematizador: '',
  });

  useEffect(() => {
    if (configQuery.data) {
      setConfig({
        dias_aviso_entrega: configQuery.data.dias_aviso_entrega,
        alertar_documentos_faltantes: configQuery.data.alertar_documentos_faltantes,
        alertar_firmas_faltantes: configQuery.data.alertar_firmas_faltantes,
        correo_sistematizador: configQuery.data.correo_sistematizador ?? '',
      });
    }
  }, [configQuery.data]);

  const proyectos = proyectosQuery.data?.items ?? [];
  const opcionesProyecto = useMemo(
    () =>
      proyectos.map((proyecto) => ({
        id: proyecto.id,
        label: `${proyecto.codigo} · ${proyecto.nombre}`,
      })),
    [proyectos],
  );

  const [incidencia, setIncidencia] = useState({
    proyecto_id: '',
    tipo: 'FALTA_DOCUMENTO',
    descripcion: '',
    prioridad: 'MEDIA',
  });
  const [mensaje, setMensaje] = useState({
    proyecto_id: '',
    asunto: '',
    mensaje: '',
  });

  function aviso(texto: string) {
    setMensajeExito(texto);
    setErrorOperacion('');
  }

  function fallo(error: unknown) {
    setErrorOperacion(apiError(error));
    setMensajeExito('');
  }

  const guardarConfig = useMutation({
    mutationFn: async () => (await api.patch('/admin/alertas-config', config)).data,
    onSuccess: async () => {
      aviso('Configuración de alertas actualizada.');
      await queryClient.invalidateQueries({ queryKey: ['admin-alertas-config'] });
    },
    onError: fallo,
  });

  const crearIncidencia = useMutation({
    mutationFn: async () =>
      (
        await api.post('/admin/incidencias', {
          proyecto_id: incidencia.proyecto_id || undefined,
          tipo: incidencia.tipo,
          descripcion: incidencia.descripcion,
          prioridad: incidencia.prioridad,
        })
      ).data,
    onSuccess: async () => {
      aviso('Reporte de incidencia registrado.');
      setIncidencia({ proyecto_id: '', tipo: 'FALTA_DOCUMENTO', descripcion: '', prioridad: 'MEDIA' });
      await queryClient.invalidateQueries({ queryKey: ['admin-incidencias'] });
    },
    onError: fallo,
  });

  const actualizarEstatus = useMutation({
    mutationFn: async ({ id, estatus }: { id: string; estatus: string }) =>
      (await api.patch(`/admin/incidencias/${id}/estatus`, { estatus })).data,
    onSuccess: async () => {
      aviso('Estatus de incidencia actualizado.');
      await queryClient.invalidateQueries({ queryKey: ['admin-incidencias'] });
    },
    onError: fallo,
  });

  const crearMensaje = useMutation({
    mutationFn: async () =>
      (
        await api.post('/admin/mensajes', {
          proyecto_id: mensaje.proyecto_id || undefined,
          asunto: mensaje.asunto,
          mensaje: mensaje.mensaje,
        })
      ).data,
    onSuccess: async () => {
      aviso('Mensaje registrado para el sistematizador.');
      setMensaje({ proyecto_id: '', asunto: '', mensaje: '' });
      await queryClient.invalidateQueries({ queryKey: ['admin-mensajes'] });
    },
    onError: fallo,
  });

  const correoSistematizador = config.correo_sistematizador.trim();

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cfg-100 text-cfg-800">
          <Settings2 size={20} />
        </span>
        <div>
          <h2 className="text-lg font-bold text-cfg-900">Gestión y alertas administrativas</h2>
          <p className="mt-1 text-xs text-slate-500">
            Configure las alertas por fechas de entrega, documentos y firmas, reporte incidencias y
            comuníquese con el sistematizador.
          </p>
        </div>
      </header>

      {(mensajeExito || errorOperacion) && (
        <div
          role={errorOperacion ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
            errorOperacion ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'
          }`}
        >
          {errorOperacion ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          {errorOperacion || mensajeExito}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <BellRing size={17} className="text-cfg-700" />
            <div>
              <h3 className="text-sm font-bold text-cfg-900">Alertas de incidencias</h3>
              <p className="text-[11px] text-slate-500">
                Criterios aplicados al monitoreo de proyectos y expedientes.
              </p>
            </div>
          </div>

          {configQuery.isLoading ? (
            <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
              <Loader2 size={14} className="animate-spin" /> Cargando configuración…
            </div>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                guardarConfig.mutate();
              }}
              className="space-y-4"
            >
              <label className="block text-xs font-semibold text-slate-700">
                Días de aviso antes de la fecha de entrega
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={config.dias_aviso_entrega}
                  onChange={(event) =>
                    setConfig((actual) => ({
                      ...actual,
                      dias_aviso_entrega: Number(event.target.value),
                    }))
                  }
                  className={inputClass}
                />
              </label>

              <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={config.alertar_documentos_faltantes}
                  onChange={(event) =>
                    setConfig((actual) => ({
                      ...actual,
                      alertar_documentos_faltantes: event.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-cfg-700"
                />
                Alertar cuando falten documentos del expediente
              </label>

              <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={config.alertar_firmas_faltantes}
                  onChange={(event) =>
                    setConfig((actual) => ({
                      ...actual,
                      alertar_firmas_faltantes: event.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 accent-cfg-700"
                />
                Alertar cuando falten firmas en los recaudos
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Correo del sistematizador
                <input
                  type="email"
                  value={config.correo_sistematizador}
                  onChange={(event) =>
                    setConfig((actual) => ({
                      ...actual,
                      correo_sistematizador: event.target.value,
                    }))
                  }
                  placeholder="sistematizador@cfg.gob.ve"
                  className={inputClass}
                />
                <span className="mt-1 block font-normal text-slate-500">
                  Se usará para el enlace de comunicación directa desde esta página.
                </span>
              </label>

              <button
                type="submit"
                disabled={guardarConfig.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-cfg-800 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-cfg-700 disabled:opacity-60"
              >
                {guardarConfig.isPending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Guardar configuración
              </button>
            </form>
          )}
        </section>

        <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <AlertTriangle size={17} className="text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-cfg-900">Reportar una incidencia</h3>
              <p className="text-[11px] text-slate-500">
                Registre incidencias por documentos, firmas, entregas, rendición o convenio.
              </p>
            </div>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              crearIncidencia.mutate();
            }}
            className="space-y-3"
          >
            <label className="block text-xs font-semibold text-slate-700">
              Proyecto (opcional)
              <select
                value={incidencia.proyecto_id}
                onChange={(event) =>
                  setIncidencia((actual) => ({ ...actual, proyecto_id: event.target.value }))
                }
                className={inputClass}
              >
                <option value="">Sin proyecto asociado</option>
                {opcionesProyecto.map((opcion) => (
                  <option key={opcion.id} value={opcion.id}>
                    {opcion.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Tipo
                <select
                  value={incidencia.tipo}
                  onChange={(event) =>
                    setIncidencia((actual) => ({ ...actual, tipo: event.target.value }))
                  }
                  className={inputClass}
                >
                  {TIPOS_INCIDENCIA.map((tipo) => (
                    <option key={tipo.value} value={tipo.value}>
                      {tipo.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Prioridad
                <select
                  value={incidencia.prioridad}
                  onChange={(event) =>
                    setIncidencia((actual) => ({ ...actual, prioridad: event.target.value }))
                  }
                  className={inputClass}
                >
                  {PRIORIDADES.map((prioridad) => (
                    <option key={prioridad} value={prioridad}>
                      {prioridad}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Descripción
              <textarea
                required
                rows={3}
                value={incidencia.descripcion}
                onChange={(event) =>
                  setIncidencia((actual) => ({ ...actual, descripcion: event.target.value }))
                }
                placeholder="Detalle la incidencia detectada…"
                className={inputClass}
              />
            </label>

            <button
              type="submit"
              disabled={crearIncidencia.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-cfg-800 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-cfg-700 disabled:opacity-60"
            >
              {crearIncidencia.isPending ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <AlertTriangle size={15} />
              )}
              Registrar incidencia
            </button>
          </form>
        </section>
      </div>

      <section className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-cfg-900">Incidencias reportadas</h3>
            <p className="text-[11px] text-slate-500">{incidenciasQuery.data?.length ?? 0} registros</p>
          </div>
          <button
            type="button"
            onClick={() => void incidenciasQuery.refetch()}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Actualizar
          </button>
        </header>

        {incidenciasQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-xs text-slate-500">
            <Loader2 size={15} className="animate-spin" /> Cargando incidencias…
          </div>
        ) : !incidenciasQuery.data?.length ? (
          <p className="p-8 text-center text-xs text-slate-500">Aún no hay incidencias reportadas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Fecha</th>
                  <th className="px-3 py-2.5 font-semibold">Proyecto</th>
                  <th className="px-3 py-2.5 font-semibold">Tipo</th>
                  <th className="px-3 py-2.5 font-semibold">Descripción</th>
                  <th className="px-3 py-2.5 font-semibold">Prioridad</th>
                  <th className="px-3 py-2.5 font-semibold">Estatus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incidenciasQuery.data.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="px-4 py-3 text-[10px] text-slate-500">
                      {new Date(item.creado_en).toLocaleString('es-VE')}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {item.proyecto_codigo ? (
                        <>
                          <span className="font-mono text-[10px] font-bold text-cfg-900">{item.proyecto_codigo}</span>
                          <p className="text-[10px] text-slate-500">{item.proyecto}</p>
                        </>
                      ) : (
                        <span className="text-slate-400">Sin proyecto</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-700">{item.tipo.replace(/_/g, ' ')}</td>
                    <td className="max-w-[280px] break-words px-3 py-3 text-slate-600">{item.descripcion}</td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        {item.prioridad}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <select
                        value={item.estatus}
                        disabled={actualizarEstatus.isPending}
                        onChange={(event) =>
                          actualizarEstatus.mutate({ id: item.id, estatus: event.target.value })
                        }
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[11px]"
                      >
                        {ESTATUS_INCIDENCIA.map((estatus) => (
                          <option key={estatus} value={estatus}>
                            {estatus.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <MessageSquare size={17} className="text-cfg-700" />
            <div>
              <h3 className="text-sm font-bold text-cfg-900">Comunicarse con el sistematizador</h3>
              <p className="text-[11px] text-slate-500">
                Deje un mensaje registrado y/o abra el correo directo.
              </p>
            </div>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              crearMensaje.mutate();
            }}
            className="space-y-3"
          >
            <label className="block text-xs font-semibold text-slate-700">
              Proyecto (opcional)
              <select
                value={mensaje.proyecto_id}
                onChange={(event) =>
                  setMensaje((actual) => ({ ...actual, proyecto_id: event.target.value }))
                }
                className={inputClass}
              >
                <option value="">Sin proyecto asociado</option>
                {opcionesProyecto.map((opcion) => (
                  <option key={opcion.id} value={opcion.id}>
                    {opcion.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Asunto
              <input
                required
                value={mensaje.asunto}
                onChange={(event) =>
                  setMensaje((actual) => ({ ...actual, asunto: event.target.value }))
                }
                className={inputClass}
                placeholder="Solicitud de revisión de expediente…"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Mensaje
              <textarea
                required
                rows={3}
                value={mensaje.mensaje}
                onChange={(event) =>
                  setMensaje((actual) => ({ ...actual, mensaje: event.target.value }))
                }
                className={inputClass}
                placeholder="Escriba las indicaciones para el sistematizador…"
              />
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={crearMensaje.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-cfg-800 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-cfg-700 disabled:opacity-60"
              >
                {crearMensaje.isPending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                Registrar mensaje
              </button>
              <a
                href={`mailto:${correoSistematizador}?subject=${encodeURIComponent(mensaje.asunto || 'SIGMPP · Comunicación administrativa')}&body=${encodeURIComponent(mensaje.mensaje)}`}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold transition ${
                  correoSistematizador
                    ? 'border-cfg-700 text-cfg-800 hover:bg-cfg-50'
                    : 'pointer-events-none border-slate-200 text-slate-400'
                }`}
                title={correoSistematizador ? `Enviar a ${correoSistematizador}` : 'Configure el correo del sistematizador'}
              >
                <Mail size={15} />
                Abrir correo
              </a>
            </div>
          </form>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card">
          <header className="border-b border-slate-100 px-4 py-3">
            <h3 className="text-sm font-bold text-cfg-900">Mensajes registrados</h3>
            <p className="text-[11px] text-slate-500">{mensajesQuery.data?.length ?? 0} mensajes</p>
          </header>
          {mensajesQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-xs text-slate-500">
              <Loader2 size={15} className="animate-spin" /> Cargando mensajes…
            </div>
          ) : !mensajesQuery.data?.length ? (
            <p className="p-8 text-center text-xs text-slate-500">Aún no hay mensajes registrados.</p>
          ) : (
            <div className="scrollbar-thin max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
              {mensajesQuery.data.map((item) => (
                <article key={item.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-cfg-900">{item.asunto}</p>
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {new Date(item.creado_en).toLocaleDateString('es-VE')}
                    </span>
                  </div>
                  {item.proyecto_codigo ? (
                    <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                      {item.proyecto_codigo} · {item.proyecto}
                    </p>
                  ) : null}
                  <p className="mt-1 whitespace-pre-wrap text-[11px] text-slate-700">{item.mensaje}</p>
                  {item.enviado_por ? (
                    <p className="mt-1 text-[10px] text-slate-400">Enviado por {item.enviado_por}</p>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
