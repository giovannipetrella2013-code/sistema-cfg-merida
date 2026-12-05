import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  FileCheck,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Landmark,
  Loader2,
  MapPin,
  Pencil,
  Printer,
  Save,
  X,
} from 'lucide-react';
import { api, apiError } from '../lib/api';
import { CAMPOS_BAREMO, valoresBaremoVisibles, type BaremoValores } from '../lib/baremo';
import {
  VARIABLES_SINCRONIZADAS,
  indiceVariableSincronizada,
  valorVariableSincronizada,
} from '../lib/variablesSincronizadas';
import type {
  BaremoItem,
  BaremoProyecto,
  CatalogoVariables,
  ExpedienteGoogleSheet,
  Municipio,
  Proyecto,
} from '../types';
import logoEtiquetaUrl from '../assets/logo-etiqueta-cfg.png';
import { SelectorBaremo } from './SelectorBaremo';

interface Props {
  open: boolean;
  expediente: ExpedienteGoogleSheet | null;
  proyecto?: Proyecto | null;
  consejo?: any | null;
  comuna?: any | null;
  municipios?: Municipio[];
  puedeEditarExpediente: boolean;
  autoImprimir?: boolean;
  ventanaImpresion?: Window | null;
  onClose: () => void;
  onSaved?: (actualizado: ExpedienteGoogleSheet) => void;
  onSeguimiento?: (proyecto: Proyecto) => void;
}

const INCIDENCIAS_COMUNES = [
  'DOCUMENTACION COMPLETA',
  'FALTA RENDICION',
  'FALTA CONVENIO',
  'SELLO EN CONVENIO',
  'SELLO EN INFORMES',
  'SELLO EN INFORME DE CONTRALORIA',
  'CARECE DEL EXPEDIENTE DE CONVENIO',
  'NO REPOSA EN CARPETA',
  'ACTA DE POSTULACION',
  'CERTIFICADO DEL CC',
  'ENVIAR A DT - DOCUMENTACION COMPLETA',
  'SE ENVIO A DT',
  'ENVIAR RENDICION DE CUENTAS A DT',
  'DEVUELTO POR DT',
  'NO HAY SOPORTE URE DEL CONVENIO',
];

const DOCUMENTOS_ETIQUETA = [
  'ACTA CONSTITUTIVA DEL CC:',
  'CERTIFICADO DE REGISTRO DEL CC:',
  'CÓDIGO SITUR:',
  'RIF OBPP:',
  'CEDULAS DE IDENTIDAD DE VOCEROS(AS):',
  'CERTIFICACIÓN BANCARIA:',
  'ACTA DE ASAMBLEA DE CIUDADANOS(AS):',
  'EXPEDIENTE DE CONVENIO',
  'ADDENDUM:',
  'EXPEDIENTE DE RENDICION',
];

const RESPUESTAS_MARCADAS_BAREMO = ['SI', 'SÍ', '5%', '10%'];

function respuestaBaremoMarcada(valor: string) {
  return RESPUESTAS_MARCADAS_BAREMO.includes((valor || '').trim().replace(/\s+/g, '').toUpperCase());
}

function normalizarNombreCampo(nombre: string) {
  return nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function escaparHtml(valor: string) {
  return valor.replace(/[&<>"']/g, (caracter) => {
    const entidades: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entidades[caracter];
  });
}

function valorCampo(campos: Array<{ campo: string; valor: string }>, nombre: string) {
  const normalizado = normalizarNombreCampo(nombre);
  return campos.find((campo) => normalizarNombreCampo(campo.campo) === normalizado)?.valor ?? '';
}

const SEVERIDAD_STYLES: Record<string, { bg: string; text: string; border: string; icon: typeof AlertCircle }> = {
  CRITICA: {
    bg: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    icon: AlertCircle,
  },
  SUBSANABLE: {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
    icon: AlertTriangle,
  },
  TRAMITE: {
    bg: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
    icon: Clock,
  },
  RENDICION_PENDIENTE: {
    bg: 'bg-orange-50',
    text: 'text-orange-700',
    border: 'border-orange-200',
    icon: AlertTriangle,
  },
  CONVENIO_PENDIENTE: {
    bg: 'bg-purple-50',
    text: 'text-purple-700',
    border: 'border-purple-200',
    icon: AlertTriangle,
  },
  SOLVENTE: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    icon: CheckCircle2,
  },
};

