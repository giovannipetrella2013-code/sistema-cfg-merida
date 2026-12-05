import axios from 'axios';

export const TOKEN_KEY = 'sigmpp_token';
export const USER_KEY = 'sigmpp_user';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api/v1',
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = String(error?.config?.url ?? '');
    if (error?.response?.status === 401 && !url.includes('/auth/login')) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      if (window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
    }
    return Promise.reject(error);
  },
);

export function apiError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: unknown; details?: unknown } | undefined;
    if (Array.isArray(data?.details)) {
      const detalles = data.details.filter(
        (detalle): detalle is string => typeof detalle === 'string' && detalle.length > 0,
      );
      if (detalles.length > 0) {
        return detalles.join('; ');
      }
    }
    if (typeof data?.message === 'string') {
      return data.message;
    }
    if (Array.isArray(data?.message)) {
      return data.message.join(', ');
    }
    if (error.response?.status === 403) {
      return 'Su usuario no tiene permisos sobre este registro.';
    }
    if (!error.response) {
      return 'No fue posible conectar con el servidor.';
    }
  }
  return 'Ocurrió un error inesperado. Intente nuevamente.';
}
