# SIGMPP-Mérida

Sistema Integrado de Gestión, Monitoreo y Georreferenciación del Poder Popular para el estado Mérida, adscrito al Consejo Federal de Gobierno (CFG).

Monolito modular con API NestJS, PostgreSQL 16 + PostGIS 3.4, frontend React/Vite/Leaflet, datos cargados desde los XLSX oficiales de `variables/` y despliegue con Docker Compose.

## Contenido

- `db/init/001_esquema.sql`: esquema `sigmpp`, enums, tablas, índices GIST/trigram, triggers de auditoría y vistas de negocio.
- `db/migrations/001_consulta_proyecto.sql`: agrega el campo opcional de consulta popular a proyectos existentes.
- `db/migrations/002_campos_registro_proyecto.sql`: agrega organización, culminación y digitalización a proyectos existentes.
- `db/migrations/003_parroquia_proyecto_opcional.sql`: permite registrar proyectos sin parroquia.
- `db/migrations/004_datos_formato_proyecto.sql`: guarda campos complementarios del formulario oficial de proyectos.
- `db/migrations/005_rol_consultor.sql`: migración histórica del rol de consulta, reemplazado por los roles de alcance específicos en la migración 013.
- `db/migrations/017_super_admin_auditoria.sql`: incorpora `SUPER_ADMIN`, sesiones persistentes, solicitudes de acceso y contexto ampliado de auditoría.
- `db/migrations/018_bloqueo_super_admin.sql`: asocia los bloqueos de login con su cuenta para permitir limpiar solo los intentos del SUPER_ADMIN recuperado.
- `db/migrations/019_recuperacion_correo_totp.sql`: añade correo de recuperación verificado y factores TOTP/códigos de respaldo para recuperar cuentas.
- `db/migrations/020_revalidacion_consultor_comunal.sql`: suspende las cuentas comunales activas para revisar y aprobar su alcance territorial.
- `db/init/002_datos_reales.sql`: seed generado por el ETL (23 municipios, 83 parroquias, 267 comunas, 2.334 consejos comunales, 253 salas, 13 RIF).
- `db/init/003_usuarios.sql`: usuarios de demostración con contraseña bcrypt.
- `db/etl/importar_variables.py`: importador reproducible de los XLSX de `variables/`.
- `backend/`: API REST NestJS + TypeORM con RBAC y alcance territorial.
- `frontend/`: panel React con KPIs, mapa, alertas, cartera de proyectos y exportación XLSX. Dashboard Territorial y Proyectos integran las variables publicadas de Google Sheets; la ficha permite editar las columnas en su orden original, incluidas las columnas con encabezados duplicados.
- Los expedientes modificados permiten imprimir o guardar como PDF su etiqueta con la estructura carta vertical de `variables/etiquetas expedientes feb 2026 23 10 26.xlsx`, el logo incluido y la marca X para recaudos cuyo valor sea `SI`.
- `docker-compose.yml`: base de datos, API y frontend con Nginx.

## Inicio rápido con Docker

Requisitos: Docker Desktop con Compose v2 o superior.

```powershell
Copy-Item .env.example .env
docker compose up -d --build
```

Servicios:

| Servicio | URL |
| --- | --- |
| Panel web | http://localhost:8080 |
| API | http://localhost:3000/api/v1 |
| Salud de la API | http://localhost:3000/api/v1/salud |
| PostgreSQL/PostGIS | `localhost:5432` (base `sigmpp`) |

> Antes de cualquier despliegue real, configure secretos propios en las variables de entorno y rote las credenciales iniciales desde la consola de administración.

Si algún puerto está ocupado, ajuste en `.env`:

```dotenv
POSTGRES_PORT=5442
API_PORT=3100
WEB_PORT=8090
```

La inicialización de la base solo ocurre cuando el volumen está vacío. Para recrearla:

```powershell
docker compose down -v
docker compose up -d --build
```

En una base existente, aplique las migraciones de `db/migrations/001_consulta_proyecto.sql` a `db/migrations/005_rol_consultor.sql` antes de desplegar la nueva versión de la API.

La API inicializa `sigmpp.google_sheet_override` y su columna JSONB `campos` al arrancar para conservar todas las columnas editadas. Los cambios se guardan en SIGMPP; para enviarlos también a Google Sheets debe configurarse un webhook de Apps Script que procese el arreglo ordenado `CAMPOS` (necesario para conservar encabezados duplicados).

