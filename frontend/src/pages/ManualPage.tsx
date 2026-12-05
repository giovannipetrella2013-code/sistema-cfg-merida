import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileSearch,
  Printer,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ROL_LABEL } from '../lib/format';

type RolManual = 'consultor' | 'admin' | 'super';

type Paso = {
  titulo: string;
  duracion: string;
  descripcion: string;
  acciones: string[];
  consejo: string;
  imagen: string;
  alt: string;
  pie: string;
};

type Faq = { pregunta: string; respuesta: string };

const PASOS_BASE: Record<'consultor' | 'admin', Paso[]> = {
  consultor: [
    {
      titulo: 'Ingrese al sistema',
      duracion: '1 min',
      descripcion:
        'Abra SIGMPP con el usuario de consulta que le asignó el administrador. Después de autenticarse verá el menú “Dashboard territorial” y “Consulta de estatus de proyectos”.',
      acciones: [
        'Use únicamente sus credenciales institucionales; no las comparta.',
        'Confirme que el encabezado muestra el Estado Bolivariano de Mérida y su rol.',
        'Si no puede ingresar, solicite el restablecimiento al administrador CFG.',
      ],
      consejo:
        'Su alcance es de solo lectura sobre el municipio asignado: puede consultar, imprimir y descargar, pero no editar expedientes ni ver alertas administrativas.',
      imagen: 'flujo-consultor.svg',
      alt: 'Flujo de cinco pasos para el usuario de consulta: acceso, dashboard, consulta, expediente y reporte',
      pie: 'Ruta completa del usuario de consulta, desde el acceso hasta el reporte.',
    },
    {
      titulo: 'Lea el Dashboard territorial',
      duracion: '3 min',
      descripcion:
        'En la portada revise los indicadores generales, el mapa y el panel “Variables valoradas del baremo”. Ese panel resume el puntaje promedio y cuántas variables del rango están consignadas.',
      acciones: [
        'Identifique el color del porcentaje: verde desde 80 %, ámbar entre 50 % y 75 %, rojo por debajo de 50 %.',
        'Un 48 % se muestra como ALERTA: el PDF no define ese tramo y el sistema no lo aprueba.',
        'Use los filtros de municipio y parroquia para acotar su zona antes de exportar.',
      ],
      consejo:
        'El panel “Variables valoradas del baremo” se calcula leyendo el Google Sheet oficial; no guarda copias ni modifica la fuente.',
      imagen: 'baremo-variables.svg',
      alt: 'Columnas del rango CONVENIO a DOCUMENTO REGISTRADO y escala de clasificación del baremo',
      pie: 'Cómo distinguir columnas con puntaje de columnas de control y cómo interpretar la escala.',
    },
    {
      titulo: 'Busque un proyecto o expediente',
      duracion: '2 min',
      descripcion:
        'Vaya a “Consulta de estatus de proyectos”. Escriba el código o nombre y pulse “Buscar” para ver proyectos registrados en SIGMPP, territorios encontrados y expedientes del Sheet. La tabla incorpora la columna “Baremo”.',
      acciones: [
        'Deje el campo vacío y pulse “Buscar” si desea listar todo su alcance.',
        'Lea la columna “Baremo”: muestra el porcentaje y la etiqueta de clasificación.',
        'Para una revisión individual, pulse sobre el código o el botón “Ver expediente”.',
      ],
      consejo: 'La búsqueda respeta su municipio asignado: no puede consultar registros fuera de su alcance.',
      imagen: 'consulta-resultados.svg',
      alt: 'Ejemplo de búsqueda en Consulta de estatus con resultados y columna Baremo resaltada',
      pie: 'Resultado de una búsqueda y lectura de la columna Baremo.',
    },
    {
      titulo: 'Revise la ficha del expediente',
      duracion: '4 min',
      descripcion:
        'La ficha muestra el resumen del baremo y la sección “Variables valoradas del baremo · CONVENIO → DOCUMENTO REGISTRADO DE COMPRA DE INMUEBLE”. Allí se enumeran las 36 columnas del rango.',
      acciones: [
        'Las filas PONDERADO son requisitos del PDF y suman hasta 100 puntos.',
        'Las filas CONTROL y OPCIONAL se verifican documentalmente, pero no suman puntos.',
        'Compare el porcentaje obtenido con la escala impresa en la sección del baremo.',
      ],
      consejo:
        'Si una variable aparece sin marcar, confirme el soporte en el Google Sheet antes de solicitar una corrección al administrador.',
      imagen: 'expediente-detalle.svg',
      alt: 'Ficha de expediente con resumen del baremo, tabla de variables y botón de impresión',
      pie: 'Ficha individual: resumen, variables y acceso al reporte imprimible.',
    },
    {
      titulo: 'Genere el soporte',
      duracion: '2 min',
      descripcion:
        'Desde la consulta puede “Descargar estatus” en CSV o “Imprimir reporte de estatus”. Desde la ficha, use “Imprimir reporte” para obtener el expediente completo con las variables resaltadas.',
      acciones: [
        'En el diálogo del navegador elija “Guardar como PDF” para archivar el soporte.',
        'Verifique que el PDF incluya la sección “Variables valoradas del baremo”.',
        'Adjunte el PDF al expediente físico o digital que corresponda.',
      ],
      consejo: 'El PDF es generado por el sistema: no lo edite manualmente. Si detecta un dato incorrecto, avise al administrador para que corrija la fuente.',
      imagen: 'expediente-detalle.svg',
      alt: 'Pasos para imprimir el reporte del expediente y guardarlo como PDF',
      pie: 'Del botón “Imprimir reporte” al PDF archivado.',
    },
  ],
  admin: [
    {
      titulo: 'Prepare los accesos',
      duracion: '5 min',
      descripcion:
        'En “Usuarios y accesos” cree o actualice las cuentas. Elija entre Consultor Estadal, Municipal o Comunal y asigne el municipio y la comuna según corresponda.',
      acciones: [
        'Verifique que el rol mostrado sea “Admin CFG (Estadal)” en su propia sesión.',
        'Asigne un municipio a los consultores municipales y municipio más comuna a los comunales.',
        'No comparta credenciales: cada usuario debe tener su propia cuenta.',
      ],
      consejo:
        'La autorización se aplica en la capa de datos: el menú oculta opciones, pero el alcance real se valida en cada consulta.',
      imagen: 'flujo-admin.svg',
      alt: 'Ruta operativa de SUPER USUARIO para accesos, fuentes, carga, sincronización, alertas y verificación',
      pie: 'Supervisión global de accesos y datos.',
    },
    {
      titulo: 'Actualice las fuentes territoriales',
      duracion: '6 min',
      descripcion:
        'En “Datos territoriales” consulte DATA COMUNAS y COMUNAS CON CONSEJOS COMUNALES desde sus hojas públicas de Google Sheets.',
      acciones: [
        'Pulse “Sincronizar ahora” para refrescar ambas fuentes y sus conteos por municipio.',
        'Haga clic en un municipio de los mapas para filtrar la tabla de filas.',
        'Edite una fila y guarde: el cambio se escribe en la hoja con firma HMAC y después se refleja en la base.',
        'Configure el Web app de Apps Script de cada hoja en “Configurar webhooks”.',
      ],
      consejo:
        'La hoja pública es la fuente de verdad; si el webhook no está configurado, la edición se bloquea y no se escribe en la base.',
      imagen: 'admin-sincronizacion.svg',
      alt: 'Panel de Proyectos con sincronización Google Sheet y panel de alertas administrativas',
      pie: 'Fuentes, sincronización y alertas en un solo flujo de verificación.',
    },
    {
      titulo: 'Cargue el archivo local',
      duracion: '5 min',
      descripcion:
        'En “Carga y sincronización” analice el XLS local. El sistema compara el CODIGO con el Google Sheet, omite los repetidos y genera una copia depurada.',
      acciones: [
        'Seleccione un archivo .xls, .xlsx o .csv de hasta 5 MB y pulse “Analizar y cargar”.',
        'Revise cuántas filas son nuevas, cuántas son duplicadas y los conteos por municipio y consulta.',
        'Descargue el XLSX depurado y confirme que el historial quedó registrado con fecha y hora.',
      ],
      consejo:
        'El CODIGO es único por consulta popular: MUNICIPIO y COMUNA solo clasifican, por eso un código repetido se omite aunque cambie de comuna.',
      imagen: 'admin-sincronizacion.svg',
      alt: 'Panel de Carga y sincronización con duplicados, conteos e historial',
      pie: 'Carga controlada del archivo local sin modificar el original.',
    },
    {
      titulo: 'Sincronice el Google Sheet',
      duracion: '4 min',
      descripcion:
        'En “Proyectos” use “Sincronizar y actualizar datos” para refrescar la lectura del CSV publicado. Use “Sincronización Google Sheet” para revisar el proceso y los overrides pendientes.',
      acciones: [
        'La actualización del CSV solo refresca la caché; no escribe en la base de datos ni envía cambios al webhook.',
        'Abra el cuadro de sincronización y compruebe la fecha y hora de la última carga correcta.',
        'Si hay columnas nuevas, verifique que el catálogo derivado del PDF siga reconociendo el rango de 36 variables.',
        'No modifique el CSV publicado; corrija la hoja original y vuelva a sincronizar.',
      ],
      consejo:
        'El sistema calcula los 100 puntos ponderados con 15 requisitos del PDF; las dos columnas de compraventa se tratan como opcionales.',
      imagen: 'admin-sincronizacion.svg',
      alt: 'Botón Sincronización Google Sheet y estado de la última sincronización correcta',
      pie: 'Estado de sincronización y acceso a incidencias del Sheet.',
    },
    {
      titulo: 'Configure y cierre alertas',
      duracion: '5 min',
      descripcion:
        'En “Gestión y alertas” ajuste los parámetros de fechas de entrega, documentos y firmas. Revise las incidencias críticas y las que están por vencer.',
      acciones: [
        'Pulse “Actualizar” para guardar los cambios de configuración.',
        'Use “Reportar incidencia” para dejar constancia de una novedad.',
        'Cambie el estatus de una incidencia solo después de verificar el soporte documental.',
      ],
      consejo:
        'Nunca desactive una alerta para “limpiar” el panel: eso ocultaría un incumplimiento real del expediente.',
      imagen: 'admin-sincronizacion.svg',
      alt: 'Panel de Gestión y alertas con incidencias críticas, por vencer y configuración',
      pie: 'Panel administrativo de alertas y estatus de incidencias.',
    },
    {
      titulo: 'Verifique y distribuya el reporte',
      duracion: '4 min',
      descripcion:
        'Vuelva al Dashboard, abra “Reporte gráfico” o “Descargar XLSX” y confirme que el resumen incluye el baremo y cada variable ponderada.',
      acciones: [
        'Revise que la etiqueta de clasificación coincida con el porcentaje mostrado.',
        'Confirme que el rango CONVENIO → DOCUMENTO REGISTRADO aparece en el resumen del reporte.',
        'Comunique a los consultores qué expedientes requieren subsanación antes de su revisión.',
      ],
      consejo:
        'El reporte XLSX y el PDF de consulta usan la misma fuente: si discrepan, sincronice de nuevo antes de distribuir.',
      imagen: 'flujo-admin.svg',
      alt: 'Verificación final del reporte y distribución a los usuarios de consulta',
      pie: 'Cierre del ciclo: verificar el reporte y avisar a los consultores.',
    },
  ],
};

