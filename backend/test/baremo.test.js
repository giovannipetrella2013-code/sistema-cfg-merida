const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { ForbiddenException } = require('@nestjs/common');

const raiz = path.join(__dirname, '..');
const {
  BAREMO_ITEMS,
  BaremoService,
  VALORES_BAREMO,
  aplicarValoresBaremo,
  calcularBaremoDesdeCampos,
  clasificarBaremo,
  esValorBaremo,
  GuardarBaremoDto,
  resumenBaremo,
  valoresBaremoValidos,
} = require(path.join(raiz, 'dist/modules/baremo/baremo.module.js'));
const { BaremoValoresDto } = require(path.join(raiz, 'dist/modules/proyectos/dtos.js'));
const {
  CATALOGO_VARIABLES,
  VARIABLES_RANGO_BAREMO,
  normalizarVariablesSheet,
} = require(path.join(raiz, 'dist/modules/baremo/variables-catalog.js'));
const {
  CABECERAS_NUEVO_BAREMO_SHEET,
  CAMPOS_NUEVO_BAREMO_SHEET,
  campoNuevoBaremoPorCabecera,
  validarCamposGoogleSheet,
  valoresBaremoDesdeCamposSheet,
} = require(path.join(raiz, 'dist/modules/baremo/nuevo-baremo-sheet.js'));
const {
  UpdateExpedienteDto,
} = require(path.join(raiz, 'dist/modules/google-sheet/google-sheet.controller.js'));

test('el catálogo cubre todas las columnas y marca el rango valorado de 36 variables', () => {
  assert.equal(CATALOGO_VARIABLES.total, 83);
  assert.equal(CATALOGO_VARIABLES.en_rango_baremo, 36);
  assert.equal(VARIABLES_RANGO_BAREMO.length, 36);
  assert.equal(CATALOGO_VARIABLES.peso_total, 100);
  const primeras = VARIABLES_RANGO_BAREMO[0];
  const ultimas = VARIABLES_RANGO_BAREMO[VARIABLES_RANGO_BAREMO.length - 1];
  assert.equal(primeras.key, 'convenio');
  assert.equal(ultimas.key, 'documento_registrado_inmueble');
  const claves = VARIABLES_RANGO_BAREMO.map((variable) => variable.key);
  assert.equal(new Set(claves).size, claves.length);
});

test('el baremo del PDF tiene 24 ítems y 100 puntos ponderados', () => {
  assert.equal(BAREMO_ITEMS.length, 24);
  const ponderados = BAREMO_ITEMS.filter((item) => item.tipo === 'PONDERADO');
  assert.equal(ponderados.length, 15);
  assert.equal(ponderados.reduce((suma, item) => suma + item.peso, 0), 100);
  const claves = new Set(BAREMO_ITEMS.map((item) => item.key));
  assert.ok(claves.has('documento_notariado_vehiculos'));
  assert.ok(claves.has('documento_registrado_inmueble'));
  assert.ok(BAREMO_ITEMS.every((item) => item.variables.length > 0));
  const inmueble = BAREMO_ITEMS.find((item) => item.key === 'documento_registrado_inmueble');
  assert.equal(inmueble.tipo, 'OPCIONAL');
  assert.equal(inmueble.peso, 0);
});

test('la escala del PDF aplica sus cuatro estatus y falla cerrado en el hueco 46-49', () => {
  assert.equal(clasificarBaremo(100).estatus, 'COMPLETO');
  assert.equal(clasificarBaremo(95).estatus, 'APROBADO');
  assert.equal(clasificarBaremo(80).estatus, 'APROBADO');
  assert.equal(clasificarBaremo(75).estatus, 'EN_PROCESO');
  assert.equal(clasificarBaremo(50).estatus, 'EN_PROCESO');
  assert.equal(clasificarBaremo(45).estatus, 'ALERTA');
  assert.equal(clasificarBaremo(48).estatus, 'ALERTA');
});

test('las variables normalizadas no confunden CONVENIO con el documento de financiamiento', () => {
  const variables = normalizarVariablesSheet([
    { campo: 'CONVENIO', valor: 'SI' },
    {
      campo: 'CONVENIO DE FINANCIAMIENTO FIRMADO POR VOCEROS(AS) ENTRE EL CONSEJO FEDERAL DE GOBIERNO',
      valor: '',
    },
  ]);
  const convenio = variables.find((variable) => variable.key === 'convenio');
  const financiamiento = variables.find((variable) => variable.key === 'convenio_financiamiento');
  assert.equal(convenio.marcado, true);
  assert.equal(financiamiento.marcado, false);
});

