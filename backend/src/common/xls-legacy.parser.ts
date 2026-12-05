const FIRMA_OLE2 = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

interface CeldaXls {
  fila: number;
  columna: number;
  valor: string;
}

interface RegistroBiff {
  id: number;
  datos: Buffer;
}

export function esXlsLegacy(buffer: Buffer): boolean {
  return buffer.length >= 8 && buffer.subarray(0, 8).equals(FIRMA_OLE2);
}

function tamanoSector(buffer: Buffer): number {
  return 1 << buffer.readUInt16LE(30);
}

function tamanoMiniSector(buffer: Buffer): number {
  return 1 << buffer.readUInt16LE(32);
}

function leerSectoresFat(buffer: Buffer, sectorSize: number): number[] {
  const sectoresFat: number[] = [];
  for (let i = 0; i < 109; i += 1) {
    const valor = buffer.readUInt32LE(76 + i * 4);
    if (valor !== 0xffffffff && valor < 0xfffffff0) sectoresFat.push(valor);
  }
  let difat = buffer.readUInt32LE(68);
  let restantes = buffer.readUInt32LE(72);
  while (difat !== 0xfffffffe && restantes > 0 && difat < 0xfffffff0) {
    const base = 512 + difat * sectorSize;
    const entradas = sectorSize / 4;
    for (let i = 0; i < entradas - 1 && restantes > 0; i += 1) {
      const valor = buffer.readUInt32LE(base + i * 4);
      if (valor !== 0xffffffff && valor < 0xfffffff0) sectoresFat.push(valor);
      restantes -= 1;
    }
    difat = buffer.readUInt32LE(base + (entradas - 1) * 4);
  }
  const fat: number[] = [];
  const entradasPorSector = sectorSize / 4;
  sectoresFat.forEach((numero, indice) => {
    const base = 512 + numero * sectorSize;
    for (let i = 0; i < entradasPorSector; i += 1) {
      fat[indice * entradasPorSector + i] = buffer.readUInt32LE(base + i * 4);
    }
  });
  return fat;
}

function leerRegistrosBiff(buffer: Buffer): RegistroBiff[] {
  const registros: RegistroBiff[] = [];
  let desplazamiento = 0;
  while (desplazamiento + 4 <= buffer.length) {
    const id = buffer.readUInt16LE(desplazamiento);
    const tamano = buffer.readUInt16LE(desplazamiento + 2);
    const datos = buffer.subarray(desplazamiento + 4, desplazamiento + 4 + tamano);
    registros.push({ id, datos });
    desplazamiento += 4 + tamano;
  }
  return registros;
}

function decodedorSst(datos: Buffer): string[] {
  const total = datos.readUInt32LE(0);
  const unicas = datos.readUInt32LE(4);
  const cadenas: string[] = [];
  let posicion = 8;
  for (let i = 0; i < unicas && posicion + 3 <= datos.length; i += 1) {
    const longitud = datos.readUInt16LE(posicion);
    posicion += 2;
    const banderas = datos[posicion];
    posicion += 1;
    const ejecuciones = banderas & 0x08 ? datos.readUInt16LE(posicion) : 0;
    if (banderas & 0x08) posicion += 2;
    const extension = banderas & 0x04 ? datos.readUInt32LE(posicion) : 0;
    if (banderas & 0x04) posicion += 4;
    const bytes = banderas & 0x01 ? longitud * 2 : longitud;
    const crudo = datos.subarray(posicion, posicion + bytes);
    posicion += bytes;
    cadenas.push(banderas & 0x01 ? crudo.toString('utf16le') : crudo.toString('latin1'));
    posicion += ejecuciones * 4 + extension;
  }
  if (cadenas.length !== total && total > 0 && cadenas.length === 0) {
    throw new Error('Tabla de cadenas del XLS inválida');
  }
  return cadenas;
}

function valorRK(rk: number): string {
  const entero = (rk & 0x02) !== 0;
  const porcentaje = (rk & 0x01) !== 0;
  if (entero) {
    const valor = rk >> 2;
    return String(porcentaje ? valor / 100 : valor);
  }
  const bytes = Buffer.alloc(8);
  bytes.writeUInt32LE(rk & 0xfffffffc, 0);
  const valor = bytes.readDoubleLE(0);
  return String(porcentaje ? valor / 100 : valor);
}