const PASOS: Record<RolManual, Paso[]> = {
  consultor: PASOS_BASE.consultor,
  admin: PASOS_BASE.admin.filter(
    (paso) =>
      ![
        'Prepare los accesos',
        'Actualice las fuentes territoriales',
        'Cargue el archivo local',
        'Sincronice el Google Sheet',
      ].includes(paso.titulo),
  ),
  super: [
    {
      ...PASOS_BASE.admin[0],
      descripcion:
        'En “Usuarios y accesos” cree o actualice cuentas. Para crear una cuenta complete sus datos personales, sus credenciales y el nivel de acceso.',
      acciones: [
        'Complete nombres, apellidos, cédula, teléfono, correo y contraseña temporal con su confirmación.',
        'Conserve “Nivel de acceso” y asigne el municipio, comuna o salas según el rol.',
        'Confirme que el rol y el alcance correspondan a la función autorizada.',
      ],
      consejo:
        'La cédula se cifra y se muestra enmascarada en el listado; no la incluya en observaciones ni en otros campos.',
    },
    ...PASOS_BASE.admin.slice(1),
    {
      titulo: 'Resuelva solicitudes de acceso',
      duracion: '3 min',
      descripcion:
        'En “Usuarios y accesos” revise las solicitudes pendientes y decida si aprobarlas o rechazarlas. El correo recibido solo notifica; la decisión se toma dentro de la sesión SUPER USUARIO.',
      acciones: [
        'Verifique la condición y el alcance solicitados antes de decidir.',
        'Apruebe o rechace desde la lista; indique un motivo cuando corresponda.',
        'Confirme que la solicitud desapareció de pendientes y quedó registrada en la bitácora.',
      ],
      consejo:
        'La aprobación no concede más alcance del solicitado. No use enlaces antiguos de aprobación ni comparta credenciales.',
      imagen: 'flujo-admin.svg',
      alt: 'Revisión de una solicitud de acceso desde la sesión SUPER USUARIO',
      pie: 'Las solicitudes se resuelven desde Usuarios y accesos.',
    },
    {
      titulo: 'Consulte la bitácora por usuario y sesión',
      duracion: '4 min',
      descripcion:
        'En “Usuarios y accesos” filtre la bitácora por usuario, sesión, módulo o periodo para revisar aperturas, cierres y operaciones relevantes.',
      acciones: [
        'Seleccione una cuenta o una sesión para acotar los eventos.',
        'Revise acción, resultado, fecha, módulo, recurso y request ID.',
        'Use el registro para diagnosticar fallos; gestione la cuenta sin suplantar al usuario.',
      ],
      consejo:
        'La bitácora no almacena contraseñas ni el contenido de formularios. No registra cada clic ni sustituye los soportes del sistema.',
      imagen: 'flujo-admin.svg',
      alt: 'Consulta de la bitácora de actividad de usuarios y sesiones',
      pie: 'Trazabilidad operativa con filtros por cuenta y sesión.',
    },
  ],
};