export function ExpedienteVentanaModal({
  open,
  expediente,
  proyecto,
  consejo,
  comuna,
  municipios,
  puedeEditarExpediente,
  autoImprimir = false,
  ventanaImpresion = null,
  onClose,
  onSaved,
  onSeguimiento,
}: Props) {
  const [editando, setEditando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [baremoEdit, setBaremoEdit] = useState(false);
  const [baremoItems, setBaremoItems] = useState<BaremoItem[]>([]);
  const [baremoNuevoValores, setBaremoNuevoValores] = useState<BaremoValores>({});
  const [baremoMsg, setBaremoMsg] = useState<string | null>(null);
  const impresionDisparada = useRef(false);
  const queryClient = useQueryClient();
  const expedienteProyectoQuery = useQuery<{ items: ExpedienteGoogleSheet[] }>({
    queryKey: ['google-sheet-expediente-proyecto', proyecto?.codigo],
    queryFn: async () =>
      (
        await api.get<{ items: ExpedienteGoogleSheet[] }>('/google-sheet/expedientes', {
          params: { q: proyecto?.codigo, limit: 30 },
        })
      ).data,
    enabled: open && Boolean(proyecto) && !expediente,
  });
  const camposHojaQuery = useQuery<string[]>({
    queryKey: ['google-sheet-campos'],
    queryFn: async () => (await api.get<string[]>('/google-sheet/campos')).data,
    enabled: open && !expediente?.campos?.length,
    staleTime: 5 * 60 * 1000,
  });
  const catalogoVariablesQuery = useQuery<CatalogoVariables>({
    queryKey: ['google-sheet-variables'],
    queryFn: async () => (await api.get<CatalogoVariables>('/google-sheet/variables')).data,
    enabled: open,
    staleTime: 5 * 60 * 1000,
  });
  const expedienteProyecto = expedienteProyectoQuery.data?.items.find(
    (item) => item.codigo.toUpperCase() === proyecto?.codigo.toUpperCase(),
  );
  const expedienteVisible = expediente ?? expedienteProyecto ?? null;
  const proyectoId = proyecto?.id;
  const baremoQuery = useQuery<BaremoProyecto>({
    queryKey: ['proyecto-baremo', proyectoId],
    queryFn: async () => (await api.get<BaremoProyecto>(`/proyectos/${proyectoId}/baremo`)).data,
    enabled: open && Boolean(proyectoId),
  });
  const baremoData = baremoQuery.data;
  const valoresBaremoHoja = useMemo(
    () => valoresBaremoVisibles(expedienteVisible?.baremo_valores),
    [expedienteVisible?.baremo_valores],
  );
  useEffect(() => {
    if (baremoData?.items) {
      setBaremoItems(baremoData.items.map((i) => ({ ...i })));
    } else if (!proyectoId) {
      setBaremoItems([]);
    }
    if (Object.keys(valoresBaremoHoja).length > 0) {
      setBaremoNuevoValores(valoresBaremoHoja);
    } else if (baremoData?.items) {
      setBaremoNuevoValores(valoresBaremoVisibles(baremoData.valores));
    } else if (!proyectoId) {
      setBaremoNuevoValores({});
    }
    setBaremoEdit(false);
    setBaremoMsg(null);
  }, [baremoData, proyectoId, open, valoresBaremoHoja]);
  const guardarBaremo = useMutation({
    mutationFn: async () =>
      (await api.put<BaremoProyecto>(`/proyectos/${proyectoId}/baremo`, {
        items: baremoItems.map((i) => ({ key: i.key, cumple: i.cumple, observacion: i.observacion })),
        baremo_valores: baremoNuevoValores,
      })).data,
    onSuccess: (data) => {
      queryClient.setQueryData(['proyecto-baremo', proyectoId], data);
      setBaremoItems(data.items.map((i) => ({ ...i })));
      setBaremoNuevoValores(valoresBaremoVisibles(data.valores));
      setBaremoEdit(false);
      setBaremoMsg('Medición de baremo guardada.');
    },
    onError: (err) => setBaremoMsg(apiError(err)),
  });
  const baremoCalculado = !proyectoId ? expedienteVisible?.baremo : null;
  const baremoResumen = proyectoId ? baremoData?.resumen : baremoCalculado?.resumen;
  const baremoItemsFuente = proyectoId ? (baremoEdit ? baremoItems : baremoData?.items ?? []) : (baremoCalculado?.items ?? []);
  const baremoSecciones = useMemo(() => {
    return {
      financiamiento: baremoItemsFuente.filter((i) => i.seccion === 'FINANCIAMIENTO'),
      rendicion: baremoItemsFuente.filter((i) => i.seccion === 'RENDICION'),
    };
  }, [baremoItemsFuente]);

  // Formulario de edición
  const [form, setForm] = useState<{
    codigo: string;
    codigo_original: string;
    municipio: string;
    consulta: string;
    nombre_proyecto: string;
    comuna: string;
    organizacion: string;
    convenio: string;
    rendicion: string;
    estatus: string;
    incidencia: string;
    observaciones: string;
    culminado: string;
    digitalizado: string;
    analista_actualizacion: string;
    fecha_ultima_actualizacion: string;
    datos_actualizados: string;
    campos: Array<{ campo: string; valor: string }>;
  }>({
    codigo: '',
    codigo_original: '',
    municipio: '',
    consulta: '',
    nombre_proyecto: '',
    comuna: '',
    organizacion: '',
    convenio: '',
    rendicion: '',
    estatus: '',
    incidencia: '',
    observaciones: '',
    culminado: '',
    digitalizado: '',
    analista_actualizacion: '',
    fecha_ultima_actualizacion: '',
    datos_actualizados: '',
    campos: [],
  });

  useEffect(() => {
    if (expedienteVisible) {
      const campos =
        expedienteVisible.campos?.length
          ? expedienteVisible.campos.map((campo) => ({ ...campo }))
          : (camposHojaQuery.data ?? []).map((campo) => ({ campo, valor: '' }));
      setForm({
        codigo: valorCampo(campos, 'CODIGO') || expedienteVisible.codigo || '',
        codigo_original: expedienteVisible.codigo_original || expedienteVisible.codigo || '',
        municipio: valorCampo(campos, 'MUNICIPIO') || expedienteVisible.municipio || '',
        consulta: valorCampo(campos, 'CONSULTA') || expedienteVisible.consulta || '',
        nombre_proyecto: valorCampo(campos, 'NOMBRE DEL PROYECTO') || expedienteVisible.nombre_proyecto || '',
        comuna: valorCampo(campos, 'COMUNA') || expedienteVisible.comuna || '',
        organizacion: valorCampo(campos, 'ORGANIZACIÓN (ENTE EJECUTOR)') || valorCampo(campos, 'ORGANIZACIÓN') || expedienteVisible.organizacion || '',
        convenio: valorCampo(campos, 'EXPEDIENTE DE CONVENIO') || valorCampo(campos, 'CONVENIO') || expedienteVisible.convenio || '',
        rendicion: valorCampo(campos, 'EXPEDIENTE DE RENDICION') || valorCampo(campos, 'RENDICION') || expedienteVisible.rendicion || '',
        estatus: valorCampo(campos, 'ESTATUS') || expedienteVisible.estatus || '',
        incidencia: valorCampo(campos, 'INCIDENCIA') || expedienteVisible.incidencia || '',
        observaciones: valorCampo(campos, 'OBSERVACIONES') || expedienteVisible.observaciones || '',
        culminado: valorCampo(campos, 'CULMINADO') || expedienteVisible.culminado || '',
        digitalizado: valorCampo(campos, 'DIGITALIZADO') || expedienteVisible.digitalizado || '',
        analista_actualizacion:
          valorCampo(campos, 'ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS') ||
          valorCampo(campos, 'ANALISTA QUE REALIZO ACTUALIZACION DE DATOS') ||
          expedienteVisible.analista_actualizacion ||
          '',
        fecha_ultima_actualizacion:
          valorCampo(campos, 'FECHA DE ULTIMA ACTUALIZACIÓN') ||
          valorCampo(campos, 'FECHA DE ULTIMA ACTUALIZACION') ||
          expedienteVisible.fecha_ultima_actualizacion ||
          '',
        datos_actualizados:
          valorCampo(campos, 'QUE DATOS SE ACTUALIZARON') ||
          expedienteVisible.datos_actualizados ||
          '',
        campos,
      });
      setEditando(false);
      setError(null);
      setExito(null);
    } else if (proyecto) {
      const campos = (camposHojaQuery.data ?? []).map((campo) => ({ campo, valor: '' }));
      const valoresIniciales: Record<string, string> = {
        MUNICIPIO: proyecto.municipio || '',
        CONSULTA: proyecto.consulta || `Consulta Popular ${proyecto.anio}`,
        CODIGO: proyecto.codigo || '',
        'NOMBRE DEL PROYECTO': proyecto.nombre || '',
        COMUNA: proyecto.comuna || '',
        ORGANIZACION: proyecto.consejo_comunal || '',
        'ORGANIZACIÓN (ENTE EJECUTOR)': proyecto.consejo_comunal || '',
        CONVENIO: proyecto.convenio || 'SI',
        RENDICION: proyecto.rendicion || 'SI',
        'EXPEDIENTE DE CONVENIO': proyecto.convenio || 'SI',
        'EXPEDIENTE DE RENDICION': proyecto.rendicion || 'SI',
        ESTATUS: proyecto.estatus || '',
        INCIDENCIA: proyecto.incidencia || 'DOCUMENTACION COMPLETA',
        CULMINADO: proyecto.avance_pct === 100 ? 'SI' : '',
      };
      for (let indice = 0; indice < campos.length; indice++) {
        const clave = normalizarNombreCampo(campos[indice].campo);
        const valor = Object.entries(valoresIniciales).find(([nombre]) => normalizarNombreCampo(nombre) === clave)?.[1];
        if (valor !== undefined) campos[indice].valor = valor;
      }
      setForm({
        codigo: valorCampo(campos, 'CODIGO'),
        codigo_original: proyecto.codigo || '',
        municipio: valorCampo(campos, 'MUNICIPIO'),
        consulta: valorCampo(campos, 'CONSULTA'),
        nombre_proyecto: valorCampo(campos, 'NOMBRE DEL PROYECTO'),
        comuna: valorCampo(campos, 'COMUNA'),
        organizacion: valorCampo(campos, 'ORGANIZACIÓN (ENTE EJECUTOR)') || valorCampo(campos, 'ORGANIZACIÓN'),
        convenio: valorCampo(campos, 'EXPEDIENTE DE CONVENIO') || valorCampo(campos, 'CONVENIO'),
        rendicion: valorCampo(campos, 'EXPEDIENTE DE RENDICION') || valorCampo(campos, 'RENDICION'),
        estatus: valorCampo(campos, 'ESTATUS'),
        incidencia: valorCampo(campos, 'INCIDENCIA'),
        observaciones: '',
        culminado: valorCampo(campos, 'CULMINADO'),
        digitalizado: '',
        analista_actualizacion: '',
        fecha_ultima_actualizacion: '',
        datos_actualizados: '',
        campos,
      });
      setEditando(false);
      setError(null);
      setExito(null);
    }
  }, [expedienteVisible, proyecto, camposHojaQuery.data]);

  useEffect(() => {
    if (!open) {
      impresionDisparada.current = false;
      return;
    }
    if (!autoImprimir || impresionDisparada.current) return;
    if (camposHojaQuery.isLoading || expedienteProyectoQuery.isLoading) return;
    if (!expedienteVisible && !proyecto) return;
    impresionDisparada.current = true;
    const temporizador = window.setTimeout(() => imprimirReporteUnitario(ventanaImpresion), 180);
    return () => window.clearTimeout(temporizador);
  }, [
    open,
    autoImprimir,
    ventanaImpresion,
    expedienteVisible,
    proyecto,
    camposHojaQuery.isLoading,
    expedienteProyectoQuery.isLoading,
  ]);

  if (!open) return null;

  const codigoActual = expedienteVisible?.codigo || proyecto?.codigo || consejo?.codigo_situr || '—';
  const nombreActual =
    expedienteVisible?.nombre_proyecto || proyecto?.nombre || consejo?.nombre || comuna?.nombre || 'Consulta de Registro';
  const municipioActual = expedienteVisible?.municipio || proyecto?.municipio || comuna?.municipio_nombre || 'Mérida';
  const comunaActual = expedienteVisible?.comuna || proyecto?.comuna || comuna?.nombre || '—';
  const organizacionActual = expedienteVisible?.organizacion || proyecto?.consejo_comunal || consejo?.nombre || '—';
  const severidad = expedienteVisible?.severidad || 'SOLVENTE';
  const sevStyle = SEVERIDAD_STYLES[severidad] || SEVERIDAD_STYLES.SOLVENTE;
  const SevIcon = sevStyle.icon;
  const estatusExpediente = (form.estatus || expedienteVisible?.estatus || proyecto?.estatus || '').trim();
  const estatusNormalizado = normalizarNombreCampo(estatusExpediente);
  const alertaEstatus = estatusNormalizado.includes('NOSOLVENTE') || estatusNormalizado.includes('INCIDENCIA')
    ? {
        etiqueta: 'NO SOLVENTE (INCIDENCIA)',
        clase: 'border-rose-300 bg-rose-100 text-rose-900',
        icono: AlertCircle,
        parpadea: true,
      }
    : estatusNormalizado.includes('ENREVISION')
      ? {
          etiqueta: 'EN REVISIÓN',
          clase: 'border-amber-300 bg-amber-100 text-amber-950',
          icono: AlertTriangle,
          parpadea: true,
        }
      : estatusNormalizado.includes('SOLVENTE')
        ? {
            etiqueta: 'SOLVENTE',
            clase: 'border-emerald-300 bg-emerald-100 text-emerald-900',
            icono: CheckCircle2,
            parpadea: false,
          }
        : {
            etiqueta: estatusExpediente || 'ESTATUS NO INDICADO',
            clase: 'border-slate-300 bg-slate-100 text-slate-800',
            icono: AlertTriangle,
            parpadea: false,
          };
  const IconoAlertaEstatus = alertaEstatus.icono;
  const camposResumen = [
    ['RIF DE LA OBPP', 'RIF DE LA OBPP'],
    ['Estatus físico', 'ESTATUS DEL PROYECTO FISICO'],
    ['Evaluación política', 'EVALUACION POLITICA'],
    ['Ponderación', 'PONDERACION'],
    ['Fecha de desembolso', 'FECHA DE DESEMBOLSO'],
    ['Desembolso', 'DESEMBOLSO'],
    ['Transformación', 'TRANSFORMACION'],
    ['Sector de inversión', 'SECTOR DE INVERSION'],
    ['Categoría', 'CATEGORIA'],
    ['Subcategoría', 'SUBCATEGORIA'],
    ['Habitantes', 'HABITANTES'],
    ['Votantes', 'VOTANTES'],
    ['Votaron', 'VOTARON'],
    ['Banco transferido', 'BANCO TRANSFERIDO'],
  ].map(([etiqueta, campo]) => ({ etiqueta, valor: valorCampo(form.campos, campo) }))
    .filter((campo) => campo.valor.trim());
  const camposDocumentales = form.campos.filter((campo) =>
    /^(ACTA|CERTIFICADO|CODIGOSITUR|RIFOBPP|CEDULAS|CERTIFICACION|INFORME|COMISION|ADENDUM|CONVENIO|RENDICIONANTE|COPIASDEFACTURAS|LISTADEBENEFICIARIOS|AUTORIZACION|ESTADODECUENTAFINAL)/.test(
      normalizarNombreCampo(campo.campo),
    ),
  );
  const recaudosConsignados = camposDocumentales.filter((campo) =>
    ['SI', 'X', 'OK', 'COMPLETO', 'COMPLETADO', 'RECIBIDO', '1', 'TRUE'].includes(
      normalizarNombreCampo(campo.valor),
    ),
  ).length;
  const porcentajeRecaudos = camposDocumentales.length
    ? (recaudosConsignados / camposDocumentales.length) * 100
    : 0;
  const variablesEdicion = VARIABLES_SINCRONIZADAS.filter((variable) => variable.etiqueta !== 'PROYECTO');
  const editorTexto = (valor?: string) => {
    if (!valor) return 'Sin ediciones registradas';
    const esUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor);
    return esUuid ? 'Sincronización automática' : valor;
  };
  const actualizacionTexto = expedienteVisible?.actualizado_en
    ? new Date(expedienteVisible.actualizado_en).toLocaleString('es-VE')
    : 'Sin actualizaciones registradas';

  async function guardarCambios(e: React.FormEvent) {
    e.preventDefault();
    if (!puedeEditarExpediente) {
      setError('Solo el administrador puede editar este expediente.');
      return;
    }
    if (!form.codigo.trim() || !form.codigo_original.trim()) {
      setError('El código es obligatorio');
      return;
    }
    setGuardando(true);
    setError(null);
    setExito(null);
    try {
      const aliasPorEncabezado: Record<string, string> = {
        MUNICIPIO: form.municipio,
        CONSULTA: form.consulta,
        CODIGO: form.codigo,
        NOMBREDELPROYECTO: form.nombre_proyecto,
        COMUNA: form.comuna,
        ORGANIZACION: form.organizacion,
        ORGANIZACIONENTEEJECUTOR: form.organizacion,
        EXPEDIENTEDECONVENIO: form.convenio,
        EXPEDIENTEDERENDICION: form.rendicion,
        CONVENIO: form.convenio,
        RENDICION: form.rendicion,
        ESTATUS: form.estatus,
        INCIDENCIA: form.incidencia,
        OBSERVACIONES: form.observaciones,
        CULMINADO: form.culminado,
        DIGITALIZADO: form.digitalizado,
        ANALISTAQUEREALIZOACTUALIZACIONDEDATOS: form.analista_actualizacion,
        FECHADEULTIMAACTUALIZACION: form.fecha_ultima_actualizacion,
        QUEDATOSSEACTUALIZARON: form.datos_actualizados,
      };
      const indicesIniciales = new Map<string, number>();
      form.campos.forEach((campo, indice) => {
        const nombre = normalizarNombreCampo(campo.campo);
        if (!indicesIniciales.has(nombre)) indicesIniciales.set(nombre, indice);
      });
      const campos = form.campos.map((campo, indice) => {
        const nombre = normalizarNombreCampo(campo.campo);
        const valor = aliasPorEncabezado[nombre];
        return valor !== undefined && indicesIniciales.get(nombre) === indice ? { ...campo, valor } : campo;
      });
      const camposBaremoSheet = CAMPOS_BAREMO.map((campo) => ({
        campo: `NUEVO BAREMO 2026 - ${campo.numero}. ${campo.etiqueta}`,
        valor: baremoNuevoValores[campo.key] ?? '',
      }));
      const camposParaGuardar = [
        ...campos.filter((campo) => !normalizarNombreCampo(campo.campo).startsWith('NUEVOBAREMO2026')),
        ...camposBaremoSheet,
      ];
      const asegurarCampoGuardar = (lista: typeof camposParaGuardar, encabezado: string, valor: string) => {
        if (!valor) return;
        const norm = normalizarNombreCampo(encabezado);
        const idx = lista.findIndex((c) => normalizarNombreCampo(c.campo) === norm);
        if (idx >= 0) {
          lista[idx] = { ...lista[idx], valor };
        } else {
          lista.push({ campo: encabezado, valor });
        }
      };
      asegurarCampoGuardar(camposParaGuardar, 'ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS', form.analista_actualizacion);
      asegurarCampoGuardar(camposParaGuardar, 'FECHA DE ULTIMA ACTUALIZACIÓN', form.fecha_ultima_actualizacion);
      asegurarCampoGuardar(camposParaGuardar, 'QUE DATOS SE ACTUALIZARON', form.datos_actualizados);
      const { codigo_original, ...datosFormulario } = form;
      const res = await api.patch<ExpedienteGoogleSheet>('/google-sheet/actualizar', {
        ...datosFormulario,
        codigo: codigo_original,
        campos: camposParaGuardar,
      });
      if (proyectoId && puedeEditarExpediente) {
        await guardarBaremo.mutateAsync();
      }
      setExito(
        res.data.sincronizado_google
          ? 'Cambios guardados en SIGMPP y enviados a Google Sheets.'
          : 'Cambios guardados en SIGMPP. No se confirmó la sincronización con Google Sheets.',
      );
      if (res.data.error_sincronizacion) setError(`No se pudo actualizar Google Sheets: ${res.data.error_sincronizacion}`);
      setEditando(false);
      if (onSaved) {
        onSaved(res.data);
      }
    } catch (err) {
      setError(apiError(err));
    } finally {
      setGuardando(false);
    }
  }

  function descargarEtiqueta() {
    if (!expedienteVisible) {
      setError('No hay datos del expediente disponibles para generar la etiqueta.');
      return;
    }

    const campos = expedienteVisible.campos ?? [];
    const obtener = (nombre: string) => valorCampo(campos, nombre).trim();
    const datoSi = (nombre: string) => normalizarNombreCampo(obtener(nombre)) === 'SI' ? 'X' : '';
    const consulta = obtener('CONSULTA');
    const anio = consulta.match(/\b20\d{2}\b/)?.[0] ?? '';
    const filasGenerales: Array<[string, string, string]> = [
      ['1', 'AÑO DEL PROYECTO:', anio],
      ['2', 'ESTADO:', 'MÉRIDA'],
      ['3', 'MUNICIPIO:', obtener('MUNICIPIO')],
      ['4', 'CÓDIGO DEL PROYECTO:', expedienteVisible.codigo],
      ['5', 'NOMBRE DE LA OBPP:', obtener('ORGANIZACIÓN (ENTE EJECUTOR)') || expedienteVisible.organizacion || obtener('CONSEJOS COMUNALES')],
      ['6', 'RIF DE LA OBPP:', obtener('RIF DE LA OBPP') || expedienteVisible.rif_obpp || ''],
      ['7', 'NOMBRE DEL PROYECTO:', obtener('NOMBRE DEL PROYECTO')],
      ['8', 'MONTO DEL PROYECTO (Bs):', obtener('MONTO DEL PROYECTO (Bs)') || obtener('DESEMBOLSO')],
    ];
    const filasDocumentos = DOCUMENTOS_ETIQUETA.map(
      (documento, indice) => `<tr><td class="numero">${indice + 1}</td><td>${escaparHtml(documento)}</td><td class="marca">${datoSi(documento)}</td></tr>`,
    ).join('');
    const filasDatos = filasGenerales
      .map(
        ([numero, etiqueta, valor]) =>
          `<tr><td class="numero">${numero}</td><td>${escaparHtml(etiqueta)}</td><td class="dato">${escaparHtml(valor)}</td></tr>`,
      )
      .join('');
    const pagina = window.open('', '_blank');
    if (!pagina) {
      setError('El navegador bloqueó la ventana de impresión. Permita las ventanas emergentes para descargar la etiqueta.');
      return;
    }
    pagina.document.write(`<!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Etiqueta de expediente ${escaparHtml(expedienteVisible.codigo)}</title>
          <style>
            @page { size: letter portrait; margin: 0.75in 0.7in; }
            * { box-sizing: border-box; }
            body { margin: 0; color: #17212b; font-family: Arial, Helvetica, sans-serif; }
            .etiqueta { width: 100%; }
            .logo { display: block; width: 100%; height: 0.83in; object-fit: contain; object-position: right center; }
            table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 10pt; }
            col.numero { width: 4.5%; }
            col.etiqueta { width: 45.5%; }
            col.valor { width: 50%; }
            td { border: 1px solid #252b30; padding: 5px 7px; vertical-align: middle; overflow-wrap: anywhere; }
            .numero { text-align: center; }
            .seccion { height: 25px; background: #e7edf1; text-align: center; font-weight: 700; }
            .dato { text-align: center; }
            .nombre-proyecto { height: 50px; }
            .marca { text-align: center; font-size: 15pt; font-weight: 700; }
            .archivo td { height: 29px; }
            .archivo-titulo { height: 25px; background: #e7edf1; text-align: center; font-weight: 700; }
            @media screen { body { background: #e5e7eb; padding: 24px; } .etiqueta { max-width: 7.1in; min-height: 9.5in; margin: auto; padding: 0.15in; background: white; box-shadow: 0 2px 12px #0002; } }
          </style>
        </head>
        <body>
          <main class="etiqueta">
            <img class="logo" src="${logoEtiquetaUrl}" alt="Consejo Federal de Gobierno">
            <table aria-label="Datos generales del proyecto">
              <colgroup><col class="numero"><col class="etiqueta"><col class="valor"></colgroup>
              <tbody>
                <tr><td class="seccion" colspan="3">DATOS GENERALES DEL PROYECTO:</td></tr>
                ${filasDatos.replace('<tr><td class="numero">7</td>', '<tr class="nombre-proyecto"><td class="numero">7</td>')}
                <tr><td class="seccion" colspan="3">DOCUMENTOS QUE POSEE EL EXPEDIENTE</td></tr>
                ${filasDocumentos}
                <tr><td class="archivo-titulo" colspan="3">INFORMACIÓN DE ARCHIVO CENTRAL</td></tr>
                <tr class="archivo"><td colspan="2">CARPETA:</td><td></td></tr>
                <tr class="archivo"><td colspan="2">TOMO:</td><td></td></tr>
                <tr class="archivo"><td colspan="2">NÚMERO DE SOBRE:</td><td></td></tr>
              </tbody>
            </table>
          </main>
          <script>
            const logo = document.querySelector('.logo');
            const imprimir = () => setTimeout(() => { window.focus(); window.print(); }, 150);
            if (logo.complete) imprimir(); else logo.addEventListener('load', imprimir, { once: true });
            window.addEventListener('afterprint', () => window.close(), { once: true });
          </script>
        </body>
      </html>`);
    pagina.document.close();
    setError(null);
  }

  function descargarEtiquetaNuevoBaremo() {
    if (!expedienteVisible) {
      setError('No hay datos del expediente disponibles para generar la etiqueta del baremo.');
      return;
    }
    if (!baremoItemsFuente.length) {
      setError('No hay requisitos del baremo disponibles para generar la etiqueta.');
      return;
    }
    if (catalogoVariablesQuery.isLoading) {
      setError('Cargando el catálogo de variables del baremo. Intente nuevamente en unos segundos.');
      return;
    }

    const campos = expedienteVisible.campos ?? [];
    const obtener = (nombre: string) => valorCampo(campos, nombre).trim();
    const catalogo = catalogoVariablesQuery.data?.variables ?? [];
    if (!catalogo.length) {
      setError('No se pudo cargar el catálogo de variables del baremo. Intente nuevamente.');
      return;
    }
    const variablesPorClave = new Map(catalogo.map((variable) => [variable.key, variable]));
    const cabecerasDelItem = (item: BaremoItem) => {
      const cabeceras = new Set<string>();
      for (const clave of item.variables) {
        const variable = variablesPorClave.get(clave);
        if (variable) cabeceras.add(variable.cabecera);
      }
      for (const variable of catalogo) {
        if (variable.baremoKey === item.key) cabeceras.add(variable.cabecera);
      }
      for (const variable of expedienteVisible?.variables ?? []) {
        if (item.variables.includes(variable.key) || variable.baremoKey === item.key) {
          const variableCatalogo = variablesPorClave.get(variable.key);
          if (variableCatalogo) cabeceras.add(variableCatalogo.cabecera);
        }
      }
      return [...cabeceras];
    };
    const estaMarcado = (item: BaremoItem) =>
      cabecerasDelItem(item).some((cabecera) => respuestaBaremoMarcada(obtener(cabecera)));

    const consulta = obtener('CONSULTA');
    const anio = consulta.match(/\b20\d{2}\b/)?.[0] ?? '';
    const filasGenerales: Array<[string, string, string]> = [
      ['1', 'AÑO DEL PROYECTO:', anio],
      ['2', 'ESTADO:', 'MÉRIDA'],
      ['3', 'MUNICIPIO:', obtener('MUNICIPIO')],
      ['4', 'CÓDIGO DEL PROYECTO:', expedienteVisible.codigo],
      ['5', 'NOMBRE DE LA OBPP:', obtener('ORGANIZACIÓN (ENTE EJECUTOR)') || expedienteVisible.organizacion || obtener('CONSEJOS COMUNALES')],
      ['6', 'RIF DE LA OBPP:', obtener('RIF DE LA OBPP') || expedienteVisible.rif_obpp || ''],
      ['7', 'NOMBRE DEL PROYECTO:', obtener('NOMBRE DEL PROYECTO')],
      ['8', 'MONTO DEL PROYECTO (Bs):', obtener('MONTO DEL PROYECTO (Bs)') || obtener('DESEMBOLSO')],
    ];
    const filasDatos = filasGenerales
      .map(
        ([numero, etiqueta, valor]) =>
          `<tr><td class="numero">${numero}</td><td>${escaparHtml(etiqueta)}</td><td class="dato">${escaparHtml(valor)}</td></tr>`,
      )
      .join('');
    const filasBaremo = baremoItemsFuente
      .map((item) => {
        const peso = item.peso > 0 ? `${item.peso}%` : item.tipo === 'CONTROL' ? 'CONTROL' : 'OPCIONAL';
        return `<tr><td class="numero">${escaparHtml(item.numero)}</td><td><strong>${escaparHtml(item.nombre)}</strong><span class="peso">${peso}</span></td><td class="marca">${estaMarcado(item) ? 'X' : ''}</td></tr>`;
      })
      .join('');
    const marcaVerificacion = (nombre: string) =>
      normalizarNombreCampo(obtener(nombre)) === 'SI' ? 'X' : '';
    const filasVerificacion = ['EXPEDIENTE DE CONVENIO', 'EXPEDIENTE DE RENDICION']
      .map(
        (nombre) =>
          `<tr><td>${escaparHtml(nombre)}</td><td class="marca">${marcaVerificacion(nombre)}</td></tr>`,
      )
      .join('');

    const pagina = window.open('', '_blank');
    if (!pagina) {
      setError('El navegador bloqueó la ventana de impresión. Permita las ventanas emergentes para descargar la etiqueta.');
      return;
    }
    pagina.document.write(`<!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Etiqueta nuevo baremo ${escaparHtml(expedienteVisible.codigo)}</title>
          <style>
            @page { size: letter portrait; margin: 0.55in 0.6in; }
            * { box-sizing: border-box; }
            body { margin: 0; color: #17212b; font-family: Arial, Helvetica, sans-serif; }
            .etiqueta { width: 100%; }
            .logo { display: block; width: 100%; height: 0.55in; object-fit: contain; object-position: right center; }
            table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 8pt; }
            col.d-numero { width: 4.5%; }
            col.d-etiqueta { width: 45.5%; }
            col.d-valor { width: 50%; }
            col.b-numero { width: 7%; }
            col.b-requisito { width: 78%; }
            col.b-marca { width: 15%; }
            col.v-etiqueta { width: 85%; }
            col.v-marca { width: 15%; }
            td { border: 1px solid #252b30; padding: 3px 5px; vertical-align: middle; overflow-wrap: anywhere; }
            tr { break-inside: avoid; }
            .numero { text-align: center; }
            .seccion { height: 18px; background: #e7edf1; text-align: center; font-weight: 700; }
            .dato { text-align: center; }
            .nombre-proyecto { height: 38px; }
            .marca { text-align: center; font-size: 12pt; font-weight: 700; }
            .peso { display: block; font-size: 7pt; color: #475569; }
            .nota { font-size: 7pt; text-align: center; }
            .archivo td { height: 22px; }
            @media screen { body { background: #e5e7eb; padding: 24px; } .etiqueta { max-width: 7.3in; min-height: 9.9in; margin: auto; padding: 0.15in; background: white; box-shadow: 0 2px 12px #0002; } }
          </style>
        </head>
        <body>
          <main class="etiqueta">
            <img class="logo" src="${logoEtiquetaUrl}" alt="Consejo Federal de Gobierno">
            <table>
              <colgroup><col class="d-numero"><col class="d-etiqueta"><col class="d-valor"></colgroup>
              <tbody>
                <tr><td class="seccion" colspan="3">DATOS GENERALES DEL PROYECTO:</td></tr>
                ${filasDatos.replace('<tr><td class="numero">7</td>', '<tr class="nombre-proyecto"><td class="numero">7</td>')}
              </tbody>
            </table>
            <table>
              <colgroup><col class="v-etiqueta"><col class="v-marca"></colgroup>
              <tbody>
                <tr><td class="seccion" colspan="2">VERIFICACIÓN DE EXPEDIENTES</td></tr>
                ${filasVerificacion}
                <tr><td class="nota" colspan="2">X = respuesta SI en la hoja de consulta. Los demás valores se consideran sin dato.</td></tr>
              </tbody>
            </table>
            <table>
              <colgroup><col class="b-numero"><col class="b-requisito"><col class="b-marca"></colgroup>
              <tbody>
                <tr><td class="seccion" colspan="3">BAREMO DE CONTROL · 24 REQUISITOS DEL EXPEDIENTE DE RENDICIÓN</td></tr>
                ${filasBaremo}
                <tr><td class="nota" colspan="3">X = respuesta SI, 5% o 10% en la hoja de consulta. Los demás valores se consideran sin dato.</td></tr>
              </tbody>
            </table>
            <table>
              <tbody>
                <tr><td class="seccion" colspan="2">INFORMACIÓN DE ARCHIVO CENTRAL</td></tr>
                <tr class="archivo"><td colspan="2">CARPETA:</td></tr>
                <tr class="archivo"><td colspan="2">TOMO:</td></tr>
                <tr class="archivo"><td colspan="2">NÚMERO DE SOBRE:</td></tr>
              </tbody>
            </table>
          </main>
          <script>
            const logo = document.querySelector('.logo');
            const imprimir = () => setTimeout(() => { window.focus(); window.print(); }, 150);
            if (logo.complete) imprimir(); else logo.addEventListener('load', imprimir, { once: true });
            window.addEventListener('afterprint', () => window.close(), { once: true });
          </script>
        </body>
      </html>`);
    pagina.document.close();
    setError(null);
  }

  function imprimirReporteUnitario(ventanaExterna?: Window | null) {
    if (!expedienteVisible && !proyecto) {
      setError('No hay datos del proyecto disponibles para generar el reporte.');
      return;
    }

    const camposImpresion = expedienteVisible?.campos?.length ? expedienteVisible.campos : form.campos;
    const datosImpresion = { ...(expedienteVisible ?? form), campos: camposImpresion };
    const camposHtml = VARIABLES_SINCRONIZADAS.map(
      (variable) =>
        `<div class="campo"><dt>${escaparHtml(variable.etiqueta)}</dt><dd>${escaparHtml(valorVariableSincronizada(datosImpresion, variable) || '—')}</dd></div>`,
    ).join('');

    const estatusTexto = estatusExpediente || 'NO INDICADO';
    const origenDato = (valor: string, alternativo?: string) => valor?.trim() || alternativo?.trim() || '—';
    const fila = (etiqueta: string, valor: string, clase = '') =>
      `<div class="fila"><span class="etiqueta">${escaparHtml(etiqueta)}</span><span class="valor ${clase}">${escaparHtml(valor || '—')}</span></div>`;
    const badgeSiNo = (valor: string, esperado = 'SI') =>
      `<span class="badge ${normalizarNombreCampo(valor) === normalizarNombreCampo(esperado) ? 'si' : 'no'}">${escaparHtml(valor || 'NO INDICADO')}</span>`;
    const tonoEstatus =
      estatusNormalizado.includes('NOSOLVENTE') || estatusNormalizado.includes('INCIDENCIA')
        ? 'rojo'
        : estatusNormalizado.includes('ENREVISION')
          ? 'ambar'
          : estatusNormalizado.includes('SOLVENTE')
            ? 'verde'
            : 'gris';
    const severidadHtml =
      severidad !== 'SOLVENTE'
        ? `<div class="aviso-incidencia ${tonoEstatus}">
            <strong>${escaparHtml(expedienteVisible?.severidad_label || 'Incidencia detectada en Google Sheet')}</strong>
            <p>${escaparHtml(expedienteVisible?.incidencia || 'Requiere revisión de recaudos o rendición.')}</p>
            <div class="badges">
              <span class="badge suave">Convenio: ${escaparHtml(origenDato(expedienteVisible?.convenio || valorCampo(camposImpresion, 'CONVENIO')))}</span>
              <span class="badge suave">Rendición: ${escaparHtml(origenDato(expedienteVisible?.rendicion || valorCampo(camposImpresion, 'RENDICION')))}</span>
            </div>
          </div>`
        : '';
    const indicadoresHtml = camposResumen.length
      ? `<section class="seccion">
          <div class="seccion-titulo"><span class="numero">◈</span><span>Indicadores de la hoja de proyecto</span><span class="conteo">${camposResumen.length} variables</span></div>
          <div class="cuerpo">
            <div class="grid-indicadores">
              ${camposResumen
                .map(
                  (campo) => `<div class="indicador"><span>${escaparHtml(campo.etiqueta)}</span><strong>${escaparHtml(campo.valor)}</strong></div>`,
                )
                .join('')}
            </div>
            ${
              camposDocumentales.length
                ? `<div class="recaudos">
                    <div class="recaudos-cabecera"><span>Recaudos marcados como consignados</span><strong>${recaudosConsignados} / ${camposDocumentales.length}</strong></div>
                    <div class="progreso"><span style="width:${Math.round(porcentajeRecaudos)}%"></span></div>
                  </div>`
                : ''
            }
          </div>
        </section>`
      : '';
    const tonoBaremo =
      baremoResumen?.color === 'emerald' || baremoResumen?.color === 'green'
        ? 'verde'
        : baremoResumen?.color === 'amber'
          ? 'ambar'
          : 'rojo';
    const baremoHtml = baremoResumen
      ? `<section class="seccion">
          <div class="seccion-titulo"><span class="numero">✓</span><span>Medición de expediente de rendición (Baremo CFG)</span></div>
          <div class="cuerpo">
            <div class="grid-metricas">
              <div class="metrica ${tonoBaremo}"><span>Puntaje ponderado</span><strong>${baremoResumen.porcentaje}%</strong><small>${baremoResumen.peso_cumplido} / ${baremoResumen.peso_total} pts</small><div class="progreso baremo"><span class="${tonoBaremo}" style="width:${Math.min(100, baremoResumen.porcentaje)}%"></span></div></div>
              <div class="metrica ${tonoBaremo}"><span>Estatus según baremo</span><strong>${escaparHtml(baremoResumen.etiqueta)}</strong><small>${escaparHtml(baremoResumen.accion)}</small></div>
              <div class="metrica"><span>Ítems cumplidos</span><strong>${baremoResumen.items_cumplidos} <em>/ ${baremoResumen.items_total}</em></strong><small>Ponderados + control + opcionales</small></div>
              <div class="metrica"><span>Controles</span><strong>${baremoResumen.controles_cumplidos} <em>/ ${baremoResumen.controles_total}</em></strong><small>Requisitos de control marcados</small></div>
            </div>
            ${([['FINANCIAMIENTO', 'Requisitos para el financiamiento', baremoSecciones.financiamiento], ['RENDICION', 'Requisitos para la rendición de cuentas', baremoSecciones.rendicion]] as const)
              .map(
                ([, titulo, items]) => `<div class="subtabla">
                  <div class="subtabla-titulo"><strong>${titulo}</strong><span>${items.filter((item) => item.cumple).length}/${items.length} completos</span></div>
                  <table class="tabla-baremo">
                    <thead><tr><th>OK</th><th>N°</th><th>Documento</th><th>Fuente</th><th>Peso</th></tr></thead>
                    <tbody>
                      ${items
                        .map(
                          (item) => `<tr class="${item.cumple ? 'cumplido' : ''}">
                            <td class="centro">${item.cumple ? '✓' : '○'}</td>
                            <td class="mono">${escaparHtml(item.numero)}</td>
                            <td><strong>${escaparHtml(item.nombre)}</strong><br><span class="tipo">${item.tipo === 'PONDERADO' ? 'PONDERADO' : item.tipo === 'CONTROL' ? 'CONTROL' : 'OPCIONAL'}</span></td>
                            <td>${escaparHtml(item.fuente)}</td>
                            <td>${item.peso > 0 ? `${item.peso}%` : '—'}</td>
                          </tr>`,
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>`,
              )
              .join('')}
          </div>
        </section>`
      : '';
    const variablesBaremoImpresion = expedienteVisible?.variables ?? [];
    const variablesPonderadas = variablesBaremoImpresion.filter((variable) => variable.clasificacion === 'PONDERADO');
    const variablesMarcadas = variablesBaremoImpresion.filter((variable) => variable.marcado);
    const variablesBaremoHtml = variablesBaremoImpresion.length
      ? `<section class="seccion variables-baremo">
          <div class="seccion-titulo"><span class="numero">✓</span><span>Variables valoradas del baremo · CONVENIO → DOCUMENTO REGISTRADO DE COMPRA DE INMUEBLE</span><span class="conteo">${variablesBaremoImpresion.length} variables</span></div>
          <div class="cuerpo">
            <div class="grid-metricas">
              <div class="metrica verde"><span>Variables con puntaje</span><strong>${variablesPonderadas.length}</strong><small>Requisitos PONDERADOS del baremo CFG</small></div>
              <div class="metrica verde"><span>Variables consignadas</span><strong>${variablesMarcadas.length}</strong><small>De ${variablesBaremoImpresion.length} variables del rango</small></div>
              <div class="metrica"><span>Peso disponible</span><strong>${variablesPonderadas.filter((variable, indice, lista) => !variable.baremoKey || lista.findIndex((otro) => otro.baremoKey === variable.baremoKey) === indice).reduce((suma, variable) => suma + variable.peso, 0)}%</strong><small>Según el baremo de control</small></div>
              <div class="metrica"><span>Control / opcionales</span><strong>${variablesBaremoImpresion.length - variablesPonderadas.length}</strong><small>Sin puntaje, verificación documental</small></div>
            </div>
            <div class="subtabla">
              <table class="tabla-baremo">
                <thead><tr><th>Variable</th><th>Valoración</th><th>Peso</th><th>Consignada</th><th>Registro</th></tr></thead>
                <tbody>
                  ${variablesBaremoImpresion
                    .map(
                      (variable) => `<tr class="${variable.marcado ? 'variable-marcada' : ''}">
                        <td><strong>${escaparHtml(variable.etiqueta)}</strong></td>
                        <td><span class="tipo ${variable.clasificacion === 'PONDERADO' ? 'ponderado' : ''}">${escaparHtml(variable.clasificacion)}</span></td>
                        <td>${variable.clasificacion === 'PONDERADO' ? `${variable.peso}%` : '—'}</td>
                        <td class="centro">${variable.marcado ? '✓' : '○'}</td>
                        <td>${escaparHtml(variable.valor || '—')}</td>
                      </tr>`,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
        </section>`
      : '';
    const avisoCarga =
      !expedienteVisible && camposHojaQuery.isLoading
        ? '<p class="aviso">La hoja de consulta aún se está cargando; el reporte puede no incluir todos los campos.</p>'
        : '';
    const avanceTexto =
      proyecto?.avance_pct !== undefined && proyecto?.avance_pct !== null
        ? `${proyecto.avance_pct}%`
        : valorCampo(camposImpresion, 'CULMINADO') === 'SI'
          ? '100%'
          : 'En proceso';
    const ultimaModificacion = expedienteVisible?.actualizado_en
      ? new Date(expedienteVisible.actualizado_en).toLocaleString('es-VE')
      : '—';

    const pagina = ventanaExterna ?? window.open('', '_blank', 'width=1100,height=800');
    if (!pagina) {
      setError('El navegador bloqueó la ventana de impresión. Permita las ventanas emergentes para imprimir el reporte.');
      return;
    }
    pagina.document.write(`<!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Reporte unitario ${escaparHtml(codigoActual)}</title>
          <style>
            @page { size: letter portrait; margin: 0.42in; }
            * { box-sizing: border-box; }
            html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            body { margin: 0; color: #1e293b; font-family: Arial, Helvetica, sans-serif; font-size: 9pt; }
            .reporte { border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; background: #fff; }
            .cabecera { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 14px 16px; background: linear-gradient(135deg, #0b3b6f, #14548f); color: #fff; break-after: avoid; page-break-after: avoid; }
            .cabecera-izquierda { display: flex; flex: 1; align-items: center; gap: 12px; min-width: 0; }
            .icono { width: 42px; height: 42px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 12px; background: #d4af37; color: #0b3b6f; font-size: 20pt; font-weight: 900; }
            .cabecera h1 { margin: 0; font-size: 15pt; letter-spacing: -0.01em; line-height: 1.15; overflow-wrap: anywhere; word-break: break-word; white-space: normal; }
            .cabecera p { margin: 3px 0 0; color: #cfe0f1; font-size: 8.5pt; line-height: 1.25; overflow-wrap: anywhere; word-break: break-word; white-space: normal; }
            .logo { flex: none; width: 1.9in; height: 0.62in; object-fit: contain; object-position: right center; }
            .alerta { margin: 14px 16px 0; padding: 10px 12px; border: 2px solid; border-radius: 12px; display: flex; align-items: center; justify-content: center; gap: 10px; text-align: center; break-after: avoid; page-break-after: avoid; }
            .alerta.rojo { border-color: #fb7185; background: #fff1f2; color: #9f1239; }
            .alerta.ambar { border-color: #fbbf24; background: #fffbeb; color: #92400e; }
            .alerta.verde { border-color: #34d399; background: #ecfdf5; color: #065f46; }
            .alerta.gris { border-color: #94a3b8; background: #f8fafc; color: #334155; }
            .alerta span { display: block; font-size: 8pt; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; }
            .alerta strong { display: block; margin-top: 2px; font-size: 16pt; text-transform: uppercase; overflow-wrap: anywhere; word-break: break-word; white-space: normal; }
            .contenido { padding: 14px 16px 16px; }
            .seccion { margin-top: 12px; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #fff; break-inside: auto; page-break-inside: auto; }
            .seccion-titulo { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; color: #0b3b6f; font-weight: 800; font-size: 9.5pt; overflow-wrap: anywhere; word-break: break-word; white-space: normal; break-after: avoid; page-break-after: avoid; }
            .seccion-titulo .numero { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; background: #dbeafe; color: #0b3b6f; font-size: 9pt; }
            .seccion-titulo .conteo { margin-left: auto; color: #64748b; font-size: 8pt; font-weight: 600; }
            .cuerpo { padding: 8px 10px 10px; }
            .grid-tarjetas { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
            .fila { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 5px 0; border-bottom: 1px solid #f1f5f9; }
            .fila:last-child { border-bottom: 0; }
            .fila .etiqueta { color: #64748b; font-size: 8pt; }
            .fila .valor { text-align: right; font-weight: 700; overflow-wrap: anywhere; }
            .fila .valor.mono { font-family: 'Courier New', monospace; color: #0b3b6f; }
            .badge { display: inline-block; padding: 2px 7px; border-radius: 5px; font-size: 8pt; font-weight: 800; }
            .badge.si { background: #ecfdf5; color: #047857; }
            .badge.no { background: #fff1f2; color: #be123c; }
            .badge.suave { background: #fff; color: #334155; border: 1px solid #e2e8f0; }
            .aviso-incidencia { padding: 9px 10px; border: 1px solid; border-radius: 10px; }
            .aviso-incidencia.rojo { background: #fff1f2; border-color: #fecdd3; color: #9f1239; }
            .aviso-incidencia.ambar { background: #fffbeb; border-color: #fde68a; color: #92400e; }
            .aviso-incidencia.verde { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
            .aviso-incidencia.gris { background: #f8fafc; border-color: #e2e8f0; color: #334155; }
            .aviso-incidencia strong { font-size: 9pt; text-transform: uppercase; }
            .aviso-incidencia p { margin: 4px 0; color: #1e293b; font-weight: 600; }
            .badges { display: flex; gap: 6px; flex-wrap: wrap; }
            .grid-indicadores { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px 12px; }
            .indicador { border-left: 3px solid #93c5fd; padding-left: 7px; break-inside: avoid; }
            .indicador span { display: block; color: #64748b; font-size: 7.5pt; font-weight: 700; text-transform: uppercase; }
            .indicador strong { display: block; margin-top: 2px; color: #1e293b; font-size: 8.5pt; overflow-wrap: anywhere; }
            .recaudos { margin-top: 10px; padding-top: 8px; border-top: 1px solid #e2e8f0; }
            .recaudos-cabecera { display: flex; justify-content: space-between; font-size: 8pt; color: #475569; }
            .progreso { height: 7px; margin-top: 5px; border-radius: 99px; background: #e2e8f0; overflow: hidden; }
            .progreso span { display: block; height: 100%; border-radius: 99px; background: #059669; }
            .progreso.baremo span.verde { background: #10b981; }
            .progreso.baremo span.ambar { background: #f59e0b; }
            .progreso.baremo span.rojo { background: #e11d48; }
            .grid-metricas { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
            .metrica { padding: 8px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc; }
            .metrica.verde { border-color: #a7f3d0; background: #ecfdf5; }
            .metrica.ambar { border-color: #fde68a; background: #fffbeb; }
            .metrica.rojo { border-color: #fecdd3; background: #fff1f2; }
            .metrica span { display: block; color: #64748b; font-size: 7pt; font-weight: 800; text-transform: uppercase; }
            .metrica strong { display: block; margin-top: 2px; color: #0b3b6f; font-size: 13pt; }
            .metrica.verde strong { color: #065f46; }
            .metrica.ambar strong { color: #92400e; }
            .metrica.rojo strong { color: #9f1239; }
            .metrica .progreso { margin-top: 6px; }
            tr.cumplido td { background: #ecfdf5; }
            .metrica em { color: #64748b; font-size: 8pt; font-style: normal; }
            .metrica small { display: block; margin-top: 2px; color: #64748b; font-size: 7pt; line-height: 1.3; }
            .subtabla { margin-top: 10px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
            .variables-baremo { border: 2px solid #0f766e; }
            .variables-baremo .seccion-titulo { background: #ecfdf5; color: #065f46; }
            .variables-baremo .seccion-titulo .numero { background: #a7f3d0; color: #065f46; }
            tr.variable-marcada td { background: #f0fdf4; }
            .tipo.ponderado { background: #d1fae5; color: #065f46; }
            .subtabla-titulo { display: flex; justify-content: space-between; gap: 10px; padding: 5px 8px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 8.5pt; color: #0b3b6f; overflow-wrap: anywhere; word-break: break-word; white-space: normal; break-after: avoid; page-break-after: avoid; }
            .subtabla-titulo span { color: #64748b; font-size: 8pt; white-space: nowrap; }
            .seccion-titulo > span:not(.numero):not(.conteo), .subtabla-titulo > strong, .metrica strong, .indicador strong, .campo dt, th, .fila .etiqueta { overflow-wrap: anywhere; word-break: break-word; white-space: normal; }
            table { width: 100%; border-collapse: collapse; }
            th, td { padding: 4px 6px; border-bottom: 1px solid #f1f5f9; text-align: left; vertical-align: top; }
            th { background: #fff; color: #64748b; font-size: 7pt; text-transform: uppercase; }
            td { font-size: 8pt; }
            td.centro { text-align: center; font-weight: 800; color: #059669; }
            td.mono { font-family: 'Courier New', monospace; font-weight: 700; color: #334155; }
            .tipo { display: inline-block; margin-top: 2px; padding: 1px 4px; border-radius: 3px; background: #dbeafe; color: #1e40af; font-size: 6.5pt; font-weight: 800; }
            tr { break-inside: avoid; page-break-inside: avoid; }
            .campos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px 12px; margin: 0; }
            .campo { padding-bottom: 5px; border-bottom: 1px solid #f1f5f9; break-inside: avoid; page-break-inside: avoid; }
            .campo dt { color: #64748b; font-size: 7pt; font-weight: 800; text-transform: uppercase; }
            .campo dd { margin: 2px 0 0; font-size: 8.5pt; font-weight: 600; overflow-wrap: anywhere; }
            .campo.vacio { grid-column: 1 / -1; color: #64748b; text-align: center; font-style: italic; }
            .aviso { margin: 0 0 8px; color: #92400e; font-size: 8pt; }
            .pie { display: flex; justify-content: space-between; gap: 12px; padding: 9px 16px; background: #f8fafc; border-top: 1px solid #e2e8f0; color: #64748b; font-size: 7.5pt; }
            @media screen { body { background: #e5e7eb; padding: 24px; } .reporte { max-width: 7.1in; margin: auto; box-shadow: 0 8px 30px #0002; } }
            @media print {
              html, body { width: 100%; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .reporte { border: 0; border-radius: 0; box-shadow: none; overflow: visible; }
              .seccion, .subtabla { overflow: visible; }
              .cabecera, .alerta, .seccion-titulo, .subtabla-titulo, .metrica, .badge, .progreso, .tipo, th, tr.cumplido td, tr.variable-marcada td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
              .cabecera, .alerta, .seccion-titulo, .subtabla-titulo { break-after: avoid; page-break-after: avoid; }
              thead { display: table-header-group; }
              tr, .campo, .indicador, .metrica, .fila { break-inside: avoid; page-break-inside: avoid; }
            }
          </style>
        </head>
        <body>
          <main class="reporte">
            <header class="cabecera">
              <div class="cabecera-izquierda">
                <div class="icono">▤</div>
                <div>
                  <h1>${escaparHtml(nombreActual)}</h1>
                  <p>Consejo Federal de Gobierno · SIGMPP Mérida · Reporte unitario de consulta</p>
                  <p><strong>${escaparHtml(codigoActual)}</strong> · ${escaparHtml(municipioActual)} · ${escaparHtml(comunaActual)}</p>
                </div>
              </div>
              <img class="logo" src="${logoEtiquetaUrl}" alt="Consejo Federal de Gobierno">
            </header>
            <div class="alerta ${tonoEstatus}">
              <div><span>Alerta de estatus</span><strong>${escaparHtml(alertaEstatus.etiqueta)}</strong></div>
            </div>
            <div class="contenido">
              ${indicadoresHtml}
              ${severidadHtml}
              <section class="seccion">
                <div class="seccion-titulo"><span class="numero">1</span><span>Identificación y Organización</span></div>
                <div class="cuerpo grid-tarjetas">
                  <div>
                    ${fila('Código de Proyecto:', codigoActual, 'mono')}
                    ${fila('Convocatoria / Consulta:', origenDato(expedienteVisible?.consulta || proyecto?.consulta || valorCampo(camposImpresion, 'CONSULTA')))}
                    ${fila('Estatus (Google Sheet):', estatusTexto)}
                    ${fila('Organización Ejecutora:', organizacionActual)}
                    ${fila('RIF Organización:', consejo?.rif || valorCampo(camposImpresion, 'RIF DE LA OBPP') || 'No registrado', 'mono')}
                  </div>
                  <div>
                    ${fila('Comuna / Circuito:', comunaActual)}
                    ${fila('Observaciones:', origenDato(expedienteVisible?.observaciones || valorCampo(camposImpresion, 'OBSERVACIONES'), 'Sin observaciones'))}
                    ${fila('Fuente de Información:', expedienteVisible?.editado_local ? 'Google Sheet + Modificaciones SIGMPP' : 'Google Sheet Oficial')}
                    ${fila('Editado por:', editorTexto(expedienteVisible?.actualizado_por), 'mono')}
                    ${fila('Última actualización:', ultimaModificacion, 'mono')}
                  </div>
                </div>
              </section>
              <section class="seccion">
                <div class="seccion-titulo"><span class="numero">2</span><span>Control Documental Google Sheet</span></div>
                <div class="cuerpo grid-tarjetas">
                  <div>
                    <div class="fila"><span class="etiqueta">Convenio Suscrito:</span><span class="valor">${badgeSiNo(expedienteVisible?.convenio || proyecto?.convenio || valorCampo(camposImpresion, 'CONVENIO'))}</span></div>
                    <div class="fila"><span class="etiqueta">Rendición de Cuentas:</span><span class="valor">${badgeSiNo(expedienteVisible?.rendicion || proyecto?.rendicion || valorCampo(camposImpresion, 'RENDICION'))}</span></div>
                    ${fila('Estatus Culminado:', origenDato(expedienteVisible?.culminado || valorCampo(camposImpresion, 'CULMINADO'), 'En ejecución / Pendiente'))}
                  </div>
                  <div>
                    ${fila('Expediente Digitalizado:', origenDato(expedienteVisible?.digitalizado || valorCampo(camposImpresion, 'DIGITALIZADO'), 'No'))}
                    ${fila('Incidencia Registrada:', origenDato(expedienteVisible?.incidencia || proyecto?.incidencia || valorCampo(camposImpresion, 'INCIDENCIA'), 'DOCUMENTACION COMPLETA'))}
                    ${fila('Baremo:', baremoResumen ? `${baremoResumen.porcentaje}% · ${baremoResumen.etiqueta}` : '—')}
                  </div>
                </div>
              </section>
              <div class="grid-tarjetas">
                <section class="seccion">
                  <div class="seccion-titulo"><span class="numero">3</span><span>Ubicación Territorial</span></div>
                  <div class="cuerpo">
                    ${fila('Estado:', 'Mérida')}
                    ${fila('Municipio:', municipioActual)}
                    ${fila('Parroquia:', proyecto?.parroquia || comuna?.parroquia_nombre || 'No indicada')}
                    ${fila('Sala de Gobierno Popular:', proyecto?.sala || 'Sala Municipal')}
                    ${fila('Comuna:', comunaActual)}
                  </div>
                </section>
                <section class="seccion">
                  <div class="seccion-titulo"><span class="numero">4</span><span>Seguimiento y Trazabilidad</span></div>
                  <div class="cuerpo">
                    ${fila('Estatus del Proyecto:', estatusTexto)}
                    ${proyecto ? fila('Carga Proyecto Excepcional:', proyecto.carga_excepcional ? 'Sí' : 'No') : ''}
                    ${fila('Avance Físico:', avanceTexto)}
                    ${fila('Fuente de Información:', expedienteVisible?.editado_local ? 'Google Sheet + Modificaciones SIGMPP' : 'Google Sheet Oficial')}
                    ${fila('Editado por:', editorTexto(expedienteVisible?.actualizado_por), 'mono')}
                    ${fila('Última actualización:', ultimaModificacion, 'mono')}
                  </div>
                </section>
              </div>
              ${baremoHtml}
              ${variablesBaremoHtml}
              <section class="seccion">
                <div class="seccion-titulo"><span class="numero">${baremoResumen ? 7 : 6}</span><span>Variables sincronizadas con Google Sheets</span><span class="conteo">${VARIABLES_SINCRONIZADAS.length} campos</span></div>
                <div class="cuerpo">
                  ${avisoCarga}
                  <dl class="campos">${camposHtml}</dl>
                </div>
              </section>
            </div>
            <footer class="pie">
              <span>SIGMPP Mérida · Integración de Expedientes y Google Sheet CFG 2026</span>
              <span>Generado: ${new Date().toLocaleString('es-VE')} · ${expedienteVisible?.actualizado_por ? `Editado por: ${escaparHtml(editorTexto(expedienteVisible.actualizado_por))}` : 'Fuente: SIGMPP / Google Sheet'}</span>
            </footer>
          </main>
          <script>
            const imprimir = () => setTimeout(() => { window.focus(); window.print(); }, 200);
            const logo = document.querySelector('.logo');
            if (logo && !logo.complete) logo.addEventListener('load', imprimir, { once: true });
            else imprimir();
            window.addEventListener('afterprint', () => window.close(), { once: true });
          </script>
        </body>
      </html>`);
    pagina.document.close();
    setError(null);
  }

  function aplicarPreset(inc: string, rend: string, conv: string) {
    setForm((f) => {
      const actualizarPorNombre = (campos: typeof f.campos, nombre: string, valor: string) => {
        const indice = campos.findIndex((campo) => normalizarNombreCampo(campo.campo) === normalizarNombreCampo(nombre));
        if (indice < 0) return campos;
        return campos.map((campo, i) => (i === indice ? { ...campo, valor } : campo));
      };
      let campos = actualizarPorNombre(f.campos, 'INCIDENCIA', inc);
      campos = actualizarPorNombre(campos, 'RENDICION', rend);
      campos = actualizarPorNombre(campos, 'CONVENIO', conv);
      return { ...f, incidencia: inc, rendicion: rend, convenio: conv, campos };
    });
  }

  function cambiarCampo(indice: number, valor: string) {
    setForm((f) => {
      const campos = f.campos.map((campo, i) => (i === indice ? { ...campo, valor } : campo));
      const encabezado = normalizarNombreCampo(campos[indice].campo);
      const primerIndice = campos.findIndex((campo) => normalizarNombreCampo(campo.campo) === encabezado);
      if (primerIndice !== indice) return { ...f, campos };
      const aliasPorEncabezado: Record<string, keyof typeof f> = {
        MUNICIPIO: 'municipio',
        CONSULTA: 'consulta',
        CODIGO: 'codigo',
        NOMBREDELPROYECTO: 'nombre_proyecto',
        COMUNA: 'comuna',
        ORGANIZACION: 'organizacion',
        ORGANIZACIONENTEEJECUTOR: 'organizacion',
        EXPEDIENTEDECONVENIO: 'convenio',
        EXPEDIENTEDERENDICION: 'rendicion',
        CONVENIO: 'convenio',
        RENDICION: 'rendicion',
        ESTATUS: 'estatus',
        INCIDENCIA: 'incidencia',
        OBSERVACIONES: 'observaciones',
        CULMINADO: 'culminado',
        DIGITALIZADO: 'digitalizado',
        ANALISTAQUEREALIZOACTUALIZACIONDEDATOS: 'analista_actualizacion',
        FECHADEULTIMAACTUALIZACION: 'fecha_ultima_actualizacion',
        QUEDATOSSEACTUALIZARON: 'datos_actualizados',
      };
      const alias = aliasPorEncabezado[encabezado];
      return { ...f, campos, ...(alias ? { [alias]: valor } : {}) };
    });
  }

  function copiarFicha() {
    const texto = `=== FICHA TÉCNICA Y EXPEDIENTE CFG - ESTADO MÉRIDA ===
CÓDIGO: ${form.codigo}
PROYECTO: ${form.nombre_proyecto}
CONSULTA: ${form.consulta}
MUNICIPIO: ${form.municipio}
COMUNA: ${form.comuna}
ORGANIZACIÓN: ${form.organizacion}
CONVENIO: ${form.convenio}
RENDICIÓN: ${form.rendicion}
ESTATUS: ${form.estatus}
INCIDENCIA EN GOOGLE SHEET: ${form.incidencia || 'DOCUMENTACIÓN COMPLETA'}
OBSERVACIONES: ${form.observaciones}
CULMINADO: ${form.culminado || 'NO'}
DIGITALIZADO: ${form.digitalizado || 'NO'}
ANALISTA QUE REALIZÓ ACTUALIZACIÓN: ${form.analista_actualizacion || valorCampo(form.campos, 'ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS') || '—'}
FECHA DE ÚLTIMA ACTUALIZACIÓN: ${form.fecha_ultima_actualizacion || valorCampo(form.campos, 'FECHA DE ULTIMA ACTUALIZACIÓN') || '—'}
QUÉ DATOS SE ACTUALIZARON: ${form.datos_actualizados || valorCampo(form.campos, 'QUE DATOS SE ACTUALIZARON') || '—'}
${expedienteVisible?.actualizado_en ? `ÚLTIMA ACTUALIZACIÓN: ${new Date(expedienteVisible.actualizado_en).toLocaleString('es-VE')}` : ''}
======================================================`;
    navigator.clipboard.writeText(texto).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    });
  }

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-slate-900/60 p-3 backdrop-blur-sm sm:p-4">
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Encabezado Principal */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cfg-800 text-gold shadow-sm">
              <FileSpreadsheet size={22} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-cfg-100 px-2 py-0.5 font-mono text-[11px] font-bold text-cfg-900">
                  {codigoActual}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${sevStyle.bg} ${sevStyle.text} border ${sevStyle.border}`}
                >
                  <SevIcon size={11} />
                  {expedienteVisible?.severidad_label || 'Expediente Verificado'}
                </span>
                {expedienteVisible?.editado_local && (
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[9px] font-bold text-blue-700">
                    Sincronizado / Editado
                  </span>
                )}
              </div>
              <h2 className="mt-1 line-clamp-2 text-sm font-bold text-cfg-900 sm:text-base">
                {nombreActual}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {(expedienteVisible || proyecto) && (
              <button
                type="button"
                onClick={() => imprimirReporteUnitario()}
                className="flex items-center gap-1.5 rounded-lg border border-cfg-700 bg-cfg-800 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cfg-700"
                title="Imprimir reporte unitario con estatus y datos de la hoja de consulta"
              >
                <Printer size={13} />
                <span>Imprimir reporte</span>
              </button>
            )}
            {expedienteVisible && puedeEditarExpediente && (
              <button
                type="button"
                onClick={descargarEtiqueta}
                className="flex items-center gap-1.5 rounded-lg border border-cfg-700 bg-white px-3 py-1.5 text-xs font-semibold text-cfg-800 transition hover:bg-cfg-50"
                title="Imprimir o guardar la etiqueta del expediente como PDF"
              >
                <Download size={13} />
                <span>Descargar etiqueta</span>
              </button>
            )}
            {expedienteVisible && puedeEditarExpediente && (
              <button
                type="button"
                onClick={descargarEtiquetaNuevoBaremo}
                className="flex items-center gap-1.5 rounded-lg border border-cfg-700 bg-white px-3 py-1.5 text-xs font-semibold text-cfg-800 transition hover:bg-cfg-50"
                title="Imprimir o guardar la etiqueta con los 24 requisitos del baremo de control"
              >
                <Download size={13} />
                <span>Descargar etiqueta nuevo baremo</span>
              </button>
            )}
            <button
              type="button"
              onClick={copiarFicha}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              title="Copiar ficha completa"
            >
              {copiado ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
              <span>{copiado ? 'Copiado' : 'Copiar'}</span>
            </button>

            {puedeEditarExpediente && (
              <button
                type="button"
                onClick={() => setEditando((v) => !v)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  editando
                    ? 'border border-slate-300 bg-slate-200 text-slate-700'
                    : 'bg-cfg-800 text-white hover:bg-cfg-700'
                }`}
              >
                {editando ? <X size={13} /> : <Pencil size={13} />}
                <span>{editando ? 'Cancelar edición' : 'Editar variables del expediente'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            >
              <X size={17} />
            </button>
          </div>
        </header>

        {(expedienteVisible || proyecto) && (
          <section
            role="status"
            aria-live={alertaEstatus.parpadea ? 'assertive' : 'polite'}
            className={`mx-5 mt-3 flex items-center justify-center gap-3 rounded-xl border-2 px-4 py-4 text-center shadow-sm sm:py-5 ${
              alertaEstatus.clase
            } ${alertaEstatus.parpadea ? 'estatus-alerta-parpadeante' : ''}`}
          >
            <IconoAlertaEstatus size={30} strokeWidth={2.5} className="shrink-0 sm:h-9 sm:w-9" />
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.2em] sm:text-sm">ALERTA DE ESTATUS</p>
              <p className="mt-1 break-words text-xl font-black uppercase leading-tight sm:text-2xl">
                {alertaEstatus.etiqueta}
              </p>
            </div>
          </section>
        )}

        {/* Mensajes de Éxito / Error */}
        {error && (
          <div className="mx-5 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
        {exito && (
          <div className="mx-5 mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            <CheckCircle2 size={14} className="text-emerald-600" />
            {exito}
          </div>
        )}

        {/* Contenedor desplazable con todos los campos */}
        <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">
          {editando && puedeEditarExpediente ? (
            /* FORMULARIO DE EDICIÓN BIDIRECCIONAL CON GOOGLE SHEET */
            <form onSubmit={guardarCambios} className="space-y-4">
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Edición completa del expediente ({form.campos.length} variables):</p>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  Edite cada columna publicada, en el mismo orden del Google Sheet. Los cambios se guardan en SIGMPP;
                  la sincronización remota requiere un webhook configurado.
                </p>
                {/* Presets Rápidos */}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900">Presets rápidos:</span>
                  <button
                    type="button"
                    onClick={() => aplicarPreset('DOCUMENTACION COMPLETA', 'SI', 'SI')}
                    className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700 shadow-xs hover:bg-emerald-50"
                  >
                    ✓ Documentación Completa
                  </button>
                  <button
                    type="button"
                    onClick={() => aplicarPreset('FALTA RENDICION', 'NO', 'SI')}
                    className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-rose-700 shadow-xs hover:bg-rose-50"
                  >
                    ⚠ Falta Rendición
                  </button>
                  <button
                    type="button"
                    onClick={() => aplicarPreset('SELLO EN CONVENIO', 'SI', 'SI')}
                    className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-700 shadow-xs hover:bg-amber-50"
                  >
                    ✎ Sello en Convenio
                  </button>
                  <button
                    type="button"
                    onClick={() => aplicarPreset('ENVIAR A DT - DOCUMENTACION COMPLETA', 'SI', 'SI')}
                    className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-blue-700 shadow-xs hover:bg-blue-50"
                  >
                    ↗ Enviar a DT
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <h3 className="text-xs font-bold text-cfg-900">Trazabilidad de la edición</h3>
                <p className="mt-1 text-[10px] text-slate-500">
                  Datos de control de la última modificación. El editor se toma de la sesión autenticada y no se puede editar.
                </p>
                <dl className="mt-2 grid gap-2 text-[11px] sm:grid-cols-3">
                  <div className="min-w-0">
                    <dt className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">Editado por</dt>
                    <dd className="mt-0.5 break-words font-semibold text-slate-800">
                      {editorTexto(expedienteVisible?.actualizado_por)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">Última actualización</dt>
                    <dd className="mt-0.5 break-words font-mono text-[10px] text-slate-700">{actualizacionTexto}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">Fuente del dato</dt>
                    <dd className="mt-0.5 break-words font-medium text-slate-700">
                      {expedienteVisible?.editado_local ? 'Google Sheet + Modificaciones SIGMPP' : 'Google Sheet Oficial'}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Consulta Popular / Convocatoria
                  </span>
                  <input
                    value={form.consulta}
                    onChange={(e) => setForm((f) => ({ ...f, consulta: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-cfg-600 focus:outline-none"
                    placeholder="01 Proyectos de Consulta Popular 2024-01"
                  />
                </label>

                <label className="block sm:col-span-2 lg:col-span-3">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Incidencia en Google Sheet (Detalle)
                  </span>
                  <div className="space-y-1.5">
                    <select
                      value={INCIDENCIAS_COMUNES.includes(form.incidencia) ? form.incidencia : '__OTRO__'}
                      onChange={(e) => {
                        if (e.target.value !== '__OTRO__') {
                          setForm((f) => ({ ...f, incidencia: e.target.value }));
                        }
                      }}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800"
                    >
                      <option value="">Seleccione incidencia común o escriba abajo...</option>
                      {INCIDENCIAS_COMUNES.map((inc) => (
                        <option key={inc} value={inc}>
                          {inc}
                        </option>
                      ))}
                      <option value="__OTRO__">Otra incidencia (escribir texto libre)</option>
                    </select>
                    <input
                      value={form.incidencia}
                      onChange={(e) => setForm((f) => ({ ...f, incidencia: e.target.value }))}
                      placeholder="Escriba detalle de la incidencia..."
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-cfg-600 focus:outline-none"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Culminado
                  </span>
                  <select
                    value={form.culminado}
                    onChange={(e) => setForm((f) => ({ ...f, culminado: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800"
                  >
                    <option value="">No indicado</option>
                    <option value="SI">SI</option>
                    <option value="NO">NO</option>
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Digitalizado
                  </span>
                  <select
                    value={form.digitalizado}
                    onChange={(e) => setForm((f) => ({ ...f, digitalizado: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800"
                  >
                    <option value="">No indicado</option>
                    <option value="SI">SI</option>
                    <option value="NO">NO</option>
                  </select>
                </label>
              </div>

              <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="mb-3">
                  <h3 className="text-xs font-bold text-cfg-900">Variables sincronizadas con Google Sheets</h3>
                  <p className="mt-1 text-[10px] text-slate-500">
                    Las {variablesEdicion.length} variables definidas se leen y se escriben en la hoja de cálculo.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {variablesEdicion.map((variable) => {
                    const indice = indiceVariableSincronizada(form.campos, variable);
                    const valor = valorVariableSincronizada(form, variable);
                    const onChange = (nuevoValor: string) => {
                      if (indice >= 0) {
                        cambiarCampo(indice, nuevoValor);
                      } else {
                        setForm((f) => ({ ...f, [variable.campo]: nuevoValor }));
                      }
                    };
                    const textoLargo = ['nombre_proyecto', 'organizacion', 'observaciones', 'datos_actualizados'].includes(variable.campo);
                    return (
                      <label key={variable.etiqueta} className="block">
                        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          {variable.etiqueta}
                        </span>
                        {variable.campo === 'municipio' ? (
                          <select
                            value={valor}
                            onChange={(event) => onChange(event.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-cfg-600 focus:outline-none"
                          >
                            <option value="">Seleccione municipio...</option>
                            {(municipios || []).map((municipio) => (
                              <option key={municipio.id} value={municipio.nombre}>
                                {municipio.nombre}
                              </option>
                            ))}
                            {valor && !(municipios || []).some((municipio) => municipio.nombre === valor) && (
                              <option value={valor}>{valor}</option>
                            )}
                          </select>
                        ) : textoLargo ? (
                          <textarea
                            value={valor}
                            onChange={(event) => onChange(event.target.value)}
                            rows={2}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-cfg-600 focus:outline-none"
                          />
                        ) : (
                          <input
                            type="text"
                            value={valor}
                            onChange={(event) => onChange(event.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-cfg-600 focus:outline-none"
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              </section>

              <div>
                <SelectorBaremo
                  valores={baremoNuevoValores}
                  onChange={setBaremoNuevoValores}
                  titulo="Nuevo Baremo 2026"
                  destacado
                />
                <p className="mt-2 text-[10px] text-slate-500">
                  Los valores se guardan en SIGMPP y se envían a Google Sheets al pulsar “Guardar variables sincronizadas”.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setEditando(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-cfg-700 disabled:opacity-60"
                >
                  {guardando ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  <span>{guardando ? 'Guardando...' : 'Guardar variables sincronizadas'}</span>
                </button>
              </div>
            </form>
          ) : (
            /* VISTA DE EXTRACCIÓN DETALLADA POR CAMPOS */
            <div className="space-y-4">
              {form.campos.length > 0 && (
                <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-card">
                  <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <h3 className="text-xs font-bold text-cfg-900">Indicadores de la hoja de proyecto</h3>
                    <span className="text-[10px] text-slate-500">{form.campos.length} variables</span>
                  </header>
                  {camposResumen.length > 0 && (
                    <dl className="mt-3 grid gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                      {camposResumen.map((campo) => (
                        <div key={campo.etiqueta} className="min-w-0 border-l-2 border-cfg-300 pl-2.5">
                          <dt className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                            {campo.etiqueta}
                          </dt>
                          <dd className="mt-1 break-words text-xs font-semibold text-slate-800">
                            {campo.valor}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {camposDocumentales.length > 0 && (
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <div className="flex items-center justify-between gap-3 text-[10px]">
                        <span className="font-semibold text-slate-600">Recaudos marcados como consignados</span>
                        <span className="font-bold tabular-nums text-slate-800">
                          {recaudosConsignados} / {camposDocumentales.length}
                        </span>
                      </div>
                      <div
                        className="mt-2 h-2 overflow-hidden rounded-sm bg-slate-100"
                        role="progressbar"
                        aria-label="Recaudos consignados"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(porcentajeRecaudos)}
                      >
                        <div
                          className="h-full rounded-sm bg-emerald-600 transition-[width]"
                          style={{ width: `${porcentajeRecaudos}%` }}
                        />
                      </div>
                    </div>
                  )}
                </section>
              )}
              {/* Sección Alerta de Incidencia si existe */}
              {severidad !== 'SOLVENTE' && (
                <div className={`rounded-xl border ${sevStyle.border} ${sevStyle.bg} p-3.5 shadow-xs`}>
                  <div className="flex items-start gap-2.5">
                    <SevIcon className={`mt-0.5 shrink-0 ${sevStyle.text}`} size={18} />
                    <div className="flex-1">
                      <p className={`text-xs font-bold uppercase tracking-wide ${sevStyle.text}`}>
                        {expedienteVisible?.severidad_label || 'Incidencia Detectada en Google Sheet'}
                      </p>
                      <p className="mt-1 text-xs font-medium text-slate-800">
                        {expedienteVisible?.incidencia || 'Requiere revisión de recaudos o rendición.'}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
                        <span className="rounded bg-white/70 px-2 py-0.5 font-semibold text-slate-700">
                          Convenio: {expedienteVisible?.convenio || 'NO REGISTRADO'}
                        </span>
                        <span className="rounded bg-white/70 px-2 py-0.5 font-semibold text-slate-700">
                          Rendición: {expedienteVisible?.rendicion || 'PENDIENTE'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditando(true)}
                          className="font-bold underline hover:opacity-80"
                        >
                          Resolver / Subsanar incidencia desde el sistema →
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Grid de Campos Extraídos */}
              <div className="grid gap-3 md:grid-cols-2">
                {/* 1. Identificación y Registro */}
                <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-card">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-xs font-bold text-cfg-900">
                    <FileText size={14} className="text-cfg-700" />
                    <span>1. Identificación y Organización</span>
                  </div>
                  <dl className="mt-3 divide-y divide-slate-100 text-xs">
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Código de Proyecto:</dt>
                      <dd className="font-mono font-bold text-cfg-900">{codigoActual}</dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Convocatoria / Consulta:</dt>
                      <dd className="font-medium text-slate-800">{form.consulta || 'Consulta Popular'}</dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Estatus (Google Sheet):</dt>
                      <dd className="font-medium text-slate-800">{form.estatus || 'No indicado'}</dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Observaciones:</dt>
                      <dd className="min-w-0 max-w-[240px] whitespace-pre-wrap break-words text-right font-medium text-slate-800 [overflow-wrap:anywhere]">
                        {form.observaciones || 'Sin observaciones'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Organización Ejecutora:</dt>
                      <dd className="min-w-0 max-w-[240px] break-words text-right font-medium text-slate-800 [overflow-wrap:anywhere]">
                        {organizacionActual}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">RIF Organización:</dt>
                      <dd className="font-mono text-slate-800">{consejo?.rif || 'No registrado'}</dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Comuna / Circuito:</dt>
                      <dd className="font-medium text-slate-800">{comunaActual}</dd>
                    </div>
                  </dl>
                </div>

                {/* 2. Control Documental Google Sheet */}
                <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-card">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-xs font-bold text-cfg-900">
                    <FileCheck size={14} className="text-cfg-700" />
                    <span>2. Control Documental Google Sheet</span>
                  </div>
                  <dl className="mt-3 divide-y divide-slate-100 text-xs">
                    <div className="flex items-center justify-between py-1.5">
                      <dt className="text-slate-500">Convenio Suscrito:</dt>
                      <dd>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            form.convenio === 'SI'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {form.convenio || 'NO INDICADO'}
                        </span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <dt className="text-slate-500">Rendición de Cuentas:</dt>
                      <dd>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                            form.rendicion === 'SI'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-orange-50 text-orange-700'
                          }`}
                        >
                          {form.rendicion || 'NO INDICADO'}
                        </span>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <dt className="text-slate-500">Estatus Culminado:</dt>
                      <dd className="font-medium text-slate-800">{form.culminado || 'En ejecución / Pendiente'}</dd>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <dt className="text-slate-500">Expediente Digitalizado:</dt>
                      <dd className="font-medium text-slate-800">{form.digitalizado || 'No'}</dd>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <dt className="text-slate-500">Incidencia Registrada:</dt>
                      <dd className="max-w-[220px] text-right font-medium text-slate-800">
                        {form.incidencia || 'DOCUMENTACION COMPLETA'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* 3. Ubicación y Geografía Política */}
                <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-card">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-xs font-bold text-cfg-900">
                    <MapPin size={14} className="text-cfg-700" />
                    <span>3. Ubicación Territorial</span>
                  </div>
                  <dl className="mt-3 divide-y divide-slate-100 text-xs">
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Estado:</dt>
                      <dd className="font-semibold text-slate-800">Mérida</dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Municipio:</dt>
                      <dd className="font-semibold text-slate-800">{municipioActual}</dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Parroquia:</dt>
                      <dd className="font-medium text-slate-800">
                        {proyecto?.parroquia || comuna?.parroquia_nombre || 'No indicada'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Sala de Gobierno Popular:</dt>
                      <dd className="font-medium text-slate-800">{proyecto?.sala || 'Sala Municipal'}</dd>
                    </div>
                  </dl>
                </div>

                {/* 4. Seguimiento Físico y Financiero */}
                <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-card">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5 text-xs font-bold text-cfg-900">
                    <Landmark size={14} className="text-cfg-700" />
                    <span>4. Seguimiento y Trazabilidad</span>
                  </div>
                  <dl className="mt-3 divide-y divide-slate-100 text-xs">
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Estatus del Proyecto:</dt>
                      <dd className="font-bold text-cfg-900">{form.estatus || 'REGISTRADO'}</dd>
                    </div>
                    {proyecto && (
                      <div className="flex justify-between py-1.5">
                        <dt className="text-slate-500">Carga de Proyecto Excepcional:</dt>
                        <dd className="font-semibold text-slate-800">
                          {proyecto.carga_excepcional ? 'Sí' : 'No'}
                        </dd>
                      </div>
                    )}
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Avance Físico:</dt>
                      <dd className="font-bold text-emerald-700">
                        {proyecto?.avance_pct !== undefined && proyecto?.avance_pct !== null
                          ? `${proyecto.avance_pct}%`
                          : form.culminado === 'SI'
                            ? '100%'
                            : 'En proceso'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Fuente de Información:</dt>
                      <dd className="font-medium text-slate-600">
                        {expedienteVisible?.editado_local ? 'Google Sheet + Modificaciones SIGMPP' : 'Google Sheet Oficial'}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Editado por:</dt>
                      <dd className="break-words text-right font-medium text-slate-600">
                        {editorTexto(expedienteVisible?.actualizado_por)}
                      </dd>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <dt className="text-slate-500">Última actualización:</dt>
                      <dd className="text-right font-mono text-[10px] text-slate-600">{actualizacionTexto}</dd>
                    </div>
                  </dl>

                  {proyecto && onSeguimiento && (
                    <button
                      type="button"
                      onClick={() => onSeguimiento(proyecto)}
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-cfg-700 bg-cfg-50 px-3 py-1.5 text-xs font-semibold text-cfg-800 transition hover:bg-cfg-100"
                    >
                      <FolderKanban size={13} />
                      <span>Abrir panel de seguimiento físico y desembolsos</span>
                    </button>
                  )}
                </div>

                {/* 5. Control de Actualización de Datos (Google Sheet) */}
                <div className="rounded-xl border border-blue-200/80 bg-blue-50/30 p-4 shadow-card md:col-span-2">
                  <div className="flex items-center justify-between border-b border-blue-100 pb-2.5 text-xs font-bold text-cfg-900">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet size={15} className="text-cfg-700" />
                      <span>5. Control de Actualización de Datos (Google Sheet)</span>
                    </div>
                    {puedeEditarExpediente && !editando && (
                      <button
                        type="button"
                        onClick={() => setEditando(true)}
                        className="flex items-center gap-1 text-[11px] font-semibold text-cfg-700 underline hover:text-cfg-900"
                      >
                        <Pencil size={11} />
                        <span>Editar campos</span>
                      </button>
                    )}
                  </div>
                  <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
                    <div className="rounded-lg border border-slate-200/80 bg-white p-2.5">
                      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Analista que realizó actualización
                      </dt>
                      <dd className="mt-1 break-words font-semibold text-slate-800">
                        {form.analista_actualizacion ||
                          valorCampo(form.campos, 'ANALISTA QUE REALIZO ACTUALIZACIÓN DE DATOS') ||
                          '—'}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200/80 bg-white p-2.5">
                      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Fecha de última actualización
                      </dt>
                      <dd className="mt-1 font-mono font-semibold text-slate-800">
                        {form.fecha_ultima_actualizacion ||
                          valorCampo(form.campos, 'FECHA DE ULTIMA ACTUALIZACIÓN') ||
                          '—'}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-slate-200/80 bg-white p-2.5">
                      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Qué datos se actualizaron
                      </dt>
                      <dd className="mt-1 whitespace-pre-wrap break-words font-medium text-slate-800 [overflow-wrap:anywhere]">
                        {form.datos_actualizados ||
                          valorCampo(form.campos, 'QUE DATOS SE ACTUALIZARON') ||
                          '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-card">
                <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cfg-100 text-cfg-800"><ClipboardCheck size={16} /></span>
                    <div>
                      <h3 className="text-xs font-bold text-cfg-900">Medición de expediente de rendición (Baremo CFG)</h3>
                      <p className="text-[10px] text-slate-500">Seguimiento por ítems ponderados según "Baremo de Control Expediente de Rendición".</p>
                    </div>
                  </div>
                  {proyectoId && puedeEditarExpediente && (
                    <div className="flex items-center gap-2">
                      {baremoEdit ? (
                        <>
                          <button type="button" onClick={() => { setBaremoItems((baremoData?.items ?? []).map((i) => ({ ...i }))); setBaremoEdit(false); setBaremoMsg(null); }} className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">Cancelar</button>
                          <button type="button" onClick={() => guardarBaremo.mutate()} disabled={guardarBaremo.isPending} className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-cfg-700 disabled:opacity-60">
                            {guardarBaremo.isPending ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />} Guardar medición
                          </button>
                        </>
                      ) : (
                        <button type="button" onClick={() => { setBaremoMsg(null); setBaremoEdit(true); }} className="flex items-center gap-1.5 rounded-lg border border-cfg-700 bg-cfg-50 px-3 py-1.5 text-[11px] font-semibold text-cfg-800 hover:bg-cfg-100"><Pencil size={12} /> Editar checklist</button>
                      )}
                    </div>
                  )}
                </header>

                {!proyectoId && !baremoResumen ? (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-600">Sin datos de Google Sheet para calcular el baremo de este expediente.</p>
                ) : proyectoId && baremoQuery.isLoading ? (
                  <div className="flex items-center gap-2 px-1 py-6 text-xs text-slate-500"><Loader2 size={14} className="animate-spin" /> Cargando medición…</div>
                ) : proyectoId && baremoQuery.isError ? (
                  <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{apiError(baremoQuery.error)}</p>
                ) : baremoResumen ? (
                  <div className="mt-3 space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Puntaje ponderado</p>
                        <p className="mt-1 text-2xl font-black text-cfg-900">{baremoResumen.porcentaje}%</p>
                        <p className="text-[10px] text-slate-600">{baremoResumen.peso_cumplido} / {baremoResumen.peso_total} pts</p>
                        <div className="mt-2 h-2 overflow-hidden rounded bg-slate-200"><div className={`h-full rounded ${baremoResumen.color === 'emerald' || baremoResumen.color === 'green' ? 'bg-emerald-500' : baremoResumen.color === 'amber' ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${Math.min(100, baremoResumen.porcentaje)}%` }} /></div>
                      </div>
                      <div className={`rounded-xl border p-3 ${baremoResumen.color === 'emerald' || baremoResumen.color === 'green' ? 'border-emerald-200 bg-emerald-50' : baremoResumen.color === 'amber' ? 'border-amber-200 bg-amber-50' : 'border-rose-200 bg-rose-50'}`}>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">Estatus según baremo</p>
                        <p className={`mt-1 text-sm font-black ${baremoResumen.color === 'emerald' || baremoResumen.color === 'green' ? 'text-emerald-800' : baremoResumen.color === 'amber' ? 'text-amber-900' : 'text-rose-800'}`}>{baremoResumen.etiqueta}</p>
                        <p className="mt-1 text-[10px] leading-snug text-slate-700">{baremoResumen.accion}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Ítems cumplidos</p>
                        <p className="mt-1 text-xl font-bold text-slate-800">{baremoResumen.items_cumplidos} <span className="text-sm font-medium text-slate-500">/ {baremoResumen.items_total}</span></p>
                        <p className="text-[10px] text-slate-600">Ponderados + control + opcionales</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Controles</p>
                        <p className="mt-1 text-xl font-bold text-slate-800">{baremoResumen.controles_cumplidos} <span className="text-sm font-medium text-slate-500">/ {baremoResumen.controles_total}</span></p>
                        <p className="text-[10px] text-slate-600">Requisitos de control marcados</p>
                      </div>
                    </div>

                    {baremoMsg && (
                      <div className={`rounded-lg px-3 py-2 text-xs ${guardarBaremo.isError ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`}>{baremoMsg}</div>
                    )}

                    {([['FINANCIAMIENTO', 'Requisitos para el financiamiento', baremoSecciones.financiamiento], ['RENDICION', 'Requisitos para la rendición de cuentas', baremoSecciones.rendicion]] as const).map(([sec, titulo, items]) => (
                      <div key={sec} className="rounded-lg border border-slate-200">
                        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2">
                          <h4 className="text-[11px] font-bold text-cfg-900">{titulo}</h4>
                          <span className="text-[10px] font-semibold text-slate-500">{items.filter((i) => i.cumple).length}/{items.length} completos</span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-white text-[10px] uppercase tracking-wide text-slate-500">
                              <tr>
                                <th className="px-3 py-2 w-10">OK</th>
                                <th className="px-3 py-2 w-14">N°</th>
                                <th className="px-3 py-2">Documento</th>
                                <th className="px-3 py-2 w-28">Fuente</th>
                                <th className="px-3 py-2 w-20">Peso</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {items.map((item) => (
                                <tr key={item.key} className={item.cumple ? 'bg-emerald-50/40' : ''}>
                                  <td className="px-3 py-2 text-center">
                                    {baremoEdit ? (
                                      <input type="checkbox" checked={item.cumple} onChange={(e) => setBaremoItems((prev) => prev.map((p) => p.key === item.key ? { ...p, cumple: e.target.checked } : p))} className="h-4 w-4 accent-emerald-600" />
                                    ) : item.cumple ? <CheckCircle2 size={15} className="inline text-emerald-600" /> : <span className="inline-block h-3.5 w-3.5 rounded-full border border-slate-300" />}
                                  </td>
                                  <td className="px-3 py-2 font-mono font-bold text-slate-700">{item.numero}</td>
                                  <td className="px-3 py-2">
                                    <p className={`font-medium ${item.cumple ? 'text-slate-800' : 'text-slate-700'}`}>{item.nombre}</p>
                                    <span className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[9px] font-bold ${item.tipo === 'PONDERADO' ? 'bg-cfg-100 text-cfg-800' : item.tipo === 'CONTROL' ? 'bg-slate-200 text-slate-700' : 'bg-blue-100 text-blue-700'}`}>{item.tipo === 'PONDERADO' ? 'PONDERADO' : item.tipo === 'CONTROL' ? 'CONTROL' : 'OPCIONAL'}</span>
                                  </td>
                                  <td className="px-3 py-2 text-slate-600">{item.fuente}</td>
                                  <td className="px-3 py-2 font-semibold text-slate-800">{item.peso > 0 ? `${item.peso}%` : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}

                    <p className="text-[10px] text-slate-500"><BarChart3 size={11} className="mr-1 inline" />Escala: 100% Completo · 80–95% Aprobado · 50–75% En proceso de regularización · ≤45% Alerta/Rechazado. Ítem 9 y controles sin peso no suman al porcentaje (regla automática aplicada).</p>
                  </div>
                ) : null}
              </section>

              {(expedienteVisible?.campos?.length || form.campos.length) ? (
                <section className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-card">
                  <div className="border-b border-slate-100 pb-2.5">
                    <h3 className="text-xs font-bold text-cfg-900">Variables sincronizadas con Google Sheets</h3>
                    <p className="mt-1 text-[10px] text-slate-500">
                      Valores leídos de las 10 columnas definidas para la sincronización.
                    </p>
                  </div>
                  <dl className="mt-3 grid gap-x-5 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                    {VARIABLES_SINCRONIZADAS.map((variable) => (
                      <div key={variable.etiqueta} className="min-w-0 border-b border-slate-50 pb-1.5">
                        <dt className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                          {variable.etiqueta}
                        </dt>
                        <dd className="mt-0.5 break-words text-[11px] text-slate-800 [overflow-wrap:anywhere]">
                          {valorVariableSincronizada({ ...(expedienteVisible ?? form), campos: expedienteVisible?.campos ?? form.campos }, variable) || '—'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null}
            </div>
          )}
        </div>

        {/* Pie de la ventana */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <p className="text-[10px] text-slate-500">
            SIGMPP Mérida · Integración de Expedientes y Google Sheet CFG 2026
          </p>
          <div className="flex items-center gap-2">
            {!editando && puedeEditarExpediente && (
              <button
                type="button"
                onClick={() => setEditando(true)}
                className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-cfg-700"
              >
                <Pencil size={13} />
                <span>Editar este expediente</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Cerrar ventana
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
