import type { ValorBaremo } from './baremo.module';

export const PREFIJO_NUEVO_BAREMO_SHEET = 'NUEVO BAREMO 2026';

export interface CampoNuevoBaremoSheet {
  key: string;
  numero: string;
  etiqueta: string;
  cabecera: string;
  valores: readonly ValorBaremo[];
}

const OPCIONES_5: readonly ValorBaremo[] = ['0%', '5%', 'No aplica'];
const OPCIONES_10: readonly ValorBaremo[] = ['0%', '10%', 'No aplica'];
const OPCIONES_CONTROL: readonly ValorBaremo[] = ['Control', 'No aplica'];
const OPCIONES_OPCIONAL: readonly ValorBaremo[] = ['Opcional'];

const DEFINICIONES: ReadonlyArray<Omit<CampoNuevoBaremoSheet, 'cabecera'>> = [
  { key: 'convenio_financiamiento', numero: '1', etiqueta: 'Convenio de financiamiento (Documento CFG)', valores: OPCIONES_10 },
  { key: 'acta_comision_contrataciones', numero: '1b', etiqueta: 'Acta de conformación de la Comisión de Contrataciones (Formato CFG)', valores: OPCIONES_CONTROL },
  { key: 'acta_asamblea_postulacion', numero: '2', etiqueta: 'Acta de asamblea para postulación de proyectos (Formato Comunas)', valores: OPCIONES_10 },
  { key: 'rif_obpp', numero: '3', etiqueta: 'Registro de Información Fiscal (RIF) de la OBPP (Documento Comuna)', valores: OPCIONES_5 },
  { key: 'acta_constitutiva_estructuras', numero: '4', etiqueta: 'Acta constitutiva de las estructuras de autogobierno (Documento Comunas)', valores: OPCIONES_CONTROL },
  { key: 'certificado_situr', numero: '5', etiqueta: 'Certificado de registro de la OBPP ejecutora / Código SITUR', valores: OPCIONES_5 },
  { key: 'cedulas_voceros', numero: '6', etiqueta: 'Copia de cédula de los voceros responsables', valores: OPCIONES_5 },
  { key: 'referencia_bancaria', numero: '7', etiqueta: 'Referencia bancaria de la OBPP', valores: OPCIONES_5 },
  { key: 'acta_totalizacion_cne', numero: '8', etiqueta: 'Acta de totalización de la Consulta Popular emitida por el CNE', valores: OPCIONES_5 },
  { key: 'acta_conformidad_cfg', numero: '9', etiqueta: 'Acta de conformidad del CFG firmada por los cinco voceros', valores: OPCIONES_CONTROL },
  { key: 'ficha_descriptiva', numero: '10', etiqueta: 'Ficha descriptiva del proyecto (Formato CFG)', valores: OPCIONES_5 },
  { key: 'informe_contraloria', numero: '11', etiqueta: 'Informe de Contraloría por parte de la OBPP', valores: OPCIONES_5 },
  { key: 'informe_rendicion_obpp', numero: '12', etiqueta: 'Informe de Rendición por parte de la OBPP', valores: OPCIONES_5 },
  { key: 'acta_asamblea_rendicion', numero: '13', etiqueta: 'Acta de asamblea relativa a la rendición de cuentas ante la comunidad', valores: OPCIONES_10 },
  { key: 'acta_rendicion_circuito', numero: '13b', etiqueta: 'Acta de rendición ante el circuito comunal (solo si no existe comuna)', valores: OPCIONES_CONTROL },
  { key: 'registro_control_gastos', numero: '14', etiqueta: 'Registro de control de gastos de la OBPP (Formato Contraloría)', valores: OPCIONES_5 },
  { key: 'facturas_comprobantes', numero: '15', etiqueta: 'Facturas fiscales, estados de cuenta y comprobantes de pago', valores: OPCIONES_10 },
  { key: 'estado_cuenta_final', numero: '15b', etiqueta: 'Estado de Cuenta Final del Financiamiento (Control)', valores: OPCIONES_CONTROL },
  { key: 'registro_fotografico_admin', numero: '16', etiqueta: 'Registro fotográfico administrativo (Control)', valores: OPCIONES_CONTROL },
  { key: 'registro_fotografico_ejecucion', numero: '17', etiqueta: 'Registro fotográfico de la ejecución (antes, durante y después)', valores: OPCIONES_5 },
  { key: 'acta_control_perceptivo', numero: '18', etiqueta: 'Acta de control perceptivo (Formato Contraloría)', valores: OPCIONES_10 },
  { key: 'lista_beneficiarios', numero: '19', etiqueta: 'Lista de beneficiarios con cédula y teléfono (cuando aplique)', valores: OPCIONES_OPCIONAL },
  { key: 'documento_notariado_vehiculos', numero: '19b', etiqueta: 'Documento notariado de compraventa de vehículos (cuando aplique)', valores: OPCIONES_OPCIONAL },
  { key: 'documento_registrado_inmueble', numero: '19c', etiqueta: 'Documento registrado de compra de inmueble (cuando aplique)', valores: OPCIONES_OPCIONAL },
];

