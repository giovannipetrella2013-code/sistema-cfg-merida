import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { SalasGobiernoPage } from './pages/SalasGobiernoPage';
import { DatosTerritorialesPage } from './pages/DatosTerritorialesPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProyectosPage } from './pages/ProyectosPage';
import { ConsultaPage } from './pages/ConsultaPage';
import { GestionPage } from './pages/GestionPage';
import { UsuariosPage } from './pages/UsuariosPage';
import { useAuth } from './auth/AuthContext';

const ManualPage = lazy(() => import('./pages/ManualPage').then((modulo) => ({ default: modulo.ManualPage })));
const SeguridadCuentaPage = lazy(() =>
  import('./pages/SeguridadCuentaPage').then((modulo) => ({
    default: modulo.SeguridadCuentaPage,
  })),
);
const CargaSincronizacionPage = lazy(() =>
  import('./pages/CargaSincronizacionPage').then((modulo) => ({
    default: modulo.default,
  })),
);

export default function App() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="consulta" element={<ConsultaPage />} />
          <Route
            path="seguridad-cuenta"
            element={
              <Suspense fallback={<div className="p-6 text-xs text-slate-500">Cargando seguridad…</div>}>
                <SeguridadCuentaPage />
              </Suspense>
            }
          />
          <Route
            path="manual"
            element={
              <Suspense fallback={<div className="p-6 text-xs text-slate-500">Cargando manual…</div>}>
                <ManualPage />
              </Suspense>
            }
          />
          <Route
            path="proyectos"
            element={
              user?.rol === 'ADMIN_CFG' ? (
                <ProyectosPage />
              ) : user?.rol === 'SUPER_ADMIN' ? (
                <ProyectosPage />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="salas-gobierno"
            element={
              user?.rol === 'ADMIN_CFG' || user?.rol === 'SUPER_ADMIN' ? (
                <SalasGobiernoPage />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="datos-territoriales"
            element={
              user?.rol === 'SUPER_ADMIN' ? (
                <DatosTerritorialesPage />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="gestion"
            element={
              user?.rol === 'ADMIN_CFG' || user?.rol === 'SUPER_ADMIN' ? (
                <GestionPage />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="usuarios"
            element={
              user?.rol === 'SUPER_ADMIN' ? (
                <UsuariosPage />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="carga-sincronizacion"
            element={
              user?.rol === 'SUPER_ADMIN' ? (
                <Suspense
                  fallback={<div className="p-6 text-xs text-slate-500">Cargando panel…</div>}
                >
                  <CargaSincronizacionPage />
                </Suspense>
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
