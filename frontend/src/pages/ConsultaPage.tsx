import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Eye,
  FileSearch,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Printer,
  RefreshCw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { CreateProjectModal } from '../components/CreateProjectModal';
import { MapPanel } from '../components/MapPanel';
import { ExpedienteVentanaModal } from '../components/ExpedienteVentanaModal';
import { GoogleSheetSyncModal } from '../components/GoogleSheetSyncModal';
import { SeguimientoModal } from '../components/SeguimientoModal';
import { api, apiError } from '../lib/api';
import { escapeHtml } from '../lib/format';
import {
  COLUMNAS_TABLA_EXPEDIENTES,
  claseEstatusSincronizado,
  valorVariableSincronizada,
} from '../lib/variablesSincronizadas';
import type {
  AlcanceTerritorial,
  ExpedienteGoogleSheet,
  Municipio,
  ObjetivoMapa,
  Proyecto,
} from '../types';

type Resultado = {
  tipo: 'comuna' | 'consejo_comunal' | 'circuito_comunal';
  comuna?: {
    id: string;
    codigo: string;
    nombre: string;
    parroquia_nombre: string;
    municipio_nombre: string;
    municipio_id?: number;
  } | null;
  consejo?: any | null;
  proyectos: any[];
  expedientes?: ExpedienteGoogleSheet[];
};

const ESTATUS_OPCIONES = [
  'VIGENTE',
  'VENCIDO',
  'RENOVADO_2026',
  'HISTORICO',
  'EN_TRAMITE',
  'OTRO',
];

const ROLES_CON_SHEET = [
  'SUPER_ADMIN',
  'ADMIN_CFG',
  'CONSULTOR_ESTADAL',
  'CONSULTOR_MUNICIPAL',
  'CONSULTOR_COMUNAL',
];

const VALORES_NO_APLICABLES = new Set(['NO APLICA', 'NO APLICA.', 'N/A', 'NA', '-']);

function valorAlcanceMapa(valor: string | null | undefined): string | null {
  const limpio = (valor ?? '').trim();
  if (!limpio || VALORES_NO_APLICABLES.has(limpio.toUpperCase())) return null;
  return limpio;
}

