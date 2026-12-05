export function parsearCsv(texto: string): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let enComillas = false;
  const contenido = texto.replace(/^\uFEFF/, '');

  const terminarCampo = () => {
    fila.push(campo.trim());
    campo = '';
  };
  const terminarFila = () => {
    terminarCampo();
    if (fila.some((valor) => valor !== '')) filas.push(fila);
    fila = [];
  };

  for (let i = 0; i < contenido.length; i += 1) {
    const caracter = contenido[i];
    if (enComillas) {
      if (caracter === '"' && contenido[i + 1] === '"') {
        campo += '"';
        i += 1;
      } else if (caracter === '"') {
        enComillas = false;
      } else {
        campo += caracter;
      }
      continue;
    }
    if (caracter === '"' && campo.trim() === '') {
      enComillas = true;
    } else if (caracter === ',') {
      terminarCampo();
    } else if (caracter === '\n' || caracter === '\r') {
      if (caracter === '\r' && contenido[i + 1] === '\n') i += 1;
      terminarFila();
    } else {
      campo += caracter;
    }
  }
  if (campo !== '' || fila.length > 0) terminarFila();
  return filas;
}
