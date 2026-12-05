# Arquitectura del SIGMPP-Mérida con Supabase Free

Propuesta de despliegue de bajo costo que conserva el backend NestJS y usa
Supabase como PostgreSQL administrado. Supabase Free no ejecuta el servidor
NestJS persistente: la API necesita un host independiente.

## Diagrama de despliegue

```mermaid
flowchart TB
    U[Usuarios]

    subgraph git["Código y CI"]
        GH["GitHub"]
        CI["GitHub Actions<br/>typecheck, pruebas, build y audit"]
        GH --> CI
    end

    subgraph webprod["Frontend"]
        VERCEL["Vercel<br/>build y hosting de React + Vite"]
        SPA["SPA en el navegador<br/>dashboard, expedientes y mapas"]
        GEO["GeoJSON y recursos estáticos"]
        VERCEL --> SPA
        SPA --> GEO
    end

    subgraph api_host["Host independiente de la API"]
        API["Contenedor Node.js<br/>NestJS / Express · REST /api/v1"]
        subgraph modulos["Monolito modular"]
            AUTH["Auth y administración<br/>JWT, roles y alcance territorial"]
            NEGOCIO["Proyectos, baremo,<br/>dashboard y reportes"]
            TERRITORIO["Territorio, geografía,<br/>salas de gobierno y OPP"]
            SHEETS["Google Sheets<br/>consulta, importación y sincronización"]
            DATOS["Datos territoriales"]
            COMUN["Validación, auditoría,<br/>rate limit y salud"]
        end
        API --> AUTH
        API --> NEGOCIO
        API --> TERRITORIO
        API --> SHEETS
        API --> DATOS
        API --> COMUN
    end

    subgraph supabase["Supabase Free"]
        POOL["Conexión TLS<br/>directa IPv6 o pooler compartido<br/>modo sesión para host IPv4"]
        DB[("PostgreSQL administrado<br/>esquema sigmpp + PostGIS")]
    end

    subgraph externos["Servicios externos"]
        GS["Google Sheets<br/>CSV de proyectos"]
        CSV["CSV territoriales publicados<br/>Data Comunas y Consejos Comunales"]
        AS["Google Apps Script<br/>webhooks de escritura con HMAC"]
        SMTP["Servidor SMTP"]
        REDIS["Upstash Redis<br/>rate limit distribuido"]
        MAPTILES["Proveedores de tiles de mapas"]
    end

    U --> SPA
    U -. "modo local" .-> NGINX
    GH -. "integración de despliegue configurada fuera del workflow" .-> VERCEL
    SPA -->|"HTTPS /api/v1<br/>VITE_API_URL"| API
    API -->|"DATABASE_URL · TLS<br/>pool TypeORM máx. 1–2 conexiones"| POOL
    POOL --> DB

    SHEETS -->|"lee CSV"| GS
    SHEETS -->|"escritura firmada"| AS
    AS --> GS
    DATOS -->|"lee CSV"| CSV
    DATOS -->|"edición firmada"| AS
    API -->|"correo"| SMTP
    COMUN -->|"rate limit distribuido"| REDIS
    SPA -->|"mapas"| MAPTILES

    subgraph local["Desarrollo local (alternativa, no producción Supabase)"]
        NGINX["Docker Compose web<br/>Nginx sirve SPA y proxy /api/"]
        API_LOCAL["Docker Compose api<br/>NestJS"]
        DB_LOCAL[("Docker Compose db<br/>PostgreSQL + PostGIS local")]
        NGINX --> API_LOCAL
        API_LOCAL --> DB_LOCAL
    end
```

## Decisiones de arquitectura

- **Supabase aloja solo la base de datos.** Auth, permisos y reglas de negocio
  continúan en la API NestJS existente. El navegador no se conecta directamente
  a Postgres ni usa una clave `service_role`.
- **PostGIS permanece en PostgreSQL.** Debe habilitarse en el proyecto Supabase
  antes de aplicar el esquema y los datos. El SQL actual habilita extensiones
  sin especificar esquema; hay que verificar su ubicación y el `search_path`
  de Supabase antes de ejecutar las migraciones, y adaptar las referencias si
  PostGIS se instala en `extensions`.