export function parsearXlsLegacy(buffer: Buffer): string[][] {
  if (!esXlsLegacy(buffer)) {
    throw new Error('El archivo no es un XLS legacy válido');
  }
  const sectorSize = tamanoSector(buffer);
  const miniSectorSize = tamanoMiniSector(buffer);
  const primerDirectorio = buffer.readUInt32LE(48);
  const umbralMini = buffer.readUInt32LE(56);
  const primerMiniFat = buffer.readUInt32LE(60);
  const fat = leerSectoresFat(buffer, sectorSize);
  const bytesSector = (numero: number) =>
    buffer.subarray(512 + numero * sectorSize, 512 + (numero + 1) * sectorSize);
  const cadena = (inicio: number): Buffer => {
    const partes: Buffer[] = [];
    let actual = inicio;
    const vistos = new Set<number>();
    while (actual !== 0xfffffffe && actual < 0xfffffff0 && !vistos.has(actual)) {
      vistos.add(actual);
      partes.push(bytesSector(actual));
      actual = fat[actual];
    }
    return Buffer.concat(partes);
  };

  const directorio = cadena(primerDirectorio);
  const entradas: Array<{ nombre: string; tipo: number; inicio: number; tamano: number }> = [];
  for (let desplazamiento = 0; desplazamiento + 128 <= directorio.length; desplazamiento += 128) {
    const entrada = directorio.subarray(desplazamiento, desplazamiento + 128);
    const longitud = entrada.readUInt16LE(64);
    entradas.push({
      nombre: longitud >= 2 ? entrada.subarray(0, longitud - 2).toString('utf16le') : '',
      tipo: entrada[66],
      inicio: entrada.readUInt32LE(116),
      tamano: entrada.readUInt32LE(120),
    });
  }
  const libro = entradas.find((entrada) => entrada.tipo === 2 && /workbook/i.test(entrada.nombre));
  if (!libro) {
    throw new Error('No se encontró el flujo Workbook del XLS');
  }

  let bytesLibro: Buffer;
  if (libro.tamano >= umbralMini) {
    bytesLibro = cadena(libro.inicio).subarray(0, libro.tamano);
  } else {
    const raiz = entradas.find((entrada) => entrada.tipo === 5);
    if (!raiz) throw new Error('No se encontró el flujo raíz del XLS');
    const miniFlujo = cadena(raiz.inicio);
    const miniFatBytes = cadena(primerMiniFat);
    const miniFat: number[] = [];
    for (let i = 0; i + 4 <= miniFatBytes.length; i += 4) miniFat.push(miniFatBytes.readUInt32LE(i));
    const partes: Buffer[] = [];
    let actual = libro.inicio;
    let restante = libro.tamano;
    while (actual !== 0xfffffffe && restante > 0) {
      const inicio = actual * miniSectorSize;
      partes.push(miniFlujo.subarray(inicio, inicio + Math.min(miniSectorSize, restante)));
      restante -= miniSectorSize;
      actual = miniFat[actual];
    }
    bytesLibro = Buffer.concat(partes);
  }

  const registros = leerRegistrosBiff(bytesLibro);
  const indiceSst = registros.findIndex((registro) => registro.id === 0x00fc);
  if (indiceSst < 0) {
    throw new Error('No se encontró la tabla de cadenas del XLS');
  }
  const partesSst = [registros[indiceSst].datos];
  for (let i = indiceSst + 1; i < registros.length && registros[i].id === 0x003c; i += 1) {
    partesSst.push(registros[i].datos);
  }
  const cadenas = decodedorSst(Buffer.concat(partesSst));

  const celdas: CeldaXls[] = [];
  let columnas = 0;
  const idsCelda = new Set([0x00fd, 0x0204, 0x0203, 0x027e, 0x00bd]);
  for (const registro of registros) {
    if (!idsCelda.has(registro.id)) continue;
    const datos = registro.datos;
    if (datos.length < 6) continue;
    const fila = datos.readUInt16LE(0);
    const columna = datos.readUInt16LE(2);
    columnas = Math.max(columnas, columna + 1);
    if (registro.id === 0x00fd && datos.length >= 10) {
      celdas.push({ fila, columna, valor: cadenas[datos.readUInt32LE(6)] ?? '' });
    } else if (registro.id === 0x0204 && datos.length >= 9) {
      const longitud = datos.readUInt16LE(6);
      const banderas = datos[8];
      const bytes = banderas & 0x01 ? longitud * 2 : longitud;
      const crudo = datos.subarray(9, 9 + bytes);
      celdas.push({ fila, columna, valor: banderas & 0x01 ? crudo.toString('utf16le') : crudo.toString('latin1') });
    } else if (registro.id === 0x0203 && datos.length >= 14) {
      celdas.push({ fila, columna, valor: String(datos.readDoubleLE(6)) });
    } else if (registro.id === 0x027e && datos.length >= 10) {
      celdas.push({ fila, columna, valor: valorRK(datos.readInt32LE(6)) });
    } else if (registro.id === 0x00bd && datos.length >= 14) {
      const ultimaColumna = datos.readUInt16LE(datos.length - 2);
      let desplazamiento = 6;
      for (let col = columna; col <= ultimaColumna && desplazamiento + 6 <= datos.length; col += 1) {
        desplazamiento += 2;
        celdas.push({ fila, columna: col, valor: valorRK(datos.readInt32LE(desplazamiento)) });
        desplazamiento += 4;
        columnas = Math.max(columnas, col + 1);
      }
    }
  }

  if (celdas.length === 0) {
    throw new Error('No se encontraron celdas con datos en el XLS');
  }
  const dimension = registros.find((registro) => registro.id === 0x0200 && registro.datos.length >= 12);
  if (dimension) {
    columnas = Math.max(columnas, dimension.datos.readUInt16LE(10));
  }
  const filas: string[][] = [];
  for (const celda of celdas) {
    if (!filas[celda.fila]) filas[celda.fila] = Array.from({ length: columnas }, () => '');
    filas[celda.fila][celda.columna] = celda.valor.trim();
  }
  return filas.map((fila) => Array.from({ length: columnas }, (_, indice) => fila[indice] ?? ''));
}
