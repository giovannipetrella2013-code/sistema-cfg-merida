# Despliegue de prueba (GitHub + Supabase + Cloudflare Pages)

> No subir `.env`. Configurar secretos solo en paneles (Supabase/Cloudflare/host API/GitHub Secrets).

## 1) Supabase (base de datos)

Proyecto: `https://yjlplrwmtdbwekywviqd.supabase.co`

1. En Supabase, obtener:
   - **Connection string directa** (para migraciones/init).
   - **Connection string pooled** (para la API en runtime).
2. En SQL Editor ejecutar en orden:
   - `db/init/001_esquema.sql`
   - `db/init/002_datos_reales.sql`
   - `db/init/003_usuarios.sql`
   - `db/migrations/001_...` hasta `021_...` en orden.
3. Para la migración `009_seguridad_db.sql` en Supabase:
   - Si no se puede crear roles, ejecutar solo la parte de tabla `login_bloqueo` y asignar permisos al rol usado por la API desde el panel/SQL con privilegios.
   - La app requiere un rol con mínimo privilegio (SELECT/INSERT/UPDATE/DELETE/USAGE en `sigmpp`), no `service_role`.

## 2) API NestJS (requiere host Node)

Cloudflare Pages/Supabase no ejecutan este backend. Usar Render/Koyeb/Fly/Railway.

Variables (Secrets):
- `DATABASE_URL` = cadena **pooled** de Supabase
- `DB_SSL=true`
- `NODE_ENV=production`
- `TRUST_PROXY=1` (o saltos reales del host)
- `JWT_SECRET` (32+ aleatorio)
- `ENCRYPTION_KEY` (64 hex)
- `CORS_ORIGIN=https://<tu-front>.pages.dev`
- `API_PUBLIC_URL=https://<tu-api>`
- SMTP, `GOOGLE_SHEET_*`, `UPSTASH_REDIS_*` (obligatorios en producción)
- `ADMIN_SECURITY_DEV_MODE=false`

## 3) Cloudflare Pages (frontend)

- Repo: `cfgacceso2026/sistema-cfg-merida`
- Root: `frontend`
- Build: `npm run build`
- Output: `dist`
- Env var: `VITE_API_URL=https://<tu-api>/api/v1`

## 4) Seguridad (obligatorio)

- Rotar credenciales de demo antes de exponer.
- No usar `service_role` en la app.
- No apuntar preview a DB de producción.
- Revisar CORS, CSP, rate limit y SMTP real antes de dar acceso.
