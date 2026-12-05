import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  ChartNoAxesCombined,
  CheckCircle2,
  Database,
  FileSearch,
  FileSpreadsheet,
  FolderKanban,
  Info,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Modal } from './Modal';
import { ROL_LABEL } from '../lib/format';
import type { Rol } from '../types';

type TipoGuia = 'consultor' | 'admin' | 'super';

type PaginaGuia = {
  href: string;
  nombre: string;
  icono: LucideIcon;
  proposito: string;
  pasos: string[];
  limite: string;
  compartida?: boolean;
};

type Props = {
  open: boolean;
  onClose: () => void;
  rol?: Rol;
};

const ACCESO: PaginaGuia = {
  href: '/login',
  nombre: 'Acceso al sistema',
  icono: ShieldCheck,
  proposito: 'Pantalla de ingreso. Valida su identidad y aplica el rol y el alcance asignados.',
  pasos: [
    'Abra la URL institucional de SIGMPP.',
    'Escriba su usuario y clave institucionales.',
    'Pulse “Ingresar” y confirme que el encabezado muestra su rol.',
  ],
  limite: 'No comparta sus credenciales. Si olvidó su clave, solicite el restablecimiento al administrador CFG.',
  compartida: true,
};

const DASHBOARD: PaginaGuia = {
  href: '/',
  nombre: 'Dashboard territorial',
  icono: ChartNoAxesCombined,
  proposito: 'Portada con indicadores, mapa de los 23 municipios y resumen de variables del baremo.',
  pasos: [
    'Lea los KPI superiores y ubique su municipio en el mapa.',
    'Revise el panel “Variables valoradas del baremo” y su color de clasificación.',
    'Use los filtros antes de descargar el XLSX o abrir el reporte gráfico.',
  ],
  limite: 'El usuario de consulta solo ve su alcance municipal y no puede editar ni ver alertas administrativas.',
  compartida: true,
};

const CONSULTA: PaginaGuia = {
  href: '/consulta',
  nombre: 'Consulta de estatus de proyectos',
  icono: FileSearch,
  proposito: 'Búsqueda de proyectos y expedientes con porcentaje del baremo y generación de soportes.',
  pasos: [
    'Escriba código, nombre del proyecto, municipio o comuna y pulse “Buscar”.',
    'Lea la columna “Baremo”: muestra porcentaje y etiqueta de clasificación.',
    'Abra un expediente, descargue el estatus en CSV o imprima el reporte oficial.',
  ],
  limite: 'La consulta respeta el municipio asignado. El usuario de consulta no puede modificar expedientes.',
  compartida: true,
};

const MANUAL: PaginaGuia = {
  href: '/manual',
  nombre: 'Manual de usuario',
  icono: BookOpen,
  proposito: 'Guía extendida con pasos, imágenes y preguntas frecuentes para los perfiles disponibles.',
  pasos: [
    'Elija la pestaña correspondiente a Consultor, Administrador o Super Usuario.',
    'Recorra los pasos numerados y observe las imágenes de cada pantalla.',
    'Abra las preguntas frecuentes o pulse “Imprimir guía” si desea archivarla.',
  ],
  limite: 'Es documentación de apoyo: no cambia datos ni sustituye la verificación documental.',
  compartida: true,
};

const CARGA_SINCRONIZACION: PaginaGuia = {
  href: '/carga-sincronizacion',
  nombre: 'Carga y sincronización',
  icono: FileSpreadsheet,
  proposito:
    'Analiza el XLS local, omite los códigos ya presentes en el Google Sheet y deja constancia de cada carga.',
  pasos: [
    'Seleccione el archivo .xls, .xlsx o .csv y pulse “Analizar y cargar”.',
    'Revise los duplicados y los conteos por municipio y consulta.',
    'Descargue el XLSX depurado y verifique el historial de sincronización.',
  ],
  limite:
    'Solo SUPER USUARIO. Los códigos repetidos no se insertan; el archivo original del usuario nunca se modifica.',
};

const PAGINA_USUARIOS: PaginaGuia = {
  href: '/usuarios',
  nombre: 'Usuarios y accesos',
  icono: Users,
  proposito: 'Gestión global de cuentas, solicitudes de acceso y bitácora por usuario y sesión.',
  pasos: [
    'Cree o edite la cuenta y asigne el rol y alcance correspondientes.',
    'Revise solicitudes pendientes y apruebe o rechace desde la sesión SUPER USUARIO.',
    'Filtre la bitácora por usuario, sesión, módulo o periodo.',
  ],
  limite: 'Solo SUPER USUARIO. La bitácora registra operaciones relevantes, no cada clic ni el contenido de formularios.',
};