## Desarrollo local

### Base de datos

```powershell
$env:POSTGRES_PORT='5433'
docker compose up -d db
```

### API

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm run start:dev
```

Ajuste `DATABASE_URL` en `backend/.env` al puerto elegido, por ejemplo `postgresql://sigmpp:sigmpp_dev@localhost:5433/sigmpp`.

Comprobaciones:

```powershell
npm run typecheck
npm run build
```

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Vite queda en http://localhost:5173 y redirige `/api` a `http://localhost:3000`.

## Regenerar el seed desde los XLSX

```powershell
python db/etl/importar_variables.py
```

El script lee `variables/*.xlsx` (openpyxl) y reescribe `db/init/002_datos_reales.sql`. No edite ese archivo a mano. El ETL:

- normaliza estatus sucios (`VIGENTE`, `VENCIDO`, `RENOVADOS 2026`, `RENOVADO_2026`, `HISTORICO`, etc.);
- conserva códigos legacy y unifica comunas entre archivos;
- valida y normaliza RIF con formato `^[VECJPG][0-9]{9}$`;
- asigna coordenadas estimadas en la capital del municipio con dispersión determinista y marca `geom_fuente = 'ESTIMADO'`.

## Endpoints principales

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | `/api/v1/auth/login` | Inicio de sesión; solo SUPER_ADMIN recibe un desafío adicional antes del JWT |
| POST | `/api/v1/auth/sesion` | Solicita una sesión de consultor según el rol y alcance permitidos |
| POST | `/api/v1/auth/admin/solicitar-permiso` | Solicita el código de seguridad para una cuenta administrativa existente |
| POST | `/api/v1/auth/admin/verificar-permiso` | Verifica el código de acceso de SUPER_ADMIN y emite JWT |
| POST | `/api/v1/auth/recuperacion/solicitar` | Solicita un enlace de recuperación al correo previamente verificado |
| POST | `/api/v1/auth/recuperacion/completar` | Establece la nueva clave; exige TOTP a SUPER_ADMIN y a cuentas que ya lo habilitaron |
| POST | `/api/v1/auth/recuperacion/solicitar-legada` | Flujo temporal de transición para cuentas aún no migradas |
| GET | `/api/v1/auth/seguridad` | Estado del correo y TOTP de la cuenta autenticada |
| POST | `/api/v1/auth/seguridad/correo` | Registra/cambia el correo de recuperación |
| POST | `/api/v1/auth/seguridad/correo/confirmar` | Verifica el correo con el enlace enviado |
| POST | `/api/v1/auth/seguridad/totp/iniciar` | Inicia enrolamiento TOTP para cuentas administradoras |
| POST | `/api/v1/auth/seguridad/totp/confirmar` | Confirma TOTP y entrega códigos de respaldo de un solo uso |
| GET | `/api/v1/auth/perfil` | Datos del token |
| POST | `/api/v1/auth/logout` | Cierra y registra la sesión vigente |
| GET | `/api/v1/auth/solicitudes-sesion` | Lista solicitudes pendientes (solo SUPER_ADMIN) |
| POST | `/api/v1/auth/solicitudes-sesion/:id/aprobar` | Aprueba una solicitud desde sesión autenticada (solo SUPER_ADMIN) |
| POST | `/api/v1/auth/solicitudes-sesion/:id/rechazar` | Rechaza una solicitud desde sesión autenticada (solo SUPER_ADMIN) |
| GET | `/api/v1/auth/usuarios` | Lista de cuentas (solo SUPER_ADMIN) |
| GET | `/api/v1/auth/usuarios/opciones` | Municipios y salas disponibles para crear cuentas (solo SUPER_ADMIN) |
| POST | `/api/v1/auth/usuarios` | Crea una cuenta (solo SUPER_ADMIN) |
| PATCH | `/api/v1/auth/usuarios/:id/estado` | Activa/desactiva cuentas (solo SUPER_ADMIN) |
| GET | `/api/v1/auth/traza` | Consulta la bitácora paginada y filtrable (solo SUPER_ADMIN) |
| GET | `/api/v1/salud` | Estado del servicio y PostGIS (público) |
| GET | `/api/v1/territorio/municipios` | Municipios |
| GET | `/api/v1/territorio/parroquias?municipio_id=` | Parroquias |
| GET | `/api/v1/territorio/comunas?municipio_id=` | Comunas del municipio (catálogo público) |
| GET | `/api/v1/territorio/circuitos-comunales?municipio_id=` | Circuitos comunales del municipio (catálogo público) |
| GET | `/api/v1/dashboard/kpis` | KPIs filtrables por municipio, parroquia y año |
| GET | `/api/v1/dashboard/alertas` | Alertas priorizadas |
| GET | `/api/v1/geo/salas` | Salas en GeoJSON |
| GET | `/api/v1/geo/consejos-comunales` | Consejos Comunales en GeoJSON |
| GET | `/api/v1/geo/inversion/heatmap` | Inversión por parroquia (heatmap) |
| GET | `/api/v1/proyectos` | Listado paginado con búsqueda y filtros |
| POST | `/api/v1/proyectos` | Registrar proyecto |
| GET | `/api/v1/proyectos/:id` | Detalle con desembolsos y seguimiento |
| PATCH | `/api/v1/proyectos/:id/seguimiento` | Actualizar avance/estatus/rendición (`If-Match` con versión) |
| GET | `/api/v1/proyectos/:id/auditoria` | Trazabilidad (ADMIN/COORDINADOR) |
| GET | `/api/v1/opp/consejos` | Listado administrativo de consejos |
| PATCH | `/api/v1/opp/consejos/:id` | Actualizar estatus, vencimiento, RIF, condición indígena |
| GET | `/api/v1/opp/salas` | Listado administrativo de salas |
| PATCH | `/api/v1/opp/salas/:id` | Actualizar sala y coordenadas |
| GET | `/api/v1/reportes/matriz-estatus.xlsx` | Matriz XLSX de estatus |

