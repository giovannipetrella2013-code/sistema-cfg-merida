export const SNIPPET_TERRITORIO_APPS_SCRIPT = `function doPost(e) {
  try {
    var body = e.postData.contents;
    var data = JSON.parse(body);
    var props = PropertiesService.getScriptProperties();
    var secreto = props.getProperty('SECRETO_WEBHOOK') || '';
    var marca = e.parameter.marca || '';
    var nonce = e.parameter.nonce || '';
    var firma = e.parameter.firma || '';
    var idempotencia = e.parameter.idempotencia || '';
    if (!secreto || !marca || !nonce || !firma || !idempotencia) {
      return respuesta(401, { resultado: 'ERROR' });
    }
    if (Math.abs(Date.now() - Number(marca)) > 300000) {
      return respuesta(401, { resultado: 'ERROR' });
    }
    var esperada = aHex(Utilities.computeHmacSha256Signature(marca + '.' + nonce + '.' + body, secreto));
    if (!iguales(esperada, firma)) return respuesta(401, { resultado: 'ERROR' });
    var claveIdem = 'idem_' + idempotencia;
    var visto = props.getProperty(claveIdem);
    if (visto && Date.now() - Number(visto) < 600000) {
      return respuesta(200, { resultado: 'ENVIADO' });
    }
    props.setProperty(claveIdem, String(Date.now()));

    var hoja = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    var valores = hoja.getDataRange().getValues();
    var cabeceras = valores[0];
    var columnaBusqueda = indiceColumna(cabeceras, data.CLAVE_BUSQUEDA);
    var valorBusqueda = normaliza(data.VALOR_BUSQUEDA || '');
    var porCabecera = mapaCampos(data.CAMPOS || []);
    var fila = -1;
    if (columnaBusqueda >= 0 && valorBusqueda) {
      for (var i = 1; i < valores.length; i++) {
        if (normaliza(valores[i][columnaBusqueda]) === valorBusqueda) { fila = i; break; }
      }
    }
    if (fila === -1) {
      hoja.appendRow(cabeceras.map(function (cabecera) { return porCabecera[normaliza(cabecera)] || ''; }));
    } else {
      for (var c = 0; c < cabeceras.length; c++) {
        var valor = porCabecera[normaliza(cabeceras[c])];
        if (valor !== undefined) hoja.getRange(fila + 1, c + 1).setValue(valor);
      }
    }
    return respuesta(200, { resultado: 'ENVIADO' });
  } catch (err) {
    return respuesta(500, { resultado: 'ERROR' });
  }
}

function indiceColumna(cabeceras, nombre) {
  var objetivo = normaliza(nombre);
  for (var i = 0; i < cabeceras.length; i++) {
    if (normaliza(cabeceras[i]) === objetivo) return i;
  }
  return -1;
}

function mapaCampos(campos) {
  var mapa = {};
  for (var i = 0; i < campos.length; i++) mapa[normaliza(campos[i].campo)] = campos[i].valor;
  return mapa;
}

function normaliza(texto) {
  return String(texto || '').normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function aHex(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function iguales(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function respuesta(codigo, cuerpo) {
  return ContentService.createTextOutput(JSON.stringify(cuerpo)).setMimeType(ContentService.MimeType.JSON);
}`;
