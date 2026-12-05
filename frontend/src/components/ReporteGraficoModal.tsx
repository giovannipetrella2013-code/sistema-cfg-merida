import { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import * as toGeoJSON from '@tmcw/togeojson';
import {
  BarChart3,
  Check,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  PieChart,
  Printer,
  Table2,
} from 'lucide-react';
import { Modal } from './Modal';
import { COLOR_ESTATUS_CC, escapeHtml, formatBs, formatNumero } from '../lib/format';
import type { ConsejoProps, GeoCollection, HeatProps, SalaProps } from '../types';

export interface ReporteFila {
  nombre: string;
  total: number;
}

export interface ReporteDataset {
  id: string;
  titulo: string;
  filas: ReporteFila[];
  formato?: 'numero' | 'bs';
}

export interface ReporteResumenItem {
  etiqueta: string;
  valor: string;
}

type TipoGrafico = 'auto' | 'barras' | 'columnas' | 'dona' | 'tabla';
type VistaReporte = 'dashboard' | 'secciones';

interface Props {
  open: boolean;
  onClose: () => void;
  filtros: string[];
  alcance: string;
  datasets: ReporteDataset[];
  resumen: ReporteResumenItem[];
  salas?: GeoCollection<SalaProps>;
  consejos?: GeoCollection<ConsejoProps>;
  heatmap?: GeoCollection<HeatProps>;
  municipio?: string;
  comuna?: string;
}

interface GeoLite {
  features: Array<{
    geometry: { type: string; coordinates: unknown } | null;
    properties: Record<string, unknown>;
  }>;
}

interface BoundsMapa {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

interface TileMapa {
  x: number;
  y: number;
  z: number;
  data: string;
}

interface SeccionReporte {
  id: string;
  svg: string;
  height: number;
}

const ANCHO = 1200;
const LOGO_RUTA = '/logo_cfg.jpg';
const ZOOM_BASEMAPA = 9;
const URL_BASEMAPA = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile';
const PALETA = [
  '#0f766e',
  '#0b4f6c',
  '#b45309',
  '#7c3aed',
  '#be123c',
  '#0369a1',
  '#4d7c0f',
  '#a21caf',
  '#c2410c',
  '#1d4ed8',
  '#0e7490',
  '#65a30d',
];

function recortar(texto: string, maximo: number): string {
  return texto.length <= maximo ? texto : `${texto.slice(0, Math.max(1, maximo - 1))}…`;
}

function crearSvg(alto: number, contenido: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ANCHO}" height="${alto}" viewBox="0 0 ${ANCHO} ${alto}" font-family="Arial, Helvetica, sans-serif">${contenido}</svg>`;
}

function formatearValor(valor: number, formato?: 'numero' | 'bs'): string {
  return formato === 'bs' ? formatBs(valor) : formatNumero(valor);
}

function limitarFilas(filas: ReporteFila[], limite: number) {
  if (filas.length <= limite) {
    return { filas, nota: '' };
  }
  const ordenadas = [...filas].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  const principales = ordenadas.slice(0, limite - 1);
  const resto = ordenadas.slice(limite - 1);
  return {
    filas: [
      ...principales,
      { nombre: `Otros (${resto.length} categorías)`, total: resto.reduce((total, fila) => total + fila.total, 0) },
    ],
    nota: `Top ${limite - 1} + Otros`,
  };
}

function contenidoCabecera(
  titulo: string,
  filtros: string[],
  alcance: string,
  fecha: string,
  logo: string,
): { contenido: string; alto: number } {
  const chips: string[] = [];
  let x = 32;
  let y = 106;
  filtros.forEach((filtro) => {
    const ancho = Math.min(430, Math.round(filtro.length * 6.3 + 24));
    if (x + ancho > 1168) {
      x = 32;
      y += 30;
    }
    chips.push(
      `<rect x="${x}" y="${y}" width="${ancho}" height="24" rx="12" fill="#0d3b57" stroke="#1e5a7a"/>`,
      `<text x="${x + 11}" y="${y + 16}" font-size="11" fill="#dbeafe">${escapeHtml(recortar(filtro, Math.floor((ancho - 18) / 6.1)))}</text>`,
    );
    x += ancho + 8;
  });
  const alto = y + 24 + 24;
  const bloqueLogo = logo
    ? `<rect x="1068" y="14" width="112" height="64" rx="10" fill="#ffffff" fill-opacity="0.96"/>
       <image href="${escapeHtml(logo)}" x="1076" y="22" width="96" height="48" preserveAspectRatio="xMidYMid meet"/>`
    : '';
  const contenido = `
    <rect width="${ANCHO}" height="${alto}" fill="#062a4a"/>
    <text x="32" y="48" font-size="28" font-weight="800" fill="#ffffff">${escapeHtml(recortar(titulo, 64))}</text>
    <text x="32" y="78" font-size="12.5" fill="#bfdbfe">${escapeHtml(recortar(`Generado el ${fecha} · Fuente: SIGMPP · ${alcance}`, 120))}</text>
    ${bloqueLogo}
    ${chips.join('')}
    <rect y="${alto - 4}" width="${ANCHO}" height="4" fill="#d4a017"/>
  `;
  return { contenido, alto };
}

function construirEncabezado(
  titulo: string,
  filtros: string[],
  alcance: string,
  fecha: string,
  logo: string,
): SeccionReporte {
  const { contenido, alto } = contenidoCabecera(titulo, filtros, alcance, fecha, logo);
  return { id: 'encabezado', svg: crearSvg(alto, contenido), height: alto };
}

function construirResumen(items: ReporteResumenItem[]): SeccionReporte {
  const columnas = 4;
  const separacion = 12;
  const anchoCaja = (1152 - separacion * (columnas - 1)) / columnas;
  const altoCaja = 64;
  const filas = Math.ceil(items.length / columnas);
  const alto = 72 + filas * (altoCaja + separacion) + 12;
  const cajas = items
    .map((item, indice) => {
      const columna = indice % columnas;
      const fila = Math.floor(indice / columnas);
      const x = 24 + columna * (anchoCaja + separacion);
      const y = 62 + fila * (altoCaja + separacion);
      return `
        <rect x="${x}" y="${y}" width="${anchoCaja}" height="${altoCaja}" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>
        <text x="${x + 14}" y="${y + 23}" font-size="10" font-weight="700" fill="#64748b">${escapeHtml(recortar(item.etiqueta.toUpperCase(), 40))}</text>
        <text x="${x + 14}" y="${y + 48}" font-size="18" font-weight="800" fill="#062a4a">${escapeHtml(recortar(item.valor, 24))}</text>
      `;
    })
    .join('');
  const contenido = `
    <rect x="0.5" y="0.5" width="1199" height="${alto - 1}" rx="14" fill="#ffffff" stroke="#e2e8f0"/>
    <text x="24" y="34" font-size="16" font-weight="700" fill="#062a4a">Resumen de indicadores</text>
    <text x="1176" y="34" text-anchor="end" font-size="11.5" fill="#64748b">${items.length} indicadores</text>
    <line x1="24" y1="50" x2="1176" y2="50" stroke="#e2e8f0"/>
    ${cajas}
  `;
  return { id: 'resumen', svg: crearSvg(alto, contenido), height: alto };
}

function resolverTipo(tipo: TipoGrafico, filas: ReporteFila[]): Exclude<TipoGrafico, 'auto'> {
  if (tipo !== 'auto') {
    return tipo;
  }
  return filas.length <= 8 ? 'dona' : 'barras';
}

function construirSeccionDataset(dataset: ReporteDataset, tipo: TipoGrafico): SeccionReporte {
  const filasBase = dataset.filas.filter((fila) => Number.isFinite(fila.total));
  const totalGeneral = filasBase.reduce((total, fila) => total + fila.total, 0);
  const tipoFinal = resolverTipo(tipo, filasBase);
  let filas = filasBase;
  let nota = '';
  if (tipoFinal === 'columnas') {
    const limitado = limitarFilas(filasBase, 24);
    filas = limitado.filas;
    nota = limitado.nota;
  }
  if (tipoFinal === 'dona') {
    const limitado = limitarFilas(filasBase, 12);
    filas = limitado.filas;
    nota = limitado.nota;
  }

  if (filasBase.length === 0 || totalGeneral <= 0) {
    const alto = 150;
    const contenido = `
      <rect x="0.5" y="0.5" width="1199" height="${alto - 1}" rx="14" fill="#ffffff" stroke="#e2e8f0"/>
      <text x="24" y="34" font-size="16" font-weight="700" fill="#062a4a">${escapeHtml(dataset.titulo)}</text>
      <line x1="24" y1="50" x2="1176" y2="50" stroke="#e2e8f0"/>
      <text x="600" y="106" text-anchor="middle" font-size="12" fill="#64748b">Sin datos para los filtros seleccionados.</text>
    `;
    return { id: dataset.id, svg: crearSvg(alto, contenido), height: alto };
  }

  const maximo = Math.max(1, ...filas.map((fila) => fila.total));
  let altoGrafico = 0;
  let grafico = '';

  if (tipoFinal === 'barras') {
    const filaAlto = 26;
    const inicioY = 66;
    const etiquetaAncho = 360;
    const barraX = 24 + etiquetaAncho + 16;
    const valorAncho = dataset.formato === 'bs' ? 136 : 78;
    const barraAncho = 1176 - valorAncho - barraX;
    altoGrafico = filas.length * filaAlto + 10;
    grafico = filas
      .map((fila, indice) => {
        const y = inicioY + indice * filaAlto;
        const ancho = Math.max(3, (fila.total / maximo) * barraAncho);
        return `
          <text x="24" y="${y + 16}" font-size="12" fill="#334155">${escapeHtml(recortar(fila.nombre, 52))}</text>
          <rect x="${barraX}" y="${y + 6}" width="${barraAncho}" height="11" rx="5.5" fill="#edf2f7"/>
          <rect x="${barraX}" y="${y + 6}" width="${ancho}" height="11" rx="5.5" fill="${PALETA[indice % PALETA.length]}"/>
          <text x="1176" y="${y + 16}" text-anchor="end" font-size="${dataset.formato === 'bs' ? 10.5 : 12}" font-weight="700" fill="#1e293b">${escapeHtml(formatearValor(fila.total, dataset.formato))}</text>
        `;
      })
      .join('');
  } else if (tipoFinal === 'columnas') {
    const altoChart = 220;
    const baseY = 300;
    const superiorY = 84;
    const anchoUtil = 1152;
    const ranura = anchoUtil / filas.length;
    const anchoBarra = Math.max(5, Math.min(52, ranura * 0.62));
    const mostrarValores = filas.length <= 18;
    altoGrafico = 286;
    grafico = `
      <line x1="24" y1="${baseY}" x2="1176" y2="${baseY}" stroke="#cbd5e1"/>
      ${filas
        .map((fila, indice) => {
          const centroX = 24 + ranura * indice + ranura / 2;
          const altura = Math.max(2, (fila.total / maximo) * altoChart);
          const x = centroX - anchoBarra / 2;
          const y = baseY - altura;
          const valor = mostrarValores
            ? `<text x="${centroX}" y="${y - 7}" text-anchor="middle" font-size="10" font-weight="700" fill="#334155">${escapeHtml(formatearValor(fila.total, dataset.formato))}</text>`
            : '';
          return `
            <rect x="${x}" y="${y}" width="${anchoBarra}" height="${altura}" rx="3" fill="${PALETA[indice % PALETA.length]}"/>
            ${valor}
            <text x="${centroX}" y="${baseY + 16}" text-anchor="end" font-size="10" fill="#475569" transform="rotate(-35 ${centroX} ${baseY + 16})">${escapeHtml(recortar(fila.nombre, 18))}</text>
          `;
        })
        .join('')}
      <text x="24" y="${superiorY - 10}" font-size="10" fill="#94a3b8">${escapeHtml(formatearValor(maximo, dataset.formato))}</text>
    `;
  } else if (tipoFinal === 'dona') {
    const centroX = 176;
    const centroY = 202;
    const radio = 88;
    const grosor = 42;
    const circunferencia = 2 * Math.PI * radio;
    let acumulado = 0;
    const segmentos = filas
      .map((fila, indice) => {
        const porcentaje = fila.total / totalGeneral;
        const trazo = porcentaje * circunferencia;
        const rotacion = -90 + acumulado * 360;
        acumulado += porcentaje;
        return `<circle cx="${centroX}" cy="${centroY}" r="${radio}" fill="none" stroke="${PALETA[indice % PALETA.length]}" stroke-width="${grosor}" stroke-dasharray="${trazo.toFixed(2)} ${circunferencia.toFixed(2)}" transform="rotate(${rotacion.toFixed(2)} ${centroX} ${centroY})"/>`;
      })
      .join('');
    const leyenda = filas
      .map((fila, indice) => {
        const y = 92 + indice * 22;
        const porcentaje = totalGeneral ? (fila.total / totalGeneral) * 100 : 0;
        return `
          <rect x="342" y="${y - 9}" width="10" height="10" rx="2" fill="${PALETA[indice % PALETA.length]}"/>
          <text x="360" y="${y}" font-size="11.5" fill="#334155">${escapeHtml(recortar(fila.nombre, 44))}</text>
          <text x="1176" y="${y}" text-anchor="end" font-size="11.5" font-weight="700" fill="#1e293b">${escapeHtml(formatearValor(fila.total, dataset.formato))} · ${porcentaje.toFixed(1)} %</text>
        `;
      })
      .join('');
    altoGrafico = 310;
    grafico = `
      <circle cx="${centroX}" cy="${centroY}" r="${radio}" fill="none" stroke="#e2e8f0" stroke-width="${grosor}"/>
      ${segmentos}
      <text x="${centroX}" y="${centroY - 2}" text-anchor="middle" font-size="20" font-weight="800" fill="#062a4a">${escapeHtml(recortar(formatNumero(totalGeneral), 14))}</text>
      <text x="${centroX}" y="${centroY + 16}" text-anchor="middle" font-size="9" font-weight="700" fill="#64748b">TOTAL</text>
      ${leyenda}
    `;
  } else {
    const filaAlto = 24;
    const inicioY = 90;
    altoGrafico = 36 + filas.length * filaAlto;
    grafico = `
      <rect x="24" y="62" width="1152" height="28" rx="6" fill="#f1f5f9"/>
      <text x="36" y="81" font-size="10.5" font-weight="700" fill="#475569">CATEGORÍA</text>
      <text x="1030" y="81" text-anchor="end" font-size="10.5" font-weight="700" fill="#475569">VALOR</text>
      <text x="1176" y="81" text-anchor="end" font-size="10.5" font-weight="700" fill="#475569">%</text>
      ${filas
        .map((fila, indice) => {
          const y = inicioY + indice * filaAlto;
          const porcentaje = totalGeneral ? (fila.total / totalGeneral) * 100 : 0;
          return `
            <rect x="24" y="${y}" width="1152" height="${filaAlto}" fill="${indice % 2 === 0 ? '#ffffff' : '#f8fafc'}"/>
            <text x="36" y="${y + 16}" font-size="11.5" fill="#334155">${escapeHtml(recortar(fila.nombre, 96))}</text>
            <text x="1030" y="${y + 16}" text-anchor="end" font-size="11.5" font-weight="700" fill="#1e293b">${escapeHtml(formatearValor(fila.total, dataset.formato))}</text>
            <text x="1176" y="${y + 16}" text-anchor="end" font-size="11.5" fill="#475569">${porcentaje.toFixed(1)} %</text>
          `;
        })
        .join('')}
    `;
  }

  const alto = 72 + altoGrafico + 18;
  const subtitulo = `${formatNumero(filasBase.length)} categorías · ${formatearValor(totalGeneral, dataset.formato)}${nota ? ` · ${nota}` : ''}`;
  const contenido = `
    <rect x="0.5" y="0.5" width="1199" height="${alto - 1}" rx="14" fill="#ffffff" stroke="#e2e8f0"/>
    <text x="24" y="34" font-size="16" font-weight="700" fill="#062a4a">${escapeHtml(dataset.titulo)}</text>
    <text x="1176" y="34" text-anchor="end" font-size="11.5" fill="#64748b">${escapeHtml(subtitulo)}</text>
    <line x1="24" y1="50" x2="1176" y2="50" stroke="#e2e8f0"/>
    ${grafico}
  `;
  return { id: dataset.id, svg: crearSvg(alto, contenido), height: alto };
}

type Proyeccion = (lon: number, lat: number) => [number, number];

function puntosCoordenadas(coordenadas: unknown): Array<[number, number]> {
  const puntos: Array<[number, number]> = [];
  const visitar = (valor: unknown): void => {
    if (!Array.isArray(valor)) return;
    if (typeof valor[0] === 'number' && typeof valor[1] === 'number') {
      puntos.push([valor[0], valor[1]]);
      return;
    }
    valor.forEach(visitar);
  };
  visitar(coordenadas);
  return puntos;
}

function boundsDe(geo: GeoLite | null): BoundsMapa {
  const puntos = (geo?.features ?? []).flatMap((feature) =>
    feature.geometry ? puntosCoordenadas(feature.geometry.coordinates) : [],
  );
  if (puntos.length === 0) {
    return { minLon: -71.92, minLat: 7.67, maxLon: -70.65, maxLat: 9.14 };
  }
  return puntos.reduce<BoundsMapa>(
    (bounds, [lon, lat]) => ({
      minLon: Math.min(bounds.minLon, lon),
      minLat: Math.min(bounds.minLat, lat),
      maxLon: Math.max(bounds.maxLon, lon),
      maxLat: Math.max(bounds.maxLat, lat),
    }),
    { minLon: Infinity, minLat: Infinity, maxLon: -Infinity, maxLat: -Infinity },
  );
}

function normalizarTerritorio(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .replace(/^(municipio|estado|comuna|circuito comunal|circuito|cc)\s*/, '')
    .trim();
}

function coincideAlcance(
  properties: Record<string, unknown>,
  municipio?: string,
  comuna?: string,
): boolean {
  if (!municipio && !comuna) {
    return true;
  }
  const valores = Object.values(properties).map(normalizarTerritorio).filter(Boolean);
  if (municipio) {
    const esperado = normalizarTerritorio(municipio);
    if (!esperado || !valores.some((valor) => valor.includes(esperado) || esperado.includes(valor))) {
      return false;
    }
  }
  if (comuna) {
    const esperado = normalizarTerritorio(comuna);
    if (!esperado || !valores.some((valor) => valor.includes(esperado) || esperado.includes(valor))) {
      return false;
    }
  }
  return true;
}

function filtrarGeo(geo: GeoLite | null, municipio?: string, comuna?: string): GeoLite | null {
  if (!geo || (!municipio && !comuna)) {
    return geo;
  }
  return {
    ...geo,
    features: geo.features.filter((feature) =>
      coincideAlcance(feature.properties as Record<string, unknown>, municipio, comuna),
    ),
  };
}

function filtrarColeccion<P>(
  coleccion: GeoCollection<P> | undefined,
  municipio?: string,
  comuna?: string,
): GeoCollection<P> | undefined {
  if (!coleccion || (!municipio && !comuna)) {
    return coleccion;
  }
  return {
    ...coleccion,
    features: coleccion.features.filter((feature) =>
      coincideAlcance(feature.properties as unknown as Record<string, unknown>, municipio, comuna),
    ),
  };
}

function crearProyeccion(bounds: BoundsMapa, x: number, y: number, ancho: number, alto: number): Proyeccion {
  const latMedia = ((bounds.minLat + bounds.maxLat) / 2) * (Math.PI / 180);
  const factorLon = Math.cos(latMedia);
  const rangoLon = Math.max(0.001, (bounds.maxLon - bounds.minLon) * factorLon);
  const rangoLat = Math.max(0.001, bounds.maxLat - bounds.minLat);
  const escala = Math.min(ancho / rangoLon, alto / rangoLat);
  const offsetX = x + (ancho - rangoLon * escala) / 2;
  const offsetY = y + (alto - rangoLat * escala) / 2;
  return (lon, lat) => [
    offsetX + (lon - bounds.minLon) * factorLon * escala,
    offsetY + (bounds.maxLat - lat) * escala,
  ];
}

function lonDeTile(x: number, z: number): number {
  return (x / 2 ** z) * 360 - 180;
}

function latDeTile(y: number, z: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
}

function anillosDe(geometry: { type: string; coordinates: unknown } | null): Array<Array<[number, number]>> {
  if (!geometry) return [];
  const coordenadas = geometry.coordinates;
  if (geometry.type === 'Polygon') {
    return (coordenadas as unknown[]).map((anillo) => puntosCoordenadas(anillo));
  }
  if (geometry.type === 'MultiPolygon') {
    return (coordenadas as unknown[]).flatMap((poligono) =>
      (poligono as unknown[]).map((anillo) => puntosCoordenadas(anillo)),
    );
  }
  const puntos = puntosCoordenadas(coordenadas);
  return puntos.length > 0 ? [puntos] : [];
}

function simplificarAnillo(puntos: Array<[number, number]>, maximo = 42): Array<[number, number]> {
  if (puntos.length <= maximo) return puntos;
  const paso = Math.ceil(puntos.length / maximo);
  const reducidos = puntos.filter((_, indice) => indice % paso === 0);
  const ultimo = puntos[puntos.length - 1];
  if (reducidos[reducidos.length - 1] !== ultimo) reducidos.push(ultimo);
  return reducidos;
}

function rutaDe(
  geometry: { type: string; coordinates: unknown } | null,
  proyectar: Proyeccion,
  maximoPuntos = 42,
): string {
  return anillosDe(geometry)
    .map((anillo) => simplificarAnillo(anillo, maximoPuntos))
    .filter((anillo) => anillo.length > 2)
    .map((anillo) => {
      const trazos = anillo.map(([lon, lat], indice) => {
        const [px, py] = proyectar(lon, lat);
        return `${indice === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
      });
      return `${trazos.join(' ')} Z`;
    })
    .join(' ');
}

function puntoDeFeature(feature: { geometry: { type: string; coordinates: unknown } | null }): [number, number] | null {
  if (!feature.geometry) return null;
  return puntosCoordenadas(feature.geometry.coordinates).find(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat)) ?? null;
}

function construirMapa(
  geo: GeoLite | null,
  consejosLimites: GeoLite | null,
  tiles: TileMapa[],
  salas: GeoCollection<SalaProps> | undefined,
  consejos: GeoCollection<ConsejoProps> | undefined,
  heatmap: GeoCollection<HeatProps> | undefined,
  x: number,
  y: number,
  ancho: number,
  alto: number,
): string {
  const bounds = boundsDe(geo);
  const proyectar = crearProyeccion(bounds, x, y, ancho, alto);
  const tilesMarkup = tiles
    .map((tile) => {
      const lonSup = lonDeTile(tile.x, tile.z);
      const lonInf = lonDeTile(tile.x + 1, tile.z);
      const latSup = latDeTile(tile.y, tile.z);
      const latInf = latDeTile(tile.y + 1, tile.z);
      const [sx, sy] = proyectar(lonSup, latSup);
      const [ex, ey] = proyectar(lonInf, latInf);
      return `<image href="${escapeHtml(tile.data)}" x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${(ex - sx).toFixed(1)}" height="${(ey - sy).toFixed(1)}" preserveAspectRatio="none"/>`;
    })
    .join('');
  const comunas = (geo?.features ?? [])
    .map((feature) => {
      const ruta = rutaDe(feature.geometry, proyectar, 42);
      return ruta
        ? `<path d="${ruta}" fill="#bfdbfe" fill-opacity="0.16" stroke="#ffffff" stroke-opacity="0.85" stroke-width="0.8" fill-rule="evenodd"/>`
        : '';
    })
    .join('');
  const limitesConsejos = (consejosLimites?.features ?? [])
    .map((feature) => {
      const ruta = rutaDe(feature.geometry, proyectar, 10);
      return ruta
        ? `<path d="${ruta}" fill="#f59e0b" fill-opacity="0.08" stroke="#b45309" stroke-opacity="0.85" stroke-width="0.75" fill-rule="evenodd"/>`
        : '';
    })
    .join('');
  const calor = (heatmap?.features ?? [])
    .map((feature) => {
      const punto = puntoDeFeature(feature);
      if (!punto) return '';
      const [px, py] = proyectar(punto[0], punto[1]);
      const peso = Math.max(Number(feature.properties.peso ?? 0), 0.05);
      const radio = 2.5 + Math.min(9, peso * 2.2);
      return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${radio.toFixed(1)}" fill="#f97316" fill-opacity="0.42"/>`;
    })
    .join('');
  const puntosConsejos = (consejos?.features ?? [])
    .map((feature) => {
      const punto = puntoDeFeature(feature);
      if (!punto) return '';
      const [px, py] = proyectar(punto[0], punto[1]);
      const estatus = String(feature.properties.estatus_efectivo ?? '');
      return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.8" fill="${COLOR_ESTATUS_CC[estatus] ?? '#1f65ad'}" stroke="#ffffff" stroke-width="0.4" fill-opacity="0.95"/>`;
    })
    .join('');
  const puntosSalas = (salas?.features ?? [])
    .map((feature) => {
      const punto = puntoDeFeature(feature);
      if (!punto) return '';
      const [px, py] = proyectar(punto[0], punto[1]);
      return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.4" fill="#14508f" stroke="#ffffff" stroke-width="1"/>`;
    })
    .join('');
  const aviso = tiles.length === 0
    ? '<text x="600" y="220" text-anchor="middle" font-size="11.5" fill="#475569">Base cartográfica no disponible; se muestran límites y puntos georreferenciados.</text>'
    : '';
  return `
    <defs>
      <clipPath id="clip-mapa-reporte">
        <rect x="${x}" y="${y}" width="${ancho}" height="${alto}" rx="8"/>
      </clipPath>
    </defs>
    <rect x="${x}" y="${y}" width="${ancho}" height="${alto}" rx="8" fill="#e2e8f0" stroke="#cbd5e1"/>
    <g clip-path="url(#clip-mapa-reporte)">
      <rect x="${x}" y="${y}" width="${ancho}" height="${alto}" fill="#e0f2fe"/>
      ${tilesMarkup}
      ${comunas}
      ${limitesConsejos}
      ${calor}
      ${puntosConsejos}
      ${puntosSalas}
      ${aviso}
      <text x="${x + ancho - 10}" y="${y + alto - 10}" text-anchor="end" font-size="8.5" fill="#334155" fill-opacity="0.85">Base cartográfica: Esri gris</text>
    </g>
    <g transform="translate(${x + 12},${y + 12})">
      <rect width="196" height="116" rx="7" fill="#ffffff" fill-opacity="0.95" stroke="#e2e8f0"/>
      <text x="10" y="16" font-size="10.5" font-weight="800" fill="#062a4a">Leyenda</text>
      <circle cx="14" cy="32" r="4.4" fill="#14508f" stroke="#ffffff" stroke-width="1"/>
      <text x="25" y="35" font-size="9.5" fill="#334155">Salas de Gobierno</text>
      <circle cx="14" cy="50" r="2.8" fill="#16a34a"/>
      <text x="25" y="53" font-size="9.5" fill="#334155">Consejos comunales (BD)</text>
      <rect x="9" y="61" width="10" height="7" fill="#f59e0b" fill-opacity="0.22" stroke="#b45309" stroke-width="0.8"/>
      <text x="25" y="68" font-size="9.5" fill="#334155">Límites de consejos comunales</text>
      <circle cx="14" cy="84" r="4" fill="#f97316" fill-opacity="0.42"/>
      <text x="25" y="87" font-size="9.5" fill="#334155">Inversión por parroquia</text>
      <rect x="9" y="97" width="10" height="7" fill="#bfdbfe" fill-opacity="0.35" stroke="#ffffff"/>
      <text x="25" y="104" font-size="9.5" fill="#334155">Comunas (SIG)</text>
    </g>
  `;
}

function construirMunicipiosCompacto(dataset: ReporteDataset, x: number, y: number, ancho: number, alto: number): string {
  const filas = dataset.filas
    .filter((fila) => Number.isFinite(fila.total))
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  const maximo = Math.max(1, ...filas.map((fila) => fila.total));
  const columnas = 3;
  const porColumna = Math.max(1, Math.ceil(filas.length / columnas));
  const anchoColumna = (ancho - 24) / columnas;
  const celdas = filas.length
    ? filas
        .map((fila, indice) => {
          const columna = Math.floor(indice / porColumna);
          const renglon = indice % porColumna;
          const cx = x + 12 + columna * anchoColumna;
          const cy = y + 48 + renglon * 26;
          const barraAncho = Math.max(2, (fila.total / maximo) * 140);
          return `
            <rect x="${cx}" y="${cy - 13}" width="${anchoColumna - 8}" height="24" rx="4" fill="${indice % 2 === 0 ? '#f8fafc' : '#ffffff'}"/>
            <text x="${cx + 8}" y="${cy + 4}" font-size="9" font-weight="700" fill="#94a3b8">${String(indice + 1).padStart(2, '0')}</text>
            <text x="${cx + 30}" y="${cy + 4}" font-size="10" fill="#334155">${escapeHtml(recortar(fila.nombre, 18))}</text>
            <rect x="${cx + 150}" y="${cy - 4}" width="140" height="8" rx="4" fill="#e2e8f0"/>
            <rect x="${cx + 150}" y="${cy - 4}" width="${barraAncho.toFixed(1)}" height="8" rx="4" fill="${PALETA[columna % PALETA.length]}"/>
            <text x="${cx + anchoColumna - 10}" y="${cy + 4}" text-anchor="end" font-size="10" font-weight="800" fill="#1e293b">${escapeHtml(formatNumero(fila.total))}</text>
          `;
        })
        .join('')
    : `<text x="${x + ancho / 2}" y="${y + alto / 2}" text-anchor="middle" font-size="11" fill="#64748b">Sin datos municipales para los filtros seleccionados.</text>`;
  return `
    <g>
      <rect x="${x}" y="${y}" width="${ancho}" height="${alto}" rx="9" fill="#ffffff" stroke="#e2e8f0"/>
      <text x="${x + 12}" y="${y + 21}" font-size="12" font-weight="800" fill="#062a4a">Proyectos por municipio · ${filas.length} municipios</text>
      <text x="${x + ancho - 12}" y="${y + 21}" text-anchor="end" font-size="9.5" fill="#64748b">${escapeHtml(formatNumero(filas.reduce((total, fila) => total + fila.total, 0)))} proyectos</text>
      <line x1="${x + 12}" y1="${y + 31}" x2="${x + ancho - 12}" y2="${y + 31}" stroke="#e2e8f0"/>
      ${celdas}
    </g>
  `;
}

function construirDonaCompacta(dataset: ReporteDataset, x: number, y: number, ancho: number, alto: number): string {
  const filas = dataset.filas
    .filter((fila) => Number.isFinite(fila.total) && fila.total > 0)
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  const total = filas.reduce((suma, fila) => suma + fila.total, 0);
  const radio = 40;
  const circunferencia = 2 * Math.PI * radio;
  const centroX = x + 66;
  const centroY = y + 126;
  let acumulado = 0;
  const segmentos = filas
    .map((fila, indice) => {
      const fraccion = total ? fila.total / total : 0;
      const longitud = fraccion * circunferencia;
      const rotacion = -90 + acumulado * 360;
      acumulado += fraccion;
      return `<circle cx="${centroX}" cy="${centroY}" r="${radio}" fill="none" stroke="${PALETA[indice % PALETA.length]}" stroke-width="16" stroke-dasharray="${longitud.toFixed(2)} ${circunferencia.toFixed(2)}" transform="rotate(${rotacion.toFixed(2)} ${centroX} ${centroY})"/>`;
    })
    .join('');
  const leyenda = filas
    .map((fila, indice) => {
      const ly = y + 78 + indice * 32;
      const porcentaje = total ? (fila.total / total) * 100 : 0;
      return `
        <rect x="${x + 124}" y="${ly - 9}" width="10" height="10" rx="2" fill="${PALETA[indice % PALETA.length]}"/>
        <text x="${x + 142}" y="${ly}" font-size="10.5" fill="#334155">${escapeHtml(recortar(fila.nombre, 23))}</text>
        <text x="${x + ancho - 12}" y="${ly}" text-anchor="end" font-size="10.5" font-weight="800" fill="#1e293b">${escapeHtml(recortar(formatearValor(fila.total, dataset.formato), 12))} · ${porcentaje.toFixed(1)}%</text>
      `;
    })
    .join('');
  return `
    <g>
      <rect x="${x}" y="${y}" width="${ancho}" height="${alto}" rx="9" fill="#ffffff" stroke="#e2e8f0"/>
      <text x="${x + 12}" y="${y + 21}" font-size="11.5" font-weight="700" fill="#062a4a">${escapeHtml(recortar(dataset.titulo, 34))}</text>
      <text x="${x + ancho - 12}" y="${y + 21}" text-anchor="end" font-size="9.5" fill="#64748b">${escapeHtml(formatNumero(total))} total</text>
      <line x1="${x + 12}" y1="${y + 31}" x2="${x + ancho - 12}" y2="${y + 31}" stroke="#e2e8f0"/>
      ${total > 0 ? `<circle cx="${centroX}" cy="${centroY}" r="${radio}" fill="none" stroke="#e2e8f0" stroke-width="16"/>${segmentos}<circle cx="${centroX}" cy="${centroY}" r="27" fill="#ffffff"/><text x="${centroX}" y="${centroY + 2}" text-anchor="middle" font-size="14" font-weight="800" fill="#062a4a">${escapeHtml(recortar(formatNumero(total), 8))}</text><text x="${centroX}" y="${centroY + 16}" text-anchor="middle" font-size="8" font-weight="700" fill="#64748b">TOTAL</text>${leyenda}` : `<text x="${x + ancho / 2}" y="${y + alto / 2}" text-anchor="middle" font-size="10" fill="#64748b">Sin datos para este indicador</text>`}
    </g>
  `;
}

function construirGraficoCompacto(dataset: ReporteDataset, x: number, y: number, ancho: number, alto: number): string {
  const filasBase = dataset.filas
    .filter((fila) => Number.isFinite(fila.total))
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  const limitado = limitarFilas(filasBase, 6);
  const filas = limitado.filas;
  const maximo = Math.max(1, ...filas.map((fila) => fila.total));
  const total = filasBase.reduce((suma, fila) => suma + fila.total, 0);
  const barraX = x + 112;
  const barraAncho = Math.max(24, ancho - 112 - 74);
  const inicioY = y + 56;
  const contenido = filas.length
    ? filas
        .map((fila, indice) => {
          const filaY = inicioY + indice * 28;
          const anchoBarra = Math.max(2, (fila.total / maximo) * barraAncho);
          return `
            <text x="${x + 10}" y="${filaY + 10}" font-size="10" fill="#334155">${escapeHtml(recortar(fila.nombre, 18))}</text>
            <rect x="${barraX}" y="${filaY + 3}" width="${barraAncho}" height="9" rx="4.5" fill="#e2e8f0"/>
            <rect x="${barraX}" y="${filaY + 3}" width="${anchoBarra.toFixed(1)}" height="9" rx="4.5" fill="${PALETA[indice % PALETA.length]}"/>
            <text x="${x + ancho - 10}" y="${filaY + 11}" text-anchor="end" font-size="10" font-weight="700" fill="#1e293b">${escapeHtml(recortar(formatearValor(fila.total, dataset.formato), 13))}</text>
          `;
        })
        .join('')
    : `<text x="${x + ancho / 2}" y="${y + alto / 2}" text-anchor="middle" font-size="10" fill="#64748b">Sin datos para este indicador</text>`;
  return `
    <g>
      <rect x="${x}" y="${y}" width="${ancho}" height="${alto}" rx="9" fill="#ffffff" stroke="#e2e8f0"/>
      <text x="${x + 10}" y="${y + 21}" font-size="11.5" font-weight="700" fill="#062a4a">${escapeHtml(recortar(dataset.titulo, 36))}</text>
      <text x="${x + ancho - 10}" y="${y + 21}" text-anchor="end" font-size="9.5" fill="#64748b">${escapeHtml(`${formatNumero(filasBase.length)} cat. · ${formatNumero(total)}${limitado.nota ? ` · ${limitado.nota}` : ''}`)}</text>
      <line x1="${x + 10}" y1="${y + 31}" x2="${x + ancho - 10}" y2="${y + 31}" stroke="#e2e8f0"/>
      ${contenido}
    </g>
  `;
}

function construirKpisCompactos(items: ReporteResumenItem[], x: number, y: number, ancho: number) {
  const columnas = 6;
  const separacion = 8;
  const anchoCaja = (ancho - separacion * (columnas - 1)) / columnas;
  const altoCaja = 68;
  const filas = Math.max(1, Math.ceil(items.length / columnas));
  const cajas = items
    .map((item, indice) => {
      const columna = indice % columnas;
      const fila = Math.floor(indice / columnas);
      const cx = x + columna * (anchoCaja + separacion);
      const cy = y + fila * (altoCaja + separacion);
      return `
        <rect x="${cx}" y="${cy}" width="${anchoCaja}" height="${altoCaja}" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
        <text x="${cx + 10}" y="${cy + 21}" font-size="9.5" font-weight="700" fill="#64748b">${escapeHtml(recortar(item.etiqueta.toUpperCase(), 25))}</text>
        <text x="${cx + 10}" y="${cy + 49}" font-size="14.5" font-weight="800" fill="#062a4a">${escapeHtml(recortar(item.valor, 18))}</text>
      `;
    })
    .join('');
  return { markup: cajas, height: filas * (altoCaja + separacion) - separacion };
}

interface DatosHojaUnica {
  titulo: string;
  filtros: string[];
  alcance: string;
  fecha: string;
  logo: string;
  resumen: ReporteResumenItem[];
  datasets: ReporteDataset[];
  geo: GeoLite | null;
  consejosLimites: GeoLite | null;
  tiles: TileMapa[];
  salas?: GeoCollection<SalaProps>;
  consejos?: GeoCollection<ConsejoProps>;
  heatmap?: GeoCollection<HeatProps>;
}

function construirHojaUnica(datos: DatosHojaUnica): SeccionReporte {
  const cabecera = contenidoCabecera(datos.titulo, datos.filtros, datos.alcance, datos.fecha, datos.logo);
  const kpiY = cabecera.alto + 18;
  const kpis = construirKpisCompactos(datos.resumen, 24, kpiY + 26, 1152);
  const kpiAlto = 26 + kpis.height + 12;
  const chartsY = kpiY + kpiAlto + 16;
  const columnas = 4;
  const separacion = 10;
  const anchoCarta = (1152 - separacion * (columnas - 1)) / columnas;
  const altoCarta = 250;
  const municipiosDataset = datos.datasets.find((dataset) => dataset.id === 'municipios');
  const otrosDatasets = datos.datasets.filter((dataset) => dataset.id !== 'municipios');
  const altoMunicipios = 270;
  const bloqueMunicipios = municipiosDataset ? altoMunicipios + separacion : 0;
  const filasGraficos = Math.max(1, Math.ceil(otrosDatasets.length / columnas));
  const chartsAlto = 26 + bloqueMunicipios + filasGraficos * (altoCarta + separacion) - separacion;
  const mapaY = chartsY + chartsAlto + 16;
  const mapaAlto = 520;
  const pieY = mapaY + mapaAlto + 24;
  const alto = pieY + 24;
  const municipiosMarkup = municipiosDataset
    ? construirMunicipiosCompacto(municipiosDataset, 24, chartsY + 26, 1152, altoMunicipios)
    : '';
  const idsDona = new Set(['convenios', 'incidencias', 'consejos_estatus']);
  const graficos = otrosDatasets.length
    ? otrosDatasets
        .map((dataset, indice) => {
          const xCarta = 24 + (indice % columnas) * (anchoCarta + separacion);
          const yCarta = chartsY + 26 + bloqueMunicipios + Math.floor(indice / columnas) * (altoCarta + separacion);
          if (idsDona.has(dataset.id) && dataset.filas.length >= 2 && dataset.filas.length <= 4) {
            return construirDonaCompacta(dataset, xCarta, yCarta, anchoCarta, altoCarta);
          }
          return construirGraficoCompacto(dataset, xCarta, yCarta, anchoCarta, altoCarta);
        })
        .join('')
    : `<text x="600" y="${chartsY + 26 + bloqueMunicipios + 120}" text-anchor="middle" font-size="11" fill="#64748b">No hay gráficos disponibles para los filtros seleccionados.</text>`;
  const puntosMapa = (datos.salas?.features.length ?? 0) + (datos.consejos?.features.length ?? 0);
  const contenido = `
    <rect width="${ANCHO}" height="${alto}" fill="#f1f5f9"/>
    <g>${cabecera.contenido}</g>
    <rect x="24" y="${kpiY}" width="1152" height="${kpiAlto}" rx="12" fill="#ffffff" stroke="#e2e8f0"/>
    <text x="36" y="${kpiY + 19}" font-size="13" font-weight="800" fill="#062a4a">Indicadores clave (${datos.resumen.length})</text>
    ${kpis.markup}
    <rect x="24" y="${chartsY}" width="1152" height="${chartsAlto}" rx="12" fill="#ffffff" stroke="#e2e8f0"/>
    <text x="36" y="${chartsY + 19}" font-size="13" font-weight="800" fill="#062a4a">Gráficos consolidados (${datos.datasets.length})</text>
    ${municipiosMarkup}
    ${graficos}
    <rect x="24" y="${mapaY}" width="1152" height="${mapaAlto}" rx="12" fill="#ffffff" stroke="#e2e8f0"/>
    <text x="36" y="${mapaY + 20}" font-size="13" font-weight="800" fill="#062a4a">Mapa territorial</text>
    <text x="1176" y="${mapaY + 20}" text-anchor="end" font-size="10" fill="#64748b">${escapeHtml(recortar(`${formatNumero(puntosMapa)} puntos · ${formatNumero(datos.consejosLimites?.features.length ?? 0)} límites CC · ${formatNumero(datos.geo?.features.length ?? 0)} comunas`, 90))}</text>
    ${construirMapa(datos.geo, datos.consejosLimites, datos.tiles, datos.salas, datos.consejos, datos.heatmap, 24, mapaY + 30, 1152, mapaAlto - 40)}
    <text x="24" y="${pieY}" font-size="10" fill="#64748b">Hoja única generada el ${escapeHtml(datos.fecha)} · Fuente: SIGMPP · ${escapeHtml(datos.alcance)}</text>
    <text x="1176" y="${pieY}" text-anchor="end" font-size="10" fill="#64748b">1 / 1</text>
  `;
  return { id: 'hoja-unica', svg: crearSvg(alto, contenido), height: alto };
}

function fechaArchivo(): string {
  return new Date().toISOString().slice(0, 10);
}

function csvCelda(valor: string | number): string {
  return `"${String(valor ?? '').replace(/"/g, '""')}"`;
}

function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}

function cargarSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const imagen = new Image();
    imagen.onload = () => {
      URL.revokeObjectURL(url);
      resolve(imagen);
    };
    imagen.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo convertir el gráfico en imagen.'));
    };
    imagen.src = url;
  });
}

function blobADataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const lector = new FileReader();
    lector.onload = () => resolve(typeof lector.result === 'string' ? lector.result : '');
    lector.onerror = () => resolve('');
    lector.readAsDataURL(blob);
  });
}

function cargarLogo(): Promise<string> {
  return fetch(LOGO_RUTA)
    .then((respuesta) => {
      if (!respuesta.ok) {
        throw new Error('Logo no disponible');
      }
      return respuesta.blob();
    })
    .then(blobADataUrl)
    .catch(() => '');
}

function cargarGeoComunas(): Promise<GeoLite | null> {
  return fetch('/comunas.json')
    .then((respuesta) => (respuesta.ok ? respuesta.json() : null))
    .then((datos: GeoLite | null) => (Array.isArray(datos?.features) ? datos : null))
    .catch(() => null);
}

function cargarConsejosLimites(): Promise<GeoLite | null> {
  return fetch('/consejos%20comunales.kmz')
    .then((respuesta) => {
      if (!respuesta.ok) {
        throw new Error('Límites no disponibles');
      }
      return respuesta.arrayBuffer();
    })
    .then(JSZip.loadAsync)
    .then(async (zip) => {
      const archivoKml = Object.values(zip.files).find((archivo) => archivo.name.toLowerCase().endsWith('.kml'));
      if (!archivoKml) return null;
      const kml = await archivoKml.async('text');
      return toGeoJSON.kml(new DOMParser().parseFromString(kml, 'application/xml')) as GeoLite;
    })
    .catch(() => null);
}