Todos los endpoints salvo los marcados explícitamente como públicos (inicio de sesión, solicitud de sesión/recuperación y salud) requieren `Authorization: Bearer <token>`. Las decisiones sobre solicitudes de acceso requieren una sesión `SUPER_ADMIN`.

## Roles y alcance

- `SUPER_ADMIN`: supervisión global. Resuelve solicitudes de acceso, administra cuentas privilegiadas, gestiona carga/actualización de datos y consulta la bitácora completa por usuario y sesión.
- `ADMIN_CFG`: alcance estadal. Consulta y edita proyectos existentes de forma individual, sus baremos y sus etiquetas. No tiene acceso a la gestión de cuentas ni a la bitácora; tampoco puede registrar/eliminar proyectos, actualizar seguimiento, georreferenciar, cargar o sincronizar datos en forma masiva, ni decidir solicitudes de acceso.
- `CONSULTOR_ESTADAL`: consulta e impresión de reportes en los 23 municipios.
- `CONSULTOR_MUNICIPAL`: consulta e impresión dentro del municipio asignado.
- `CONSULTOR_COMUNAL`: consulta e impresión dentro del municipio y comuna asignados.
- `COORDINADOR_MUNICIPAL`: limitado a su `municipio_id`.
- `RESPONSABLE_SALA` y `SISTEMATIZADOR`: alcance por `usuario_alcance` (salas/municipios).

El formulario público de alta no crea cuentas administrativas. Toda solicitud de sesión de consultor —incluido Consultor Comunal— queda inactiva hasta que `SUPER_ADMIN` apruebe su condición y alcance desde **Usuarios y accesos**; el correo solo notifica y no concede acceso. En el login, `ADMIN_CFG` y `SUPER_ADMIN` reciben un código de un solo uso y no obtienen un JWT hasta verificarlo. Solo `SUPER_ADMIN` puede consultar o gestionar cuentas y revisar la bitácora. Esta registra aperturas/cierres de sesión y operaciones relevantes con usuario, sesión, módulo, recurso, resultado y request ID; no registra cada clic, contraseñas ni contenido de formularios. La revisión de una cuenta no permite suplantar al usuario.

El alcance se aplica en KPIs, mapas, proyectos y exportaciones. La API permite a `ADMIN_CFG` guardar cambios de expedientes y baremos individuales con auditoría; el registro/eliminación de proyectos, seguimiento, georreferenciación, carga y sincronización masiva se reservan a `SUPER_ADMIN`. La autorización se comprueba en el servidor y en la capa de servicio.
La pantalla **Usuarios y accesos** y sus endpoints están disponibles solo para `SUPER_ADMIN`; permite administrar cuentas, resolver solicitudes pendientes y consultar la bitácora. Al crear cuentas se solicitan nombres, apellidos, cédula, teléfono, correo, contraseña y nivel de acceso; la cédula se cifra y se usa un índice ciego para evitar duplicados, sin incluirla en la bitácora. Para activar al primer `SUPER_ADMIN`, la migración debe estar aplicada y una cuenta existente `ADMIN_CFG` debe ser promovida manualmente por una persona autorizada; no se selecciona ni eleva ninguna cuenta automáticamente:

