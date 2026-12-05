import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, TOKEN_KEY, USER_KEY } from '../lib/api';
import type { SessionUser } from '../types';

interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  usuario: SessionUser;
}

export interface DesafioLoginSuperAdmin {
  requiere_verificacion_admin: true;
  email: string;
  expira_en: number;
  mensaje: string;
}

type RespuestaLogin = LoginResponse | DesafioLoginSuperAdmin;

export type CondicionSesion =
  | 'ADMIN_CFG'
  | 'CONSULTOR_ESTADAL'
  | 'CONSULTOR_MUNICIPAL'
  | 'CONSULTOR_COMUNAL';

export interface DatosCrearSesion {
  nombres: string;
  apellidos: string;
  cedula: string;
  telefono: string;
  correo_recuperacion: string;
  municipio_id: number | null;
  circuito_comunal: string;
  comuna: string;
  condicion: CondicionSesion;
  password: string;
}

export interface RespuestaCrearSesion {
  pendiente: boolean;
  mensaje: string;
  destino?: string;
  enviado?: boolean;
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  usuario?: SessionUser;
}

interface AuthContextValue {
  user: SessionUser | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (identificador: string, password: string) => Promise<DesafioLoginSuperAdmin | null>;
  verificarPermisoAdmin: (email: string, codigo: string) => Promise<void>;
  crearSesion: (datos: DatosCrearSesion) => Promise<RespuestaCrearSesion>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function leerUsuario(): SessionUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as SessionUser;
  } catch {
    localStorage.removeItem(USER_KEY);
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<SessionUser | null>(() => leerUsuario());

  const guardarSesion = useCallback((data: LoginResponse) => {
    localStorage.setItem(TOKEN_KEY, data.access_token);
    localStorage.setItem(USER_KEY, JSON.stringify(data.usuario));
    setToken(data.access_token);
    setUser(data.usuario);
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }
    let activo = true;
    api
      .get<SessionUser>('/auth/perfil')
      .then(({ data }) => {
        if (activo) {
          localStorage.setItem(USER_KEY, JSON.stringify(data));
          setUser(data);
        }
      })
      .catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [token]);

  const login = useCallback(
    async (identificador: string, password: string) => {
      const { data } = await api.post<RespuestaLogin>('/auth/login', {
        email: identificador,
        password,
      });
      if ('access_token' in data) {
        guardarSesion(data);
        return null;
      }
      return data;
    },
    [guardarSesion],
  );

  const verificarPermisoAdmin = useCallback(
    async (email: string, codigo: string) => {
      const { data } = await api.post<LoginResponse>('/auth/admin/verificar-permiso', {
        email,
        codigo,
      });
      guardarSesion(data);
    },
    [guardarSesion],
  );

  const crearSesion = useCallback(
    async (datos: DatosCrearSesion) => {
      const { data } = await api.post<RespuestaCrearSesion>('/auth/sesion', datos);
      if (data.access_token && data.usuario) {
        guardarSesion({
          access_token: data.access_token,
          token_type: data.token_type ?? 'Bearer',
          expires_in: data.expires_in ?? 900,
          usuario: data.usuario,
        });
      }
      return data;
    },
    [guardarSesion],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      setToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token),
      login,
      verificarPermisoAdmin,
      crearSesion,
      logout,
    }),
    [user, token, login, verificarPermisoAdmin, crearSesion, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return context;
}
