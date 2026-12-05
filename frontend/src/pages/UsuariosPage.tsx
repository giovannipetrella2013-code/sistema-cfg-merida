import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck, Trash2, UserPlus, Users, UserX } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiError } from '../lib/api';
import { ROLES_CONSULTOR, ROL_LABEL } from '../lib/format';
import type { Rol } from '../types';
import { TrazaUsuariosPanel } from '../components/TrazaUsuariosPanel';

interface UsuarioAdministrado {
  id: string;
  email: string;
  rol: Rol;
  municipio_id: number | null;
  municipio: string | null;
  circuito_comunal: string | null;
  comuna: string | null;
  activo: boolean;
  ultimo_acceso: string | null;
  creado_en: string;
  sala_ids: string[];
  salas: string;
  nombre: string | null;
  cedula: string | null;
  telefono: string | null;
}

interface OpcionesUsuarios {
  municipios: Array<{ id: number; nombre: string }>;
  salas: Array<{ id: string; nombre: string; codigo: string; municipio_id: number; municipio: string }>;
}

interface SolicitudSesion {
  id: number;
  usuario_id: string;
  email: string;
  rol: Rol;
  nombre: string | null;
  municipio: string | null;
  circuito_comunal: string | null;
  comuna: string | null;
  solicitada_en: string;
  expira_en: string;
}

interface RespuestaSolicitudes {
  items: SolicitudSesion[];
  total: number;
  limite: number;
  offset: number;
}

const ROLES_ORDINARIOS: Rol[] = [
  'CONSULTOR_ESTADAL',
  'CONSULTOR_MUNICIPAL',
  'CONSULTOR_COMUNAL',
  'COORDINADOR_MUNICIPAL',
  'RESPONSABLE_SALA',
  'SISTEMATIZADOR',
];

const OTRA_COMUNA = '__OTRA_COMUNA__';

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100';