const PAGINAS: Record<TipoGuia, PaginaGuia[]> = {
  consultor: [ACCESO, DASHBOARD, CONSULTA, MANUAL],
  admin: [
    ACCESO,
    DASHBOARD,
    CONSULTA,
    CARGA_SINCRONIZACION,
    {
      href: '/proyectos',
      nombre: 'Proyectos',
      icono: FolderKanban,
      proposito: 'Consulta, edición individual e impresión de expedientes y etiquetas de baremo.',
      pasos: [
        'Filtre por municipio o estatus y abra el proyecto que desea revisar.',
        'Consulte o edite las variables y el baremo del proyecto individual.',
        'Imprima el reporte, la etiqueta del expediente o la etiqueta del Nuevo Baremo 2026.',
        'SUPER USUARIO puede usar “Sincronización Google Sheet” para actualizar la fuente completa.',
      ],
      limite: 'ADMIN_CFG puede editar proyectos existentes y sus baremos. El registro/eliminación, seguimiento, georreferenciación y sincronización masiva son exclusivos de SUPER USUARIO.',
    },
    {
      href: '/salas-gobierno',
      nombre: 'Salas de Gobierno Popular',
      icono: Building2,
      proposito: 'Consulta y mantenimiento de las salas y su relación con el territorio.',
      pasos: [
        'Filtre por municipio o parroquia para acotar el listado.',
        'Revise el detalle de cada sala y su estatus.',
        'Actualice únicamente la información autorizada cuando corresponda.',
      ],
      limite: 'Desde aquí no se modifica el catálogo global de consejos comunales; use “Datos territoriales” para las fuentes.',
    },
    {
      href: '/datos-territoriales',
      nombre: 'Datos territoriales',
      icono: Database,
      proposito: 'Consulta y edición de DATA COMUNAS y COMUNAS CON CONSEJOS COMUNALES desde Google Sheets, con mapas por municipio.',
      pasos: [
        'Pulse “Sincronizar ahora” para tomar la versión más reciente de las dos hojas públicas.',
        'Haga clic en un municipio de cualquiera de los dos mapas para filtrar la tabla.',
        'Pulse “Editar” en una fila; el cambio se envía firmado al Apps Script y luego se guarda en la base.',
        'En “Configurar webhooks” pegue la URL de cada Web app y copie el snippet de Apps Script.',
      ],
      limite: 'Solo SUPER USUARIO. La hoja pública manda; sin webhook configurado la edición se bloquea.',
    },
    {
      href: '/gestion',
      nombre: 'Gestión y alertas',
      icono: Settings2,
      proposito: 'Configuración de plazos, alertas de incidencias y actualización de estatus.',
      pasos: [
        'Ajuste los parámetros de entregas, documentos y firmas; pulse “Actualizar”.',
        'Revise las incidencias críticas y las que están por vencer.',
        'Reporte una incidencia y cambie su estatus solo después de verificar el soporte.',
      ],
      limite: 'No desactive una alerta para ocultar un incumplimiento real del expediente.',
    },
    MANUAL,
  ],
  super: [],
};

