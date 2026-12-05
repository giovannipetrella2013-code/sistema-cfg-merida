import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, MapPin, Save } from 'lucide-react';
import { api, apiError } from '../lib/api';
import type { BaremoValores } from '../lib/baremo';
import type { Municipio } from '../types';
import { Modal } from './Modal';
import { SelectorBaremo } from './SelectorBaremo';

interface Props {
  open: boolean;
  municipios: Municipio[];
  onClose: () => void;
  onCreated: () => void;
}

const SECTORES = [
  'INFRAESTRUCTURA',
  'SOCIAL',
  'PRODUCTIVO',
  'SERVICIOS',
  'AMBIENTAL',
  'OTROS',
];

const CATEGORIAS = [
  'Agua y saneamiento',
  'Vialidad y transporte',
  'Salud',
  'Educación',
  'Energía eléctrica',
  'Vivienda y hábitat',
  'Producción y economía comunal',
  'Deporte, cultura y recreación',
  'Ambiente',
  'Otras',
];

const VACIO = {
  municipio_id: '',
  consulta: '',
  codigo: '',
  nombre: '',
  comuna: '',
  organizacion: '',
  acta_constitutiva_cc: '',
  certificado_registro_cc: '',
  codigo_situr: '',
  rif_obpp: '',
  cedulas_voceros: '',
  certificacion_bancaria: '',
  acta_asamblea_ciudadanos: '',
  convenio: '',
  addendum: '',
  rendicion: 'PENDIENTE',
  estatus_formato: '',
  incidencia: '',
  observaciones: '',
  enviado_dt: '',
  culminado: '',
  digitalizado: '',
  comuna_adicional: '',
  banco: '',
  estatus_proyecto_fisico: '',
  evaluacion_politica: '',
  ponderacion: '',
  ultimo_cambio: '',
  fecha_desembolso: '',
  desembolso: '',
  tiempo_ejecucion_meses: '',
  transformacion: '',
  sector_inversion: 'INFRAESTRUCTURA',
  categoria: 'Agua y saneamiento',
  subcategoria: '',
  ubicacion: '',
  consejos_comunales: '',
  vencidos: '',
  habitantes: '',
  votantes: '',
  votaron: '',
  porcentaje: '',
  responsable_sala: '',
  telefono_sala: '',
  sistematizador_nombre: '',
  telefono_sistematizador: '',
  nro_cuenta: '',
  banco_transferido: '',
  anio: String(new Date().getFullYear()),
  latitud: '',
  longitud: '',
  carga_excepcional: false,
};

type CampoFormulario = Exclude<keyof typeof VACIO, 'carga_excepcional'>;
type CampoFormato = Exclude<CampoFormulario, 'anio' | 'latitud' | 'longitud'>;
type TipoCampo = 'texto' | 'numero' | 'fecha' | 'si_no' | 'rendicion' | 'sector' | 'categoria' | 'porcentaje';