La migración 020 pone en espera las cuentas `CONSULTOR_COMUNAL` que estaban activas y crea una solicitud pendiente para cada una; deben ser revalidadas antes de recuperar acceso. El filtro por comuna usa coincidencia normalizada exacta, nunca patrones `LIKE` derivados del usuario. Aplique esta migración en una ventana autorizada y comunique la interrupción temporal a las personas afectadas.

1. Identifique y verifique fuera del sistema el UUID de la cuenta autorizada que se promoverá.
2. Con una conexión administrativa a la base y después de aplicar la migración 017, ejecute:

   ```sql
   BEGIN;
   UPDATE sigmpp.usuario
      SET rol = 'SUPER_ADMIN'
    WHERE id = '<UUID_VERIFICADO>'::uuid
      AND rol = 'ADMIN_CFG'
      AND activo = true
   RETURNING id, rol, activo;
   ```

3. Confirme solo si `RETURNING` devuelve exactamente una fila con el UUID esperado, `rol = SUPER_ADMIN` y `activo = true`; en cualquier otro caso ejecute `ROLLBACK`. Si coincide, ejecute `COMMIT`. La persona debe iniciar sesión nuevamente para obtener el rol actualizado.

No ejecute este procedimiento contra producción hasta completar la revisión y aprobación operativa correspondiente. Las contraseñas nuevas deben cumplir la política de seguridad de la pantalla; no se puede desactivar la cuenta propia ni la última cuenta activa de un rol privilegiado.

### Recuperación de contraseña para todos los usuarios

La recuperación normal usa **¿Olvidó su clave?** en el login y envía un enlace de un solo uso al correo de recuperación verificado de la cuenta. El usuario establece la clave después de abrirlo; el enlace no contiene la clave. Para `ADMIN_CFG` y `SUPER_ADMIN`, el formulario también exige un código TOTP de su aplicación autenticadora o uno de sus códigos de respaldo, que se consumen para evitar reutilización.

Cada usuario debe registrar un correo desde **Seguridad de la cuenta** y confirmar el enlace recibido. Las cuentas antiguas comienzan sin correo verificado; hasta completar ese paso no pueden usar el flujo nuevo. El correo de recuperación es independiente del correo usado para iniciar sesión. El secreto TOTP se cifra, y los códigos de respaldo solo se muestran una vez y se almacenan como hashes.

**Transición:** la solicitud aprobada desde el correo central solo permanece disponible para cuentas sin correo de recuperación verificado y para cuentas privilegiadas que aún no hayan habilitado TOTP. Al verificar un correo o habilitar TOTP se invalidan las solicitudes antiguas; una cuenta privilegiada con TOTP habilitado nunca puede restablecer la clave mediante la aprobación central. Configure y verifique SMTP antes del despliegue. Aplique la migración 019 y pida a cada cuenta existente que registre/verifique el correo; las cuentas `ADMIN_CFG` y `SUPER_ADMIN` deben enrolar TOTP y guardar los códigos de respaldo.

### Recuperación de emergencia del SUPER_ADMIN

Si el `SUPER_ADMIN` pierde acceso tanto al autenticador como a todos sus códigos de respaldo, una persona operadora autorizada con acceso al host puede restablecer la clave desde una terminal interactiva. El comando permite reiniciar TOTP solo mediante confirmación explícita:

```powershell
docker compose exec -it api npm run reset:super-admin
```

El comando acepta el correo o la cédula de la cuenta y solo modifica una cuenta `SUPER_ADMIN` activa; no la reactiva ni permite iniciar sesión sin contraseña. La búsqueda por cédula usa el índice ciego y no imprime ni registra la cédula. La clave se solicita sin mostrarla, requiere 12 caracteres como mínimo y confirmación. En una transacción actualiza el hash bcrypt, revoca sesiones anteriores, limpia únicamente los bloqueos asociados a esa cuenta y registra el evento en la bitácora. Si se confirma el reinicio de TOTP, la persona debe iniciar sesión, enrolar nuevamente el autenticador y guardar los nuevos códigos de respaldo. Aplique primero las migraciones pendientes, incluidas la 018 y la 019. Los bloqueos creados antes de la migración 018 no tienen vínculo con una cuenta y caducan según su ventana normal. No comparta ni registre la clave y limite el acceso al host a personal autorizado.

