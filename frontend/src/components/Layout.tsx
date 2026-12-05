import { lazy, Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Building2,
  CalendarDays,
  Database,
  ChartNoAxesCombined,
  FileSearch,
  FileSpreadsheet,
  FolderKanban,
  LogOut,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { ROL_LABEL, ROL_PRIVILEGIOS } from '../lib/format';

const GuiaPaginasModal = lazy(() =>
  import('./GuiaPaginasModal').then((modulo) => ({ default: modulo.GuiaPaginasModal })),
);

const NAV_ADMIN = [
  { href: '/', label: 'Dashboard territorial', icon: ChartNoAxesCombined, end: true },
  { href: '/proyectos', label: 'Proyectos', icon: FolderKanban },
  { href: '/consulta', label: 'Consulta de estatus de proyectos', icon: FileSearch },
  { href: '/salas-gobierno', label: 'Salas de Gobierno Popular', icon: Building2 },
  { href: '/gestion', label: 'Gestión y alertas', icon: Settings2 },
  { href: '/seguridad-cuenta', label: 'Seguridad de la cuenta', icon: ShieldCheck },
  { href: '/manual', label: 'Manual de usuario', icon: BookOpen },
];

const NAV_SUPER = [
  { href: '/', label: 'Dashboard territorial', icon: ChartNoAxesCombined, end: true },
  { href: '/proyectos', label: 'Proyectos', icon: FolderKanban },
  { href: '/carga-sincronizacion', label: 'Carga y sincronización', icon: FileSpreadsheet },
  { href: '/consulta', label: 'Consulta de estatus de proyectos', icon: FileSearch },
  { href: '/salas-gobierno', label: 'Salas de Gobierno Popular', icon: Building2 },
  { href: '/datos-territoriales', label: 'Datos territoriales', icon: Database },
  { href: '/gestion', label: 'Gestión y alertas', icon: Settings2 },
  { href: '/usuarios', label: 'Usuarios, accesos y bitácora', icon: Users },
  { href: '/seguridad-cuenta', label: 'Seguridad de la cuenta', icon: ShieldCheck },
  { href: '/manual', label: 'Manual de usuario', icon: BookOpen },
];

const NAV_USUARIO = [
  { href: '/', label: 'Dashboard territorial', icon: ChartNoAxesCombined, end: true },
  { href: '/consulta', label: 'Consulta de estatus de proyectos', icon: FileSearch },
  { href: '/seguridad-cuenta', label: 'Seguridad de la cuenta', icon: ShieldCheck },
  { href: '/manual', label: 'Manual de usuario', icon: BookOpen },
];

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [guiaAbierta, setGuiaAbierta] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const navItems =
    user?.rol === 'SUPER_ADMIN'
      ? NAV_SUPER
      : user?.rol === 'ADMIN_CFG'
        ? NAV_ADMIN
        : NAV_USUARIO;

  async function cerrarSesion() {
    try {
      await logout();
    } catch {
      window.alert('La sesión local se cerró, pero no se pudo registrar el cierre en el servidor.');
    } finally {
      navigate('/login', { replace: true });
    }
  }

  const iniciales = (user?.nombre ?? user?.email ?? 'US').slice(0, 2).toUpperCase();
  const fecha = new Date().toLocaleDateString('es-VE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-cfg-50">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col bg-gradient-to-b from-cfg-950 via-cfg-900 to-cfg-800 text-white lg:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <img src="/cfg.png" alt="Logo CFG" className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-white/15" />
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">Consejo Federal de Gobierno</p>
            <p className="text-base font-bold leading-tight">SIGMPP</p>
          </div>
        </div>

        <div className="mx-4 rounded-lg bg-white/[0.05] px-3 py-2 ring-1 ring-white/10">
          <p className="text-[9px] uppercase tracking-wide text-white/50">Estado</p>
          <p className="text-xs font-semibold">Estado Bolivariano de Mérida · 23 municipios</p>
        </div>

        <nav className="scrollbar-thin mt-5 flex-1 space-y-1 overflow-y-auto px-3">
          {navItems.map((item) => (
            <NavLink
              key={item.href}
              to={item.href}
              end={item.end}
              className={({ isActive }) =>
                `group flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium transition ${
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon size={15} className={isActive ? 'text-gold' : 'text-white/50 group-hover:text-gold'} />
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setGuiaAbierta(true)}
            className="group flex w-full items-center gap-2.5 rounded-lg border border-dashed border-white/20 px-3 py-2.5 text-left text-xs font-medium text-gold transition hover:bg-white/10 hover:text-white"
          >
            <BookOpen size={15} className="text-gold group-hover:text-white" />
            Guía de uso por página
          </button>
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="flex items-start gap-2 text-[10px] text-white/50">
            <ShieldCheck size={12} className="mt-0.5 shrink-0 text-gold" />
            <span>
              <span className="block font-semibold text-white/70">
                {user ? ROL_LABEL[user.rol] : 'Acceso protegido'}
              </span>
              <span className="mt-1 block leading-relaxed">
                {user ? ROL_PRIVILEGIOS[user.rol] : 'Acceso según rol y alcance'}
              </span>
            </span>
          </div>
          <p className="mt-2 text-[9px] leading-relaxed text-white/30">
            SIGMPP v1.0 · Estado Bolivariano de Mérida · Datos de Consejos Comunales con estatus sujeto a verificación
            municipal.
          </p>
        </div>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/95 backdrop-blur">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <img src="/cfg.png" alt="Logo CFG" className="h-9 w-9 items-center justify-center rounded-lg object-cover lg:hidden" />
              <div>
                <h1 className="text-base font-bold leading-tight text-cfg-900 sm:text-lg">
                  SIGMPP - Dashboard territorial · Estado Bolivariano de Mérida
                </h1>
                <p className="flex items-center gap-1.5 text-[10px] capitalize text-slate-500">
                  <CalendarDays size={11} />
                  {fecha}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-cfg-900">{user?.nombre ?? user?.email}</p>
                <p className="text-[10px] text-slate-500">
                  {user ? ROL_LABEL[user.rol] : ''}
                </p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-cfg-100 text-[11px] font-bold text-cfg-800 ring-1 ring-cfg-100">
                {iniciales}
              </span>
              <button
                type="button"
                onClick={() => void cerrarSesion()}
                className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                title="Cerrar sesión"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>

          <nav className="scrollbar-thin flex gap-1.5 overflow-x-auto border-t border-slate-100 px-4 py-2 lg:hidden">
            {navItems.map((item) => (
              <NavLink
                key={item.href}
                to={item.href}
                end={item.end}
                className={({ isActive }) =>
                  `shrink-0 rounded-full px-3 py-1 text-[10px] font-semibold ${
                    isActive ? 'bg-cfg-800 text-white' : 'bg-slate-100 text-slate-600'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={() => setGuiaAbierta(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold px-3 py-1 text-[10px] font-bold text-cfg-900"
            >
              <BookOpen size={11} /> Guía de uso
            </button>
          </nav>
        </header>

        <main className="px-4 py-5 pb-24 sm:px-6 lg:px-8">
          <Outlet />
        </main>

        <footer className="border-t border-slate-200/70 px-4 py-4 text-center text-[10px] text-slate-400 sm:px-6">
          Consejo Federal de Gobierno · Estado Bolivariano de Mérida · Uso institucional
        </footer>
      </div>
      <button
        type="button"
        onClick={() => setGuiaAbierta(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-cfg-800 px-4 py-2.5 text-[11px] font-bold text-white shadow-xl transition hover:bg-cfg-700 focus:outline-none focus:ring-2 focus:ring-gold lg:bottom-7 lg:right-7"
        title="Guía de uso por página"
        aria-label="Abrir guía de uso por página"
      >
        <BookOpen size={15} /> Guía de páginas
      </button>
      {guiaAbierta && (
        <Suspense fallback={null}>
          <GuiaPaginasModal open onClose={() => setGuiaAbierta(false)} rol={user?.rol} />
        </Suspense>
      )}
    </div>
  );
}