const CAMPOS_FORMATO: Array<{ key: CampoFormato; label: string; type: TipoCampo; required?: boolean }> = [
  { key: 'municipio_id', label: 'MUNICIPIO', type: 'texto', required: true },
  { key: 'consulta', label: 'CONSULTA', type: 'texto' },
  { key: 'codigo', label: 'CODIGO', type: 'texto' },
  { key: 'nombre', label: 'NOMBRE DEL PROYECTO', type: 'texto', required: true },
  { key: 'comuna', label: 'COMUNA', type: 'texto' },
  { key: 'organizacion', label: 'ORGANIZACIÓN', type: 'texto' },
  { key: 'acta_constitutiva_cc', label: 'ACTA CONSTITUTIVA DEL CC:', type: 'texto' },
  { key: 'certificado_registro_cc', label: 'CERTIFICADO DE REGISTRO DEL CC:', type: 'texto' },
  { key: 'codigo_situr', label: 'CÓDIGO SITUR:', type: 'texto' },
  { key: 'rif_obpp', label: 'RIF OBPP:', type: 'texto' },
  { key: 'cedulas_voceros', label: 'CÉDULAS DE IDENTIDAD DE VOCEROS(AS):', type: 'texto' },
  { key: 'certificacion_bancaria', label: 'CERTIFICACIÓN BANCARIA:', type: 'texto' },
  { key: 'acta_asamblea_ciudadanos', label: 'ACTA DE ASAMBLEA DE CIUDADANOS(AS):', type: 'texto' },
  { key: 'convenio', label: 'CONVENIO', type: 'texto' },
  { key: 'addendum', label: 'ADDENDUM:', type: 'texto' },
  { key: 'rendicion', label: 'RENDICION', type: 'rendicion' },
  { key: 'estatus_formato', label: 'ESTATUS', type: 'texto' },
  { key: 'incidencia', label: 'INCIDENCIA', type: 'texto' },
  { key: 'observaciones', label: 'OBSERVACIONES', type: 'texto' },
  { key: 'enviado_dt', label: 'ENVIADO A DT', type: 'si_no' },
  { key: 'culminado', label: 'CULMINADO', type: 'si_no' },
  { key: 'digitalizado', label: 'DIGITALIZADO', type: 'si_no' },
  { key: 'comuna_adicional', label: 'COMUNA', type: 'texto' },
  { key: 'banco', label: 'BANCO', type: 'texto' },
  { key: 'estatus_proyecto_fisico', label: 'ESTATUS DEL PROYECTO FISICO', type: 'texto' },
  { key: 'evaluacion_politica', label: 'EVALUACION POLITICA', type: 'texto' },
  { key: 'ponderacion', label: 'PONDERACION', type: 'numero' },
  { key: 'ultimo_cambio', label: 'ULTIMO CAMBIO', type: 'fecha' },
  { key: 'fecha_desembolso', label: 'FECHA DE DESEMBOLSO', type: 'fecha' },
  { key: 'desembolso', label: 'DESEMBOLSO', type: 'numero' },
  { key: 'tiempo_ejecucion_meses', label: 'TIEMPO', type: 'numero' },
  { key: 'transformacion', label: 'TRANSFORMACIÓN', type: 'texto' },
  { key: 'sector_inversion', label: 'SECTOR DE INVERSIÓN', type: 'sector', required: true },
  { key: 'categoria', label: 'CATEGORÍA', type: 'categoria', required: true },
  { key: 'subcategoria', label: 'SUB-CATEGORÍA', type: 'texto' },
  { key: 'ubicacion', label: 'UBICACIÓN', type: 'texto' },
  { key: 'consejos_comunales', label: 'CONSEJOS COMUNALES', type: 'texto' },
  { key: 'vencidos', label: 'VENCIDOS', type: 'texto' },
  { key: 'habitantes', label: 'HABITANTES', type: 'numero' },
  { key: 'votantes', label: 'VOTANTES', type: 'numero' },
  { key: 'votaron', label: 'VOTARON', type: 'numero' },
  { key: 'porcentaje', label: '%', type: 'porcentaje' },
  { key: 'responsable_sala', label: 'RESPONSABLE DE SALA', type: 'texto' },
  { key: 'telefono_sala', label: 'TELEFONO SALA', type: 'texto' },
  { key: 'sistematizador_nombre', label: 'SISTEMATIZADOR', type: 'texto' },
  { key: 'telefono_sistematizador', label: 'TELEFONO SISTEMATIZADOR', type: 'texto' },
  { key: 'nro_cuenta', label: 'NRO_CUENTA', type: 'texto' },
  { key: 'banco_transferido', label: 'BANCO TRANSFERIDO', type: 'texto' },
];