export function GuiaPaginasModal({ open, onClose, rol }: Props) {
  const { user } = useAuth();
  const rolEfectivo = rol ?? user?.rol;
  const puedeVerAdmin = rolEfectivo === 'ADMIN_CFG' || rolEfectivo === 'SUPER_ADMIN';
  const esSuperUsuario = rolEfectivo === 'SUPER_ADMIN';
  const [tipo, setTipo] = useState<TipoGuia>(
    esSuperUsuario ? 'super' : puedeVerAdmin ? 'admin' : 'consultor',
  );
  const tipoVisible = puedeVerAdmin
    ? esSuperUsuario
      ? tipo
      : 'admin'
    : 'consultor';
  const paginasBase =
    tipoVisible === 'admin' && !esSuperUsuario
      ? PAGINAS.admin.filter(
          (pagina) => pagina.href !== '/carga-sincronizacion' && pagina.href !== '/datos-territoriales',
        )
      : tipoVisible === 'super'
        ? [...PAGINAS.admin, PAGINA_USUARIOS]
        : PAGINAS[tipoVisible];
  const paginas = paginasBase.map((pagina) => {
    if (tipoVisible === 'admin' && pagina.href === '/proyectos') {
      return {
        ...pagina,
        proposito: 'Consulta, edición individual e impresión de expedientes y etiquetas de baremo.',
        pasos: [
          'Filtre por municipio o estatus y abra el expediente que desea revisar.',
          'Consulte o edite las variables y el baremo del proyecto.',
          'Imprima el reporte, la etiqueta del expediente o la etiqueta del Nuevo Baremo 2026.',
        ],
      };
    }
    if (esSuperUsuario && tipoVisible === 'super' && pagina.href === '/usuarios') {
      return {
        ...pagina,
        proposito: 'Solicitudes de acceso, gestión global de cuentas y bitácora por usuario y sesión.',
        pasos: [
          'Al crear una cuenta complete nombres, apellidos, cédula, teléfono, correo, contraseña y confirmación; conserve “Nivel de acceso”.',
          'Asigne municipio, comuna o salas según el rol seleccionado.',
          'Revise solicitudes pendientes y apruebe o rechace desde la sesión SUPER USUARIO.',
          'Filtre la bitácora por usuario, sesión, módulo o periodo.',
          'La cédula se cifra y se muestra enmascarada; gestione la cuenta sin suplantar al usuario.',
        ],
        limite:
          'La bitácora registra operaciones relevantes, no cada clic ni el contenido de formularios. La gestión no permite suplantar identidades.',
      };
    }
    return pagina;
  });
  const esAdmin = tipoVisible !== 'consultor';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Guía de uso por página"
      subtitle={
        puedeVerAdmin
          ? esSuperUsuario
            ? 'Revise las funciones de administración y supervisión global.'
            : 'Revise las pantallas disponibles para el perfil Administrador.'
          : 'Pantallas disponibles para su perfil de consultor y los pasos a seguir.'
      }
      width="max-w-5xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTipo('consultor')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition ${
              !esAdmin ? 'bg-white text-cfg-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <FileSearch size={13} /> Consultor
          </button>
          {puedeVerAdmin && (
            <button
              type="button"
              onClick={() => setTipo('admin')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition ${
                esAdmin ? 'bg-white text-cfg-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <ShieldCheck size={13} /> Administrador
            </button>
          )}
          {esSuperUsuario && (
            <button
              type="button"
              onClick={() => setTipo('super')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] font-bold transition ${
                esSuperUsuario && tipoVisible === 'super'
                  ? 'bg-white text-cfg-800 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <ShieldCheck size={13} /> Super Usuario
            </button>
          )}
        </div>
        <p className="text-[10px] text-slate-500">
          Rol activo: <strong className="text-cfg-800">{rolEfectivo ? ROL_LABEL[rolEfectivo] : 'Sesión protegida'}</strong>
        </p>
      </div>

      <div className="mt-4 flex gap-2 rounded-xl border border-cfg-100 bg-cfg-50 p-3">
        <Info size={14} className="mt-0.5 shrink-0 text-cfg-700" />
        <p className="text-[11px] leading-relaxed text-cfg-900">
          {tipoVisible === 'super'
            ? 'SUPER USUARIO controla las solicitudes de acceso, la gestión global de cuentas, la carga/actualización de datos y la bitácora; no suplanta identidades.'
            : esAdmin
            ? 'ADMIN_CFG consulta y edita proyectos individuales e imprime sus etiquetas. La carga/sincronización masiva, la gestión de cuentas y las decisiones de acceso están reservadas a SUPER USUARIO.'
            : 'Su menú incluye las páginas compartidas. Las páginas de administración (Proyectos, Salas, Datos, Gestión y Usuarios) no aparecen en su menú y están fuera de su alcance.'}
        </p>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {paginas.map((pagina) => {
          const Icono = pagina.icono;
          return (
            <article key={pagina.href + pagina.nombre} className="flex flex-col rounded-xl border border-slate-200 p-4">
              <div className="flex items-start gap-3">
                <span className="rounded-lg bg-cfg-100 p-2 text-cfg-800">
                  <Icono size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-black text-cfg-900">{pagina.nombre}</h3>
                    {pagina.compartida && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold text-slate-500">
                        Compartida
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{pagina.proposito}</p>
                </div>
              </div>

              <ol className="mt-3 space-y-1.5">
                {pagina.pasos.map((paso, indice) => (
                  <li key={paso} className="flex gap-2 text-[11px] leading-relaxed text-slate-700">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cfg-800 text-[9px] font-bold text-white">
                      {indice + 1}
                    </span>
                    <span>{paso}</span>
                  </li>
                ))}
              </ol>

              <p className="mt-3 rounded-lg bg-amber-50 p-2 text-[10px] leading-relaxed text-amber-900">
                <strong>Límite:</strong> {pagina.limite}
              </p>

              {pagina.href !== '/login' && (
                <Link
                  to={pagina.href}
                  onClick={onClose}
                  className="mt-3 inline-flex items-center gap-1 self-start text-[10px] font-bold text-cfg-700 transition hover:text-cfg-900"
                >
                  Ir a esta página <ArrowRight size={11} />
                </Link>
              )}
            </article>
          );
        })}
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-[10px] text-slate-500">
        <CheckCircle2 size={12} className="text-emerald-600" />
        Para el paso a paso con imágenes, abra el “Manual de usuario” desde el menú o el enlace de esta guía.
      </p>
    </Modal>
  );
}