function cargarTilesBasemap(bounds: BoundsMapa): Promise<TileMapa[]> {
  const z = ZOOM_BASEMAPA;
  const cantidad = 2 ** z;
  const yDeLat = (lat: number) =>
    Math.floor(
      ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) *
        cantidad,
    );
  const x1 = Math.max(0, Math.floor(((bounds.minLon + 180) / 360) * cantidad));
  const x2 = Math.min(cantidad - 1, Math.floor(((bounds.maxLon + 180) / 360) * cantidad));
  const y1 = Math.max(0, Math.min(cantidad - 1, yDeLat(bounds.maxLat)));
  const y2 = Math.max(0, Math.min(cantidad - 1, yDeLat(bounds.minLat)));
  if ((x2 - x1 + 1) * (y2 - y1 + 1) > 40) {
    return Promise.resolve([]);
  }
  const tareas: Array<Promise<TileMapa | null>> = [];
  for (let y = y1; y <= y2; y += 1) {
    for (let x = x1; x <= x2; x += 1) {
      tareas.push(
        fetch(`${URL_BASEMAPA}/${z}/${y}/${x}`)
          .then((respuesta) => (respuesta.ok ? respuesta.blob() : null))
          .then((blob) =>
            blob ? blobADataUrl(blob).then((data) => (data ? { x, y, z, data } : null)) : null,
          )
          .catch(() => null),
      );
    }
  }
  return Promise.all(tareas).then((resultados) =>
    resultados.filter((tile): tile is TileMapa => tile !== null),
  );
}