export function CreateProjectModal({ open, municipios, onClose, onCreated }: Props) {
  const [form, setForm] = useState(VACIO);
  const [baremoValores, setBaremoValores] = useState<BaremoValores>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const abiertoPrevio = useRef(false);

  useEffect(() => {
    if (open && !abiertoPrevio.current) {
      setForm({
        ...VACIO,
        municipio_id: municipios.length === 1 ? String(municipios[0].id) : '',
        anio: String(new Date().getFullYear()),
      });
      setBaremoValores({});
      setError(null);
    } else if (open && municipios.length === 1) {
      setForm((actual) =>
        actual.municipio_id ? actual : { ...actual, municipio_id: String(municipios[0].id) },
      );
    }
    abiertoPrevio.current = open;
  }, [open, municipios]);

  function actualizar(campo: CampoFormulario, valor: string) {
    setForm((actual) => ({ ...actual, [campo]: valor }));
  }

  function porcentajeParticipacion() {
    const votantes = Number(form.votantes);
    const votaron = Number(form.votaron);
    return Number.isFinite(votantes) && votantes > 0 && Number.isFinite(votaron)
      ? `${((votaron / votantes) * 100).toFixed(2)}%`
      : '—';
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const municipio = Number(form.municipio_id);
    if (!Number.isInteger(municipio) || municipio <= 0) {
      setError('Debe seleccionar un municipio.');
      return;
    }
    if (form.votaron && Number(form.votaron) > Number(form.votantes || 0)) {
      setError('La cantidad de personas que votaron no puede superar a los votantes.');
      return;
    }

    const payload: Record<string, unknown> = {
      nombre: form.nombre.trim(),
      anio: Number(form.anio),
      municipio_id: municipio,
      sector_inversion: form.sector_inversion,
      categoria: form.categoria,
      rendicion: form.rendicion,
    };

    if (form.codigo.trim()) payload.codigo = form.codigo.trim();
    if (form.consulta.trim()) payload.consulta = form.consulta.trim();
    if (form.comuna.trim()) payload.comuna = form.comuna.trim();
    if (form.organizacion.trim()) payload.organizacion = form.organizacion.trim();
    if (form.incidencia.trim()) payload.incidencia = form.incidencia.trim();
    if (form.culminado) payload.culminado = form.culminado === 'SI';
    if (form.digitalizado) payload.digitalizado = form.digitalizado === 'SI';
    if (form.subcategoria.trim()) payload.subcategoria = form.subcategoria.trim();
    if (form.convenio.trim()) payload.convenio = form.convenio.trim();
    if (form.banco.trim()) payload.banco = form.banco.trim();
    if (form.nro_cuenta.trim()) payload.nro_cuenta = form.nro_cuenta.trim();
    if (form.carga_excepcional) payload.carga_excepcional = true;
    if (form.desembolso.trim()) payload.monto_desembolsado = Number(form.desembolso);
    if (form.fecha_desembolso) payload.fecha_desembolso = form.fecha_desembolso;
    if (form.latitud.trim() && form.longitud.trim()) {
      payload.latitud = Number(form.latitud);
      payload.longitud = Number(form.longitud);
    }

    const camposAdicionales = [
      'acta_constitutiva_cc',
      'certificado_registro_cc',
      'codigo_situr',
      'rif_obpp',
      'cedulas_voceros',
      'certificacion_bancaria',
      'acta_asamblea_ciudadanos',
      'addendum',
      'estatus_formato',
      'observaciones',
      'enviado_dt',
      'comuna_adicional',
      'estatus_proyecto_fisico',
      'evaluacion_politica',
      'ubicacion',
      'consejos_comunales',
      'vencidos',
      'responsable_sala',
      'telefono_sala',
      'sistematizador_nombre',
      'telefono_sistematizador',
      'banco_transferido',
    ] as const;
    for (const campo of camposAdicionales) {
      if (form[campo].trim()) payload[campo] = form[campo].trim();
    }

    if (form.ponderacion.trim()) payload.ponderacion = Number(form.ponderacion);
    if (form.ultimo_cambio) payload.ultimo_cambio = form.ultimo_cambio;
    if (form.tiempo_ejecucion_meses.trim()) {
      payload.tiempo_ejecucion_meses = Number(form.tiempo_ejecucion_meses);
    }
    if (form.transformacion.trim()) payload.transformacion = form.transformacion.trim();
    if (form.habitantes.trim()) payload.habitantes = Number(form.habitantes);
    if (form.votantes.trim()) payload.votantes = Number(form.votantes);
    if (form.votaron.trim()) payload.votaron = Number(form.votaron);
    if (Object.keys(baremoValores).length > 0) {
      payload.baremo_valores = baremoValores;
    }

    setGuardando(true);
    try {
      await api.post('/proyectos', payload);
      onCreated();
      onClose();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setGuardando(false);
    }
  }

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100';
  const labelClass = 'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600';
  const sectionClass = 'rounded-xl border border-slate-200 bg-white p-4';

  return (
    <Modal
      open={open}
      title="Registrar nuevo proyecto"
      subtitle="Complete los campos en la secuencia del formato INGRESO Y CONSULTA DE INFORMACIÓN."
      onClose={onClose}
      width="max-w-5xl"
    >
      <form onSubmit={onSubmit} className="max-h-[75vh] space-y-4 overflow-y-auto pr-1">
        <section className={sectionClass}>
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-cfg-900">Datos del formato oficial</h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Los campos aparecen en el mismo orden que las columnas del documento. Los datos no aplicables
              pueden dejarse vacíos.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS_FORMATO.map((campo) => {
              const isMunicipio = campo.key === 'municipio_id';
              const isPercentage = campo.type === 'porcentaje';
              const value = isPercentage ? porcentajeParticipacion() : form[campo.key];

              return (
                <label key={campo.key} className="block">
                  <span className={labelClass}>
                    {campo.label}
                    {campo.required ? ' *' : ''}
                  </span>
                  {isMunicipio ? (
                    <select
                      required
                      value={form.municipio_id}
                      onChange={(event) => actualizar('municipio_id', event.target.value)}
                      className={inputClass}
                    >
                      <option value="">Seleccione…</option>
                      {municipios.map((municipio) => (
                        <option key={municipio.id} value={municipio.id}>
                          {municipio.nombre}
                        </option>
                      ))}
                    </select>
                  ) : isPercentage ? (
                    <output className={`${inputClass} block bg-slate-50 text-slate-500`}>{value}</output>
                  ) : campo.type === 'rendicion' || campo.type === 'si_no' ||
                    campo.type === 'sector' || campo.type === 'categoria' ? (
                    <select
                      required={campo.required}
                      value={form[campo.key]}
                      onChange={(event) => actualizar(campo.key, event.target.value)}
                      className={inputClass}
                    >
                      {campo.type === 'si_no' ? (
                        <>
                          <option value="">Sin especificar</option>
                          <option value="SI">Sí</option>
                          <option value="NO">No</option>
                        </>
                      ) : campo.type === 'rendicion' ? (
                        <>
                          <option value="PENDIENTE">Pendiente</option>
                          <option value="ENTREGADA">Entregada</option>
                          <option value="APROBADA">Aprobada</option>
                          <option value="OBSERVADA">Observada</option>
                        </>
                      ) : (campo.type === 'sector' ? SECTORES : CATEGORIAS).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required={campo.required}
                      type={campo.type === 'fecha' ? 'date' : campo.type === 'numero' ? 'number' : 'text'}
                      min={
                        campo.key === 'tiempo_ejecucion_meses'
                          ? 1
                          : campo.key === 'ponderacion' || campo.type === 'numero'
                            ? 0
                            : undefined
                      }
                      max={campo.key === 'ponderacion' ? 100 : undefined}
                      step={campo.key === 'ponderacion' || campo.key === 'desembolso' ? '0.01' : undefined}
                      minLength={campo.key === 'nombre' ? 4 : undefined}
                      maxLength={campo.key === 'nombre' ? 240 : undefined}
                      value={value}
                      onChange={(event) => actualizar(campo.key, event.target.value)}
                      className={inputClass}
                      placeholder={
                        campo.key === 'codigo'
                          ? 'Se genera automáticamente si se deja vacío'
                          : undefined
                      }
                    />
                  )}
                </label>
              );
            })}
          </div>
        </section>

        <section className={`${sectionClass} bg-slate-50/70`}>
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-cfg-900">Datos complementarios del sistema</h3>
            <p className="mt-1 text-[11px] text-slate-500">
              El año y las coordenadas son necesarios para el registro SIGMPP, pero no son columnas del Excel.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>Año *</span>
              <input
                type="number"
                required
                min={2000}
                max={2100}
                value={form.anio}
                onChange={(event) => actualizar('anio', event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Carga de proyecto excepcional</span>
              <select
                value={form.carga_excepcional ? 'true' : 'false'}
                onChange={(event) =>
                  setForm((actual) => ({ ...actual, carga_excepcional: event.target.value === 'true' }))
                }
                className={inputClass}
              >
                <option value="false">No</option>
                <option value="true">Sí</option>
              </select>
            </label>
            <fieldset className="rounded-lg border border-dashed border-slate-200 bg-white p-3 sm:col-span-2">
              <legend className="flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <MapPin size={12} /> Coordenadas (opcional)
              </legend>
              <div className="mt-1 grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-500">Latitud</span>
                  <input
                    type="number"
                    step="0.000001"
                    min={-90}
                    max={90}
                    value={form.latitud}
                    onChange={(event) => actualizar('latitud', event.target.value)}
                    className={inputClass}
                    placeholder="8.598"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[10px] text-slate-500">Longitud</span>
                  <input
                    type="number"
                    step="0.000001"
                    min={-180}
                    max={180}
                    value={form.longitud}
                    onChange={(event) => actualizar('longitud', event.target.value)}
                    className={inputClass}
                    placeholder="-71.145"
                  />
                </label>
              </div>
              <p className="mt-1.5 text-[10px] text-slate-400">
                Si no se indican ambas coordenadas, el proyecto quedará sin geometría para georreferenciarse
                posteriormente.
              </p>
            </fieldset>
          </div>
        </section>

        <SelectorBaremo valores={baremoValores} onChange={setBaremoValores} />

        {error ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-100">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={guardando}
            className="flex items-center gap-1.5 rounded-lg bg-cfg-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cfg-700 disabled:opacity-60"
          >
            {guardando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {guardando ? 'Guardando…' : 'Registrar proyecto'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
