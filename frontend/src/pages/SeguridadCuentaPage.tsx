import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiError } from '../lib/api';

interface EstadoSeguridad {
  correo_recuperacion: string | null;
  correo_verificado: boolean;
  totp_disponible: boolean;
  totp_requerido: boolean;
  totp_habilitado: boolean;
}

interface EnrolamientoTotp {
  secreto: string;
  uri: string;
  expira_en: number;
}

const inputClass =
  'mt-1 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100';

export function SeguridadCuentaPage() {
  const { user } = useAuth();
  const [estado, setEstado] = useState<EstadoSeguridad | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [correo, setCorreo] = useState('');
  const [claveCorreo, setClaveCorreo] = useState('');
  const [guardandoCorreo, setGuardandoCorreo] = useState(false);
  const [claveTotp, setClaveTotp] = useState('');
  const [iniciandoTotp, setIniciandoTotp] = useState(false);
  const [enrolamiento, setEnrolamiento] = useState<EnrolamientoTotp | null>(null);
  const [codigoTotp, setCodigoTotp] = useState('');
  const [confirmandoTotp, setConfirmandoTotp] = useState(false);
  const [codigosRespaldo, setCodigosRespaldo] = useState<string[]>([]);

  const cargarEstado = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const { data } = await api.get<EstadoSeguridad>('/auth/seguridad');
      setEstado(data);
      setCorreo(data.correo_recuperacion ?? '');
    } catch (err) {
      setError(apiError(err));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargarEstado();
  }, [cargarEstado]);

  async function guardarCorreo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGuardandoCorreo(true);
    setError('');
    setMensaje('');
    try {
      const { data } = await api.post<{ mensaje: string }>('/auth/seguridad/correo', {
        correo: correo.trim(),
        password: claveCorreo,
      });
      setMensaje(data.mensaje);
      setClaveCorreo('');
      await cargarEstado();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setGuardandoCorreo(false);
    }
  }

  async function iniciarTotp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIniciandoTotp(true);
    setError('');
    setMensaje('');
    try {
      const { data } = await api.post<EnrolamientoTotp>('/auth/seguridad/totp/iniciar', {
        password: claveTotp,
      });
      setEnrolamiento(data);
      setClaveTotp('');
      setCodigoTotp('');
    } catch (err) {
      setError(apiError(err));
    } finally {
      setIniciandoTotp(false);
    }
  }

  async function confirmarTotp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConfirmandoTotp(true);
    setError('');
    setMensaje('');
    try {
      const { data } = await api.post<{ codigos_respaldo: string[]; aviso: string }>(
        '/auth/seguridad/totp/confirmar',
        { codigo: codigoTotp.trim() },
      );
      setCodigosRespaldo(data.codigos_respaldo);
      setMensaje(data.aviso);
      setEnrolamiento(null);
      setCodigoTotp('');
      await cargarEstado();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setConfirmandoTotp(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header>
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-cfg-700">Cuenta</p>
        <h2 className="mt-1 text-xl font-bold text-cfg-950">Seguridad de la cuenta</h2>
        <p className="mt-1 text-sm text-slate-600">
          Configure un correo personal verificado para recuperar el acceso.
          {estado?.totp_requerido
            ? ' SUPER_ADMIN debe usar TOTP para recuperar la cuenta. ADMIN_CFG puede activarlo de forma opcional.'
            : ''}
        </p>
      </header>

      {error ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      {mensaje ? (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {mensaje}
        </p>
      ) : null}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <Mail className="mt-0.5 shrink-0 text-cfg-700" size={20} />
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-slate-900">Correo de recuperación</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              El correo de inicio de sesión de consultores puede ser un identificador institucional sintético.
              Este correo es independiente y solo se usa tras comprobar que usted puede recibir mensajes allí.
            </p>
            {cargando ? (
              <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                <Loader2 size={14} className="animate-spin" /> Consultando el estado…
              </p>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium text-slate-700">
                    {estado?.correo_recuperacion || 'Aún no registrado'}
                  </span>
                  {estado?.correo_verificado ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">
                      <CheckCircle2 size={13} /> Verificado
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-50 px-2 py-1 font-semibold text-amber-700">
                      Pendiente de verificación
                    </span>
                  )}
                </div>
                <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={guardarCorreo}>
                  <label className="text-xs font-semibold text-slate-700">
                    Correo personal
                    <input
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="email"
                      value={correo}
                      onChange={(event) => setCorreo(event.target.value)}
                      className={inputClass}
                      placeholder="nombre@correo.com"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Confirme su clave actual
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={200}
                      autoComplete="current-password"
                      value={claveCorreo}
                      onChange={(event) => setClaveCorreo(event.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={guardandoCorreo}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-cfg-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2 sm:justify-self-start"
                  >
                    {guardandoCorreo ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />}
                    Enviar enlace de verificación
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </section>

      {estado?.totp_disponible || estado?.totp_habilitado ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 shrink-0 text-cfg-700" size={20} />
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-900">Autenticación TOTP</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Use una aplicación autenticadora compatible. El secreto se muestra solo durante el enrolamiento;
                guárdelo únicamente en su aplicación.
              </p>
              {estado.totp_habilitado ? (
                <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
                  TOTP está habilitado para esta cuenta.
                </p>
              ) : enrolamiento ? (
                <div className="mt-4 space-y-4">
                  <p className="text-xs text-slate-600">
                    Agregue esta cuenta con la URI o introduzca el secreto en su aplicación. El enrolamiento vence en{' '}
                    {Math.ceil(enrolamiento.expira_en / 60)} minutos.
                  </p>
                  <label className="block text-xs font-semibold text-slate-700">
                    Secreto de configuración
                    <input
                      type="text"
                      readOnly
                      value={enrolamiento.secreto}
                      className={`${inputClass} font-mono`}
                    />
                  </label>
                  <details>
                    <summary className="cursor-pointer text-xs font-semibold text-cfg-700">
                      Mostrar URI para aplicación autenticadora
                    </summary>
                    <p className="mt-2 break-all rounded-lg bg-slate-50 p-3 font-mono text-[10px] text-slate-600">
                      {enrolamiento.uri}
                    </p>
                  </details>
                  <form className="grid gap-3 sm:grid-cols-[1fr_auto]" onSubmit={confirmarTotp}>
                    <label className="text-xs font-semibold text-slate-700">
                      Código de 6 dígitos de la aplicación
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        autoComplete="one-time-code"
                        value={codigoTotp}
                        onChange={(event) => setCodigoTotp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                        className={inputClass}
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={confirmandoTotp}
                      className="self-end rounded-lg bg-cfg-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                    >
                      {confirmandoTotp ? 'Verificando…' : 'Confirmar TOTP'}
                    </button>
                  </form>
                </div>
              ) : (
                <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]" onSubmit={iniciarTotp}>
                  <label className="text-xs font-semibold text-slate-700">
                    Clave actual para iniciar enrolamiento
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={200}
                      autoComplete="current-password"
                      value={claveTotp}
                      onChange={(event) => setClaveTotp(event.target.value)}
                      className={inputClass}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={iniciandoTotp || !estado.correo_verificado}
                    className="self-end rounded-lg bg-cfg-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {iniciandoTotp ? 'Preparando…' : 'Iniciar enrolamiento'}
                  </button>
                  {!estado.correo_verificado ? (
                    <p className="text-xs text-amber-700 sm:col-span-2">
                      Verifique primero el correo de recuperación para habilitar TOTP.
                    </p>
                  ) : null}
                </form>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {codigosRespaldo.length > 0 ? (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <h3 className="font-bold text-amber-950">Códigos de respaldo — se muestran una sola vez</h3>
          <p className="mt-1 text-xs text-amber-900">
            Guárdelos fuera de línea. Cada código sirve para una sola recuperación y no puede volver a consultarse.
          </p>
          <ul className="mt-3 grid grid-cols-1 gap-2 font-mono text-xs sm:grid-cols-2">
            {codigosRespaldo.map((codigo) => <li key={codigo} className="rounded bg-white px-3 py-2">{codigo}</li>)}
          </ul>
          <button
            type="button"
            onClick={() => setCodigosRespaldo([])}
            className="mt-4 rounded-lg border border-amber-400 px-3 py-2 text-xs font-semibold text-amber-950"
          >
            Ya los guardé
          </button>
        </section>
      ) : null}

      <p className="text-xs leading-relaxed text-slate-500">
        Si perdió el acceso al correo, recupere primero ese buzón o contacte a soporte. La aprobación transitoria solo
        aplica antes de verificar el correo y, para administradores, antes de habilitar TOTP. Para `SUPER_ADMIN`, la
        contingencia de consola sigue siendo local, interactiva y auditada.
      </p>
      <button
        type="button"
        onClick={() => void cargarEstado()}
        className="text-xs font-semibold text-cfg-700 underline"
      >
        Actualizar estado de seguridad
      </button>
      <span className="sr-only">{user?.email}</span>
    </div>
  );
}