test('el baremo se calcula desde las cabeceras reales de la hoja y sus alias legacy', () => {
  const campos = [
    { campo: 'CONVENIO', valor: 'SI' },
    { campo: 'ACTA DE ASAMBLEA DE CIUDADANAS Y CIUDADANOS PARA POSTULACIÓN DE PROYECTOS POR COMUNA O CIRCUITOS COMUNALES. FORMATO COMUNAS.', valor: 'SI' },
    { campo: 'REGISTRO DE INFORMACIÓN FISCAL (RIF) DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO COMUNA.', valor: 'SI' },
    { campo: 'CERTIFICADO DE REGISTRO DE LA OBPP EJECUTORA. (CÓDIGO SITUR). DOCUMENTO COMUNAS.', valor: 'SI' },
    { campo: 'COPIA DE CÉDULA DE LOS VOCEROS RESPONSABLES DE LA EJECUCIÓN DEL PROYECTO. DOCUMENTO VOCEROS', valor: 'SI' },
    { campo: 'REFERENCIA BANCARIA DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO COMUNA.', valor: 'SI' },
    { campo: 'ACTA DE TOTALIZACIÓN CONSULTA POPULAR NACIONAL EMITIDA POR EL CONSEJO NACIONAL ELECTORAL. DOCUMENTO CNE', valor: 'SI' },
    { campo: 'FICHA DESCRIPTIVA DEL PROYECTO. FORMATO CFG', valor: 'SI' },
    { campo: 'INFORME DE CONTRALORÍA POR PARTE DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO DE SISTEMA CFG', valor: 'SI' },
    { campo: 'INFORME DE RENDICIÓN POR PARTE DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR. DOCUMENTO DE SISTEMA CFG', valor: 'SI' },
    { campo: 'ACTA DE ASAMBLEA DE CIUDADANAS Y CIUDADANOS RELATIVA A LA RENDICIÓN DE CUENTAS DE LA ORGANIZACIÓN DE BASE DEL PODER POPULAR ANTE LA COMUNIDAD. FORMATO CFG', valor: 'SI' },
    { campo: 'REGISTRO DE CONTROL DE GASTOS: REALIZADOS POR LA OBPP PARA LA EJECUCIÓN DEL PROYECTO. FORMATO CONTRALORÍA', valor: 'SI' },
    { campo: 'FACTURAS FISCALES, ESTADOS DE CUENTA Y/O COMPROBANTES DE PAGOS REALIZADOS. DOCUMENTOS DE LA COMUNA', valor: 'SI' },
    { campo: 'REGISTRO FOTOGRÁFICO DE LA EJECUCIÓN DEL PROYECTO (ANTES, DURANTE Y DESPUÉS). DOCUMENTOS DE LA COMUNA', valor: 'SI' },
    { campo: 'ACTA DE CONTROL PERCEPTIVO. FORMATO CONTRALORÍA', valor: 'SI' },
  ];
  const calculado = calcularBaremoDesdeCampos(campos);
  assert.equal(calculado.resumen.peso_total, 100);
  assert.equal(calculado.resumen.peso_cumplido, 100);
  assert.equal(calculado.resumen.porcentaje, 100);
  assert.equal(calculado.resumen.estatus, 'COMPLETO');
  assert.equal(calculado.resumen.items_total, 24);

  const sinDatos = calcularBaremoDesdeCampos([], { convenio: 'SI', rendicion: 'SI' });
  assert.equal(sinDatos.resumen.peso_cumplido, 15);
  assert.equal(sinDatos.resumen.estatus, 'ALERTA');
});

test('los documentos opcionales de compraventa se reconocen por su cabecera exacta', () => {
  const calculado = calcularBaremoDesdeCampos([
    { campo: 'DOCUMENTO NOTARIADO DE COMPRAVENTA DE VEHÍCULOS', valor: 'SI' },
    { campo: 'DOCUMENTO REGISTRADO DE COMPRA DE INMUEBLE.', valor: 'SI' },
  ]);
  const notariado = calculado.items.find((item) => item.key === 'documento_notariado_vehiculos');
  const inmueble = calculado.items.find((item) => item.key === 'documento_registrado_inmueble');
  assert.equal(notariado.cumple, true);
  assert.equal(inmueble.cumple, true);
  assert.equal(calculado.resumen.porcentaje, 0);
});