export const CAMPOS_NUEVO_BAREMO_SHEET: readonly CampoNuevoBaremoSheet[] = DEFINICIONES.map((campo) => ({
  ...campo,
  cabecera: `${PREFIJO_NUEVO_BAREMO_SHEET} - ${campo.numero}. ${campo.etiqueta}`,
}));

export const CABECERAS_NUEVO_BAREMO_SHEET: readonly string[] = CAMPOS_NUEVO_BAREMO_SHEET.map(
  (campo) => campo.cabecera,
);

export function normalizarCabeceraSheet(valor: string): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

const POR_CABECERA = new Map<string, CampoNuevoBaremoSheet>(
  CAMPOS_NUEVO_BAREMO_SHEET.map((campo) => [normalizarCabeceraSheet(campo.cabecera), campo]),
);

export function campoNuevoBaremoPorCabecera(cabecera: string): CampoNuevoBaremoSheet | undefined {
  return POR_CABECERA.get(normalizarCabeceraSheet(cabecera));
}

export function validarCamposGoogleSheet(
  campos: Array<{ campo: string; valor: string }>,
  cabecerasHoja: string[],
): void {
  if (!Array.isArray(campos) || campos.length > 80) throw new RangeError('campos');
  const permitidas = new Set([
    ...cabecerasHoja.map((cabecera) => normalizarCabeceraSheet(cabecera)),
    ...CABECERAS_NUEVO_BAREMO_SHEET.map((cabecera) => normalizarCabeceraSheet(cabecera)),
  ]);
  for (const { campo, valor } of campos) {
    if (typeof campo !== 'string' || campo.length > 300) throw new RangeError('campo');
    if (typeof valor !== 'string' || valor.length > 2000) throw new RangeError('valor');
    if (!permitidas.has(normalizarCabeceraSheet(campo))) throw new RangeError('no_permitido');
    const def = campoNuevoBaremoPorCabecera(campo);
    if (def && valor !== '' && !(def.valores as readonly string[]).includes(valor)) {
      throw new RangeError('valor_baremo');
    }
  }
}

export function valoresBaremoDesdeCamposSheet(
  campos: Array<{ campo: string; valor: string }>,
): Record<string, ValorBaremo> {
  const porNombre = new Map<string, string>();
  for (const { campo, valor } of campos) porNombre.set(normalizarCabeceraSheet(campo), valor);
  const resultado: Record<string, ValorBaremo> = {};
  for (const def of CAMPOS_NUEVO_BAREMO_SHEET) {
    const valor = porNombre.get(normalizarCabeceraSheet(def.cabecera));
    if (valor && (def.valores as readonly string[]).includes(valor)) {
      resultado[def.key] = valor as ValorBaremo;
    }
  }
  return resultado;
}
