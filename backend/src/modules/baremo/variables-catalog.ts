export type SeccionVariable =
  | 'IDENTIFICACION'
  | 'FINANCIAMIENTO'
  | 'RENDICION'
  | 'SEGUIMIENTO'
  | 'OTRO';

export type ClasificacionVariable = 'PONDERADO' | 'CONTROL' | 'OPCIONAL' | 'SIN_VALOR';

export interface VariableSheetDef {
  key: string;
  cabecera: string;
  etiqueta: string;
  seccion: SeccionVariable;
  clasificacion: ClasificacionVariable;
  peso: number;
  baremoKey?: string;
  alias?: string[];
}

export interface VariableSheet extends VariableSheetDef {
  clave: string;
  clavesAlias: string[];
  enRangoBaremo: boolean;
  valorada: boolean;
}

export interface VariableSheetValorada extends VariableSheet {
  valor: string;
  marcado: boolean;
  presente: boolean;
}

export function normalizarClaveVariable(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
}

export function esMarcado(valor: string): boolean {
  return ['SI', 'SÍ', 'YES', 'X', 'TRUE', '1', 'OK', 'ENTREGADO', 'CUMPLE', 'PRESENTE'].includes(
    (valor || '').trim().toUpperCase(),
  );
}

const DEFINICIONES: VariableSheetDef[] = [
  { key: 'municipio', cabecera: 'MUNICIPIO', etiqueta: 'Municipio', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'consulta', cabecera: 'CONSULTA', etiqueta: 'Consulta popular', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'codigo', cabecera: 'CODIGO', etiqueta: 'Código del proyecto', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'nombre_proyecto', cabecera: 'NOMBRE DEL PROYECTO', etiqueta: 'Nombre del proyecto', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'comuna', cabecera: 'COMUNA', etiqueta: 'Comuna', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'organizacion', cabecera: 'ORGANIZACIÓN', etiqueta: 'Organización', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'acta_constitutiva_cc', cabecera: 'ACTA CONSTITUTIVA DEL CC:', etiqueta: 'Acta constitutiva del CC', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'certificado_registro_cc', cabecera: 'CERTIFICADO DE REGISTRO DEL CC:', etiqueta: 'Certificado de registro del CC', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'codigo_situr', cabecera: 'CÓDIGO SITUR:', etiqueta: 'Código SITUR', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'rif_obpp_identificacion', cabecera: 'RIF OBPP:', etiqueta: 'RIF de la OBPP', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'cedulas_voceros_identificacion', cabecera: 'CEDULAS DE IDENTIDAD DE VOCEROS(AS):', etiqueta: 'Cédulas de voceros(as)', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'certificacion_bancaria', cabecera: 'CERTIFICACIÓN BANCARIA:', etiqueta: 'Certificación bancaria', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'acta_asamblea_ciudadanos', cabecera: 'ACTA DE ASAMBLEA DE CIUDADANOS(AS):', etiqueta: 'Acta de asamblea de ciudadanos(as)', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'informe_tecnico', cabecera: 'INFORME TÉCNICO', etiqueta: 'Informe técnico', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'comision_compra', cabecera: 'COMISIÓN DE COMPRA', etiqueta: 'Comisión de compra', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'adendum', cabecera: 'ADENDUM:', etiqueta: 'Adendum', seccion: 'IDENTIFICACION', clasificacion: 'SIN_VALOR', peso: 0 },

  { key: 'convenio', cabecera: 'CONVENIO', etiqueta: 'Convenio', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 10, baremoKey: 'convenio_financiamiento' },
  { key: 'informe_finiquito', cabecera: 'INFORME DE FINIQUITO', etiqueta: 'Informe de finiquito', seccion: 'OTRO', clasificacion: 'CONTROL', peso: 0 },
  { key: 'informe_contraloria_legado', cabecera: 'INFORME DE CONTRALORIA', etiqueta: 'Informe de contraloría (registro anterior)', seccion: 'FINANCIAMIENTO', clasificacion: 'CONTROL', peso: 0, baremoKey: 'informe_contraloria' },
  { key: 'rendicion_consejo_comunal', cabecera: 'RENDICIÓN ANTE CONSEJO COMUNAL', etiqueta: 'Rendición ante el consejo comunal', seccion: 'RENDICION', clasificacion: 'CONTROL', peso: 0, baremoKey: 'acta_asamblea_rendicion' },
  { key: 'rendicion_parlamento_comunal', cabecera: 'RENDICIÓN ANTE PARLAMENTO COMUNAL', etiqueta: 'Rendición ante el parlamento comunal', seccion: 'OTRO', clasificacion: 'CONTROL', peso: 0 },
  { key: 'rendicion_circuito_comunal_legado', cabecera: 'RENDICIÓN ANTE CIRCUITO COMUNAL (SI APLICA)', etiqueta: 'Rendición ante circuito comunal (registro anterior)', seccion: 'RENDICION', clasificacion: 'OPCIONAL', peso: 0, baremoKey: 'acta_rendicion_circuito' },
  { key: 'copias_facturas', cabecera: 'COPIAS DE FACTURAS', etiqueta: 'Copias de facturas', seccion: 'RENDICION', clasificacion: 'CONTROL', peso: 0, baremoKey: 'facturas_comprobantes' },
  { key: 'lista_beneficiarios_legado', cabecera: 'LISTA DE BENEFICIARIOS', etiqueta: 'Lista de beneficiarios (registro anterior)', seccion: 'RENDICION', clasificacion: 'CONTROL', peso: 0, baremoKey: 'lista_beneficiarios' },
  { key: 'autorizacion_voceros_ausentes', cabecera: 'AUTORIZAZCIÓN DE VOCEROS AUSENTES', etiqueta: 'Autorización de voceros ausentes', seccion: 'OTRO', clasificacion: 'CONTROL', peso: 0 },
  { key: 'estado_cuenta_final_legado', cabecera: 'ESTADO DE CUENTA FINAL', etiqueta: 'Estado de cuenta final (registro anterior)', seccion: 'RENDICION', clasificacion: 'CONTROL', peso: 0, baremoKey: 'estado_cuenta_final' },
  { key: 'convenio_financiamiento', cabecera: 'CONVENIO DE FINANCIAMIENTO FIRMADO POR VOCEROS(AS) ENTRE EL CONSEJO FEDERAL DE GOBIERNO – FONDO DE COMPENSACIÓN INTERTERRITORIAL Y LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO CFG.', etiqueta: 'Convenio de financiamiento (documento CFG)', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 10, baremoKey: 'convenio_financiamiento' },
  { key: 'acta_comision_contrataciones', cabecera: 'ACTA DE CONFORMACIÓN DE LA COMISIÓN DE CONTRATACIONES (COMPRAS). FORMATO CFG.', etiqueta: 'Acta de conformación de la comisión de contrataciones', seccion: 'FINANCIAMIENTO', clasificacion: 'CONTROL', peso: 0, baremoKey: 'acta_comision_contrataciones' },
  { key: 'acta_asamblea_postulacion', cabecera: 'ACTA DE ASAMBLEA DE CIUDADANAS Y CIUDADANOS PARA POSTULACIÓN DE PROYECTOS POR COMUNA O CIRCUITOS COMUNALES. FORMATO COMUNAS.', etiqueta: 'Acta de asamblea para postulación de proyectos', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 10, baremoKey: 'acta_asamblea_postulacion' },
  { key: 'rif_obpp', cabecera: 'REGISTRO DE INFORMACIÓN FISCAL (RIF) DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO COMUNA.', etiqueta: 'RIF de la OBPP', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'rif_obpp' },
  { key: 'acta_constitutiva_estructuras', cabecera: 'ACTA CONSTITUTIVA DE LAS ESTRUCTURAS DE AUTO GOBIERNO DE LA COMUNA. DOCUMENTO COMUNAS.', etiqueta: 'Acta constitutiva de las estructuras de autogobierno', seccion: 'FINANCIAMIENTO', clasificacion: 'CONTROL', peso: 0, baremoKey: 'acta_constitutiva_estructuras' },
  { key: 'certificado_situr', cabecera: 'CERTIFICADO DE REGISTRO DE LA OBPP EJECUTORA. (CÓDIGO SITUR). DOCUMENTO COMUNAS.', etiqueta: 'Certificado de registro de la OBPP (SITUR)', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'certificado_situr' },
  { key: 'cedulas_voceros', cabecera: 'COPIA DE CÉDULA DE LOS VOCEROS RESPONSABLES DE LA EJECUCIÓN DEL PROYECTO. DOCUMENTO VOCEROS', etiqueta: 'Copia de cédula de los voceros responsables', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'cedulas_voceros' },
  { key: 'referencia_bancaria', cabecera: 'REFERENCIA BANCARIA DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO COMUNA.', etiqueta: 'Referencia bancaria de la OBPP', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'referencia_bancaria' },
  { key: 'acta_totalizacion_cne', cabecera: 'ACTA DE TOTALIZACIÓN CONSULTA POPULAR NACIONAL EMITIDA POR EL CONSEJO NACIONAL ELECTORAL. DOCUMENTO CNE', etiqueta: 'Acta de totalización emitida por el CNE', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'acta_totalizacion_cne' },
  { key: 'acta_conformidad_cfg', cabecera: 'ACTA DE CONFORMIDAD DEL CFG FIRMADA POR LOS CINCO VOCEROS RESPONSABLES. FORMATO CFG', etiqueta: 'Acta de conformidad del CFG', seccion: 'FINANCIAMIENTO', clasificacion: 'CONTROL', peso: 0, baremoKey: 'acta_conformidad_cfg' },
  { key: 'ficha_descriptiva', cabecera: 'FICHA DESCRIPTIVA DEL PROYECTO. FORMATO CFG', etiqueta: 'Ficha descriptiva del proyecto', seccion: 'FINANCIAMIENTO', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'ficha_descriptiva' },
  { key: 'ademdun', cabecera: 'ADEMDUN', etiqueta: 'Ademdun (registro anterior)', seccion: 'OTRO', clasificacion: 'CONTROL', peso: 0 },
  { key: 'rendicion', cabecera: 'RENDICION', etiqueta: 'Rendición (registro anterior)', seccion: 'OTRO', clasificacion: 'CONTROL', peso: 0 },
  { key: 'informe_contraloria_obpp', cabecera: 'INFORME DE CONTRALORÍA POR PARTE DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO DE SISTEMA CFG', etiqueta: 'Informe de contraloría de la OBPP', seccion: 'RENDICION', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'informe_contraloria' },
  { key: 'informe_rendicion_obpp', cabecera: 'INFORME DE RENDICIÓN POR PARTE DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO DE SISTEMA CFG', etiqueta: 'Informe de rendición de la OBPP', seccion: 'RENDICION', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'informe_rendicion_obpp' },
  { key: 'acta_asamblea_rendicion', cabecera: 'ACTA DE ASAMBLEA DE CIUDADANAS Y CIUDADANOS RELATIVA A LA RENDICIÓN DE CUENTAS DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR ANTE LA COMUNIDAD. FORMATO CFG', etiqueta: 'Acta de asamblea de rendición de cuentas', seccion: 'RENDICION', clasificacion: 'PONDERADO', peso: 10, baremoKey: 'acta_asamblea_rendicion' },
  { key: 'acta_rendicion_circuito', cabecera: 'ACTA DE RENDICIÓN ANTE EL CIRCUITO COMUNAL (SOLO PARA LOS CASOS QUE NO EXISTA UNA COMUNA)', etiqueta: 'Acta de rendición ante el circuito comunal', seccion: 'RENDICION', clasificacion: 'OPCIONAL', peso: 0, baremoKey: 'acta_rendicion_circuito' },
  { key: 'registro_control_gastos', cabecera: 'REGISTRO DE CONTROL DE GASTOS: REALIZADOS POR LA OBPP PARA LA EJECUCIÓN DEL PROYECTO. FORMATO CONTRALORÍA', etiqueta: 'Registro de control de gastos', seccion: 'RENDICION', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'registro_control_gastos' },
  { key: 'facturas_comprobantes', cabecera: 'FACTURAS FISCALES, ESTADOS DE CUENTA Y/O COMPROBANTES DE PAGOS REALIZADOS. DOCUMENTOS DE LA COMUNA', etiqueta: 'Facturas fiscales y comprobantes de pago', seccion: 'RENDICION', clasificacion: 'PONDERADO', peso: 10, baremoKey: 'facturas_comprobantes' },
  { key: 'estado_cuenta_final', cabecera: 'ESTADO DE CUENTA FINAL DEL FINANCIAMIENTO.', etiqueta: 'Estado de cuenta final del financiamiento', seccion: 'RENDICION', clasificacion: 'CONTROL', peso: 0, baremoKey: 'estado_cuenta_final' },
  { key: 'registro_fotografico_admin', cabecera: 'REGISTRO FOTOGRÁFICO ADMINISTRATIVO. FIRMA DE CONVENIO, CARTEL DE INVITACIÓN A RENDICIÓN DE CUENTA Y ASAMBLEA DE RENDICIÓN DE CUENTAS. DOCUMENTOS DE LA COMUNA', etiqueta: 'Registro fotográfico administrativo', seccion: 'RENDICION', clasificacion: 'CONTROL', peso: 0, baremoKey: 'registro_fotografico_admin' },
  { key: 'registro_fotografico_ejecucion', cabecera: 'REGISTRO FOTOGRÁFICO DE LA EJECUCIÓN DEL PROYECTO (ANTES, DURANTE Y DESPUÉS). DOCUMENTOS DE LA COMUNA', etiqueta: 'Registro fotográfico de la ejecución', seccion: 'RENDICION', clasificacion: 'PONDERADO', peso: 5, baremoKey: 'registro_fotografico_ejecucion' },
  { key: 'acta_control_perceptivo', cabecera: 'ACTA DE CONTROL PERCEPTIVO. FORMATO CONTRALORÍA', etiqueta: 'Acta de control perceptivo', seccion: 'RENDICION', clasificacion: 'PONDERADO', peso: 10, baremoKey: 'acta_control_perceptivo' },
  { key: 'lista_beneficiarios', cabecera: 'LISTA DE BENEFICIARIOS CON CÉDULA Y TLF (CUANDO APLIQUE)', etiqueta: 'Lista de beneficiarios con cédula y teléfono', seccion: 'RENDICION', clasificacion: 'OPCIONAL', peso: 0, baremoKey: 'lista_beneficiarios' },
  { key: 'documento_notariado_vehiculos', cabecera: 'DOCUMENTO NOTARIADO DE COMPRAVENTA DE VEHÍCULOS', etiqueta: 'Documento notariado de compraventa de vehículos', seccion: 'RENDICION', clasificacion: 'OPCIONAL', peso: 0, baremoKey: 'documento_notariado_vehiculos' },
  { key: 'documento_registrado_inmueble', cabecera: 'DOCUMENTO REGISTRADO DE COMPRA DE INMUEBLE.', etiqueta: 'Documento registrado de compra de inmueble', seccion: 'RENDICION', clasificacion: 'OPCIONAL', peso: 0, baremoKey: 'documento_registrado_inmueble' },

  { key: 'documento_propiedad_saren', cabecera: 'DOCUMENTO DE PROPIEDAD A NOMBRE DE LA OBPP ANTE EL SAREN', etiqueta: 'Documento de propiedad ante el SAREN', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'observaciones_saren', cabecera: 'OBSERVACIONES RELACIONADO CON EL DOCUMENTO DE PROPIEDAD ANTE EL SAREN', etiqueta: 'Observaciones del documento ante el SAREN', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'estatus', cabecera: 'ESTATUS', etiqueta: 'Estatus', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'incidencia', cabecera: 'INCIDENCIA', etiqueta: 'Incidencia', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'observaciones', cabecera: 'OBSERVACIONES', etiqueta: 'Observaciones', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'enviado_dt', cabecera: 'ENVIADO A DT', etiqueta: 'Enviado a DT', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'culminado', cabecera: 'CULMINADO', etiqueta: 'Culminado', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'digitalizado', cabecera: 'DIGITALIZADO', etiqueta: 'Digitalizado', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'comuna_seguimiento', cabecera: 'COMUNA', etiqueta: 'Comuna (seguimiento)', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'banco', cabecera: 'BANCO', etiqueta: 'Banco', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'estatus_proyecto_fisico', cabecera: 'ESTATUS DEL PROYECTO FISICO', etiqueta: 'Estatus del proyecto físico', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'evaluacion_politica', cabecera: 'EVALUACION POLITICA', etiqueta: 'Evaluación política', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'ponderacion', cabecera: 'PONDERACION', etiqueta: 'Ponderación', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'ultimo_cambio', cabecera: 'ULTIMO CAMBIO', etiqueta: 'Último cambio', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'fecha_desembolso', cabecera: 'FECHA DE DESEMBOLSO', etiqueta: 'Fecha de desembolso', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'desembolso', cabecera: 'DESEMBOLSO', etiqueta: 'Desembolso', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'tiempo', cabecera: 'TIEMPO', etiqueta: 'Tiempo', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'transformacion', cabecera: 'TRANSFORMACIÓN', etiqueta: 'Transformación', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'sector_inversion', cabecera: 'SECTOR DE INVERSIÓN', etiqueta: 'Sector de inversión', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'categoria', cabecera: 'CATEGORÍA', etiqueta: 'Categoría', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'subcategoria', cabecera: 'SUB-CATEGORÍA', etiqueta: 'Subcategoría', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'ubicacion', cabecera: 'UBICACIÓN', etiqueta: 'Ubicación', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'consejos_comunales', cabecera: 'CONSEJOS COMUNALES', etiqueta: 'Consejos comunales', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'vencidos', cabecera: 'VENCIDOS', etiqueta: 'Vencidos', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'porcentaje', cabecera: 'PORCENTAJE', etiqueta: 'Porcentaje', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0, alias: ['%'] },
  { key: 'responsable_sala', cabecera: 'RESPONSABLE DE SALA', etiqueta: 'Responsable de sala', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'telefono_sala', cabecera: 'TELEFONO SALA', etiqueta: 'Teléfono de sala', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'sistematizador', cabecera: 'SISTEMATIZADOR', etiqueta: 'Sistematizador', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'telefono_sistematizador', cabecera: 'TELEFONO SISTEMATIZADOR', etiqueta: 'Teléfono del sistematizador', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'nro_cuenta', cabecera: 'NRO_CUENTA', etiqueta: 'Número de cuenta', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
  { key: 'banco_transferido', cabecera: 'BANCO TRANSFERIDO', etiqueta: 'Banco transferido', seccion: 'SEGUIMIENTO', clasificacion: 'SIN_VALOR', peso: 0 },
];

export const VARIABLES_SHEET: VariableSheet[] = DEFINICIONES.map((def, indice) => ({
  ...def,
  clave: normalizarClaveVariable(def.cabecera) || def.key.toUpperCase(),
  clavesAlias: (def.alias || []).map(normalizarClaveVariable),
  enRangoBaremo: indice >= 16 && indice <= 51,
  valorada: def.clasificacion === 'PONDERADO',
}));

export const VARIABLES_RANGO_BAREMO = VARIABLES_SHEET.filter((v) => v.enRangoBaremo);

const VARIABLES_PONDERADAS = VARIABLES_RANGO_BAREMO.filter((v) => v.valorada);

export const CATALOGO_VARIABLES = {
  total: VARIABLES_SHEET.length,
  en_rango_baremo: VARIABLES_RANGO_BAREMO.length,
  ponderadas: VARIABLES_PONDERADAS.length,
  peso_total: VARIABLES_PONDERADAS.filter(
    (v, indice, lista) => !v.baremoKey || lista.findIndex((otro) => otro.baremoKey === v.baremoKey) === indice,
  ).reduce((suma, v) => suma + v.peso, 0),
  variables: VARIABLES_SHEET,
};

export function normalizarVariablesSheet(
  campos: Array<{ campo: string; valor: string }> = [],
): VariableSheetValorada[] {
  const porClave = new Map<string, string>();
  for (const campo of campos) {
    const clave = normalizarClaveVariable(campo.campo);
    if (clave && !porClave.has(clave)) porClave.set(clave, campo.valor || '');
  }
  return VARIABLES_SHEET.map((variable) => {
    let valor = porClave.get(variable.clave) ?? '';
    if (!valor) {
      for (const alias of variable.clavesAlias) {
        const alternativo = porClave.get(alias);
        if (alternativo !== undefined) {
          valor = alternativo;
          break;
        }
      }
    }
    return {
      ...variable,
      valor,
      marcado: esMarcado(valor),
      presente: Boolean(valor.trim()),
    };
  });
}

export function variablesEnRango(campos: Array<{ campo: string; valor: string }> = []) {
  return normalizarVariablesSheet(campos).filter((v) => v.enRangoBaremo);
}
