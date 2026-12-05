import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  IdCard,
  KeyRound,
  Loader2,
  Lock,
  MapPinned,
  Phone,
  ShieldCheck,
  UserPlus,
  UserRound,
  Users,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { useAuth, type CondicionSesion, type DesafioLoginSuperAdmin } from '../auth/AuthContext';
import { api, apiError } from '../lib/api';

type Vista = 'inicio' | 'login';

interface Municipio {
  id: number;
  codigo: string;
  nombre: string;
}

interface ComunaCatalogo {
  comuna: string;
  ente_ejecutor: string;
}

type CondicionRegistroPublica = Exclude<CondicionSesion, 'ADMIN_CFG'>;

const ETIQUETA_CONDICION: Record<CondicionRegistroPublica, string> = {
  CONSULTOR_ESTADAL: 'Consultor Estadal',
  CONSULTOR_MUNICIPAL: 'Consultor Municipal',
  CONSULTOR_COMUNAL: 'Consultor Comunal',
};

const OTRA_COMUNA = '__OTRA_COMUNA__';

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100';

export function LoginPage() {
  const { login, verificarPermisoAdmin, crearSesion, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [vista, setVista] = useState<Vista>('inicio');
  const [modalAbierto, setModalAbierto] = useState(false);

  const [identificador, setIdentificador] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [desafioAdmin, setDesafioAdmin] = useState<DesafioLoginSuperAdmin | null>(null);
  const [codigoAdmin, setCodigoAdmin] = useState('');

  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [cedula, setCedula] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correoRecuperacion, setCorreoRecuperacion] = useState('');
  const [passwordNueva, setPasswordNueva] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [condicion, setCondicion] = useState<CondicionRegistroPublica>('CONSULTOR_COMUNAL');
  const [registroError, setRegistroError] = useState<string | null>(null);
  const [registroLoading, setRegistroLoading] = useState(false);
  const [resultado, setResultado] = useState<{
    mensaje: string;
    destino?: string;
    enviado?: boolean;
  } | null>(null);

  const [municipios, setMunicipios] = useState<Municipio[]>([]);
  const [municipioId, setMunicipioId] = useState('');
  const [comuna, setComuna] = useState('');
  const [comunaLibre, setComunaLibre] = useState('');
  const [catalogoComunas, setCatalogoComunas] = useState<ComunaCatalogo[]>([]);
  const [catalogosError, setCatalogosError] = useState<string | null>(null);

  const [recuperacionAbierta, setRecuperacionAbierta] = useState(false);
  const [recuperacionLegada, setRecuperacionLegada] = useState(false);
  const [recuperacionIdentificador, setRecuperacionIdentificador] = useState('');
  const [recuperacionCedula, setRecuperacionCedula] = useState('');
  const [recuperacionTelefono, setRecuperacionTelefono] = useState('');
  const [recuperacionPassword, setRecuperacionPassword] = useState('');
  const [recuperacionConfirmacion, setRecuperacionConfirmacion] = useState('');
  const [recuperacionError, setRecuperacionError] = useState<string | null>(null);
  const [recuperacionLoading, setRecuperacionLoading] = useState(false);
  const [recuperacionEnviada, setRecuperacionEnviada] = useState(false);

  useEffect(() => {
    let activo = true;
    api
      .get<Municipio[]>('/territorio/municipios')
      .then(({ data }) => {
        if (activo) setMunicipios(data);
      })
      .catch(() => {
        if (activo) setCatalogosError('No fue posible cargar el listado de municipios.');
      });
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    let activo = true;
    if (condicion !== 'CONSULTOR_COMUNAL' || !municipioId) {
      setCatalogoComunas([]);
      return () => {
        activo = false;
      };
    }
    api
      .get<ComunaCatalogo[]>('/territorio/catalogo-comunas', {
        params: { municipio_id: municipioId },
      })
      .then(({ data }) => {
        if (activo) setCatalogoComunas(data);
      })
      .catch(() => {
        if (activo) setCatalogosError('No fue posible cargar el catálogo de comunas.');
      });
    return () => {
      activo = false;
    };
  }, [condicion, municipioId]);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const destino =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/';
  const requiereMunicipio = condicion !== 'CONSULTOR_ESTADAL';
  const esComunal = condicion === 'CONSULTOR_COMUNAL';

  async function onSubmitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const desafio = await login(identificador.trim(), password);
      if (desafio) {
        setDesafioAdmin(desafio);
        setCodigoAdmin('');
        setPassword('');
      } else {
        navigate(destino, { replace: true });
      }
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  async function onSubmitCodigoAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!desafioAdmin) return;
    setError(null);
    setLoading(true);
    try {
      await verificarPermisoAdmin(desafioAdmin.email, codigoAdmin);
      navigate(destino, { replace: true });
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  function cerrarModal() {
    setModalAbierto(false);
    setRegistroError(null);
    setResultado(null);
    setNombres('');
    setApellidos('');
    setCedula('');
    setTelefono('');
    setCorreoRecuperacion('');
    setPasswordNueva('');
    setConfirmPassword('');
    setCondicion('CONSULTOR_COMUNAL');
    setMunicipioId('');
    setComuna('');
    setComunaLibre('');
    setCatalogoComunas([]);
    setCatalogosError(null);
  }

  function cerrarRecuperacion() {
    setRecuperacionAbierta(false);
    setRecuperacionLegada(false);
    setRecuperacionIdentificador('');
    setRecuperacionCedula('');
    setRecuperacionTelefono('');
    setRecuperacionPassword('');
    setRecuperacionConfirmacion('');
    setRecuperacionError(null);
    setRecuperacionEnviada(false);
  }

  async function onSubmitRecuperacion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRecuperacionError(null);
    if (recuperacionLegada && recuperacionPassword !== recuperacionConfirmacion) {
      setRecuperacionError('Las contraseñas no coinciden. Verifique e intente nuevamente.');
      return;
    }
    setRecuperacionLoading(true);
    try {
      if (recuperacionLegada) {
        await api.post('/auth/recuperacion/solicitar-legada', {
          cedula: recuperacionCedula.trim(),
          telefono: recuperacionTelefono.trim(),
          password: recuperacionPassword,
          confirmacion: recuperacionConfirmacion,
        });
      } else {
        await api.post('/auth/recuperacion/solicitar', {
          identificador: recuperacionIdentificador.trim(),
        });
      }
      setRecuperacionPassword('');
      setRecuperacionConfirmacion('');
      setRecuperacionEnviada(true);
    } catch (err) {
      setRecuperacionError(apiError(err));
    } finally {
      setRecuperacionLoading(false);
    }
  }

  async function onSubmitRegistro(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRegistroError(null);

    if (passwordNueva !== confirmPassword) {
      setRegistroError('Las contraseñas no coinciden. Verifique e intente nuevamente.');
      return;
    }

    setRegistroLoading(true);
    try {
      const respuesta = await crearSesion({
        nombres: nombres.trim(),
        apellidos: apellidos.trim(),
        cedula: cedula.trim(),
        telefono: telefono.trim(),
        correo_recuperacion: correoRecuperacion.trim(),
        municipio_id: requiereMunicipio ? Number(municipioId) : null,
        circuito_comunal: '',
        comuna: esComunal
          ? comuna === OTRA_COMUNA
            ? comunaLibre.trim()
            : comuna.trim()
          : '',
        condicion,
        password: passwordNueva,
      });

      if (!respuesta.pendiente) {
        navigate(destino, { replace: true });
        return;
      }

      setResultado({
        mensaje: respuesta.mensaje,
        destino: respuesta.destino,
        enviado: respuesta.enviado,
      });
    } catch (err) {
      setRegistroError(apiError(err));
    } finally {
      setRegistroLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.15fr_1fr]">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-cfg-950 via-cfg-900 to-cfg-700 p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, #fff 1px, transparent 1px), radial-gradient(circle at 70% 60%, #fff 1px, transparent 1px)',
            backgroundSize: '42px 42px, 58px 58px',
          }}
        />
        <div className="relative">
          <div className="flex items-center gap-3">
            <img src="/cfg.png" alt="Logo CFG" className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/20" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-gold">
                Consejo Federal de Gobierno
              </p>
              <p className="text-sm text-white/80">Estado Bolivariano de Mérida</p>
            </div>
          </div>

          <h1 className="mt-16 max-w-xl text-4xl font-bold leading-tight">
            Sistema Integrado de Gestión, Monitoreo y Georreferenciación del Poder Popular
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-white/70">
            Plataforma única para el seguimiento de Consejos Comunales, Salas de Gobierno y
            proyectos financiados, con control territorial por municipio y parroquia.
          </p>
        </div>

        <div className="relative grid grid-cols-3 gap-4">
          {[
            { valor: '23', label: 'Municipios' },
            { valor: '253', label: 'Salas de Gobierno' },
            { valor: '2.334', label: 'Consejos Comunales' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-white/[0.06] p-4 ring-1 ring-white/10">
              <p className="text-2xl font-bold text-gold">{item.valor}</p>
              <p className="mt-1 text-[11px] uppercase tracking-wide text-white/60">{item.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center bg-cfg-50 px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/cfg.png" alt="Logo CFG" className="h-11 w-11 rounded-xl object-cover" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-cfg-700">Consejo Federal de Gobierno</p>
              <p className="text-sm font-bold text-cfg-900">SIGMPP</p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/70 bg-white p-7 shadow-card">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cfg-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-cfg-700 ring-1 ring-cfg-100">
              <ShieldCheck size={12} /> Acceso institucional
            </span>

            {vista === 'inicio' ? (
              <>
                <h2 className="mt-4 text-2xl font-bold text-cfg-900">Inicio único de sesión</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Inicie con su cédula de identidad y contraseña. El sistema reconoce
                  automáticamente su perfil: Consultor Estadal, Municipal, Comunal o Administrador.
                </p>

                <div className="mt-6 space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setVista('login');
                      setError(null);
                    }}
                    className="group flex w-full items-center gap-3 rounded-xl border border-cfg-200 bg-cfg-50/60 p-4 text-left transition hover:border-cfg-400 hover:bg-cfg-50"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cfg-800 text-white">
                      <KeyRound size={18} />
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-bold text-cfg-900">Iniciar</span>
                      <span className="block text-[11px] text-slate-500">
                        Ingrese con su cédula y contraseña
                      </span>
                    </span>
                    <ArrowLeft size={16} className="rotate-180 text-cfg-400 group-hover:text-cfg-700" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalAbierto(true)}
                    className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-cfg-300 hover:bg-slate-50"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gold/15 text-amber-700 ring-1 ring-amber-200">
                      <UserPlus size={18} />
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-bold text-cfg-900">Crear nueva sesión</span>
                      <span className="block text-[11px] text-slate-500">
                        Registre una de las cuatro condiciones de acceso
                      </span>
                    </span>
                    <ArrowLeft size={16} className="rotate-180 text-slate-300 group-hover:text-cfg-700" />
                  </button>
                </div>

                <div className="mt-5 grid gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-[10px] text-slate-500">
                  <p className="flex items-start gap-2">
                    <UserRound size={13} className="mt-0.5 shrink-0 text-cfg-600" />
                    <span>
                      <strong className="text-slate-700">Consultores:</strong> Estadal consulta los 23
                      municipios; Municipal consulta su municipio y parroquias; Comunal consulta su comuna.
                      Solo consultan e imprimen reportes, sin edición de expedientes.
                    </span>
                  </p>
                  <p className="flex items-start gap-2">
                    <ShieldCheck size={13} className="mt-0.5 shrink-0 text-amber-600" />
                    <span>
                      <strong className="text-slate-700">Aprobación:</strong> Consultor Estadal,
                      Consultor Municipal y Consultor Comunal requieren autorización de{' '}
                      <strong>SUPER USUARIO</strong> antes de activar la cuenta.
                    </span>
                  </p>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setVista('inicio');
                    setError(null);
                  }}
                  className="mt-4 flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-cfg-700"
                >
                  <ArrowLeft size={12} /> Volver al inicio
                </button>
                <h2 className="mt-2 text-2xl font-bold text-cfg-900">Iniciar sesión</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Ingrese su cédula de identidad o correo institucional y su contraseña.
                </p>

                {desafioAdmin ? (
                  <form className="mt-5 space-y-4" onSubmit={onSubmitCodigoAdmin}>
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                      {desafioAdmin.mensaje} La sesión todavía no está abierta. Cuenta: {' '}
                      <strong>{desafioAdmin.email}</strong>; vence en{' '}
                      {Math.ceil(desafioAdmin.expira_en / 60)} minutos.
                    </p>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                        Código de seguridad de 6 dígitos
                      </span>
                      <span className="relative block">
                        <ShieldCheck size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          required
                          inputMode="numeric"
                          pattern="[0-9]{6}"
                          maxLength={6}
                          autoComplete="one-time-code"
                          value={codigoAdmin}
                          onChange={(event) => setCodigoAdmin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                          className={inputClass}
                        />
                      </span>
                    </label>
                    {error ? (
                      <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-100">
                        {error}
                      </p>
                    ) : null}
                    <button
                      type="submit"
                      disabled={loading || codigoAdmin.length !== 6}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-cfg-800 py-2.5 text-sm font-semibold text-white transition hover:bg-cfg-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {loading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                      {loading ? 'Verificando…' : 'Confirmar código y entrar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDesafioAdmin(null);
                        setCodigoAdmin('');
                        setError(null);
                      }}
                      className="w-full text-xs font-semibold text-cfg-700 underline"
                    >
                      Volver a ingresar las credenciales
                    </button>
                  </form>
                ) : (
                <form className="mt-5 space-y-4" onSubmit={onSubmitLogin}>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      Cédula de identidad o correo
                    </span>
                    <span className="relative block">
                      <IdCard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        required
                        autoComplete="username"
                        value={identificador}
                        onChange={(event) => setIdentificador(event.target.value)}
                        className={inputClass}
                        placeholder="V-12345678 o usuario@cfg.gob.ve"
                      />
                    </span>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      Contraseña
                    </span>
                    <span className="relative block">
                      <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        className={inputClass}
                        placeholder="••••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setRecuperacionAbierta(true)}
                    className="text-[11px] font-semibold text-cfg-700 hover:underline"
                  >
                    ¿Olvidó su clave?
                  </button>

                  {error ? (
                    <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-100">
                      {error}
                    </p>
                  ) : null}

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-cfg-800 py-2.5 text-sm font-semibold text-white transition hover:bg-cfg-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading ? <Loader2 size={16} className="animate-spin" /> : <MapPinned size={16} />}
                    {loading ? 'Verificando…' : 'Entrar al sistema'}
                  </button>
                </form>
                )}

              </>
            )}
          </div>

          <p className="mt-6 text-center text-[10px] text-slate-400">
            SIGMPP · Estado Bolivariano de Mérida · Uso exclusivo del personal autorizado
          </p>
        </div>
      </div>

      <Modal
        open={modalAbierto}
        title="Crear nueva sesión"
        subtitle="Complete sus datos personales y seleccione la condición con la que abrirá la sesión."
        onClose={cerrarModal}
        width="max-w-lg"
      >
        {resultado ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-cfg-100 bg-cfg-50/70 p-4 text-sm text-cfg-900">
              <ShieldCheck size={20} className="mt-0.5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">Solicitud de sesión enviada</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{resultado.mensaje}</p>
                {resultado.destino ? (
                  <p className="mt-2 text-[11px] text-slate-500">
                    Correo de autorización: <strong>{resultado.destino}</strong>
                  </p>
                ) : null}
                {resultado.enviado === false ? (
                  <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">
                    El correo de seguridad no está configurado en este entorno. La solicitud quedó
                    registrada como pendiente.
                  </p>
                ) : null}
              </div>
            </div>
            <button
              type="button"
              onClick={cerrarModal}
              className="w-full rounded-lg bg-cfg-800 py-2.5 text-sm font-semibold text-white transition hover:bg-cfg-700"
            >
              Entendido
            </button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={onSubmitRegistro}>
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                Condición con la que abrirá la sesión
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setCondicion('CONSULTOR_ESTADAL')}
                  className={`flex items-start gap-2 rounded-xl border p-3 text-left transition ${
                    condicion === 'CONSULTOR_ESTADAL'
                      ? 'border-cfg-600 bg-cfg-50 ring-2 ring-cfg-100'
                      : 'border-slate-200 bg-white hover:border-cfg-300'
                  }`}
                >
                  <UserRound size={16} className="mt-0.5 shrink-0 text-cfg-700" />
                  <span>
                    <span className="block text-xs font-bold text-cfg-900">Consultor Estadal</span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-slate-500">
                      Consulta e imprime reportes de los 23 municipios. Requiere aprobación.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCondicion('CONSULTOR_MUNICIPAL')}
                  className={`flex items-start gap-2 rounded-xl border p-3 text-left transition ${
                    condicion === 'CONSULTOR_MUNICIPAL'
                      ? 'border-cfg-600 bg-cfg-50 ring-2 ring-cfg-100'
                      : 'border-slate-200 bg-white hover:border-cfg-300'
                  }`}
                >
                  <MapPinned size={16} className="mt-0.5 shrink-0 text-cfg-700" />
                  <span>
                    <span className="block text-xs font-bold text-cfg-900">Consultor Municipal</span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-slate-500">
                      Consulta un municipio y sus parroquias. Requiere aprobación.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCondicion('CONSULTOR_COMUNAL')}
                  className={`flex items-start gap-2 rounded-xl border p-3 text-left transition ${
                    condicion === 'CONSULTOR_COMUNAL'
                      ? 'border-cfg-600 bg-cfg-50 ring-2 ring-cfg-100'
                      : 'border-slate-200 bg-white hover:border-cfg-300'
                  }`}
                >
                  <Users size={16} className="mt-0.5 shrink-0 text-cfg-700" />
                  <span>
                    <span className="block text-xs font-bold text-cfg-900">Consultor Comunal</span>
                    <span className="mt-0.5 block text-[10px] leading-relaxed text-slate-500">
                      Consulta una comuna del catálogo. Se abre de inmediato.
                    </span>
                  </span>
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Nombres
                </span>
                <span className="relative block">
                  <UserRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={nombres}
                    onChange={(event) => setNombres(event.target.value)}
                    className={inputClass}
                    placeholder="Nombres"
                  />
                </span>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Apellidos
                </span>
                <span className="relative block">
                  <Users size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={apellidos}
                    onChange={(event) => setApellidos(event.target.value)}
                    className={inputClass}
                    placeholder="Apellidos"
                  />
                </span>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Cédula de identidad
                </span>
                <span className="relative block">
                  <IdCard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    pattern="\d{6,10}"
                    maxLength={10}
                    value={cedula}
                    onChange={(event) => setCedula(event.target.value.replace(/\D/g, '').slice(0, 10))}
                    className={inputClass}
                    placeholder="12345678"
                  />
                </span>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Número telefónico
                </span>
                <span className="relative block">
                  <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="tel"
                    required
                    pattern="[0-9+\-() ]{7,20}"
                    value={telefono}
                    onChange={(event) => setTelefono(event.target.value)}
                    className={inputClass}
                    placeholder="0414-1234567"
                  />
                </span>
              </label>

              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Correo personal de recuperación
                </span>
                <span className="relative block">
                  <ShieldCheck size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                    value={correoRecuperacion}
                    onChange={(event) => setCorreoRecuperacion(event.target.value)}
                    className={inputClass}
                    placeholder="nombre@correo.com"
                  />
                </span>
                <span className="mt-1 block text-[10px] text-slate-500">
                  Se usará para recuperar su cuenta. Debe verificarlo desde Seguridad de la cuenta.
                </span>
              </label>

              {requiereMunicipio && (
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Municipio
                  </span>
                  <span className="relative block">
                    <MapPinned size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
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
                      {municipios.map((municipio) => (
                        <option key={municipio.id} value={municipio.id}>
                          {municipio.nombre}
                        </option>
                      ))}
                    </select>
                  </span>
                </label>
              )}

              {esComunal && (
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Comuna
                  </span>
                  <span className="relative block">
                    <MapPinned size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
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
                      {catalogoComunas.map((item) => (
                        <option key={item.comuna} value={item.comuna}>
                          {item.comuna} — {item.ente_ejecutor}
                        </option>
                      ))}
                      <option value={OTRA_COMUNA}>Otra comuna (no está en la lista)</option>
                    </select>
                  </span>
                </label>
              )}
              {esComunal && comuna === OTRA_COMUNA && (
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Nombre de la comuna
                  </span>
                  <span className="relative block">
                    <MapPinned size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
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
                  </span>
                </label>
              )}
              {esComunal && (
                <p className="text-[10px] text-slate-500 sm:col-span-2">
                  Si la comuna no aparece, elija “Otra comuna” y escriba su nombre.
                </p>
              )}

              {catalogosError ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 ring-1 ring-amber-100 sm:col-span-2">
                  {catalogosError}
                </p>
              ) : null}

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Contraseña
                </span>
                <span className="relative block">
                  <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={passwordNueva}
                    onChange={(event) => setPasswordNueva(event.target.value)}
                    className={inputClass}
                    placeholder="Mínimo 8 caracteres"
                  />
                </span>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Confirmar contraseña
                </span>
                <span className="relative block">
                  <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    className={inputClass}
                    placeholder="Repita la contraseña"
                  />
                </span>
              </label>
            </div>
            <p className="text-[10px] text-slate-500">
              Mínimo 8 caracteres con mayúscula, minúscula, número y símbolo.
            </p>



            <div
              className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[11px] ${
                condicion === 'CONSULTOR_ESTADAL' || condicion === 'CONSULTOR_MUNICIPAL'
                  ? 'border border-amber-200 bg-amber-50 text-amber-900'
                  : 'border border-cfg-100 bg-cfg-50/70 text-cfg-900'
              }`}
            >
              <UserRound size={14} className="mt-0.5 shrink-0" />
              <p>
                {condicion === 'CONSULTOR_COMUNAL'
                  ? 'La solicitud queda pendiente de revisión por SUPER USUARIO. La cuenta no tendrá acceso hasta que se apruebe el municipio y la comuna asignados.'
                  : 'La solicitud queda pendiente de revisión por SUPER USUARIO. La cuenta no tendrá acceso hasta que se aprueben la condición y el alcance territorial.'}
              </p>
            </div>

            {registroError ? (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-100">
                {registroError}
              </p>
            ) : null}

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={cerrarModal}
                className="flex-1 rounded-lg border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={registroLoading}
                className="flex flex-[1.4] items-center justify-center gap-2 rounded-lg bg-cfg-800 py-2.5 text-sm font-semibold text-white transition hover:bg-cfg-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {registroLoading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <UserPlus size={16} />
                )}
                {registroLoading
                  ? 'Procesando…'
                  : `Crear sesión de ${ETIQUETA_CONDICION[condicion]}`}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={recuperacionAbierta}
        title="Recuperar clave"
        subtitle="Use su correo de recuperación verificado. La opción de transición solo aplica a cuentas que aún no completaron esa configuración."
        onClose={cerrarRecuperacion}
        width="max-w-md"
      >
        {recuperacionEnviada ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-cfg-100 bg-cfg-50/70 p-4 text-sm text-cfg-900">
              <ShieldCheck size={20} className="mt-0.5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">Solicitud registrada</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {recuperacionLegada
                    ? 'Si los datos coinciden con una cuenta activa, se envió una solicitud al correo de seguridad. La clave cambiará cuando sea aprobada.'
                    : 'Si los datos coinciden con una cuenta activa y apta, se envió un enlace al correo de recuperación verificado. La clave cambiará después de confirmar el enlace.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={cerrarRecuperacion}
              className="w-full rounded-lg bg-cfg-800 py-2.5 text-sm font-semibold text-white transition hover:bg-cfg-700"
            >
              Entendido
            </button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={onSubmitRecuperacion}>
            {!recuperacionLegada ? (
              <>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Cédula o correo de inicio de sesión
                  </span>
                  <span className="relative block">
                    <IdCard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={254}
                      autoComplete="username"
                      value={recuperacionIdentificador}
                      onChange={(event) => setRecuperacionIdentificador(event.target.value)}
                      className={inputClass}
                      placeholder="Cédula o correo institucional"
                    />
                  </span>
                </label>
                <p className="text-xs leading-relaxed text-slate-500">
                  El sistema enviará un enlace al correo personal que registró y verificó en Seguridad de la cuenta.
                </p>
                <button
                  type="button"
                  onClick={() => setRecuperacionLegada(true)}
                  className="text-left text-xs font-semibold text-cfg-700 underline"
                >
                  No tengo un correo de recuperación verificado
                </button>
              </>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-slate-500">
                  Solo está disponible mientras no haya verificado un correo de recuperación; para administradores, también se deshabilita al activar TOTP. Requiere que coincidan la cédula y el teléfono registrado, y aprobación desde el correo de seguridad.
                </p>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Cédula de identidad
                  </span>
                  <span className="relative block">
                    <IdCard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      pattern="[0-9]{6,10}"
                      maxLength={10}
                      autoComplete="off"
                      value={recuperacionCedula}
                      onChange={(event) =>
                        setRecuperacionCedula(event.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      className={inputClass}
                      placeholder="12345678"
                    />
                  </span>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Teléfono registrado
                  </span>
                  <span className="relative block">
                    <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="tel"
                      required
                      maxLength={20}
                      autoComplete="off"
                      value={recuperacionTelefono}
                      onChange={(event) => setRecuperacionTelefono(event.target.value)}
                      className={inputClass}
                      placeholder="0416-1234567"
                    />
                  </span>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Nueva clave
                  </span>
                  <span className="relative block">
                    <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={200}
                      autoComplete="new-password"
                      value={recuperacionPassword}
                      onChange={(event) => setRecuperacionPassword(event.target.value)}
                      className={inputClass}
                      placeholder="Mínimo 8 caracteres"
                    />
                  </span>
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Confirmar nueva clave
                  </span>
                  <span className="relative block">
                    <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={200}
                      autoComplete="new-password"
                      value={recuperacionConfirmacion}
                      onChange={(event) => setRecuperacionConfirmacion(event.target.value)}
                      className={inputClass}
                      placeholder="Repita la nueva clave"
                    />
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setRecuperacionLegada(false)}
                  className="text-left text-xs font-semibold text-cfg-700 underline"
                >
                  Volver al enlace por correo verificado
                </button>
                <p className="text-[10px] text-slate-500">
                  Mínimo 8 caracteres con mayúscula, minúscula, número y símbolo.
                </p>
              </>
            )}

            {recuperacionError ? (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-100">
                {recuperacionError}
              </p>
            ) : null}

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={cerrarRecuperacion}
                className="flex-1 rounded-lg border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={recuperacionLoading}
                className="flex flex-[1.4] items-center justify-center gap-2 rounded-lg bg-cfg-800 py-2.5 text-sm font-semibold text-white transition hover:bg-cfg-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {recuperacionLoading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <ShieldCheck size={16} />
                )}
                {recuperacionLoading ? 'Enviando…' : 'Enviar solicitud'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