export function ReporteGraficoModal({
  open,
  onClose,
  filtros,
  alcance,
  datasets,
  resumen,
  salas,
  consejos,
  heatmap,
  municipio,
  comuna,
}: Props) {
  const [titulo, setTitulo] = useState('Reporte gráfico territorial');
  const [vista, setVista] = useState<VistaReporte>('dashboard');
  const [logo, setLogo] = useState('');
  const [geo, setGeo] = useState<GeoLite | null>(null);
  const [consejosLimites, setConsejosLimites] = useState<GeoLite | null>(null);
  const [tiles, setTiles] = useState<TileMapa[]>([]);
  const [tipo, setTipo] = useState<TipoGrafico>('auto');
  const [incluirResumen, setIncluirResumen] = useState(true);
  const [seleccionados, setSeleccionados] = useState<string[]>([]);
  const [exportando, setExportando] = useState<'png' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abiertoPrevio = useRef(false);

  const datasetsDisponibles = useMemo(
    () => datasets.filter((dataset) => dataset.filas.length > 0 && dataset.filas.some((fila) => fila.total > 0)),
    [datasets],
  );

  const geoFiltrado = useMemo(() => filtrarGeo(geo, municipio, comuna), [comuna, geo, municipio]);
  const consejosLimitesFiltrados = useMemo(
    () => filtrarGeo(consejosLimites, municipio, comuna),
    [comuna, consejosLimites, municipio],
  );
  const salasFiltradas = useMemo(() => filtrarColeccion(salas, municipio, comuna), [comuna, municipio, salas]);
  const consejosFiltrados = useMemo(
    () => filtrarColeccion(consejos, municipio, comuna),
    [comuna, consejos, municipio],
  );
  const heatmapFiltrado = useMemo(
    () => filtrarColeccion(heatmap, municipio, comuna),
    [comuna, heatmap, municipio],
  );

  useEffect(() => {
    if (!open) {
      abiertoPrevio.current = false;
      return;
    }
    if (!abiertoPrevio.current) {
      abiertoPrevio.current = true;
      setVista('dashboard');
      setTipo('auto');
      setTitulo('Reporte gráfico territorial');
      setIncluirResumen(true);
      setError(null);
      setSeleccionados(datasetsDisponibles.map((dataset) => dataset.id));
      return;
    }
    setSeleccionados((previos) => {
      const disponibles = new Set(datasetsDisponibles.map((dataset) => dataset.id));
      const conservados = previos.filter((id) => disponibles.has(id));
      const nuevos = datasetsDisponibles
        .filter((dataset) => !conservados.includes(dataset.id))
        .map((dataset) => dataset.id);
      if (conservados.length === previos.length && nuevos.length === 0) {
        return previos;
      }
      return [...conservados, ...nuevos];
    });
  }, [open, datasetsDisponibles]);

  useEffect(() => {
    let activo = true;
    cargarLogo().then((dataUrl) => {
      if (activo) {
        setLogo(dataUrl);
      }
    });
    cargarGeoComunas().then((datos) => {
      if (activo) {
        setGeo(datos);
      }
    });
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    if (!open || !geo) return;
    let activo = true;
    cargarConsejosLimites().then((datos) => {
      if (activo) {
        setConsejosLimites(datos);
      }
    });
    cargarTilesBasemap(boundsDe(geoFiltrado)).then((lista) => {
      if (activo) {
        setTiles(lista);
      }
    });
    return () => {
      activo = false;
    };
  }, [open, geo, geoFiltrado]);

  const fecha = useMemo(
    () =>
      new Date().toLocaleDateString('es-VE', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }),
    [],
  );

  const datasetsSeleccionados = datasetsDisponibles.filter((dataset) => seleccionados.includes(dataset.id));
  const datasetsExportar = vista === 'dashboard' ? datasetsDisponibles : datasetsSeleccionados;

  const hojaUnica = useMemo(
    () =>
      construirHojaUnica({
        titulo,
        filtros,
        alcance,
        fecha,
        logo,
        resumen,
        datasets: datasetsDisponibles,
        geo: geoFiltrado,
        consejosLimites: consejosLimitesFiltrados,
        tiles,
        salas: salasFiltradas,
        consejos: consejosFiltrados,
        heatmap: heatmapFiltrado,
      }),
    [alcance, consejosFiltrados, consejosLimitesFiltrados, datasetsDisponibles, fecha, filtros, geoFiltrado, heatmapFiltrado, logo, resumen, salasFiltradas, tiles, titulo],
  );

  const secciones = useMemo(() => {
    if (vista === 'dashboard') {
      return [hojaUnica];
    }
    const lista: SeccionReporte[] = [construirEncabezado(titulo, filtros, alcance, fecha, logo)];
    if (incluirResumen && resumen.length > 0) {
      lista.push(construirResumen(resumen));
    }
    datasetsSeleccionados.forEach((dataset) => {
      lista.push(construirSeccionDataset(dataset, tipo));
    });
    return lista;
  }, [alcance, datasetsSeleccionados, fecha, filtros, hojaUnica, incluirResumen, logo, resumen, tipo, titulo, vista]);

  const totalFilas = datasetsExportar.reduce((total, dataset) => total + dataset.filas.length, 0);
  const sinContenido =
    vista === 'dashboard'
      ? resumen.length === 0 && datasetsDisponibles.length === 0
      : datasetsSeleccionados.length === 0 && (!incluirResumen || resumen.length === 0);

  function alternarDataset(id: string) {
    setSeleccionados((previos) =>
      previos.includes(id) ? previos.filter((actual) => actual !== id) : [...previos, id],
    );
  }

  function seleccionarTodos() {
    setSeleccionados(datasetsDisponibles.map((dataset) => dataset.id));
  }

  function quitarTodos() {
    setSeleccionados([]);
  }

  function descargarCsv() {
    const filas: Array<Array<string | number>> = [
      ['Reporte', titulo],
      ['Filtros', filtros.join(' | ')],
      ['Generado', fecha],
      [],
      ['Sección', 'Categoría', 'Valor'],
    ];
    if (incluirResumen || vista === 'dashboard') {
      resumen.forEach((item) => filas.push(['Resumen de indicadores', item.etiqueta, item.valor]));
    }
    datasetsExportar.forEach((dataset) => {
      const seccion = dataset.formato === 'bs' ? `${dataset.titulo} (Bs)` : dataset.titulo;
      dataset.filas.forEach((fila) => filas.push([seccion, fila.nombre, fila.total]));
    });
    const contenido = `\uFEFF${filas.map((fila) => fila.map(csvCelda).join(';')).join('\r\n')}`;
    const nombre = vista === 'dashboard' ? 'dashboard-territorial' : 'reporte-grafico';
    descargarBlob(new Blob([contenido], { type: 'text/csv;charset=utf-8' }), `${nombre}-${fechaArchivo()}.csv`);
  }

  async function descargarPng() {
    if (secciones.length === 0) {
      return;
    }
    setExportando('png');
    setError(null);
    try {
      const separacion = 18;
      const altoTotal = secciones.reduce((total, seccion) => total + seccion.height, 0) + separacion * (secciones.length - 1);
      const escala = Math.min(2, 16000 / ANCHO, 30000 / altoTotal);
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.floor(ANCHO * escala);
      lienzo.height = Math.floor(altoTotal * escala);
      const contexto = lienzo.getContext('2d');
      if (!contexto) {
        throw new Error('No se pudo preparar el lienzo del reporte.');
      }
      contexto.fillStyle = '#ffffff';
      contexto.fillRect(0, 0, lienzo.width, lienzo.height);
      let y = 0;
      for (const seccion of secciones) {
        const imagen = await cargarSvg(seccion.svg);
        contexto.drawImage(imagen, 0, Math.round(y * escala), lienzo.width, Math.round(seccion.height * escala));
        y += seccion.height + separacion;
      }
      const blob = await new Promise<Blob | null>((resolve) => lienzo.toBlob(resolve, 'image/png'));
      if (!blob) {
        throw new Error('No se pudo generar el archivo PNG.');
      }
      const nombre = vista === 'dashboard' ? 'dashboard-territorial' : 'reporte-grafico';
      descargarBlob(blob, `${nombre}-${fechaArchivo()}.png`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el reporte gráfico.');
    } finally {
      setExportando(null);
    }
  }

  function imprimir() {
    const tamanoPagina = 'legal portrait';
    const contenido = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(titulo)}</title><style>
      @page { size: ${tamanoPagina}; margin: 8mm; }
      * { box-sizing: border-box; }
      body { margin: 0; background: #ffffff; font-family: Arial, Helvetica, sans-serif; }
      .seccion { break-inside: avoid; page-break-inside: avoid; margin: 0 0 8mm; }
      .seccion svg { display: block; width: 100%; height: auto; }
    </style></head><body>
      ${secciones.map((seccion) => `<div class="seccion">${seccion.svg}</div>`).join('')}
      <script>
        window.addEventListener('load', function () {
          window.onafterprint = function () { window.close(); };
          window.focus();
          window.print();
        });
      </script>
    </body></html>`;
    const ventana = window.open('', '_blank', 'width=980,height=760');
    if (!ventana) {
      setError('Permita las ventanas emergentes para imprimir o guardar el reporte en PDF.');
      return;
    }
    ventana.document.open();
    ventana.document.write(contenido);
    ventana.document.close();
  }

  return (
    <Modal
      open={open}
      title="Crear reporte gráfico"
      subtitle="Genere una hoja única tipo dashboard con todos los indicadores, gráficos y el mapa, o un reporte por secciones."
      onClose={onClose}
      width="max-w-7xl"
    >
      <div className="space-y-4">
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,220px)_minmax(0,240px)]">
          <label>
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Título del reporte
            </span>
            <input
              value={titulo}
              onChange={(event) => setTitulo(event.target.value)}
              maxLength={80}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100"
            />
          </label>
          <label>
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
              Vista del reporte
            </span>
            <select
              value={vista}
              onChange={(event) => setVista(event.target.value as VistaReporte)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100"
            >
              <option value="dashboard">Hoja única (dashboard)</option>
              <option value="secciones">Por secciones</option>
            </select>
          </label>
          {vista === 'secciones' ? (
            <label>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Tipo de gráfico
              </span>
              <select
                value={tipo}
                onChange={(event) => setTipo(event.target.value as TipoGrafico)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800 outline-none transition focus:border-cfg-600 focus:ring-2 focus:ring-cfg-100"
              >
                <option value="auto">Automático</option>
                <option value="barras">Barras horizontales</option>
                <option value="columnas">Columnas verticales</option>
                <option value="dona">Dona</option>
                <option value="tabla">Tabla de datos</option>
              </select>
            </label>
          ) : (
            <div className="flex items-end">
              <div className="w-full rounded-xl border border-cfg-100 bg-cfg-50 px-3.5 py-2.5 text-[11px] font-bold leading-snug text-cfg-800">
                Incluye todos los KPIs, gráficos y el mapa con base cartográfica y límites de consejos comunales en una sola hoja.
              </div>
            </div>
          )}
        </div>
        {vista === 'secciones' && (
          <label className="flex cursor-pointer items-center gap-2.5 self-start rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={incluirResumen}
              onChange={(event) => setIncluirResumen(event.target.checked)}
              className="h-4 w-4 accent-cfg-700"
            />
            <span className="text-xs font-bold text-slate-700">Incluir resumen de indicadores</span>
          </label>
        )}

        {vista === 'dashboard' ? (
          <div className="rounded-xl border border-cfg-100 bg-cfg-50/70 p-3 text-[11px] font-semibold leading-relaxed text-cfg-800">
            La hoja única consolida {formatNumero(resumen.length)} indicadores, los 23 municipios sin
            agrupar, gráficos de barras y dona, y el mapa con base gris,{' '}
            {formatNumero(consejosLimites?.features.length ?? 0)} límites de consejos comunales y{' '}
            {formatNumero((salas?.features.length ?? 0) + (consejos?.features.length ?? 0))} puntos
            georreferenciados.
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-cfg-900">Datos consultados incluidos</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {datasetsSeleccionados.length} de {datasetsDisponibles.length} secciones · {formatNumero(totalFilas)}{' '}
                  filas · {filtros.length} filtros aplicados
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={seleccionarTodos}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100"
                >
                  Seleccionar todos
                </button>
                <button
                  type="button"
                  onClick={quitarTodos}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100"
                >
                  Quitar todos
                </button>
              </div>
            </div>
            <div className="scrollbar-thin mt-2 grid max-h-40 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {datasetsDisponibles.map((dataset) => {
                const activo = seleccionados.includes(dataset.id);
                return (
                  <label
                    key={dataset.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition ${
                      activo ? 'border-cfg-300 bg-white shadow-xs' : 'border-slate-200 bg-slate-50 hover:bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={activo}
                      onChange={() => alternarDataset(dataset.id)}
                      className="mt-0.5 h-4 w-4 accent-cfg-700"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11.5px] font-bold text-slate-700" title={dataset.titulo}>
                        {dataset.titulo}
                      </span>
                      <span className="mt-0.5 block text-[10px] font-semibold text-slate-500">
                        {formatNumero(dataset.filas.length)} categorías ·{' '}
                        {dataset.formato === 'bs'
                          ? formatBs(dataset.filas.reduce((total, fila) => total + fila.total, 0))
                          : formatNumero(dataset.filas.reduce((total, fila) => total + fila.total, 0))}
                      </span>
                    </span>
                    {activo && <Check size={13} className="mt-0.5 shrink-0 text-cfg-700" />}
                  </label>
                );
              })}
              {datasetsDisponibles.length === 0 && (
                <p className="col-span-full py-2 text-center text-[11px] font-medium text-slate-500">
                  Aún no hay datos consultados para los filtros seleccionados.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
          <span className="font-bold text-slate-600">Filtros activos:</span>
          {filtros.map((filtro) => (
            <span
              key={filtro}
              className="rounded-full bg-cfg-50 px-2.5 py-1 font-bold text-cfg-800 ring-1 ring-cfg-100"
            >
              {filtro}
            </span>
          ))}
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-cfg-900">Vista previa del reporte</p>
            <span className="text-[10.5px] font-semibold text-slate-500">
              {vista === 'dashboard'
                ? 'Hoja única · dashboard'
                : tipo === 'auto'
                  ? 'Automático'
                  : tipo === 'barras'
                    ? 'Barras horizontales'
                    : tipo === 'columnas'
                      ? 'Columnas verticales'
                      : tipo === 'dona'
                        ? 'Dona'
                        : 'Tabla de datos'}
            </span>
          </div>
          <div className="scrollbar-thin max-h-[700px] overflow-y-auto rounded-xl border border-slate-200 bg-slate-100 p-3">
            {sinContenido ? (
              <p className="py-12 text-center text-xs font-semibold text-slate-500">
                Seleccione al menos una sección de datos para generar el reporte.
              </p>
            ) : (
              <div className="space-y-3">
                {secciones.map((seccion) => (
                  <div
                    key={seccion.id}
                    className="overflow-hidden rounded-xl [&_svg]:h-auto [&_svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: seccion.svg }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {error && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="max-w-md text-[10.5px] leading-relaxed text-slate-500">
            {vista === 'dashboard'
              ? 'El PNG genera una sola hoja con todos los KPIs, gráficos y el mapa. El CSV contiene todas las filas. Para PDF use Imprimir → Guardar como PDF en papel oficio.'
              : 'El PNG incluye el reporte completo con todos los gráficos. El CSV contiene todas las filas de las secciones seleccionadas. Para PDF use Imprimir → Guardar como PDF.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={descargarCsv}
              disabled={sinContenido}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <FileSpreadsheet size={14} /> CSV
            </button>
            <button
              type="button"
              onClick={imprimir}
              disabled={sinContenido}
              className="flex items-center gap-1.5 rounded-xl border border-cfg-700 bg-white px-3.5 py-2 text-xs font-bold text-cfg-800 transition hover:bg-cfg-50 disabled:opacity-50"
            >
              <Printer size={14} /> {vista === 'dashboard' ? 'Imprimir hoja / PDF' : 'Imprimir / PDF'}
            </button>
            <button
              type="button"
              onClick={descargarPng}
              disabled={sinContenido || exportando === 'png'}
              className="flex items-center gap-1.5 rounded-xl bg-cfg-800 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-cfg-700 disabled:opacity-60"
            >
              {exportando === 'png' ? <Loader2 size={14} className="animate-spin" /> : <ImageIcon size={14} />}
              {vista === 'dashboard' ? 'Descargar hoja PNG' : 'Descargar PNG'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 text-[10px] text-slate-500">
          <span className="flex items-center gap-1">
            <BarChart3 size={12} className="text-cfg-700" /> Barras: todos los registros
          </span>
          <span className="flex items-center gap-1">
            <PieChart size={12} className="text-cfg-700" /> Dona: máximo 12 categorías + Otros
          </span>
          <span className="flex items-center gap-1">
            <Table2 size={12} className="text-cfg-700" /> Tabla: todos los registros
          </span>
          <span className="flex items-center gap-1">
            <Download size={12} className="text-cfg-700" /> Exportación sin depender del servidor
          </span>
        </div>
      </div>
    </Modal>
  );
}