const FAQ_BASE: Record<'consultor' | 'admin', Faq[]> = {
  consultor: [
    {
      pregunta: '¿Puedo editar un expediente?',
      respuesta:
        'No. El rol de consulta es de solo lectura. Si encuentra un dato incorrecto, informe al administrador CFG para que lo corrija en la fuente.',
    },
    {
      pregunta: '¿Qué significa un 48 % en el baremo?',
      respuesta:
        'El PDF define 50 % como mínimo de “En proceso”. Como 48 % queda en el hueco no definido, el sistema lo clasifica como ALERTA para no aprobar documentación incompleta.',
    },
    {
      pregunta: '¿Por qué una columna no suma puntos?',
      respuesta:
        'Algunas columnas del rango son de control (por ejemplo, informe de finiquito o ADEMDUN) y no aparecen en el baremo del PDF. Se muestran como CONTROL y no incrementan el puntaje.',
    },
    {
      pregunta: '¿Cómo obtengo el PDF del expediente?',
      respuesta:
        'Abra el expediente y pulse “Imprimir reporte”. En el diálogo del navegador elija “Guardar como PDF”.',
    },
  ],
  admin: [
    {
      pregunta: '¿Dónde puedo gestionar cuentas de usuario?',
      respuesta:
        'La consulta de cuentas, su gestión y la bitácora están reservadas a SUPER USUARIO. Solicite a SUPER USUARIO cualquier alta o cambio de acceso.',
    },
    {
      pregunta: '¿Qué puede editar ADMIN_CFG en Proyectos?',
      respuesta:
        'Puede consultar y editar proyectos existentes, incluido su baremo, e imprimir la etiqueta del expediente y la del Nuevo Baremo 2026. El registro o eliminación de proyectos, seguimiento, georreferenciación y sincronización masiva siguen reservados a SUPER USUARIO.',
    },
    {
      pregunta: '¿Qué hago si el Google Sheet cambió?',
      respuesta:
        'Informe a SUPER USUARIO para que sincronice la fuente completa. ADMIN_CFG puede editar expedientes individuales, pero no ejecutar sincronizaciones masivas.',
    },
    {
      pregunta: '¿Qué hago si un código del XLS ya está en el Google Sheet?',
      respuesta:
        'Cárguelo normalmente desde “Carga y sincronización”. El sistema lo omite, lo cuenta como duplicado y lo lista para su revisión; el archivo original no se modifica.',
    },
    {
      pregunta: '¿Puedo aprobar un expediente con 46–49 %?',
      respuesta:
        'No. Esa franja se clasifica como ALERTA por fail-closed. Para aprobar debe alcanzar al menos 50 % y subsanar la documentación pendiente.',
    },
    {
      pregunta: '¿Dónde se configuran las alertas?',
      respuesta:
        'En “Gestión y alertas”. Allí se ajustan plazos y se actualiza el estatus de las incidencias reportadas.',
    },
    {
      pregunta: '¿Los consultores ven las alertas?',
      respuesta:
        'No. Los consultores solo consultan e imprimen reportes dentro de su alcance. ADMIN_CFG puede editar proyectos y baremos individuales; la actualización masiva de fuentes corresponde a SUPER USUARIO.',
    },
  ],
};

