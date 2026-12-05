import { useDeferredValue, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, AlertCircle, ChevronDown, ChevronUp, Loader2, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { api, apiError } from '../lib/api';

interface TrazaUsuario {
  id: string;
  usuario_id: string | null;
  actor_id: string | null;
  email: string | null;
  nombre: string | null;
  usuario_nombre: string | null;
  actor_nombre: string | null;
  usuario_email: string | null;
  actor_email: string | null;
  actor_rol: string | null;
  accion: string;
  resultado: string;
  detalle: string | null;
  modulo: string | null;
  recurso_id: string | null;
  sesion_id: string | null;
  request_id: string | null;
  ip: string | null;
  user_agent: string | null;
  creado_en: string;
}

interface RespuestaTraza {
  items: TrazaUsuario[];
  total: number;
  limite: number;
  offset: number;
  acciones: Array<{ accion: string; total: number }>;
}

const ACCIONES: Record<string, { etiqueta: string; tono: string }> = {
  SESION_ABIERTA: { etiqueta: 'Sesión iniciada', tono: 'bg-emerald-50 text-emerald-700' },
  SESION_CERRADA: { etiqueta: 'Sesión cerrada', tono: 'bg-slate-100 text-slate-600' },
  LOGIN_EXITOSO: { etiqueta: 'Inicio de sesión', tono: 'bg-emerald-50 text-emerald-700' },
  LOGIN_ADMIN_DESAFIO: { etiqueta: 'Verificación administrativa pendiente', tono: 'bg-amber-50 text-amber-700' },
  LOGIN_FALLIDO: { etiqueta: 'Intento fallido', tono: 'bg-rose-50 text-rose-700' },
  LOGIN_BLOQUEADO: { etiqueta: 'Acceso bloqueado', tono: 'bg-amber-50 text-amber-700' },
  SESION_CONSULTOR_COMUNAL_CREADA: { etiqueta: 'Consultor comunal creado', tono: 'bg-sky-50 text-sky-700' },
  SESION_CONSULTOR_PENDIENTE: { etiqueta: 'Consultor pendiente', tono: 'bg-amber-50 text-amber-700' },
  SESION_CONSULTOR_AUTORIZADA: { etiqueta: 'Consultor autorizado', tono: 'bg-emerald-50 text-emerald-700' },
  SESION_AUTORIZACION_FALLIDA: { etiqueta: 'Autorización fallida', tono: 'bg-rose-50 text-rose-700' },
  SESION_ADMIN_PENDIENTE: { etiqueta: 'Admin pendiente', tono: 'bg-amber-50 text-amber-700' },
  SESION_ADMIN_AUTORIZADA: { etiqueta: 'Admin autorizado', tono: 'bg-emerald-50 text-emerald-700' },
  SOLICITUD_SESION_APROBADA: { etiqueta: 'Acceso aprobado', tono: 'bg-emerald-50 text-emerald-700' },
  SOLICITUD_SESION_RECHAZADA: { etiqueta: 'Acceso rechazado', tono: 'bg-rose-50 text-rose-700' },
  SOLICITUD_SESION_EXPIRADA: { etiqueta: 'Solicitud expirada', tono: 'bg-amber-50 text-amber-700' },
  SESION_RECHAZADA: { etiqueta: 'Sesión rechazada', tono: 'bg-rose-50 text-rose-700' },
  USUARIO_CREADO: { etiqueta: 'Cuenta creada', tono: 'bg-sky-50 text-sky-700' },
  USUARIO_ACTIVADO: { etiqueta: 'Cuenta activada', tono: 'bg-emerald-50 text-emerald-700' },
  USUARIO_DESACTIVADO: { etiqueta: 'Cuenta desactivada', tono: 'bg-slate-100 text-slate-600' },
  USUARIO_ELIMINADO: { etiqueta: 'Cuenta eliminada', tono: 'bg-rose-50 text-rose-700' },
  EXPORTACION_GOOGLE_SHEET: { etiqueta: 'Exportación Google Sheet', tono: 'bg-violet-50 text-violet-700' },
  DATOS_PROYECTO_ACTUALIZADOS: { etiqueta: 'Proyecto actualizado', tono: 'bg-cfg-50 text-cfg-700' },
  USUARIO_CAMBIADO: { etiqueta: 'Usuario modificado', tono: 'bg-orange-50 text-orange-700' },
  CLAVE_CAMBIADA: { etiqueta: 'Clave cambiada', tono: 'bg-orange-50 text-orange-700' },
  RECUPERACION_SOLICITADA: { etiqueta: 'Recuperación de clave', tono: 'bg-amber-50 text-amber-700' },
  USUARIO_TRAZA_CONSULTADA: { etiqueta: 'Traza consultada', tono: 'bg-slate-100 text-slate-600' },
};

/** Acciones que requieren supervisión administrativa */
const ACCIONES_ADMIN = new Set([
  'USUARIO_CREADO',
  'USUARIO_ACTIVADO',
  'USUARIO_DESACTIVADO',
  'USUARIO_ELIMINADO',
  'EXPORTACION_GOOGLE_SHEET',
  'SESION_ADMIN_AUTORIZADA',
  'SESION_CONSULTOR_AUTORIZADA',
  'SESION_RECHAZADA',
  'SOLICITUD_SESION_APROBADA',
  'SOLICITUD_SESION_RECHAZADA',
  'SOLICITUD_SESION_EXPIRADA',
  'DATOS_GOOGLE_SHEET_ACTUALIZADOS',
  'GOOGLE_SHEET_SINCRONIZADO',
  'ARCHIVO_IMPORTADO',
  'FILA_TERRITORIAL_EDITADA',
  'PROYECTO_REGISTRADO',
  'PROYECTO_SEGUIMIENTO_ACTUALIZADO',
  'PROYECTO_GEOREFERENCIADO',
  'PROYECTO_ELIMINADO',
  'BAREMO_ACTUALIZADO',
  'DATOS_PROYECTO_ACTUALIZADOS',
  'USUARIO_CAMBIADO',
]);

const TONO_RESULTADO: Record<string, string> = {
  OK: 'bg-emerald-50 text-emerald-700',
  FALLIDO: 'bg-rose-50 text-rose-700',
  PENDIENTE: 'bg-amber-50 text-amber-700',
};

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100';

function etiquetaAccion(accion: string) {
  return ACCIONES[accion]?.etiqueta ?? accion.replace(/_/g, ' ').toLowerCase();
}

function tonoAccion(accion: string) {
  return ACCIONES[accion]?.tono ?? 'bg-slate-100 text-slate-600';
}

function fechaHora(valor: string) {
  return new Date(valor).toLocaleString('es-VE', {
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}

/** Determina si una fila pertenece a una acción administrativa */
function esAccionAdmin(item: TrazaUsuario): boolean {
  return item.actor_rol === 'ADMIN_CFG' || item.actor_rol === 'SUPER_ADMIN' || ACCIONES_ADMIN.has(item.accion);
}

/** Componente local: muestra el detalle de una acción admin con expand/collapse */
function DetalleAdmin({ detalle, accion, actor }: { detalle: string | null; accion: string; actor: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const texto = detalle?.trim() || 'Sin detalle registrado.';
  const largo = texto.length > 120;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-1">
        <ShieldCheck size={12} className="mt-0.5 shrink-0 text-amber-600" />
        <div className="min-w-0 flex-1">
          {actor && (
            <p className="mb-0.5 text-[10px] font-semibold text-amber-700">
              {actor}
            </p>
          )}
          <p
            className={`whitespace-pre-wrap break-words text-slate-700 ${
              !expanded && largo ? 'line-clamp-2' : ''
            }`}
          >
            {texto}
          </p>
        </div>
      </div>

      {largo && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-0.5 self-start text-[10px] font-semibold text-amber-700 hover:text-amber-900"
        >
          {expanded ? (
            <>
              <ChevronUp size={11} /> Colapsar
            </>
          ) : (
            <>
              <ChevronDown size={11} /> Ver todo
            </>
          )}
        </button>
      )}

      <span
        className={`inline-flex self-start rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${tonoAccion(accion)}`}
      >
        {etiquetaAccion(accion)}
      </span>
    </div>
  );
}

export function TrazaUsuariosPanel({
  usuarios,
}: {
  usuarios: Array<{ id: string; nombre: string | null; email: string }>;
}) {
  const [accion, setAccion] = useState('');
  const [buscar, setBuscar] = useState('');
  const [usuarioId, setUsuarioId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [offset, setOffset] = useState(0);
  const buscarDiferido = useDeferredValue(buscar);
  const sessionIdValido =
    !sessionId.trim() ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      sessionId.trim(),
    );

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery<RespuestaTraza>({
    queryKey: ['traza-usuarios', accion, buscarDiferido, usuarioId, sessionId, offset],
    queryFn: async () => {
      const { data: respuesta } = await api.get<RespuestaTraza>('/auth/traza', {
        params: {
          accion: accion || undefined,
          buscar: buscarDiferido.trim() || undefined,
          usuario_id: usuarioId || undefined,
          session_id: sessionId.trim() || undefined,
          limite: 100,
          offset,
        },
      });
      return respuesta;
    },
    enabled: sessionIdValido,
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card">
      <header className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cfg-100 text-cfg-800">
            <Activity size={17} />
          </span>
          <div>
            <h3 className="text-sm font-bold text-cfg-900">Traza de usuarios</h3>
            <p className="text-[11px] text-slate-500">
              Inicio y cierre de sesión, accesos, cambios de cuenta y operaciones relevantes.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-semibold text-slate-500">
            {total.toLocaleString('es-VE')} evento(s)
          </span>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            {isFetching ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            Actualizar
          </button>
        </div>
      </header>

      <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-[minmax(0,1fr)_240px]">
        <label className="text-xs font-semibold text-slate-700">
          Buscar
          <span className="relative mt-1 block">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={buscar}
              onChange={(event) => {
                setBuscar(event.target.value);
                setOffset(0);
              }}
              className={`${inputClass} mt-0 pl-8`}
              placeholder="Usuario, correo, detalle o IP..."
            />
          </span>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Acción
          <select
            value={accion}
            onChange={(event) => {
              setAccion(event.target.value);
              setOffset(0);
            }}
            className={inputClass}
          >
            <option value="">Todas las acciones</option>
            {data?.acciones.map((opcion) => (
              <option key={opcion.accion} value={opcion.accion}>
                {etiquetaAccion(opcion.accion)} ({opcion.total})
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Usuario
          <select
            value={usuarioId}
            onChange={(event) => {
              setUsuarioId(event.target.value);
              setOffset(0);
            }}
            className={inputClass}
          >
            <option value="">Todos los usuarios</option>
            {usuarios.map((usuario) => (
              <option key={usuario.id} value={usuario.id}>
                {usuario.nombre || usuario.email}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Sesión (ID)
          <input
            value={sessionId}
            aria-invalid={!sessionIdValido}
            onChange={(event) => {
              setSessionId(event.target.value);
              setOffset(0);
            }}
            className={inputClass}
            placeholder="UUID de sesión"
            maxLength={36}
          />
          {!sessionIdValido && (
            <span className="mt-1 block font-normal text-rose-600">Ingrese un ID de sesión UUID válido.</span>
          )}
        </label>
      </div>

      {/* Leyenda admin */}
      <div className="flex items-center gap-1.5 border-b border-slate-100 bg-amber-50/60 px-4 py-2">
        <ShieldCheck size={12} className="shrink-0 text-amber-600" />
        <p className="text-[10px] text-amber-800">
          Las filas marcadas con <span className="font-bold">fondo dorado</span> corresponden a actividades administrativas.
          El ID de sesión permite agrupar la actividad realizada durante una misma sesión.
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Cargando traza…
        </div>
      ) : isError ? (
        <p role="alert" className="flex items-center justify-center gap-2 p-6 text-sm text-rose-700">
          <AlertCircle size={16} /> No se pudo cargar la traza: {apiError(error)}
        </p>
      ) : items.length === 0 ? (
        <p className="p-6 text-center text-sm text-slate-500">
          No hay eventos que coincidan con los filtros seleccionados.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1450px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Fecha y hora</th>
                <th className="px-4 py-3 font-semibold">Usuario</th>
                <th className="px-4 py-3 font-semibold">Acción</th>
                <th className="px-4 py-3 font-semibold">Resultado</th>
                <th className="px-4 py-3 font-semibold">Detalle</th>
                <th className="px-4 py-3 font-semibold">Módulo / recurso</th>
                <th className="px-4 py-3 font-semibold">Sesión</th>
                <th className="px-4 py-3 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck size={11} className="text-amber-600" />
                    Acción administrativa
                  </span>
                </th>
                <th className="px-4 py-3 font-semibold">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => {
                const usuario = item.usuario_nombre || item.nombre || item.email || 'Sistema';
                const correo = item.usuario_email || item.email;
                const actor = item.actor_nombre || item.actor_email;
                const muestraActor =
                  Boolean(item.actor_id) &&
                  item.actor_id !== item.usuario_id &&
                  Boolean(actor);
                const esAdmin = esAccionAdmin(item);

                return (
                  <tr
                    key={item.id}
                    className={`align-top ${esAdmin ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50/60'}`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {fechaHora(item.creado_en)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{usuario}</p>
                      {correo && correo !== usuario ? (
                        <p className="mt-0.5 text-[10px] text-slate-500">{correo}</p>
                      ) : null}
                      {muestraActor ? (
                        <p className="mt-0.5 text-[10px] text-slate-400">Ejecutado por {actor}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-[10px] font-bold ${tonoAccion(
                          item.accion,
                        )}`}
                      >
                        {etiquetaAccion(item.accion)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-[10px] font-bold ${
                          TONO_RESULTADO[item.resultado] ?? 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.resultado}
                      </span>
                    </td>
                    <td className="max-w-[260px] px-4 py-3 text-slate-600">
                      <p className="line-clamp-2" title={item.detalle ?? undefined}>
                        {item.detalle || 'Sin detalle'}
                      </p>
                      {item.user_agent ? (
                        <p className="mt-0.5 line-clamp-1 text-[10px] text-slate-400" title={item.user_agent}>
                          {item.user_agent}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <p>{item.modulo || '—'}</p>
                      {item.recurso_id && (
                        <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-slate-400" title={item.recurso_id}>
                          {item.recurso_id}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {item.sesion_id ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSessionId(item.sesion_id ?? '');
                            setOffset(0);
                          }}
                          className="font-mono text-[10px] text-cfg-700 hover:underline"
                          title={item.sesion_id}
                        >
                          {item.sesion_id.slice(0, 8)}…
                        </button>
                      ) : (
                        <span className="text-slate-400">Sin sesión</span>
                      )}
                      {item.request_id && (
                        <p className="mt-1 font-mono text-[9px] text-slate-400" title={`Request ID: ${item.request_id}`}>
                          Req. {item.request_id.slice(0, 8)}…
                        </p>
                      )}
                    </td>

                    <td className="max-w-[300px] px-4 py-3">
                      {esAdmin ? (
                        <DetalleAdmin
                          detalle={item.detalle}
                          accion={item.accion}
                          actor={muestraActor ? actor : null}
                        />
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {item.ip ? (
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                          {item.ip}
                        </code>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data && items.length > 0 && (
        <footer className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
          <span className="text-[11px] text-slate-500">
            Mostrando {offset + 1}–{Math.min(offset + items.length, total)} de {total}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0 || isFetching}
              onClick={() => setOffset(Math.max(0, offset - data.limite))}
              className="rounded border border-slate-200 px-2.5 py-1 text-xs disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={offset + data.limite >= total || isFetching}
              onClick={() => setOffset(offset + data.limite)}
              className="rounded border border-slate-200 px-2.5 py-1 text-xs disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        </footer>
      )}
    </section>
  );
}
