export const VALORES_BAREMO = ['0%', '5%', '10%', 'Control', 'Opcional', 'No aplica'] as const;

export type ValorBaremo = (typeof VALORES_BAREMO)[number];

const definirOpciones = (valores: readonly ValorBaremo[]): readonly ValorBaremo[] => valores;

const OPCIONES_5 = definirOpciones(['0%', '5%', 'No aplica']);
const OPCIONES_10 = definirOpciones(['0%', '10%', 'No aplica']);
const OPCIONES_CONTROL = definirOpciones(['Control', 'No aplica']);
const OPCIONES_OPCIONAL = definirOpciones(['Opcional']);

export const CAMPOS_BAREMO = [
  { key: 'convenio_financiamiento', numero: '1', etiqueta: 'Convenio de financiamiento (Documento CFG)', peso: 10, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_10 },
  { key: 'acta_comision_contrataciones', numero: '1b', etiqueta: 'Acta de conformación de la Comisión de Contrataciones (Formato CFG)', peso: 0, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_CONTROL },
  { key: 'acta_asamblea_postulacion', numero: '2', etiqueta: 'Acta de asamblea para postulación de proyectos (Formato Comunas)', peso: 10, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_10 },
  { key: 'rif_obpp', numero: '3', etiqueta: 'Registro de Información Fiscal (RIF) de la OBPP (Documento Comuna)', peso: 5, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_5 },
  { key: 'acta_constitutiva_estructuras', numero: '4', etiqueta: 'Acta constitutiva de las estructuras de autogobierno (Documento Comunas)', peso: 0, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_CONTROL },
  { key: 'certificado_situr', numero: '5', etiqueta: 'Certificado de registro de la OBPP ejecutora / Código SITUR', peso: 5, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_5 },
  { key: 'cedulas_voceros', numero: '6', etiqueta: 'Copia de cédula de los voceros responsables', peso: 5, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_5 },
  { key: 'referencia_bancaria', numero: '7', etiqueta: 'Referencia bancaria de la OBPP', peso: 5, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_5 },
  { key: 'acta_totalizacion_cne', numero: '8', etiqueta: 'Acta de totalización de la Consulta Popular emitida por el CNE', peso: 5, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_5 },
  { key: 'acta_conformidad_cfg', numero: '9', etiqueta: 'Acta de conformidad del CFG firmada por los cinco voceros', peso: 0, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_CONTROL },
  { key: 'ficha_descriptiva', numero: '10', etiqueta: 'Ficha descriptiva del proyecto (Formato CFG)', peso: 5, seccion: 'FINANCIAMIENTO', opciones: OPCIONES_5 },
  { key: 'informe_contraloria', numero: '11', etiqueta: 'Informe de Contraloría por parte de la OBPP', peso: 5, seccion: 'RENDICION', opciones: OPCIONES_5 },
  { key: 'informe_rendicion_obpp', numero: '12', etiqueta: 'Informe de Rendición por parte de la OBPP', peso: 5, seccion: 'RENDICION', opciones: OPCIONES_5 },
  { key: 'acta_asamblea_rendicion', numero: '13', etiqueta: 'Acta de asamblea relativa a la rendición de cuentas ante la comunidad', peso: 10, seccion: 'RENDICION', opciones: OPCIONES_10 },
  { key: 'acta_rendicion_circuito', numero: '13b', etiqueta: 'Acta de rendición ante el circuito comunal (solo si no existe comuna)', peso: 0, seccion: 'RENDICION', opciones: OPCIONES_CONTROL },
  { key: 'registro_control_gastos', numero: '14', etiqueta: 'Registro de control de gastos de la OBPP (Formato Contraloría)', peso: 5, seccion: 'RENDICION', opciones: OPCIONES_5 },
  { key: 'facturas_comprobantes', numero: '15', etiqueta: 'Facturas fiscales, estados de cuenta y comprobantes de pago', peso: 10, seccion: 'RENDICION', opciones: OPCIONES_10 },
  { key: 'estado_cuenta_final', numero: '15b', etiqueta: 'Estado de Cuenta Final del Financiamiento (Control)', peso: 0, seccion: 'RENDICION', opciones: OPCIONES_CONTROL },
  { key: 'registro_fotografico_admin', numero: '16', etiqueta: 'Registro fotográfico administrativo (Control)', peso: 0, seccion: 'RENDICION', opciones: OPCIONES_CONTROL },
  { key: 'registro_fotografico_ejecucion', numero: '17', etiqueta: 'Registro fotográfico de la ejecución (antes, durante y después)', peso: 5, seccion: 'RENDICION', opciones: OPCIONES_5 },
  { key: 'acta_control_perceptivo', numero: '18', etiqueta: 'Acta de control perceptivo (Formato Contraloría)', peso: 10, seccion: 'RENDICION', opciones: OPCIONES_10 },
  { key: 'lista_beneficiarios', numero: '19', etiqueta: 'Lista de beneficiarios con cédula y teléfono (cuando aplique)', peso: 0, seccion: 'RENDICION', opciones: OPCIONES_OPCIONAL },
  { key: 'documento_notariado_vehiculos', numero: '19b', etiqueta: 'Documento notariado de compraventa de vehículos (cuando aplique)', peso: 0, seccion: 'RENDICION', opciones: OPCIONES_OPCIONAL },
  { key: 'documento_registrado_inmueble', numero: '19c', etiqueta: 'Documento registrado de compra de inmueble (cuando aplique)', peso: 0, seccion: 'RENDICION', opciones: OPCIONES_OPCIONAL },
] as const;

export type BaremoKey = (typeof CAMPOS_BAREMO)[number]['key'];
export type CampoBaremo = (typeof CAMPOS_BAREMO)[number];

export type BaremoValores = Partial<Record<BaremoKey, ValorBaremo>>;

const OPCIONES_POR_CLAVE = new Map<string, readonly ValorBaremo[]>(
  CAMPOS_BAREMO.map((campo) => [campo.key, campo.opciones]),
);

export function valoresBaremoVisibles(valores: unknown): BaremoValores {
  if (!valores || typeof valores !== 'object' || Array.isArray(valores)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(valores).filter(([clave, valor]) => {
      const opciones = OPCIONES_POR_CLAVE.get(clave);
      return Boolean(opciones?.includes(valor as ValorBaremo));
    }),
  ) as BaremoValores;
}