## Seguridad y datos sensibles

- Contraseñas con bcrypt.
- JWT con expiración configurable (`JWT_EXPIRES_IN`, por defecto `15m`).
- Cédulas y números de cuenta cifrados con AES-256-GCM a nivel de aplicación; índice ciego HMAC-SHA256 para búsquedas.
- La auditoría excluye los campos cifrados.
- `helmet`, CORS restringido, validación global con `class-validator` y consultas parametrizadas.
- `ENCRYPTION_KEY` debe ser hexadecimal de 64 caracteres y permanecer estable: si se pierde o cambia, los datos cifrados no se pueden recuperar.

## Calidad de los datos de origen

Los XLSX oficiales presentan limitaciones que el sistema hace explícitas:

- **No contienen coordenadas.** Todas las geometrías del seed son estimadas en la capital municipal con dispersión determinista (`geom_fuente = 'ESTIMADO'`). Deben capturarse en campo antes de usarlas para decisiones operativas.
- **RIF incompletos.** Solo se cargaron 13 RIF válidos; el resto queda pendiente de validación con la fuente oficial.
- **Estatus heterogéneos.** Se normalizaron variantes como `Renovados 2026`, `RENOVADOS 2026` y `RENOVADO_2026`. La vista `v_consejo_estatus` calcula el estatus efectivo según fecha de vencimiento.
- **Registros desalineados.** En `estatus de registros...xlsx` algunas filas tienen columnas corridas; el ETL usa heurísticas y descarta lo no confiable.
- **Comunas duplicadas entre archivos.** La unión de ambos archivos produce 267 comunas; los códigos legacy se conservan.
- **Salas vacías.** De 1.012 filas de salas, 759 están vacías; se importan 253 salas reales.

## Verificación realizada

Con PostGIS 3.4 y Docker se validó:

- carga completa del esquema y seed sin errores;
- conteos: 23 municipios, 83 parroquias, 267 comunas, 2.334 consejos, 253 salas, 2 usuarios;
- login admin y coordinador;
- KPIs, GeoJSON y heatmap;
- alta de proyecto con y sin coordenadas;
- seguimiento con control de versión, auditoría y rechazo `409` con versión obsoleta;
- rechazo `403` fuera del alcance municipal;
- exportación XLSX con y sin filtro de parroquia;
- listados OPP de consejos y salas;
- flujo de interfaz completo en Chrome headless: login, dashboard con 2.587 puntos en el mapa, heatmap de inversión, alta de proyecto y seguimiento, sin errores de JavaScript;
- proxy Nginx `/api`, favicon y carga del bundle del frontend.

## Estructura

```text
.
├── db/
│   ├── etl/importar_variables.py
│   └── init/
│       ├── 001_esquema.sql
│       ├── 002_datos_reales.sql
│       └── 003_usuarios.sql
├── backend/
│   ├── src/
│   │   ├── auth/            # JWT, guards, roles
│   │   ├── common/          # alcance, cifrado
│   │   ├── entities/        # Usuario, Proyecto
│   │   └── modules/         # dashboard, geo, proyectos, opp, reportes, territorio, salud
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── auth/
│   │   ├── components/
│   │   ├── lib/
│   │   ├── pages/
│   │   └── types/
│   ├── Dockerfile
│   └── nginx.conf
├── variables/               # XLSX fuente (no modificar)
├── docker-compose.yml
└── .env.example
```

## Operación

```powershell
docker compose ps
docker compose logs -f api
docker compose logs -f db
docker compose restart api
```

Respaldo de la base:

```powershell
docker exec sigmpp-db pg_dump -U sigmpp -d sigmpp -Fc -f /tmp/sigmpp.dump
docker cp sigmpp-db:/tmp/sigmpp.dump .\sigmpp.dump
```

## Próximos pasos recomendados

1. Captura de coordenadas reales de consejos y salas (módulo de campo o carga masiva).
2. Completar RIF y validar estatus con cada coordinación municipal.
3. Añadir refresh token y bloqueo por intentos fallidos.
4. Incorporar pruebas automatizadas (Jest/e2e) y pipeline CI.
5. Definir política de retención de auditoría y respaldo programado.