- **Conexiones desde la API:** el backend es persistente y ya limita el pool
  TypeORM a dos conexiones, con timeout de conexión y de sentencia. Para un
  host con IPv6 se puede usar conexión directa; para un host IPv4, usar el
  pooler compartido en modo sesión. No usar el modo transacción para esta API
  sin verificar compatibilidad con TypeORM y las sentencias preparadas.
- **Acceso a tablas:** conservar el rol de aplicación de mínimo privilegio y
  las consultas de autorización en la API. No exponer el esquema `sigmpp` en
  la Data API de Supabase mientras no existan políticas RLS probadas; el RLS
  del proyecto actual no está implementado.
- **Vercel y API:** el frontend requiere `VITE_API_URL` apuntando al host HTTPS
  de la API y una lista `CORS_ORIGIN` compatible. La API sigue requiriendo un
  proveedor independiente; Supabase Free no la sustituye.
- **Desarrollo local:** se conserva Docker Compose con su propia base local.
  Los entornos de prueba/preview no deben conectarse a la base Supabase de
  producción.
- **CI:** el workflow versionado de GitHub Actions valida y construye, pero no
  despliega ni aplica migraciones. El enlace GitHub–Vercel se administra fuera
  de ese workflow.

## Límites del plan gratuito

Según la página de precios consultada el 4 de diciembre de 2026, Supabase Free
incluye 500 MB de base de datos, 5 GB de transferencia saliente y 5 GB de
transferencia en caché; puede pausar proyectos tras una semana de inactividad.
El checklist oficial también indica que no hay copias de seguridad descargables
para proyectos Free. Por eso este
plan sirve para desarrollo, pruebas o un piloto de baja criticidad; no ofrece
por sí solo disponibilidad continua ni recuperación suficiente para datos
operativos importantes. El hosting de la API, SMTP, Redis y otros servicios
puede tener costos o límites independientes: no se debe asumir que el sistema
completo queda cubierto por el nivel gratuito de Supabase.

Antes de una puesta en producción, medir el tamaño real de la base y el egreso,
preparar copias de seguridad externas verificables y definir qué hacer si el
proyecto se pausa o alcanza las cuotas.

## [MANUAL] Configuración necesaria

1. Crear el proyecto Supabase y habilitar PostGIS y las extensiones requeridas
   por el esquema (`pgcrypto`, `pg_trgm` y `unaccent`).
2. Revisar y adaptar las migraciones para el esquema de extensiones de Supabase,
   el `search_path`, los permisos y el rol `sigmpp_app`. Aplicarlas primero en
   una base de pruebas; no ejecutar `db push` contra producción.
3. Configurar en el host de la API `DATABASE_URL` con la cadena de conexión
   apropiada, `DB_SSL=true` y el usuario de aplicación. Mantener `JWT_SECRET`,
   `ENCRYPTION_KEY`, la clave de webhook y las credenciales SMTP solo en el
   gestor de secretos del servidor; nunca en variables `VITE_*`.
4. No añadir `sigmpp` a los esquemas expuestos por la Data API sin autorización
   y políticas RLS validadas. Mantener la conexión a la base exclusivamente
   desde el backend.
5. Configurar el host de la API, `VITE_API_URL`, `CORS_ORIGIN`, rate limit
   distribuido y SMTP; verificar límites y condiciones del plan gratuito de
   cada proveedor por separado.
6. Crear una copia externa, cifrada y con restauración probada antes de cargar
   datos reales. El plan Free no debe ser la única copia de esos datos.

## Referencias oficiales

- [Precios y límites de Supabase](https://supabase.com/pricing)
- [Checklist de producción de Supabase](https://supabase.com/docs/guides/deployment/going-into-prod)
- [Conexión a PostgreSQL y poolers](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Extensión PostGIS en Supabase](https://supabase.com/docs/guides/database/extensions/postgis)