test('los desplegables del baremo tienen seis valores y aceptan los 24 requisitos del PDF', () => {
  assert.deepEqual([...VALORES_BAREMO], ['0%', '5%', '10%', 'Control', 'Opcional', 'No aplica']);
  assert.equal(esValorBaremo('5%'), true);
  assert.equal(esValorBaremo('15%'), false);

  const valores = Object.fromEntries(BAREMO_ITEMS.map((item) => [item.key, '5%']));
  const errores = validateSync(plainToInstance(BaremoValoresDto, valores), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  assert.equal(errores.length, 0);
});

test('el DTO del baremo rechaza valores fuera de lista y claves inventadas', () => {
  const errores = validateSync(
    plainToInstance(BaremoValoresDto, {
      convenio_financiamiento: '15%',
      campo_inexistente: 'SI',
      ficha_descriptiva: '5%',
    }),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  assert.ok(errores.some((error) => error.property === 'convenio_financiamiento'));
  assert.ok(errores.some((error) => error.property === 'campo_inexistente'));
  assert.ok(!errores.some((error) => error.property === 'ficha_descriptiva'));
});

test('el guardado de baremo acepta el Nuevo Baremo 2026 y rechaza claves inventadas', () => {
  const valido = validateSync(
    plainToInstance(GuardarBaremoDto, {
      items: [],
      baremo_valores: { convenio_financiamiento: '10%', ficha_descriptiva: '5%' },
    }),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  assert.equal(valido.length, 0);

  const invalido = validateSync(
    plainToInstance(GuardarBaremoDto, {
      items: [],
      baremo_valores: { convenio_financiamiento: '5%', clave_inexistente: '10%' },
    }),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  assert.ok(invalido.length > 0);
  assert.ok(invalido.some((error) => error.property === 'baremo_valores'));
  assert.ok(JSON.stringify(invalido).includes('clave_inexistente'));
});

test('guardar baremo permite ADMIN_CFG en servicio y deniega roles de consulta', async () => {
  const proyectoId = '11111111-1111-4111-8111-111111111111';
  const proyecto = {
    id: proyectoId,
    codigo: 'PRY-2026-001',
    nombre: 'Proyecto de prueba',
    municipio_id: 1,
    sala_id: null,
    datos_formato: {},
  };
  const dataSource = {
    query: async (sql) => {
      if (sql.includes('SELECT id, municipio_id, sala_id FROM sigmpp.proyecto')) {
        return [{ id: proyecto.id, municipio_id: proyecto.municipio_id, sala_id: proyecto.sala_id }];
      }
      if (sql.includes('SELECT id, codigo, nombre, municipio_id, sala_id, datos_formato')) {
        return [proyecto];
      }
      if (sql.includes('SELECT item_key, cumple, observacion, actualizado_en')) return [];
      throw new Error(`Consulta inesperada: ${sql}`);
    },
    transaction: async (ejecutar) =>
      ejecutar({
        query: async (sql, parametros) => {
          if (sql.includes('UPDATE sigmpp.proyecto')) {
            proyecto.datos_formato.baremo_valores = {
              ...(proyecto.datos_formato.baremo_valores ?? {}),
              ...JSON.parse(parametros[1]),
            };
          }
          return [];
        },
      }),
  };
  const scope = {
    resolve: async () => ({ municipioId: null, salaIds: [], bloqueado: false }),
  };
  const servicio = new BaremoService(dataSource, scope);

  await assert.rejects(
    servicio.guardar({ rol: 'CONSULTOR_MUNICIPAL' }, proyectoId, [], {}),
    ForbiddenException,
  );
  const respuesta = await servicio.guardar(
    { rol: 'ADMIN_CFG', sub: 'usuario-admin' },
    proyectoId,
    [],
    { ficha_descriptiva: '5%' },
  );
  assert.equal(respuesta.valores.ficha_descriptiva, '5%');
});

test('el catálogo del sheet exporta 24 cabeceras del nuevo baremo y coincide con el frontend', () => {
  assert.equal(CAMPOS_NUEVO_BAREMO_SHEET.length, 24);
  assert.equal(new Set(CABECERAS_NUEVO_BAREMO_SHEET).size, 24);
  assert.equal(
    CABECERAS_NUEVO_BAREMO_SHEET[0],
    'NUEVO BAREMO 2026 - 1. Convenio de financiamiento (Documento CFG)',
  );
  assert.equal(
    CABECERAS_NUEVO_BAREMO_SHEET[23],
    'NUEVO BAREMO 2026 - 19c. Documento registrado de compra de inmueble (cuando aplique)',
  );
  const frontend = fs.readFileSync(
    path.join(raiz, '..', 'frontend', 'src', 'lib', 'baremo.ts'),
    'utf8',
  );
  for (const campo of CAMPOS_NUEVO_BAREMO_SHEET) {
    assert.ok(frontend.includes(`numero: '${campo.numero}', etiqueta: '${campo.etiqueta}'`));
  }
});

test('los valores del baremo se leen por cabecera y se descartan los inválidos', () => {
  const convenio = CABECERAS_NUEVO_BAREMO_SHEET[0];
  const comision = CABECERAS_NUEVO_BAREMO_SHEET[1];
  const beneficiarios = CABECERAS_NUEVO_BAREMO_SHEET[21];
  assert.deepEqual([...campoNuevoBaremoPorCabecera(convenio).valores], ['0%', '10%', 'No aplica']);
  assert.deepEqual([...campoNuevoBaremoPorCabecera(comision).valores], ['Control', 'No aplica']);
  assert.deepEqual([...campoNuevoBaremoPorCabecera(beneficiarios).valores], ['Opcional']);
  const valores = valoresBaremoDesdeCamposSheet([
    { campo: convenio, valor: '10%' },
    { campo: comision, valor: 'SI' },
    { campo: beneficiarios, valor: 'Opcional' },
  ]);
  assert.equal(valores.convenio_financiamiento, '10%');
  assert.equal(valores.acta_comision_contrataciones, undefined);
  assert.equal(valores.lista_beneficiarios, 'Opcional');
});

test('la validación del sheet rechaza campos inventados, valores inválidos y tamaños excesivos', () => {
  const cabeceras = ['MUNICIPIO', 'CODIGO'];
  const convenio = CABECERAS_NUEVO_BAREMO_SHEET[0];
  assert.doesNotThrow(() =>
    validarCamposGoogleSheet(
      [
        { campo: 'CODIGO', valor: 'X' },
        { campo: convenio, valor: '10%' },
      ],
      cabeceras,
    ),
  );
  assert.throws(
    () => validarCamposGoogleSheet([{ campo: 'CLAVE_INVENTADA', valor: 'x' }], cabeceras),
    /no_permitido/,
  );
  assert.throws(
    () => validarCamposGoogleSheet([{ campo: convenio, valor: '15%' }], cabeceras),
    /valor_baremo/,
  );
  assert.throws(
    () => validarCamposGoogleSheet([{ campo: 'CODIGO', valor: 'x'.repeat(2001) }], cabeceras),
    /valor/,
  );
  assert.throws(
    () =>
      validarCamposGoogleSheet(
        Array.from({ length: 81 }, () => ({ campo: 'CODIGO', valor: 'x' })),
        cabeceras,
      ),
    /campos/,
  );
});

test('el PATCH de actualización limita cantidad y tamaño de campos', () => {
  const exceso = validateSync(
    plainToInstance(UpdateExpedienteDto, {
      codigo: 'X',
      campos: Array.from({ length: 81 }, (_, indice) => ({ campo: `C${indice}`, valor: 'x' })),
    }),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  assert.ok(exceso.some((error) => error.property === 'campos'));
  const largo = validateSync(
    plainToInstance(UpdateExpedienteDto, {
      codigo: 'X',
      campos: [{ campo: 'CODIGO', valor: 'x'.repeat(2001) }],
    }),
    { whitelist: true, forbidNonWhitelisted: true },
  );
  assert.ok(largo.length > 0);
});

test('la selección explícita recalcula el puntaje y descarta valores no permitidos', () => {
  const items = BAREMO_ITEMS.map((item) => ({
    key: item.key,
    peso: item.peso,
    tipo: item.tipo,
    cumple: false,
  }));
  const aplicados = aplicarValoresBaremo(items, {
    convenio_financiamiento: '10%',
    rif_obpp: '5%',
    ficha_descriptiva: '0%',
    acta_totalizacion_cne: 'Control',
    acta_rendicion_circuito: 'No aplica',
    acta_control_perceptivo: '99%',
    clave_inexistente: '10%',
  });
  const porClave = Object.fromEntries(aplicados.map((item) => [item.key, item]));
  assert.equal(porClave.convenio_financiamiento.cumple, true);
  assert.equal(porClave.convenio_financiamiento.valor, '10%');
  assert.equal(porClave.rif_obpp.cumple, true);
  assert.equal(porClave.ficha_descriptiva.cumple, false);
  assert.equal(porClave.acta_totalizacion_cne.cumple, false);
  assert.equal(porClave.acta_rendicion_circuito.cumple, false);
  assert.equal(porClave.acta_control_perceptivo.cumple, false);
  assert.equal(porClave.acta_control_perceptivo.valor, null);

  const resumen = resumenBaremo(aplicados);
  assert.equal(resumen.peso_cumplido, 15);
  assert.equal(resumen.porcentaje, 15);
  assert.deepEqual(
    Object.keys(valoresBaremoValidos({ convenio_financiamiento: '5%', clave_inexistente: '10%' })),
    ['convenio_financiamiento'],
  );
});