const FAQ: Record<RolManual, Faq[]> = {
  consultor: FAQ_BASE.consultor,
  admin: FAQ_BASE.admin.filter(
    (item) =>
      item.pregunta !== '¿Qué hago si el Google Sheet cambió?' &&
      item.pregunta !== '¿Qué hago si un código del XLS ya está en el Google Sheet?',
  ),
  super: [
    ...FAQ_BASE.admin,
    {
      pregunta: '¿Cómo se habilita el primer SUPER USUARIO?',
      respuesta:
        'Se promueve manualmente una cuenta ADMIN_CFG existente y autorizada, después de aplicar la migración correspondiente. No se asigna automáticamente a ninguna cuenta.',
    },
    {
      pregunta: '¿Puedo entrar como otro usuario para resolver un fallo?',
      respuesta:
        'No. Puede revisar la cuenta y su bitácora, y administrarla desde Usuarios y accesos, pero no suplantar su identidad ni reutilizar sus credenciales.',
    },
  ],
};

const TAMANO = {
  etiqueta: 'text-[clamp(0.625rem,0.58rem+0.25vw,0.75rem)]',
  auxiliar: 'text-[clamp(0.6875rem,0.64rem+0.3vw,0.8125rem)]',
  cuerpo: 'text-[clamp(0.75rem,0.7rem+0.35vw,0.875rem)]',
  titulo: 'text-[clamp(0.8125rem,0.76rem+0.4vw,1rem)]',
  destacado: 'text-[clamp(0.875rem,0.8rem+0.5vw,1.125rem)]',
  principal: 'text-[clamp(1.125rem,1rem+0.7vw,1.5rem)]',
};