export function ConsultaPage() {
  const { user } = useAuth();
  const puedeAdministrar = user?.rol === 'SUPER_ADMIN';
  const puedeVerTodo = puedeAdministrar || user?.rol === 'ADMIN_CFG';
  const puedeEditarExpediente = puedeVerTodo;
  const puedeConsultarExpedientes = Boolean(user);
  const puedeUsarSheet = Boolean(user && ROLES_CON_SHEET.includes(user.rol));
  const puedeVerMapa = puedeUsarSheet;
  const queryClient = useQueryClient();
  const [termino, setTermino] = useState('');
  const [q, setQ] = useState('');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);
  const [seleccionado, setSeleccionado] = useState<Proyecto | null>(null);

  // Estados de ventana y sincronización
  const [ventanaAbierta, setVentanaAbierta] = useState(false);
  const [ventanaExpediente, setVentanaExpediente] = useState<ExpedienteGoogleSheet | null>(null);
  const [ventanaProyecto, setVentanaProyecto] = useState<Proyecto | null>(null);
  const [ventanaImpresion, setVentanaImpresion] = useState<Window | null>(null);
  const [impresionAutomatica, setImpresionAutomatica] = useState(false);
  const [syncModalAbierto, setSyncModalAbierto] = useState(false);
  const [objetivoMapa, setObjetivoMapa] = useState<ObjetivoMapa | null>(null);
  const [focoObjetivoMapa, setFocoObjetivoMapa] = useState(0);
  const [avisoActualizacion, setAvisoActualizacion] = useState<string | null>(null);

  const municipiosQuery = useQuery<Municipio[]>({
    queryKey: ['municipios'],
    queryFn: async () => (await api.get<Municipio[]>('/territorio/municipios')).data,
  });

  const municipios = useMemo(() => {
    const lista = municipiosQuery.data ?? [];
    if (user?.rol === 'COORDINADOR_MUNICIPAL' && user?.municipio_id) {
      return lista.filter((m) => m.id === user.municipio_id);
    }
    return lista;
  }, [municipiosQuery.data, user]);

  const alcanceMapa = useMemo<AlcanceTerritorial | null>(() => {
    if (!puedeVerMapa || !user || puedeVerTodo) return null;
    const alcance = user.alcance;
    if (!alcance) return null;
    return {
      municipio_id: alcance.municipio_id ?? null,
      municipio_nombre: valorAlcanceMapa(alcance.municipio_nombre),
      circuito_comunal: valorAlcanceMapa(alcance.circuito_comunal),
      comuna: valorAlcanceMapa(alcance.comuna),
    };
  }, [puedeVerMapa, puedeVerTodo, user]);

  async function buscar(e: React.FormEvent, terminoForzado?: string) {
    e.preventDefault();
    const term = (terminoForzado ?? termino).trim();
    if (term.length < 2) {
      setError('Ingrese al menos 2 caracteres');
      return;
    }
    setError(null);
    setAvisoActualizacion(null);
    setBuscando(true);
    setResultado(null);
    setEditando(false);

    try {
      const [oppRes, sheetRes] = await Promise.allSettled([
        api.get<Resultado>('/opp/consulta', { params: { q: term } }),
        puedeConsultarExpedientes
          ? api.get<{ items: ExpedienteGoogleSheet[] }>('/google-sheet/expedientes', {
              params: { q: term, limit: 25 },
            })
          : Promise.resolve({ data: { items: [] } }),
      ]);

      let resData: Resultado = {
        tipo: 'consejo_comunal',
        comuna: null,
        consejo: null,
        proyectos: [],
        expedientes: [],
      };

      if (oppRes.status === 'fulfilled') {
        resData = oppRes.value.data;
      }
      if (sheetRes.status === 'fulfilled' && sheetRes.value.data?.items) {
        resData.expedientes = sheetRes.value.data.items;
      }

      setResultado(resData);
      setQ(term);

      let objetivo: ObjetivoMapa | null = null;
      if (resData.consejo) {
        objetivo = {
          tipo: 'consejo',
          nombre: resData.consejo.nombre,
          codigo: resData.consejo.codigo_situr,
          municipio: resData.consejo.municipio_nombre,
          parroquia: resData.consejo.parroquia_nombre,
          id: String(resData.consejo.id ?? ''),
        };
      } else if (resData.comuna) {
        objetivo = {
          tipo: 'comuna',
          nombre: resData.comuna.nombre,
          codigo: resData.comuna.codigo,
          municipio: resData.comuna.municipio_nombre,
          parroquia: resData.comuna.parroquia_nombre,
          id: String(resData.comuna.id ?? ''),
        };
      } else {
        const expedienteTerritorio = resData.expedientes?.find((exp) => (exp.comuna || '').trim());
        objetivo = expedienteTerritorio
          ? {
              tipo: 'comuna',
              nombre: expedienteTerritorio.comuna,
              municipio: expedienteTerritorio.municipio,
            }
          : { tipo: 'territorio', nombre: term };
      }
      setObjetivoMapa(objetivo);
      setFocoObjetivoMapa((foco) => foco + 1);

      if (resData.consejo) {
        const c = resData.consejo as any;
        setForm({
          nombre: c.nombre || '',
          estatus: c.estatus || '',
          fecha_vencimiento: c.fecha_vencimiento ? c.fecha_vencimiento.slice(0, 10) : '',
          rif: c.rif || '',
          es_indigena: c.es_indigena ? 'true' : 'false',
          observaciones: c.observaciones || '',
        });
      }

      // Si hay una coincidencia exacta de código o único expediente, abrir de inmediato la ventana por campos
      if (resData.expedientes?.length === 1) {
        abrirVentanaExpediente(resData.expedientes[0]);
      } else if (
        resData.expedientes &&
        resData.expedientes.length > 0 &&
        resData.expedientes[0].codigo.toUpperCase() === term.toUpperCase()
      ) {
        abrirVentanaExpediente(resData.expedientes[0]);
      }
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBuscando(false);
    }
  }

  function prepararVentana(imprimir: boolean): Window | null {
    if (!imprimir) {
      setVentanaImpresion(null);
      setImpresionAutomatica(false);
      return null;
    }
    const pagina = window.open('', '_blank', 'width=1100,height=800');
    if (!pagina) {
      setError('El navegador bloqueó la ventana de impresión. Permita las ventanas emergentes o use el botón dentro de la ventana.');
    }
    setVentanaImpresion(pagina);
    setImpresionAutomatica(Boolean(pagina));
    return pagina;
  }

  function abrirVentanaExpediente(exp: ExpedienteGoogleSheet, imprimir = false) {
    prepararVentana(imprimir);
    setVentanaExpediente(exp);
    setVentanaProyecto(null);
    setVentanaAbierta(true);
  }

  function abrirVentanaProyecto(p: Proyecto, imprimir = false) {
    prepararVentana(imprimir);
    setVentanaProyecto(p);
    setVentanaExpediente(null);
    setVentanaAbierta(true);
  }

  function imprimirReporte() {
    if (!resultado) return;
    const ventana = window.open('', '_blank', 'width=1100,height=800');
    if (!ventana) {
      setError('Habilite las ventanas emergentes para imprimir el reporte.');
      return;
    }
    const proyectosRows = (resultado.proyectos ?? [])
      .map(
        (p) => `<tr>
          <td>${escapeHtml(p.codigo)}</td>
          <td>${escapeHtml(p.nombre)}</td>
          <td>${escapeHtml(p.municipio_nombre || p.municipio || '')}</td>
          <td>${escapeHtml(p.parroquia_nombre || p.parroquia || '')}</td>
          <td>${escapeHtml(p.anio ?? '')}</td>
          <td>${escapeHtml(p.estatus ?? '')}</td>
          <td>${Number(p.avance_pct ?? 0)} %</td>
        </tr>`,
      )
      .join('');
    const expedientesRows = (resultado.expedientes ?? [])
      .map(
        (exp) => {
          const analista = exp.analista_actualizacion || exp.campos?.find((c) => c.campo.includes('ANALISTA'))?.valor || '—';
          const fechaAct = exp.fecha_ultima_actualizacion || exp.campos?.find((c) => c.campo.includes('FECHA DE ULTIMA'))?.valor || '—';
          const datosAct = exp.datos_actualizados || exp.campos?.find((c) => c.campo.includes('QUE DATOS'))?.valor || '—';
          return `<tr>
          <td>${escapeHtml(exp.codigo)}</td>
          <td>${escapeHtml(exp.municipio)}</td>
          <td>${escapeHtml(exp.nombre_proyecto)}</td>
          <td>${escapeHtml(exp.comuna || exp.organizacion)}</td>
          <td>${escapeHtml(exp.convenio || 'NO')}</td>
          <td>${escapeHtml(exp.rendicion || 'NO')}</td>
          <td>${escapeHtml(exp.incidencia || 'DOCUMENTACIÓN COMPLETA')}</td>
          <td>${escapeHtml(analista)}</td>
          <td>${escapeHtml(fechaAct)}</td>
          <td>${escapeHtml(datosAct)}</td>
          <td>${exp.baremo?.resumen ? `${exp.baremo.resumen.porcentaje} % · ${escapeHtml(exp.baremo.resumen.etiqueta)}` : '—'}</td>
        </tr>`;
        },
      )
      .join('');
    const expedientesConsulta = resultado.expedientes ?? [];
    const conBaremo = expedientesConsulta.filter((exp) => exp.baremo?.resumen);
    const porcentajeBaremo = conBaremo.length
      ? Number((conBaremo.reduce((suma, exp) => suma + (exp.baremo?.resumen?.porcentaje ?? 0), 0) / conBaremo.length).toFixed(2))
      : 0;
    const conteoVariables = new Map<string, { etiqueta: string; marcados: number; peso: number }>();
    for (const exp of expedientesConsulta) {
      for (const variable of exp.variables ?? []) {
        const actual = conteoVariables.get(variable.key) ?? { etiqueta: variable.etiqueta, marcados: 0, peso: variable.peso };
        if (variable.marcado) actual.marcados += 1;
        conteoVariables.set(variable.key, actual);
      }
    }
    const variablesReporte = [...conteoVariables.entries()].sort((a, b) => b[1].peso - a[1].peso);
    const baremoDetalleHtml = variablesReporte.length
      ? `<section class="baremo-destacado">
          <h2>Variables valoradas del baremo (CONVENIO → DOCUMENTO REGISTRADO DE COMPRA DE INMUEBLE)</h2>
          <p><strong>Puntaje promedio:</strong> ${porcentajeBaremo} % · <strong>Expedientes evaluados:</strong> ${conBaremo.length} · <strong>Variables del rango:</strong> ${variablesReporte.length}</p>
          <table>
            <thead><tr><th>Variable</th><th>Peso</th><th>Consignadas</th><th>%</th></tr></thead>
            <tbody>
              ${variablesReporte
                .map(([, variable]) => {
                  const total = expedientesConsulta.length || 1;
                  const porcentaje = Number(((variable.marcados / total) * 100).toFixed(2));
                  return `<tr class="${variable.peso > 0 ? 'ponderada' : ''}">
                    <td>${escapeHtml(variable.etiqueta)}${variable.peso > 0 ? ` <span class="etiqueta-peso">${variable.peso}%</span>` : ''}</td>
                    <td>${variable.peso > 0 ? `${variable.peso}%` : '—'}</td>
                    <td>${variable.marcados} / ${total}</td>
                    <td>${porcentaje} %</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </section>`
      : '';
    const territorial = resultado.consejo
      ? `<p><strong>Consejo Comunal:</strong> ${escapeHtml(resultado.consejo.nombre)} · <strong>Código SITUR:</strong> ${escapeHtml(resultado.consejo.codigo_situr || '-')} · <strong>Estatus:</strong> ${escapeHtml(resultado.consejo.estatus || '-')}</p>`
      : resultado.comuna
        ? `<p><strong>Comuna / Circuito:</strong> ${escapeHtml(resultado.comuna.nombre)} · <strong>Código:</strong> ${escapeHtml(resultado.comuna.codigo || '-')}</p>`
        : '';

    ventana.document.write(`<!doctype html>
      <html lang="es">
      <head>
        <meta charset="utf-8" />
        <title>Reporte de estatus de proyectos - SIGMPP</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 28px; color: #1f2937; }
          h1 { font-size: 18px; margin: 0; color: #0b3b6f; }
          h2 { font-size: 13px; margin: 22px 0 8px; color: #0b3b6f; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
          p { font-size: 11px; margin: 4px 0; }
          .meta { margin-top: 8px; font-size: 10px; color: #64748b; }
          table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
          th, td { border: 1px solid #cbd5e1; padding: 4px 5px; text-align: left; vertical-align: top; }
          th { background: #0b3b6f; color: #fff; }
          tr:nth-child(even) td { background: #f8fafc; }
          .empty { font-size: 10px; color: #64748b; padding: 8px 0; }
          .baremo-destacado { margin: 20px 0; border: 2px solid #0f766e; border-radius: 8px; padding: 10px 12px; break-inside: auto; }
          .baremo-destacado h2 { margin-top: 0; border-bottom-color: #0f766e; }
          .baremo-destacado tr.ponderada td { background: #ecfdf5; }
          .etiqueta-peso { display: inline-block; padding: 1px 4px; border-radius: 3px; background: #d1fae5; color: #065f46; font-size: 8px; font-weight: bold; }
          footer { margin-top: 28px; border-top: 1px solid #cbd5e1; padding-top: 8px; font-size: 9px; color: #64748b; }
          @media print { body { margin: 12mm; } }
        </style>
      </head>
      <body>
        <h1>Consejo Federal de Gobierno · SIGMPP</h1>
        <p>Reporte de estatus de proyectos · Estado Bolivariano de Mérida</p>
        <p class="meta">Consulta: <strong>${escapeHtml(q)}</strong> · Generado: ${new Date().toLocaleString('es-VE')} · Usuario: ${escapeHtml(user?.email ?? '')}</p>
        ${territorial}
        <h2>Proyectos en el sistema (${(resultado.proyectos ?? []).length})</h2>
        ${
          proyectosRows
            ? `<table><thead><tr><th>Código</th><th>Proyecto</th><th>Municipio</th><th>Parroquia</th><th>Año</th><th>Estatus</th><th>Avance</th></tr></thead><tbody>${proyectosRows}</tbody></table>`
            : '<p class="empty">Sin proyectos registrados para la consulta.</p>'
        }
        <h2>Expedientes de estatus (${expedientesConsulta.length})</h2>
        ${
          expedientesRows
            ? `<table><thead><tr><th>Código</th><th>Municipio</th><th>Proyecto</th><th>Comuna / Organización</th><th>Convenio</th><th>Rendición</th><th>Incidencia</th><th>Analista Actualización</th><th>Fecha Actualización</th><th>Datos Actualizados</th><th>Baremo</th></tr></thead><tbody>${expedientesRows}</tbody></table>`
            : '<p class="empty">Sin expedientes asociados a la consulta.</p>'
        }
        ${baremoDetalleHtml}
        <footer>SIGMPP · Documento generado para consulta institucional · Los datos están sujetos a verificación municipal.</footer>
      </body>
      </html>`);
    ventana.document.close();
    ventana.focus();
    ventana.print();
  }

  function descargarReporteCsv() {
    if (!resultado) return;
    const escapar = (valor: unknown) => {
      const texto = String(valor ?? '').replace(/\r?\n/g, ' ');
      return `"${texto.replace(/"/g, '""')}"`;
    };
    const filas: string[] = [
      [
        'Tipo',
        'Código',
        'Proyecto',
        'Municipio',
        'Parroquia',
        'Año',
        'Estatus',
        'Avance %',
        'Convenio',
        'Rendición',
        'Incidencia',
        'Analista Actualización',
        'Fecha Última Actualización',
        'Qué Datos se Actualizaron',
      ]
        .map(escapar)
        .join(','),
    ];
    for (const proyecto of resultado.proyectos ?? []) {
      filas.push(
        [
          'PROYECTO',
          proyecto.codigo,
          proyecto.nombre,
          proyecto.municipio_nombre || proyecto.municipio,
          proyecto.parroquia_nombre || proyecto.parroquia,
          proyecto.anio,
          proyecto.estatus,
          proyecto.avance_pct ?? 0,
          proyecto.convenio,
          proyecto.rendicion,
          proyecto.incidencia,
          '',
          '',
          '',
        ]
          .map(escapar)
          .join(','),
      );
    }
    for (const expediente of resultado.expedientes ?? []) {
      filas.push(
        [
          'EXPEDIENTE',
          expediente.codigo,
          expediente.nombre_proyecto,
          expediente.municipio,
          '',
          '',
          expediente.estatus,
          '',
          expediente.convenio,
          expediente.rendicion,
          expediente.incidencia,
          expediente.analista_actualizacion || '',
          expediente.fecha_ultima_actualizacion || '',
          expediente.datos_actualizados || '',
        ]
          .map(escapar)
          .join(','),
      );
    }
    const contenido = `\uFEFF${filas.join('\r\n')}`;
    const url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8;' }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = `estatus-proyectos-${(q || 'consulta').replace(/[^\w-]+/g, '-')}.csv`;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(url);
  }

  const actualizarDatos = useMutation({
    mutationFn: async () => {
      const respuesta = await api.post<{
        status: string;
        total: number;
        municipios: number;
        consultas: number;
        mensaje: string;
      }>('/google-sheet/actualizar', {});
      return respuesta.data;
    },
    onSuccess: async (datos) => {
      await queryClient.invalidateQueries();
      if (q) {
        setTermino(q);
        await buscar({ preventDefault: () => {} } as React.FormEvent, q);
      }
      setAvisoActualizacion(
        `Datos actualizados: ${datos.total} registros, ${datos.municipios} municipios y ${datos.consultas} consultas.`,
      );
    },
    onError: (err: any) => setError(apiError(err)),
  });

  const guardarConsejo = useMutation({
    mutationFn: async () => {
      if (!resultado?.consejo?.id) throw new Error('Sin consejo');
      const payload: any = {
        estatus: form.estatus || undefined,
        fecha_vencimiento: form.fecha_vencimiento || null,
        rif: form.rif || null,
        es_indigena: form.es_indigena === 'true',
        observaciones: form.observaciones || null,
        nombre: form.nombre || undefined,
      };
      await api.patch(`/opp/consejos/${resultado.consejo.id}`, payload);
    },
    onSuccess: async () => {
      setGuardando(false);
      setEditando(false);
      await buscar({ preventDefault: () => {} } as any);
      void queryClient.invalidateQueries();
    },
    onError: (err: any) => {
      setGuardando(false);
      setError(apiError(err));
    },
  });

  function iniciarGuardado() {
    setGuardando(true);
    guardarConsejo.mutate();
  }

  const proyectos = resultado?.proyectos || [];
  const expedientes = resultado?.expedientes || [];

  return (
    <div className="space-y-5">
      {/* Encabezado y Formulario de Búsqueda */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-cfg-100 text-cfg-800 shadow-xs ring-1 ring-cfg-200">
              <FileSearch size={24} />
            </span>
            <div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-cfg-900">
                Consulta de estatus de proyectos
              </h2>
              <p className="mt-1 max-w-2xl text-xs sm:text-sm font-medium text-slate-500">
                Busque por código del proyecto, código SITUR, comuna o consejo comunal para extraer el
                estatus físico-financiero, recaudos y convenios.{' '}
                {puedeAdministrar
                  ? 'Como SUPER USUARIO puede gestionar datos y ejecutar sincronizaciones masivas.'
                  : puedeVerTodo
                    ? 'Acceso estadal. Puede editar expedientes individuales e imprimir etiquetas; la sincronización masiva está reservada a SUPER USUARIO.'
                    : 'Consulta dentro de su alcance con opción de imprimir el reporte de estatus. Puede refrescar la lectura del CSV publicado.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {puedeAdministrar && (
              <button
                type="button"
                onClick={() => setSyncModalAbierto(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-cfg-800 shadow-xs hover:bg-slate-50"
              >
                <FileSpreadsheet size={15} className="text-emerald-600" />
                <span>Conexión Google Sheet</span>
              </button>
            )}
            {puedeConsultarExpedientes && (
              <button
                type="button"
                onClick={() => actualizarDatos.mutate()}
                disabled={actualizarDatos.isPending}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 shadow-xs transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                title="Actualizar datos desde Google Sheet sin enviar cambios"
              >
                {actualizarDatos.isPending ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <RefreshCw size={15} />
                )}
                <span>Sincronizar y actualizar datos</span>
              </button>
            )}
            <button
              type="button"
              onClick={descargarReporteCsv}
              disabled={!resultado}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-cfg-800 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              title={!resultado ? 'Realice una búsqueda para descargar el estatus' : 'Descargar estatus en CSV'}
            >
              <Download size={15} />
              <span>Descargar estatus</span>
            </button>
            <button
              type="button"
              onClick={imprimirReporte}
              disabled={!resultado}
              className="inline-flex items-center gap-2 rounded-xl border border-cfg-700 bg-cfg-800 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-cfg-700 disabled:cursor-not-allowed disabled:opacity-40"
              title={!resultado ? 'Realice una búsqueda para generar el reporte' : 'Imprimir reporte oficial de estatus'}
            >
              <Printer size={15} />
              <span>Imprimir reporte de estatus</span>
            </button>
          </div>
        </div>

        <form onSubmit={buscar} className="mt-5 flex flex-wrap gap-2.5">
          <div className="relative w-full min-w-0 flex-1 sm:min-w-[280px]">
            <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={termino}
              onChange={(e) => setTermino(e.target.value)}
              placeholder="Ej. CCO-24-12-01-90030, Libertador, La Palmita, Comuna..."
              className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm font-semibold text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100"
            />
          </div>
          <button
            type="submit"
            disabled={buscando}
            className="flex items-center gap-2 rounded-xl bg-cfg-800 px-5 py-3 text-xs font-extrabold text-white shadow-xs transition hover:bg-cfg-700 disabled:opacity-60"
          >
            {buscando ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
            <span>Consultar estatus</span>
          </button>
          {(resultado || error) && (
            <button
              type="button"
              onClick={() => {
                setTermino('');
                setQ('');
                setResultado(null);
                setError(null);
                setAvisoActualizacion(null);
                setEditando(false);
                setObjetivoMapa(null);
              }}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
            >
              <X size={15} /> Limpiar
            </button>
          )}
        </form>
        {error && <p className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">{error}</p>}
        {avisoActualizacion && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
            {avisoActualizacion}
          </p>
        )}
      </section>

      {/* Resultados de la Consulta */}
      {resultado && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            {/* Sección: Información Territorial */}
            <section className="rounded-xl border border-slate-200/70 bg-white shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <div>
                  <h3 className="text-sm font-semibold text-cfg-900">Información territorial y organizacional</h3>
                  <p className="text-[11px] text-slate-500">
                    Resultado para: <span className="font-medium text-slate-700">{q}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVentanaExpediente(null);
                      setVentanaProyecto(null);
                      setVentanaAbierta(true);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-cfg-700 bg-cfg-50 px-2.5 py-1 text-[11px] font-semibold text-cfg-800 hover:bg-cfg-100"
                  >
                    <Eye size={12} /> Abrir en ventana por campos
                  </button>
                  {resultado.consejo && puedeAdministrar && (
                      <button
                        type="button"
                        onClick={() => setEditando((v) => !v)}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        {editando ? <X size={13} /> : <Pencil size={13} />}
                        {editando ? 'Cancelar' : 'Editar'}
                      </button>
                    )}
                </div>
              </div>

              <div className="grid gap-3 px-4 py-3 md:grid-cols-2">
                {resultado.comuna && (
                  <>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        Comuna / Circuito Comunal
                      </p>
                      <p className="text-sm font-semibold text-cfg-900">{resultado.comuna.nombre}</p>
                      <p className="text-[11px] text-slate-500">Código: {resultado.comuna.codigo || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">Ubicación</p>
                      <p className="text-sm text-slate-800">{resultado.comuna.municipio_nombre}</p>
                      <p className="text-[11px] text-slate-500">
                        Parroquia: {resultado.comuna.parroquia_nombre || '—'}
                      </p>
                    </div>
                  </>
                )}
                {resultado.consejo && (
                  <>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">Consejo Comunal</p>
                      {editando ? (
                        <input
                          value={form.nombre || ''}
                          onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                        />
                      ) : (
                        <>
                          <p className="text-sm font-semibold text-cfg-900">{resultado.consejo.nombre}</p>
                          <p className="text-[11px] text-slate-500">
                            Código SITUR: {(resultado.consejo as any).codigo_situr || '—'}
                          </p>
                        </>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">Estatus</p>
                      {editando ? (
                        <select
                          value={form.estatus || ''}
                          onChange={(e) => setForm((f) => ({ ...f, estatus: e.target.value }))}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                        >
                          <option value="">—</option>
                          {ESTATUS_OPCIONES.map((op) => (
                            <option key={op} value={op}>
                              {op}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <p className="text-sm font-semibold text-slate-800">{resultado.consejo.estatus || '—'}</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">Fecha de vencimiento</p>
                      {editando ? (
                        <input
                          type="date"
                          value={form.fecha_vencimiento || ''}
                          onChange={(e) => setForm((f) => ({ ...f, fecha_vencimiento: e.target.value }))}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                        />
                      ) : (
                        <p className="text-sm text-slate-800">
                          {resultado.consejo.fecha_vencimiento
                            ? resultado.consejo.fecha_vencimiento.slice(0, 10)
                            : '—'}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">RIF</p>
                      {editando ? (
                        <input
                          value={form.rif || ''}
                          onChange={(e) => setForm((f) => ({ ...f, rif: e.target.value.toUpperCase() }))}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                        />
                      ) : (
                        <p className="text-sm text-slate-800">{(resultado.consejo as any).rif || '—'}</p>
                      )}
                    </div>
                    <div className="md:col-span-2">
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">Observaciones</p>
                      {editando ? (
                        <textarea
                          value={form.observaciones || ''}
                          onChange={(e) => setForm((f) => ({ ...f, observaciones: e.target.value }))}
                          rows={2}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                        />
                      ) : (
                        <p className="mt-1 text-sm text-slate-700 whitespace-pre-wrap">
                          {(resultado.consejo as any).observaciones || '—'}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </div>

              {editando && resultado.consejo && (
                <div className="flex justify-end border-t border-slate-100 px-4 py-2">
                  <button
                    type="button"
                    onClick={iniciarGuardado}
                    disabled={guardando}
                    className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-cfg-700 disabled:opacity-60"
                  >
                    {guardando ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                    Guardar cambios
                  </button>
                </div>
              )}
            </section>

            {/* Sección: Proyectos Asociados en BD */}
            <section className="rounded-xl border border-slate-200/70 bg-white shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                <div>
                  <h3 className="text-sm font-semibold text-cfg-900">Proyectos en Sistema ({proyectos.length})</h3>
                  <p className="text-[11px] text-slate-500">Registrados en base de datos SIGMPP</p>
                </div>
                {puedeAdministrar && (
                  <button
                    type="button"
                    onClick={() => setNuevoAbierto(true)}
                    className="rounded-lg bg-cfg-800 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-cfg-700"
                  >
                    Registrar proyecto
                  </button>
                )}
              </div>

              <div className="max-h-[360px] divide-y divide-slate-100 overflow-auto">
                {proyectos.length === 0 ? (
                  <p className="px-4 py-6 text-center text-[11px] text-slate-500">
                    No hay proyectos registrados para este Consejo Comunal/Comuna en la base de datos.
                  </p>
                ) : (
                  proyectos.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                      <div>
                        <p className="text-sm font-semibold text-cfg-900">{p.nombre}</p>
                        <p className="text-[11px] text-slate-500">
                          {p.codigo} · {p.municipio_nombre || p.municipio} · Año {p.anio}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          Estatus: {p.estatus} · Avance: {p.avance_pct ?? 0}%
                        </p>
                      </div>
                      <div className="flex flex-col gap-1 items-end">
                        <button
                          type="button"
                          onClick={() => abrirVentanaProyecto(p as Proyecto)}
                          className="rounded bg-cfg-800 px-2 py-1 text-[10px] font-semibold text-white hover:bg-cfg-700"
                        >
                          Ver en ventana
                        </button>
                        <button
                          type="button"
                          onClick={() => abrirVentanaProyecto(p as Proyecto, true)}
                          className="flex items-center gap-1 rounded border border-cfg-700 px-2 py-1 text-[10px] font-semibold text-cfg-800 hover:bg-cfg-50"
                        >
                          <Printer size={11} /> Imprimir reporte
                        </button>
                        {puedeAdministrar && (
                          <button
                            type="button"
                            onClick={() => setSeleccionado(p as Proyecto)}
                            className="text-[10px] font-semibold text-cfg-700 hover:underline"
                          >
                            Seguimiento
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {puedeVerMapa && resultado && objetivoMapa && (
            <section className="space-y-2">
              <div>
                <h3 className="text-sm font-bold text-cfg-900">Mapa territorial de la consulta</h3>
                <p className="text-[11px] text-slate-500">
                  Límites de comunas y consejos comunales según su alcance. Solo lectura: la búsqueda resalta el territorio consultado.
                </p>
              </div>
              <MapPanel
                loading={false}
                objetivo={objetivoMapa}
                focoObjetivo={focoObjetivoMapa}
                alcance={alcanceMapa}
              />
            </section>
          )}

          {/* TABLA DE EXPEDIENTES DE GOOGLE SHEET */}
          {expedientes.length > 0 && (
            <section className="rounded-xl border border-slate-200/70 bg-white p-4 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
                    <FileSpreadsheet size={16} />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-cfg-900">
                      Expedientes Extraídos desde Google Sheet ({expedientes.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Haga clic en "Extraer en Ventana" para ver toda la información campo por campo
                      {puedeAdministrar ? ' o editar en Google Sheet.' : ' en modo consulta.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      {COLUMNAS_TABLA_EXPEDIENTES.map((variable) => (
                        <th key={variable.etiqueta} className="px-3 py-2">
                          {variable.etiqueta}
                        </th>
                      ))}
                      <th className="px-3 py-2 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expedientes.map((exp: ExpedienteGoogleSheet, idx: number) => {
                      return (
                        <tr key={idx} className="transition hover:bg-slate-50">
                          {COLUMNAS_TABLA_EXPEDIENTES.map((variable) => {
                            const valor = valorVariableSincronizada(exp, variable);
                            return (
                              <td
                                key={variable.etiqueta}
                                className={`max-w-[220px] truncate px-3 py-2 ${variable.campo === 'codigo' ? 'font-mono font-bold text-cfg-900' : 'text-slate-700'}`}
                                title={valor}
                              >
                                {variable.campo === 'estatus' && valor ? (
                                  <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-semibold ${claseEstatusSincronizado(valor)}`}>
                                    {valor}
                                  </span>
                                ) : (
                                  valor || '—'
                                )}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2 text-right">
                            <div className="flex flex-col items-end gap-1">
                              <button
                                type="button"
                                onClick={() => abrirVentanaExpediente(exp)}
                                className="flex items-center gap-1 rounded bg-cfg-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cfg-700"
                              >
                                <Eye size={12} /> Extraer en Ventana
                              </button>
                              <button
                                type="button"
                                onClick={() => abrirVentanaExpediente(exp, true)}
                                className="flex items-center gap-1 rounded border border-cfg-700 px-2.5 py-1 text-[11px] font-semibold text-cfg-800 hover:bg-cfg-50"
                              >
                                <Printer size={12} /> Imprimir reporte
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* MODAL CREAR PROYECTO */}
      <CreateProjectModal
        open={nuevoAbierto}
        municipios={municipios}
        onClose={() => setNuevoAbierto(false)}
        onCreated={() => {
          void queryClient.invalidateQueries();
          if (termino.trim()) {
            buscar({ preventDefault: () => {} } as any);
          }
        }}
      />

      {/* MODAL SEGUIMIENTO */}
      <SeguimientoModal
        proyecto={seleccionado}
        onClose={() => setSeleccionado(null)}
        onUpdated={() => {
          void queryClient.invalidateQueries();
          if (termino.trim()) {
            buscar({ preventDefault: () => {} } as any);
          }
        }}
      />

      {/* VENTANA DE EXTRACCIÓN DETALLADA POR CAMPOS Y EDICIÓN GOOGLE SHEET */}
      <ExpedienteVentanaModal
        open={ventanaAbierta}
        expediente={ventanaExpediente}
        proyecto={ventanaProyecto}
        consejo={resultado?.consejo}
        comuna={resultado?.comuna}
        municipios={municipios}
        puedeEditarExpediente={puedeEditarExpediente}
        autoImprimir={impresionAutomatica}
        ventanaImpresion={ventanaImpresion}
        onClose={() => {
          setVentanaAbierta(false);
          setImpresionAutomatica(false);
          setVentanaImpresion(null);
        }}
        onSaved={(act) => {
          setVentanaExpediente(act);
          void queryClient.invalidateQueries();
        }}
        onSeguimiento={(p) => {
          setVentanaAbierta(false);
          setSeleccionado(p);
        }}
      />

      {/* MODAL CONFIGURACIÓN GOOGLE SHEET */}
      <GoogleSheetSyncModal
        open={syncModalAbierto}
        onClose={() => setSyncModalAbierto(false)}
        onSynced={() => {
          void queryClient.invalidateQueries();
          if (termino.trim()) {
            buscar({ preventDefault: () => {} } as any);
          }
        }}
      />
    </div>
  );
}