export function UsuariosPage() {
  const { user } = useAuth();
  const esSuperUsuario = user?.rol === 'SUPER_ADMIN';
  const { data: usuarios, isLoading, isError, error, refetch } = useQuery<UsuarioAdministrado[]>({
    queryKey: ['usuarios-administracion'],
    queryFn: async () => (await api.get<UsuarioAdministrado[]>('/auth/usuarios')).data,
  });
  const { data: opciones } = useQuery<OpcionesUsuarios>({
    queryKey: ['opciones-usuarios'],
    queryFn: async () => (await api.get<OpcionesUsuarios>('/auth/usuarios/opciones')).data,
  });
  const queryClient = useQueryClient();
  const [solicitudesOffset, setSolicitudesOffset] = useState(0);
  const [procesandoSolicitudId, setProcesandoSolicitudId] = useState<number | null>(null);
  const { data: solicitudes, isLoading: cargandoSolicitudes, isError: errorSolicitudes, error: errorSolicitudesDetalle } =
    useQuery<RespuestaSolicitudes>({
      queryKey: ['solicitudes-sesion', solicitudesOffset],
      queryFn: async () =>
        (await api.get<RespuestaSolicitudes>('/auth/solicitudes-sesion', {
          params: { limite: 50, offset: solicitudesOffset },
        })).data,
      enabled: esSuperUsuario,
    });
  const [email, setEmail] = useState('');
  const [correoRecuperacion, setCorreoRecuperacion] = useState('');
  const [password, setPassword] = useState('');
  const [confirmacionPassword, setConfirmacionPassword] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [cedula, setCedula] = useState('');
  const [telefono, setTelefono] = useState('');
  const [rol, setRol] = useState<Rol>('SISTEMATIZADOR');
  const [municipioId, setMunicipioId] = useState('');
  const [comuna, setComuna] = useState('');
  const [comunaLibre, setComunaLibre] = useState('');
  const [salaIds, setSalaIds] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [actualizandoId, setActualizandoId] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState('');
  const [errorOperacion, setErrorOperacion] = useState('');
  const { data: catalogo } = useQuery<Array<{ comuna: string; ente_ejecutor: string }>>({
    queryKey: ['catalogo-comunas-usuario', municipioId],
    queryFn: async () =>
      (await api.get<Array<{ comuna: string; ente_ejecutor: string }>>('/territorio/catalogo-comunas', {
        params: { municipio_id: municipioId },
      })).data,
    enabled: rol === 'CONSULTOR_COMUNAL' && Boolean(municipioId),
  });

  const usaMunicipio =
    rol === 'COORDINADOR_MUNICIPAL' ||
    rol === 'CONSULTOR_MUNICIPAL' ||
    rol === 'CONSULTOR_COMUNAL';
  const usaComuna = rol === 'CONSULTOR_COMUNAL';
  const usaSalas = rol === 'RESPONSABLE_SALA' || rol === 'SISTEMATIZADOR';
  const soloConsulta = ROLES_CONSULTOR.includes(rol);
  const rolesDisponibles = esSuperUsuario
    ? (['SUPER_ADMIN', 'ADMIN_CFG', ...ROLES_ORDINARIOS] as Rol[])
    : ROLES_ORDINARIOS;

  async function resolverSolicitud(solicitud: SolicitudSesion, aprobar: boolean) {
    let motivo: string | undefined;
    if (aprobar) {
      if (!window.confirm(`¿Aprobar la cuenta ${solicitud.email} como ${ROL_LABEL[solicitud.rol]}?`)) return;
    } else {
      motivo = window.prompt('Indique el motivo del rechazo (mínimo 5 caracteres):')?.trim();
      if (!motivo || motivo.length < 5) {
        setErrorOperacion('Para rechazar la solicitud, ingrese un motivo de al menos 5 caracteres.');
        return;
      }
    }

    setProcesandoSolicitudId(solicitud.id);
    setMensaje('');
    setErrorOperacion('');
    try {
      const ruta = `/auth/solicitudes-sesion/${solicitud.id}/${aprobar ? 'aprobar' : 'rechazar'}`;
      await api.post(ruta, aprobar ? undefined : { motivo });
      setMensaje(aprobar ? 'Solicitud aprobada y cuenta activada.' : 'Solicitud rechazada.');
      await queryClient.invalidateQueries({ queryKey: ['solicitudes-sesion'] });
      await queryClient.invalidateQueries({ queryKey: ['usuarios-administracion'] });
      await queryClient.invalidateQueries({ queryKey: ['traza-usuarios'] });
    } catch (err) {
      setErrorOperacion(apiError(err));
    } finally {
      setProcesandoSolicitudId(null);
    }
  }

  async function crearUsuario(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (esSuperUsuario && password !== confirmacionPassword) {
      setErrorOperacion('Las contraseñas no coinciden. Verifique e intente nuevamente.');
      return;
    }
    setGuardando(true);
    setMensaje('');
    setErrorOperacion('');
    try {
      await api.post('/auth/usuarios', {
        email,
        correo_recuperacion: correoRecuperacion,
        password,
        rol,
        ...(esSuperUsuario
          ? {
              nombres: nombres.trim(),
              apellidos: apellidos.trim(),
              cedula: cedula.trim(),
              telefono: telefono.trim(),
              confirmacion: confirmacionPassword,
            }
          : {}),
        municipio_id: usaMunicipio ? Number(municipioId) : undefined,
        comuna: usaComuna
          ? comuna === OTRA_COMUNA
            ? comunaLibre.trim()
            : comuna
          : undefined,
        sala_ids: usaSalas ? salaIds : undefined,
      });
      setEmail('');
      setCorreoRecuperacion('');
      setPassword('');
      setConfirmacionPassword('');
      setNombres('');
      setApellidos('');
      setCedula('');
      setTelefono('');
      setMunicipioId('');
      setComuna('');
      setComunaLibre('');
      setSalaIds([]);
      setRol('SISTEMATIZADOR');
      setMensaje('Usuario creado correctamente. Comparta sus credenciales de forma segura.');
      await queryClient.invalidateQueries({ queryKey: ['usuarios-administracion'] });
      await queryClient.invalidateQueries({ queryKey: ['traza-usuarios'] });
    } catch (err) {
      setErrorOperacion(apiError(err));
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarEstado(usuario: UsuarioAdministrado) {
    const nuevoEstado = !usuario.activo;
    const accion = nuevoEstado ? 'activar' : 'desactivar';
    const referencia = usuario.nombre || usuario.email;
    if (!window.confirm(`¿Confirma ${accion} la cuenta de ${referencia}?`)) return;

    setActualizandoId(usuario.id);
    setMensaje('');
    setErrorOperacion('');
    try {
      await api.patch(`/auth/usuarios/${usuario.id}/estado`, { activo: nuevoEstado });
      setMensaje(`Cuenta ${nuevoEstado ? 'activada' : 'desactivada'} correctamente.`);
      await queryClient.invalidateQueries({ queryKey: ['usuarios-administracion'] });
      await queryClient.invalidateQueries({ queryKey: ['traza-usuarios'] });
    } catch (err) {
      setErrorOperacion(apiError(err));
    } finally {
      setActualizandoId(null);
    }
  }

  async function eliminarUsuario(usuario: UsuarioAdministrado) {
    if (!window.confirm('¿Confirma eliminar esta cuenta? La acción no se puede deshacer.')) return;

    setEliminandoId(usuario.id);
    setMensaje('');
    setErrorOperacion('');
    try {
      await api.delete(`/auth/usuarios/${usuario.id}`);
      setMensaje('Cuenta eliminada correctamente.');
      await queryClient.invalidateQueries({ queryKey: ['usuarios-administracion'] });
      await queryClient.invalidateQueries({ queryKey: ['traza-usuarios'] });
    } catch (err) {
      setErrorOperacion(apiError(err));
    } finally {
      setEliminandoId(null);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cfg-100 text-cfg-800">
          <Users size={20} />
        </span>
        <div>
          <h2 className="text-lg font-bold text-cfg-900">
            {esSuperUsuario ? 'Supervisión de usuarios y seguridad' : 'Administración de usuarios'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {esSuperUsuario
              ? 'Revise solicitudes de acceso, gestione cuentas y consulte la bitácora; no se permite suplantar identidades.'
              : 'Gestione cuentas ordinarias. Las decisiones de acceso y la administración de cuentas privilegiadas están reservadas a SUPER USUARIO.'}
          </p>
        </div>
      </header>

      {esSuperUsuario && (
        <section className="overflow-hidden rounded-xl border border-amber-200 bg-white shadow-card">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-amber-50/70 px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-amber-950">Solicitudes de acceso pendientes</h3>
              <p className="text-[11px] text-amber-800">{solicitudes?.total ?? 0} solicitud(es) por revisar</p>
            </div>
            <button
              type="button"
              onClick={() => void queryClient.invalidateQueries({ queryKey: ['solicitudes-sesion'] })}
              className="rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50"
            >
              Actualizar solicitudes
            </button>
          </header>
          {cargandoSolicitudes ? (
            <div className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500">
              <Loader2 size={15} className="animate-spin" /> Cargando solicitudes…
            </div>
          ) : errorSolicitudes ? (
            <p role="alert" className="p-5 text-sm text-rose-700">
              No se pudieron cargar las solicitudes: {apiError(errorSolicitudesDetalle)}
            </p>
          ) : !solicitudes?.items.length ? (
            <p className="p-5 text-sm text-slate-500">No hay solicitudes pendientes.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {solicitudes.items.map((solicitud) => (
                <article key={solicitud.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div className="min-w-0">
                    <p className="break-all text-sm font-semibold text-slate-800">
                      {solicitud.nombre || solicitud.email}
                    </p>
                    {solicitud.nombre && <p className="text-xs text-slate-500">{solicitud.email}</p>}
                    <p className="mt-1 text-xs text-cfg-800">
                      {ROL_LABEL[solicitud.rol]}
                      {solicitud.municipio ? ` · ${solicitud.municipio}` : ''}
                      {solicitud.comuna ? ` · ${solicitud.comuna}` : ''}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-400">
                      Solicitada {new Date(solicitud.solicitada_en).toLocaleString('es-VE')}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={procesandoSolicitudId !== null}
                      onClick={() => void resolverSolicitud(solicitud, false)}
                      className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      Rechazar
                    </button>
                    <button
                      type="button"
                      disabled={procesandoSolicitudId !== null}
                      onClick={() => void resolverSolicitud(solicitud, true)}
                      className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {procesandoSolicitudId === solicitud.id ? 'Procesando…' : 'Aprobar'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {solicitudes && solicitudes.total > solicitudes.limite && (
            <footer className="flex items-center justify-end gap-3 border-t border-slate-100 px-4 py-3">
              <button
                type="button"
                disabled={solicitudes.offset === 0}
                onClick={() => setSolicitudesOffset(Math.max(0, solicitudesOffset - solicitudes.limite))}
                className="rounded border border-slate-200 px-2.5 py-1 text-xs disabled:opacity-40"
              >
                Anterior
              </button>
              <span className="text-[11px] text-slate-500">
                {solicitudes.offset + 1}–{Math.min(solicitudes.offset + solicitudes.limite, solicitudes.total)} de {solicitudes.total}
              </span>
              <button
                type="button"
                disabled={solicitudes.offset + solicitudes.limite >= solicitudes.total}
                onClick={() => setSolicitudesOffset(solicitudesOffset + solicitudes.limite)}
                className="rounded border border-slate-200 px-2.5 py-1 text-xs disabled:opacity-40"
              >
                Siguiente
              </button>
            </footer>
          )}
        </section>
      )}

      {(mensaje || errorOperacion) && (
        <div
          role={errorOperacion ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
            errorOperacion ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'
          }`}
        >
          {errorOperacion ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
          {errorOperacion || mensaje}
        </div>
      )}

      <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card sm:p-5">
        <div className="mb-4 flex items-center gap-2">
          <UserPlus size={17} className="text-cfg-700" />
          <h3 className="text-sm font-bold text-cfg-900">Crear cuenta</h3>
        </div>
        <form onSubmit={crearUsuario} className="grid gap-4 md:grid-cols-2">
          {esSuperUsuario && (
            <>
              <label className="text-xs font-semibold text-slate-700">
                Nombres
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  autoComplete="given-name"
                  value={nombres}
                  onChange={(event) => setNombres(event.target.value)}
                  className={inputClass}
                  placeholder="Nombres"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Apellidos
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  autoComplete="family-name"
                  value={apellidos}
                  onChange={(event) => setApellidos(event.target.value)}
                  className={inputClass}
                  placeholder="Apellidos"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Cédula de identidad
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  pattern="\d{6,10}"
                  maxLength={10}
                  autoComplete="off"
                  value={cedula}
                  onChange={(event) => setCedula(event.target.value.replace(/\D/g, '').slice(0, 10))}
                  className={inputClass}
                  placeholder="12345678"
                />
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Número telefónico
                <input
                  type="tel"
                  required
                  pattern="[0-9+\-() ]{7,20}"
                  maxLength={20}
                  autoComplete="tel"
                  value={telefono}
                  onChange={(event) => setTelefono(event.target.value)}
                  className={inputClass}
                  placeholder="0414-1234567"
                />
              </label>
            </>
          )}
          <label className="text-xs font-semibold text-slate-700">
            Correo electrónico
            <input
              type="email"
              autoComplete="off"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={inputClass}
              placeholder="usuario@institucion.gob.ve"
            />
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Correo personal de recuperación
            <input
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              value={correoRecuperacion}
              onChange={(event) => setCorreoRecuperacion(event.target.value)}
              className={inputClass}
              placeholder="nombre@correo.com"
            />
            <span className="mt-1 block font-normal text-slate-500">
              El titular deberá verificarlo desde Seguridad de la cuenta.
            </span>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Contraseña temporal
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
              placeholder="Mínimo 10 caracteres"
            />
            <span className="mt-1 block font-normal text-slate-500">
              Debe incluir mayúscula, minúscula, número y símbolo.
            </span>
          </label>
          {esSuperUsuario && (
            <label className="text-xs font-semibold text-slate-700">
              Confirmar contraseña temporal
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                value={confirmacionPassword}
                onChange={(event) => setConfirmacionPassword(event.target.value)}
                className={inputClass}
                placeholder="Repita la contraseña"
              />
            </label>
          )}
          <label className="text-xs font-semibold text-slate-700">
            Nivel de acceso
            <select
              value={rol}
              onChange={(event) => {
                setRol(event.target.value as Rol);
                setMunicipioId('');
                setSalaIds([]);
                setComuna('');
                setComunaLibre('');
              }}
              className={inputClass}
            >
              {rolesDisponibles.map((opcion) => (
                <option key={opcion} value={opcion}>
                  {ROL_LABEL[opcion]}
                </option>
              ))}
            </select>
          </label>

          {usaMunicipio && (
            <label className="text-xs font-semibold text-slate-700">
              Municipio asignado
              <select
                required
                value={municipioId}
                onChange={(event) => {
                  setMunicipioId(event.target.value);
                  setComuna('');
                  setComunaLibre('');
                }}
                className={inputClass}
              >
                <option value="">Seleccione un municipio</option>
                {(opciones?.municipios ?? []).map((municipio) => (
                  <option key={municipio.id} value={municipio.id}>
                    {municipio.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}

          {usaComuna && (
            <label className="text-xs font-semibold text-slate-700">
              Comuna asignada
              <select
                required
                value={comuna}
                onChange={(event) => {
                  setComuna(event.target.value);
                  setComunaLibre('');
                }}
                className={inputClass}
              >
                <option value="">Seleccione una comuna</option>
                {(catalogo ?? []).map((item) => (
                  <option key={item.comuna} value={item.comuna}>
                    {item.comuna} — {item.ente_ejecutor}
                  </option>
                ))}
                <option value={OTRA_COMUNA}>Otra comuna (no está en la lista)</option>
              </select>
            </label>
          )}
          {usaComuna && comuna === OTRA_COMUNA && (
            <label className="text-xs font-semibold text-slate-700">
              Nombre de la comuna
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={comunaLibre}
                onChange={(event) => setComunaLibre(event.target.value)}
                className={inputClass}
                placeholder="Escriba el nombre de la comuna"
              />
            </label>
          )}

          {usaSalas && (
            <label className="text-xs font-semibold text-slate-700 md:col-span-2">
              Salas asignadas
              <select
                required
                multiple
                value={salaIds}
                onChange={(event) =>
                  setSalaIds(Array.from(event.target.selectedOptions, (option) => option.value))
                }
                className={`${inputClass} min-h-36`}
              >
                {(opciones?.salas ?? []).map((sala) => (
                  <option key={sala.id} value={sala.id}>
                    {sala.municipio} · {sala.nombre || sala.codigo}
                  </option>
                ))}
              </select>
              <span className="mt-1 block font-normal text-slate-500">
                Use Ctrl (Windows) o Cmd (Mac) para elegir varias salas.
              </span>
            </label>
          )}

          {(rol === 'ADMIN_CFG' || rol === 'SUPER_ADMIN') && (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 md:col-span-2">
              <ShieldCheck size={16} className="mt-0.5 shrink-0" />
              {rol === 'SUPER_ADMIN'
                ? 'Esta cuenta tendrá privilegios globales, incluida la gestión de accesos y datos sensibles del sistema.'
                : 'Esta cuenta tendrá acceso administrativo estadal, sin control de solicitudes ni acceso a las funciones de carga y actualización.'}
            </p>
          )}

          {soloConsulta && (
            <p className="flex items-start gap-2 rounded-lg bg-cfg-50 p-3 text-xs text-cfg-900 md:col-span-2">
              <ShieldCheck size={16} className="mt-0.5 shrink-0" />
              {rol === 'CONSULTOR_ESTADAL'
                ? 'Esta cuenta podrá consultar e imprimir reportes de los 23 municipios, sin editar ni eliminar datos.'
                : rol === 'CONSULTOR_MUNICIPAL'
                  ? 'Esta cuenta podrá consultar e imprimir reportes del municipio asignado y sus parroquias, sin editar ni eliminar datos.'
                  : 'Esta cuenta podrá consultar e imprimir reportes de la comuna asignada, sin editar ni eliminar datos.'}
            </p>
          )}

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={
                guardando ||
                (usaSalas && salaIds.length === 0) ||
                (usaMunicipio && !municipioId) ||
                (usaComuna && !comuna.trim())
              }
              className="inline-flex items-center gap-2 rounded-lg bg-cfg-800 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-cfg-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {guardando ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
              {guardando ? 'Creando cuenta…' : 'Crear usuario'}
            </button>
          </div>
        </form>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-bold text-cfg-900">Cuentas registradas</h3>
            <p className="text-[11px] text-slate-500">{usuarios?.length ?? 0} usuarios</p>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Actualizar lista
          </button>
        </header>

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            <Loader2 size={16} className="animate-spin" /> Cargando usuarios…
          </div>
        ) : isError ? (
          <p role="alert" className="p-6 text-center text-sm text-rose-700">
            No se pudo cargar la lista: {apiError(error)}
          </p>
        ) : !usuarios?.length ? (
          <p className="p-6 text-center text-sm text-slate-500">Aún no hay cuentas registradas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Cuenta</th>
                  <th className="px-4 py-3 font-semibold">Rol y alcance</th>
                  <th className="px-4 py-3 font-semibold">Último acceso</th>
                  <th className="px-4 py-3 font-semibold">Estado</th>
                  <th className="px-4 py-3 text-right font-semibold">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usuarios.map((usuario) => (
                  <tr key={usuario.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{usuario.nombre || usuario.email}</p>
                      {usuario.nombre ? (
                        <p className="mt-0.5 text-[10px] text-slate-500">{usuario.email}</p>
                      ) : null}
                      <p className="mt-1 text-[10px] text-slate-400">
                        {usuario.cedula ? `C.I. ${usuario.cedula}` : 'Sin cédula registrada'}
                        {usuario.telefono ? ` · ${usuario.telefono}` : ''}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        Creado {new Date(usuario.creado_en).toLocaleDateString('es-VE')}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-cfg-800">{ROL_LABEL[usuario.rol]}</p>
                      <p className="mt-1 text-[10px] text-slate-500">
                        {usuario.rol === 'ADMIN_CFG'
                          ? 'Todos los municipios'
                          : usuario.rol === 'CONSULTOR_ESTADAL'
                            ? 'Todos los municipios (solo consulta)'
                            : usuario.rol === 'CONSULTOR_COMUNAL'
                              ? `${usuario.municipio || 'Sin municipio'} · ${usuario.comuna || 'Sin comuna'} (solo consulta)`
                              : usuario.rol === 'CONSULTOR_MUNICIPAL' ||
                                  usuario.rol === 'COORDINADOR_MUNICIPAL'
                                ? `${usuario.municipio || 'Sin municipio'}${usuario.rol === 'CONSULTOR_MUNICIPAL' ? ' (solo consulta)' : ''}`
                                : usuario.salas || 'Sin salas asignadas'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {usuario.ultimo_acceso
                        ? new Date(usuario.ultimo_acceso).toLocaleString('es-VE')
                        : 'Nunca'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                          usuario.activo
                            ? 'bg-emerald-50 text-emerald-700'
                            : usuario.rol === 'ADMIN_CFG'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {usuario.activo
                          ? 'Activo'
                          : usuario.rol === 'ADMIN_CFG'
                            ? 'Pendiente de aprobación'
                            : 'Inactivo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          disabled={
                            actualizandoId === usuario.id ||
                            eliminandoId === usuario.id ||
                            usuario.id === user?.id ||
                            (!esSuperUsuario && (usuario.rol === 'ADMIN_CFG' || usuario.rol === 'SUPER_ADMIN'))
                          }
                          onClick={() => void cambiarEstado(usuario)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[10px] font-semibold disabled:opacity-50 ${
                            usuario.activo
                              ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                              : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {actualizandoId === usuario.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : usuario.activo ? (
                            <UserX size={12} />
                          ) : (
                            <CheckCircle2 size={12} />
                          )}
                          {usuario.activo ? 'Desactivar' : 'Activar'}
                        </button>
                        <button
                          type="button"
                          disabled={
                            eliminandoId === usuario.id ||
                            actualizandoId === usuario.id ||
                            usuario.id === user?.id ||
                            (!esSuperUsuario && (usuario.rol === 'ADMIN_CFG' || usuario.rol === 'SUPER_ADMIN'))
                          }
                          onClick={() => void eliminarUsuario(usuario)}
                          title={
                            usuario.id === user?.id
                              ? 'No puede eliminar su propia cuenta'
                              : !esSuperUsuario && (usuario.rol === 'ADMIN_CFG' || usuario.rol === 'SUPER_ADMIN')
                                ? 'Solo SUPER USUARIO puede gestionar esta cuenta'
                                : undefined
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-rose-300 px-2.5 py-1.5 text-[10px] font-semibold text-rose-800 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {eliminandoId === usuario.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Trash2 size={12} />
                          )}
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <TrazaUsuariosPanel usuarios={usuarios ?? []} />
    </div>
  );
}