const MARGEN = {
  seccion: 'p-[clamp(0.875rem,0.7rem+0.9vw,1.5rem)]',
  tarjeta: 'p-[clamp(0.75rem,0.6rem+0.7vw,1.25rem)]',
  encabezado: 'px-[clamp(1rem,0.8rem+1vw,1.75rem)] py-[clamp(1rem,0.8rem+1vw,1.75rem)]',
};

export function ManualPage() {
  const { user } = useAuth();
  const puedeVerAdmin = user?.rol === 'ADMIN_CFG' || user?.rol === 'SUPER_ADMIN';
  const esSuperUsuario = user?.rol === 'SUPER_ADMIN';
  const [rol, setRol] = useState<RolManual>(
    esSuperUsuario ? 'super' : puedeVerAdmin ? 'admin' : 'consultor',
  );
  const [faqAbierta, setFaqAbierta] = useState<number | null>(0);
  const rolVisible = esSuperUsuario ? rol : user?.rol === 'ADMIN_CFG' ? 'admin' : 'consultor';
  const pasos = PASOS[rolVisible];
  const esAdmin = rolVisible !== 'consultor';
  const esSuper = rolVisible === 'super';
  const minutosEstimados = pasos.reduce(
    (total, paso) => total + (Number.parseInt(paso.duracion, 10) || 0),
    0,
  );

  return (
    <div className="mx-auto w-full min-w-0 max-w-[100rem] space-y-[clamp(0.75rem,0.6rem+0.7vw,1.25rem)] overflow-x-clip">
      <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-cfg-950 via-cfg-800 to-cfg-700 text-white shadow-card">
        <div
          className={`flex min-w-0 flex-col gap-4 ${MARGEN.encabezado} sm:flex-row sm:items-center sm:justify-between`}
        >
          <div className="flex min-w-0 items-start gap-3 sm:gap-4">
            <span className="shrink-0 rounded-xl bg-white/10 p-[clamp(0.5rem,0.45rem+0.3vw,0.75rem)] ring-1 ring-white/20">
              <BookOpen size={26} className="text-gold" />
            </span>
            <div className="min-w-0">
              <p className={`${TAMANO.etiqueta} font-semibold uppercase tracking-[0.2em] text-gold`}>
                Ayuda rápida
              </p>
              <h1 className={`${TAMANO.principal} font-black leading-tight`}>
                Manual de usuario SIGMPP
              </h1>
              <p className={`mt-1 max-w-2xl ${TAMANO.cuerpo} leading-relaxed text-white/75`}>
                {puedeVerAdmin
                  ? esSuperUsuario
                    ? 'Guía práctica para administración, supervisión de accesos y gestión global de datos.'
                    : 'Guía práctica paso a paso para consultores y administradores CFG.'
                  : 'Guía práctica paso a paso para consultores. Cada paso incluye una imagen que muestra dónde hacer clic y qué revisar.'}
              </p>
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            <span
              className={`rounded-full bg-white/10 px-[clamp(0.625rem,0.55rem+0.35vw,0.875rem)] py-[clamp(0.25rem,0.22rem+0.15vw,0.375rem)] ${TAMANO.etiqueta} font-semibold ring-1 ring-white/20`}
            >
              {user ? ROL_LABEL[user.rol] : 'Sesión activa'}
            </span>
            <button
              type="button"
              onClick={() => window.print()}
              className={`inline-flex items-center gap-1.5 rounded-full bg-white px-[clamp(0.625rem,0.55rem+0.35vw,0.875rem)] py-[clamp(0.25rem,0.22rem+0.15vw,0.375rem)] ${TAMANO.etiqueta} font-bold text-cfg-900 transition hover:bg-gold`}
            >
              <Printer size={12} /> Imprimir guía
            </button>
          </div>
        </div>
      </section>

      <section className={`rounded-2xl border border-slate-200 bg-white ${MARGEN.tarjeta} shadow-card`}>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className={`${TAMANO.titulo} font-bold text-cfg-900`}>¿Qué quiere hacer hoy?</p>
            <p className={`${TAMANO.auxiliar} text-slate-500`}>
              {puedeVerAdmin
                ? esSuperUsuario
                  ? 'Elija una guía para consultar las operaciones correspondientes a cada perfil.'
                  : 'Funciones disponibles para ADMIN_CFG. La supervisión global se encuentra en SUPER USUARIO.'
                : 'Este manual muestra únicamente las funciones disponibles para su perfil de consultor.'}
            </p>
          </div>
          <div className="flex w-full min-w-0 flex-wrap rounded-xl bg-slate-100 p-1 sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setRol('consultor');
                setFaqAbierta(0);
              }}
              className={`inline-flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap rounded-lg px-[clamp(0.5rem,0.45rem+0.3vw,0.875rem)] py-2 ${TAMANO.auxiliar} font-bold transition sm:flex-none ${
                rolVisible === 'consultor' ? 'bg-white text-cfg-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <FileSearch size={13} /> Consultor
            </button>
            {puedeVerAdmin && (
              <button
                type="button"
                onClick={() => {
                  setRol('admin');
                  setFaqAbierta(0);
                }}
                className={`inline-flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap rounded-lg px-[clamp(0.5rem,0.45rem+0.3vw,0.875rem)] py-2 ${TAMANO.auxiliar} font-bold transition sm:flex-none ${
                  rolVisible === 'admin' ? 'bg-white text-cfg-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <ShieldCheck size={13} /> Administrador
              </button>
            )}
            {esSuperUsuario && (
              <button
                type="button"
                onClick={() => {
                  setRol('super');
                  setFaqAbierta(0);
                }}
                className={`inline-flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap rounded-lg px-[clamp(0.5rem,0.45rem+0.3vw,0.875rem)] py-2 ${TAMANO.auxiliar} font-bold transition sm:flex-none ${
                  rolVisible === 'super' ? 'bg-white text-cfg-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <ShieldCheck size={13} /> Super Usuario
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div className={`min-w-0 rounded-xl border border-slate-200 bg-white ${MARGEN.tarjeta} shadow-card`}>
          <p className={`${TAMANO.etiqueta} font-semibold uppercase tracking-wide text-slate-400`}>
            Tiempo estimado
          </p>
          <p className={`mt-1 ${TAMANO.principal} font-black text-cfg-900`}>
            {minutosEstimados} min
          </p>
          <p className={`${TAMANO.auxiliar} text-slate-500`}>
            {esAdmin ? `${pasos.length} pasos operativos` : `${pasos.length} pasos de consulta`}
          </p>
        </div>
        <div className={`min-w-0 rounded-xl border border-slate-200 bg-white ${MARGEN.tarjeta} shadow-card`}>
          <p className={`${TAMANO.etiqueta} font-semibold uppercase tracking-wide text-slate-400`}>
            Permisos
          </p>
          <p className={`mt-1 ${TAMANO.destacado} font-black text-cfg-900`}>
            {esSuper
              ? 'Supervisión global'
              : esAdmin
                ? 'Proyectos y funciones administrativas'
                : 'Solo lectura municipal'}
          </p>
          <p className={`${TAMANO.auxiliar} text-slate-500`}>
            {esSuper
              ? 'Incluye accesos, datos y bitácora'
              : esAdmin
                ? 'Sin gestión de cuentas ni sincronización masiva'
                : 'Sin alertas ni edición'}
          </p>
        </div>
        <div className={`min-w-0 rounded-xl border border-slate-200 bg-white ${MARGEN.tarjeta} shadow-card`}>
          <p className={`${TAMANO.etiqueta} font-semibold uppercase tracking-wide text-slate-400`}>
            Resultado
          </p>
          <p className={`mt-1 ${TAMANO.destacado} font-black text-cfg-900`}>Reporte con baremo</p>
          <p className={`${TAMANO.auxiliar} text-slate-500`}>PDF, CSV o XLSX según el paso</p>
        </div>
      </section>

      <section className="space-y-[clamp(0.75rem,0.6rem+0.7vw,1.25rem)]">
        {pasos.map((paso, indice) => (
          <article
            key={paso.titulo}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card"
          >
            <div
              className={`grid min-w-0 grid-cols-1 gap-4 ${MARGEN.seccion} lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-start`}
            >
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-[clamp(2rem,1.85rem+0.7vw,2.5rem)] w-[clamp(2rem,1.85rem+0.7vw,2.5rem)] shrink-0 items-center justify-center rounded-xl bg-cfg-800 ${TAMANO.cuerpo} font-black text-white`}
                  >
                    {indice + 1}
                  </span>
                  <div className="min-w-0">
                    <h2 className={`${TAMANO.titulo} font-black text-cfg-900`}>{paso.titulo}</h2>
                    <p className={`${TAMANO.etiqueta} text-slate-500`}>
                      Paso {indice + 1} de {pasos.length} · {paso.duracion}
                    </p>
                  </div>
                </div>
                <p className={`mt-3 ${TAMANO.cuerpo} leading-relaxed text-slate-600`}>
                  {paso.descripcion}
                </p>
                <ul className="mt-3 space-y-1.5">
                  {paso.acciones.map((accion) => (
                    <li
                      key={accion}
                      className={`flex min-w-0 gap-2 ${TAMANO.auxiliar} leading-relaxed text-slate-700`}
                    >
                      <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-600" />
                      <span>{accion}</span>
                    </li>
                  ))}
                </ul>
                <div
                  className={`mt-4 flex min-w-0 gap-2 rounded-xl border border-amber-200 bg-amber-50 p-[clamp(0.625rem,0.55rem+0.4vw,0.875rem)]`}
                >
                  <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                  <p className={`${TAMANO.auxiliar} leading-relaxed text-amber-900`}>
                    <strong>Consejo:</strong> {paso.consejo}
                  </p>
                </div>
                {indice < pasos.length - 1 && (
                  <p className={`mt-4 inline-flex items-center gap-1 ${TAMANO.etiqueta} font-bold text-cfg-700`}>
                    Siguiente: {pasos[indice + 1].titulo} <ArrowRight size={12} />
                  </p>
                )}
              </div>
              <figure className="min-w-0">
                <img
                  src={`/manual/${paso.imagen}`}
                  alt={paso.alt}
                  className="h-auto w-full max-w-full rounded-xl border border-slate-200 bg-cfg-50 object-contain"
                  loading="lazy"
                />
                <figcaption className={`mt-2 ${TAMANO.etiqueta} italic text-slate-500`}>
                  {paso.pie}
                </figcaption>
              </figure>
            </div>
          </article>
        ))}
      </section>

      <section className={`rounded-2xl border border-slate-200 bg-white ${MARGEN.seccion} shadow-card`}>
        <div className="flex items-center gap-2">
          <Users size={16} className="shrink-0 text-cfg-700" />
          <h2 className={`${TAMANO.titulo} font-black text-cfg-900`}>Problemas frecuentes</h2>
        </div>
        <div className="mt-3 divide-y divide-slate-100">
          {FAQ[rolVisible].map((item, indice) => (
            <div key={item.pregunta}>
              <button
                type="button"
                onClick={() => setFaqAbierta(faqAbierta === indice ? null : indice)}
                className={`flex w-full min-w-0 items-center justify-between gap-3 py-3 text-left ${TAMANO.cuerpo} font-bold text-slate-700 transition hover:text-cfg-800`}
              >
                {item.pregunta}
                <span className="shrink-0 text-cfg-600">{faqAbierta === indice ? '−' : '+'}</span>
              </button>
              {faqAbierta === indice && (
                <p
                  className={`pb-3 pr-[clamp(1rem,0.8rem+0.8vw,1.75rem)] ${TAMANO.auxiliar} leading-relaxed text-slate-600`}
                >
                  {item.respuesta}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className={`rounded-2xl border border-cfg-100 bg-cfg-50 ${MARGEN.seccion}`}>
        <h2 className={`${TAMANO.titulo} font-black text-cfg-900`}>Atajos del Manual</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Link
            to="/"
            className={`min-w-0 break-words rounded-xl bg-white ${MARGEN.tarjeta} ${TAMANO.auxiliar} font-bold text-cfg-800 ring-1 ring-slate-200 transition hover:ring-cfg-400`}
          >
            Dashboard territorial →
          </Link>
          <Link
            to="/consulta"
            className={`min-w-0 break-words rounded-xl bg-white ${MARGEN.tarjeta} ${TAMANO.auxiliar} font-bold text-cfg-800 ring-1 ring-slate-200 transition hover:ring-cfg-400`}
          >
            Consulta de estatus →
          </Link>
          {esAdmin && (
            <>
              <Link
                to="/proyectos"
                className={`min-w-0 break-words rounded-xl bg-white ${MARGEN.tarjeta} ${TAMANO.auxiliar} font-bold text-cfg-800 ring-1 ring-slate-200 transition hover:ring-cfg-400`}
              >
                Proyectos y Google Sheet →
              </Link>
              {esSuper && (
                <>
                  <Link
                    to="/usuarios"
                    className={`min-w-0 break-words rounded-xl bg-white ${MARGEN.tarjeta} ${TAMANO.auxiliar} font-bold text-cfg-800 ring-1 ring-slate-200 transition hover:ring-cfg-400`}
                  >
                    Usuarios y accesos →
                  </Link>
                  <Link
                    to="/carga-sincronizacion"
                    className={`min-w-0 break-words rounded-xl bg-white ${MARGEN.tarjeta} ${TAMANO.auxiliar} font-bold text-cfg-800 ring-1 ring-slate-200 transition hover:ring-cfg-400`}
                  >
                    Carga y sincronización →
                  </Link>
                  <Link
                    to="/datos-territoriales"
                    className={`min-w-0 break-words rounded-xl bg-white ${MARGEN.tarjeta} ${TAMANO.auxiliar} font-bold text-cfg-800 ring-1 ring-slate-200 transition hover:ring-cfg-400`}
                  >
                    Datos territoriales →
                  </Link>
                </>
              )}
              <Link
                to="/gestion"
                className={`min-w-0 break-words rounded-xl bg-white ${MARGEN.tarjeta} ${TAMANO.auxiliar} font-bold text-cfg-800 ring-1 ring-slate-200 transition hover:ring-cfg-400`}
              >
                Gestión y alertas →
              </Link>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
