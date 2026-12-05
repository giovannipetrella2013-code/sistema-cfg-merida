import { useEffect, useMemo, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import type { LatLngBounds, LatLngTuple } from "leaflet";
import JSZip from "jszip";
import * as toGeoJSON from "@tmcw/togeojson";
import "leaflet/dist/leaflet.css";
import "leaflet.heat";
import { Crosshair, Layers, MapPinned } from "lucide-react";
import {
  COLOR_ESTATUS_CC,
  escapeHtml,
  formatBs,
  formatNumero,
  normalizarTerritorio,
} from "../lib/format";
import type {
  AlcanceTerritorial,
  ConsejoProps,
  GeoCollection,
  HeatProps,
  ObjetivoMapa,
  SalaProps,
} from "../types";

interface Props {
  salas?: GeoCollection<SalaProps>;
  consejos?: GeoCollection<ConsejoProps>;
  heatmap?: GeoCollection<HeatProps>;
  loading: boolean;
  objetivo?: ObjetivoMapa | null;
  focoObjetivo?: number;
  alcance?: AlcanceTerritorial | null;
}

interface UbicacionObjetivo {
  feature: any;
  capa: "consejos_bd" | "cc_sig" | "comunas";
  titulo: string;
  fuente: string;
  detalle: string;
  centro: LatLngTuple;
  limites: LatLngBounds | null;
  puntos: number;
}

const BASEMAPS = {
  gris: {
    label: "Gris",
    url: "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.de/">OSM.de</a>',
    maxNativeZoom: 19,
    subdomains: "abc",
    className: "basemap-gris",
  },
  oscuro: {
    label: "Oscuro",
    url: "https://tile.openstreetmap.de/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.de/">OSM.de</a>',
    maxNativeZoom: 19,
    subdomains: "abc",
    className: "basemap-oscuro",
  },
  satelital: {
    label: "Satelital híbrido",
    url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
    attribution: 'Imagen &copy; <a href="https://gibs.earthdata.nasa.gov/">NASA GIBS</a> · Blue Marble',
    maxNativeZoom: 8,
    subdomains: "abc",
    className: "",
  },
} as const;

type BasemapKey = keyof typeof BASEMAPS;

const ATRIBUTOS_KML_PERMITIDOS = new Set([
  "COMUNA",
  "NOMBRE",
  "MUNICIPIO",
  "PARROQUIA",
  "COD_SITUR",
  "FID",
  "POB_TOT",
  "TOT_FAM",
]);

function valorDescripcion(description: unknown): string {
  if (typeof description === "string") return description;
  if (description && typeof description === "object") {
    const valor = (description as { value?: unknown }).value;
    if (typeof valor === "string") return valor;
  }
  return "";
}

function atributosDescripcion(description: unknown): Record<string, string> {
  const html = valorDescripcion(description);
  if (!html.trim()) return {};
  const documento = new DOMParser().parseFromString(html, "text/html");
  const atributos: Record<string, string> = {};
  for (const fila of Array.from(documento.querySelectorAll("tr"))) {
    const celdas = Array.from(fila.querySelectorAll("td, th")).map((celda) =>
      (celda.textContent ?? "").replace(/\s+/g, " ").trim(),
    );
    if (celdas.length < 2) continue;
    const clave = celdas[0].toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!ATRIBUTOS_KML_PERMITIDOS.has(clave) || clave in atributos) continue;
    atributos[clave] = celdas[1];
  }
  return atributos;
}

function cargarKmz(url: string): Promise<StaticGeo> {
  return fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`No se pudo cargar ${url}`);
      return response.arrayBuffer();
    })
    .then(JSZip.loadAsync)
    .then(async (zip) => {
      const archivoKml = Object.values(zip.files).find((file) => file.name.toLowerCase().endsWith(".kml"));
      if (!archivoKml) throw new Error(`El archivo ${url} no contiene KML`);
      const kml = await archivoKml.async("text");
      const geo = toGeoJSON.kml(new DOMParser().parseFromString(kml, "application/xml")) as StaticGeo;
      return {
        ...geo,
        features: geo.features.map((feature) => {
          const propiedades = feature.properties ?? {};
          const atributos = atributosDescripcion(propiedades.description);
          return {
            ...feature,
            properties: {
              ...propiedades,
              ...atributos,
              name: atributos.COMUNA || atributos.NOMBRE || texto(propiedades.name) || "",
            },
          };
        }),
      };
    });
}

function HeatLayer({ points }: { points: Array<[number, number, number]> }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    const layer = (L as unknown as { heatLayer: (p: unknown, o: unknown) => L.Layer }).heatLayer(
      points,
      {
        radius: 26,
        blur: 22,
        maxZoom: 13,
        minOpacity: 0.25,
        gradient: { 0.15: "#93c5fd", 0.45: "#f59e0b", 0.75: "#ea580c", 1: "#b91c1c" },
      },
    );
    layer.addTo(map);
    return () => { map.removeLayer(layer); };
  }, [map, points]);
  return null;
}

function colorConsejo(estatus: string): string {
  return COLOR_ESTATUS_CC[estatus] ?? "#1f65ad";
}

function texto(valor: unknown): string {
  return valor === null || valor === undefined ? "" : String(valor).trim();
}

function lugar(...partes: unknown[]): string {
  return partes.map(texto).filter(Boolean).join(" · ");
}

function primerTexto(...valores: unknown[]): unknown {
  for (const valor of valores) {
    const resultado = texto(valor);
    if (resultado) return resultado;
  }
  return undefined;
}

function mismoTexto(a: unknown, b: unknown): boolean {
  const izquierda = normalizarTerritorio(a);
  const derecha = normalizarTerritorio(b);
  return Boolean(izquierda && derecha && izquierda === derecha);
}

function textoContenido(buscado: unknown, candidato: unknown): boolean {
  const aguja = normalizarTerritorio(buscado);
  const pajar = normalizarTerritorio(candidato);
  if (aguja.length < 4 || pajar.length < 4) return false;
  const contenido = aguja.includes(pajar) || pajar.includes(aguja);
  const proporcion = Math.min(aguja.length, pajar.length) / Math.max(aguja.length, pajar.length);
  return contenido && proporcion >= 0.45;
}

function coincideAlcanceTexto(valor: unknown, esperado: string | null | undefined): boolean {
  if (!esperado) return true;
  const actual = normalizarTerritorio(valor);
  const buscado = normalizarTerritorio(esperado);
  if (!actual || !buscado) return false;
  return actual === buscado || textoContenido(esperado, valor);
}

function featureEnAlcance(
  propiedades: Record<string, unknown>,
  alcance: AlcanceTerritorial | null | undefined,
): boolean {
  if (!alcance) return true;
  const municipio = primerTexto(propiedades.municipio, propiedades.MUNICIPIO);
  if (!coincideAlcanceTexto(municipio, alcance.municipio_nombre)) return false;
  if (alcance.comuna) {
    const comuna = primerTexto(
      propiedades.COMUNA,
      propiedades.comuna,
      propiedades.nombre,
      propiedades.NOMBRE,
      propiedades.name,
    );
    if (!coincideAlcanceTexto(comuna, alcance.comuna)) return false;
  }
  if (alcance.circuito_comunal) {
    const circuito = primerTexto(
      propiedades.CIRCUITO_COMUNAL,
      propiedades.circuito_comunal,
      propiedades.CIRCUITO,
      propiedades.COMUNA,
      propiedades.NOMBRE,
    );
    if (circuito && !coincideAlcanceTexto(circuito, alcance.circuito_comunal)) return false;
  }
  return true;
}

function filtrarGeo<T extends { features?: any[] }>(
  coleccion: T | null,
  alcance: AlcanceTerritorial | null | undefined,
): T | null {
  if (!coleccion || !alcance) return coleccion;
  return {
    ...coleccion,
    features: (coleccion.features ?? []).filter((feature) =>
      featureEnAlcance((feature.properties ?? {}) as Record<string, unknown>, alcance),
    ),
  };
}

function puntuacionObjetivo(objetivo: ObjetivoMapa, propiedades: Record<string, unknown>): number {
  const id = primerTexto(
    propiedades.id,
    propiedades.ID,
    propiedades.FID,
    propiedades.codigo,
    propiedades.cod_com_cne,
    propiedades.codigo_cne,
  );
  const codigo = primerTexto(
    propiedades.codigo_situr,
    propiedades.COD_SITUR,
    propiedades.co_situr,
  );
  const nombre = primerTexto(
    propiedades.nombre,
    propiedades.NOMBRE,
    propiedades.COMUNA,
    propiedades.name,
  );
  const municipio = primerTexto(propiedades.municipio, propiedades.MUNICIPIO);
  const parroquia = primerTexto(propiedades.parroquia, propiedades.PARROQUIA);

  let puntos = 0;
  if (objetivo.id && mismoTexto(objetivo.id, id)) puntos += 120;
  if (objetivo.codigo && mismoTexto(objetivo.codigo, codigo)) puntos += 100;
  if (objetivo.codigo && mismoTexto(objetivo.codigo, id)) puntos += 60;
  if (mismoTexto(objetivo.nombre, nombre)) puntos += 80;
  else if (textoContenido(objetivo.nombre, nombre)) puntos += 40;
  if (objetivo.municipio && mismoTexto(objetivo.municipio, municipio)) puntos += 20;
  if (objetivo.parroquia && mismoTexto(objetivo.parroquia, parroquia)) puntos += 20;
  if (objetivo.tipo === "comuna" && nombre) puntos += 5;
  if (objetivo.tipo === "consejo" && (nombre || codigo)) puntos += 5;
  return puntos;
}

function puntosGeometria(geometry: unknown): LatLngTuple[] {
  const puntos: LatLngTuple[] = [];
  const recorrer = (valor: unknown): void => {
    if (Array.isArray(valor)) {
      if (typeof valor[0] === "number" && typeof valor[1] === "number") {
        puntos.push([valor[1] as number, valor[0] as number]);
        return;
      }
      for (const hijo of valor) recorrer(hijo);
      return;
    }
    if (!valor || typeof valor !== "object") return;
    const objeto = valor as Record<string, unknown>;
    if (objeto.geometries) recorrer(objeto.geometries);
    if (objeto.coordinates) recorrer(objeto.coordinates);
    if (objeto.geometry) recorrer(objeto.geometry);
    if (objeto.features) recorrer(objeto.features);
  };
  recorrer(geometry);
  return puntos;
}

function ubicacionDeFeature(
  feature: any,
  capa: UbicacionObjetivo["capa"],
  fuente: string,
  puntos: number,
): UbicacionObjetivo | null {
  const coordenadas = puntosGeometria(feature?.geometry);
  if (!coordenadas.length) return null;
  const propiedades = feature.properties ?? {};
  const limites = L.latLngBounds(coordenadas[0], coordenadas[0]);
  for (const coordenada of coordenadas) limites.extend(coordenada);
  const centro = limites.getCenter();
  const nombre = texto(
    propiedades.nombre ?? propiedades.NOMBRE ?? propiedades.COMUNA ?? propiedades.name,
  );
  const codigo = texto(
    propiedades.codigo_situr ?? propiedades.COD_SITUR ?? propiedades.codigo ?? propiedades.FID,
  );
  return {
    feature,
    capa,
    titulo: nombre || "Territorio sin nombre",
    fuente,
    detalle: lugar(
      texto(propiedades.municipio ?? propiedades.MUNICIPIO),
      texto(propiedades.parroquia ?? propiedades.PARROQUIA),
      codigo ? `SITUR ${codigo}` : "",
    ),
    centro: [centro.lat, centro.lng],
    limites,
    puntos,
  };
}

function EnfocarObjetivo({
  ubicacion,
  foco,
}: {
  ubicacion: UbicacionObjetivo | null;
  foco?: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!ubicacion || !foco) return;
    if (ubicacion.limites?.isValid()) {
      map.flyToBounds(ubicacion.limites.pad(0.03), {
        padding: [48, 48],
        maxZoom: 14,
        duration: 0.9,
      });
    } else {
      map.flyTo(ubicacion.centro, 13, { duration: 0.9 });
    }
  }, [ubicacion, foco, map]);
  return null;
}

function htmlEtiquetaVector(titulo: string, ubicacion: string, detalle?: string): string {
  const nombre = texto(titulo) || "Sin nombre";
  const sitio = texto(ubicacion);
  const info = texto(detalle);
  return (
    `<div class="vector-map-card">` +
    `<strong class="vector-map-title">${escapeHtml(nombre)}</strong>` +
    (sitio ? `<span class="vector-map-place">${escapeHtml(sitio)}</span>` : "") +
    (info ? `<span class="vector-map-detail">${escapeHtml(info)}</span>` : "") +
    `</div>`
  );
}

function bindEtiquetaVector(
  layer: L.Layer,
  titulo: string,
  ubicacion: string,
  detalle?: string,
): void {
  layer.bindTooltip(htmlEtiquetaVector(titulo, ubicacion, detalle), {
    sticky: true,
    direction: "top",
    offset: [0, -10],
    opacity: 1,
    className: "vector-map-tooltip",
  });
}

interface FilaPopup {
  etiqueta: string;
  valor: unknown;
  color?: string;
}

function htmlPopupVector(titulo: string, ubicacion: string, filas: FilaPopup[]): string {
  const contenido = filas
    .map((fila) => {
      const color =
        fila.color && /^#[0-9a-fA-F]{6}$/.test(fila.color)
          ? ` style="color:${fila.color}"`
          : "";
      return (
        `<div class="vector-map-row"><span>${escapeHtml(fila.etiqueta)}</span>` +
        `<strong${color}>${escapeHtml(texto(fila.valor) || "s/d")}</strong></div>`
      );
    })
    .join("");
  return (
    `<div class="vector-map-popup">` +
    htmlEtiquetaVector(titulo, ubicacion) +
    (contenido ? `<div class="vector-map-rows">${contenido}</div>` : "") +
    `</div>`
  );
}

const CAPAS_CONFIG = [
  { key: "salas", label: "Salas de Gobierno", color: "#14508f" },
  { key: "consejos", label: "Consejos (BD)", color: "#16a34a" },
  { key: "comunas", label: "Comunas (SIG)", color: "#7c3aed" },
  { key: "cc_sig", label: "CC por SIG", color: "#b45309" },
  { key: "inversion", label: "Inversión", color: "#dc2626" },
] as const;

type CapaKey = typeof CAPAS_CONFIG[number]["key"];

interface StaticGeo {
  type: string;
  features: any[];
}

export function MapPanel({
  salas,
  consejos,
  heatmap,
  loading,
  objetivo,
  focoObjetivo,
  alcance,
}: Props) {
  const [basemap, setBasemap] = useState<BasemapKey>("gris");
  const [capas, setCapas] = useState<Record<CapaKey, boolean>>({
    salas: true,
    consejos: true,
    comunas: Boolean(alcance),
    cc_sig: Boolean(alcance),
    inversion: false,
  });

  // Static GeoJSON layers converted from KMZ in public/.
  const [comunasGeo, setComunasGeo] = useState<StaticGeo | null>(null);
  const [ccSigGeo, setCcSigGeo] = useState<StaticGeo | null>(null);

  useEffect(() => {
    if (capas.comunas && !comunasGeo) {
      cargarKmz("/comunas.kmz")
        .then(setComunasGeo)
        .catch(() => null);
    }
  }, [capas.comunas, comunasGeo]);

  useEffect(() => {
    if (capas.cc_sig && !ccSigGeo) {
      cargarKmz("/consejos%20comunales.kmz")
        .then(setCcSigGeo)
        .catch(() => null);
    }
  }, [capas.cc_sig, ccSigGeo]);

  const salasFiltradas = useMemo(() => filtrarGeo(salas ?? null, alcance), [salas, alcance]);
  const consejosFiltrados = useMemo(
    () => filtrarGeo(consejos ?? null, alcance),
    [consejos, alcance],
  );
  const comunasFiltradas = useMemo(() => filtrarGeo(comunasGeo, alcance), [comunasGeo, alcance]);
  const ccSigFiltradas = useMemo(() => filtrarGeo(ccSigGeo, alcance), [ccSigGeo, alcance]);

  useEffect(() => {
    if (!objetivo) return;
    setCapas((actual) => {
      const siguiente = { ...actual };
      if (objetivo.tipo === "consejo" || objetivo.tipo === "territorio") {
        siguiente.consejos = true;
        siguiente.cc_sig = true;
      }
      if (objetivo.tipo === "comuna" || objetivo.tipo === "territorio") {
        siguiente.comunas = true;
      }
      return siguiente;
    });
  }, [objetivo, focoObjetivo]);

  const ubicacionObjetivo = useMemo<UbicacionObjetivo | null>(() => {
    if (!objetivo) return null;
    const candidatos: UbicacionObjetivo[] = [];
    const evaluar = (
      features: any[] | undefined,
      capa: UbicacionObjetivo["capa"],
      fuente: string,
      prioridad: number,
    ) => {
      for (const feature of features ?? []) {
        const propiedades = (feature.properties ?? {}) as Record<string, unknown>;
        const puntos = puntuacionObjetivo(objetivo, propiedades) + prioridad;
        if (puntos < 40) continue;
        const ubicacion = ubicacionDeFeature(feature, capa, fuente, puntos);
        if (ubicacion) candidatos.push(ubicacion);
      }
    };
    evaluar(
      consejosFiltrados?.features,
      "consejos_bd",
      "Punto georreferenciado en BD",
      objetivo.tipo === "consejo" ? 8 : 2,
    );
    evaluar(
      ccSigFiltradas?.features,
      "cc_sig",
      "Centro aproximado del polígono SIG",
      objetivo.tipo === "consejo" ? 5 : 3,
    );
    evaluar(
      comunasFiltradas?.features,
      "comunas",
      "Centro aproximado del polígono SIG",
      objetivo.tipo === "comuna" ? 5 : 1,
    );
    candidatos.sort((a, b) => b.puntos - a.puntos);
    return candidatos[0] ?? null;
  }, [objetivo, consejosFiltrados, ccSigFiltradas, comunasFiltradas]);

  const destacado = (feature: any): boolean => ubicacionObjetivo?.feature === feature;

  const heatPoints = useMemo<Array<[number, number, number]>>(() => {
    const features = heatmap?.features ?? [];
    return features
      .filter((feature) => feature.geometry)
      .map((feature) => {
        const coordinates = (feature.geometry as { coordinates: [number, number] }).coordinates;
        const peso = Math.max(Number(feature.properties.peso ?? 0), 0.05);
        return [coordinates[1], coordinates[0], 0.25 + peso] as [number, number, number];
      });
  }, [heatmap]);

  const toggle = (capa: CapaKey) =>
    setCapas((actual) => ({ ...actual, [capa]: !actual[capa] }));

  return (
    <section
      id="mapa"
      className="relative flex h-[min(65vh,560px)] min-h-[360px] flex-col overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-card sm:h-[560px] sm:min-h-[560px]"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-cfg-900">
            <MapPinned size={16} className="text-cfg-700" />
            Mapa territorial del estado Mérida
          </h2>
          <p className="text-[11px] text-slate-500">
            Salas, comunas, consejos e inversión · la búsqueda por comuna o consejo resalta el territorio y muestra sus coordenadas
          </p>
        </div>
        <span className="flex items-center gap-1 rounded-full bg-cfg-50 px-2 py-1 text-[10px] font-semibold text-cfg-700">
          <Layers size={12} />
          {formatNumero(
            (salasFiltradas?.features.length ?? 0) +
              (consejosFiltrados?.features.length ?? 0),
          )}{" "}
          puntos BD
        </span>
      </header>

      <div className="mapa-contenedor relative min-h-0 flex-1">
        {/* Layer selector box */}
        <div className="absolute right-3 top-3 z-[800] rounded-xl border border-slate-200/80 bg-white/97 shadow-lg backdrop-blur-sm">
          <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-1.5">
            <Layers size={11} className="text-cfg-700" />
            <span className="text-[9px] font-bold uppercase tracking-widest text-cfg-700">Capas</span>
          </div>
          <div className="px-3 py-2 space-y-1.5">
            {CAPAS_CONFIG.map((capa) => (
              <label
                key={capa.key}
                className="flex cursor-pointer items-center gap-2 select-none"
              >
                <input
                  type="checkbox"
                  checked={capas[capa.key]}
                  onChange={() => toggle(capa.key)}
                  className="h-3.5 w-3.5 rounded"
                  style={{ accentColor: capa.color }}
                />
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: capa.color }}
                />
                <span className="text-[10px] font-medium text-slate-700 whitespace-nowrap">
                  {capa.label}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="absolute left-3 top-3 z-[800] flex items-center gap-2 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-2 shadow-lg">
          <MapPinned size={13} className="shrink-0 text-cfg-700" />
          <label htmlFor="map-basemap" className="sr-only">Vista cartográfica</label>
          <select
            id="map-basemap"
            value={basemap}
            onChange={(event) => {
              const siguiente = event.target.value as BasemapKey;
              setBasemap(siguiente);
              if (siguiente === "satelital") {
                setCapas((actual) => ({ ...actual, comunas: true }));
              }
            }}
            className="max-w-36 bg-transparent text-[10px] font-semibold text-slate-700 outline-none"
          >
            {Object.entries(BASEMAPS).map(([key, value]) => (
              <option key={key} value={key}>{value.label}</option>
            ))}
          </select>
        </div>

        <MapContainer
          center={[8.58, -71.15]}
          zoom={8}
          minZoom={7}
          maxZoom={16}
          scrollWheelZoom
          className="h-full w-full"
        >
          <TileLayer
            key={basemap}
            attribution={BASEMAPS[basemap].attribution}
            url={BASEMAPS[basemap].url}
            maxNativeZoom={BASEMAPS[basemap].maxNativeZoom}
            subdomains={BASEMAPS[basemap].subdomains}
            className={BASEMAPS[basemap].className}
          />
          <EnfocarObjetivo ubicacion={ubicacionObjetivo} foco={focoObjetivo} />

          {basemap === "satelital" ? (
            <TileLayer
              key="satelital-referencia"
              url="https://tile.openstreetmap.de/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.de/">OSM.de</a>'
              maxNativeZoom={19}
              subdomains="abc"
              opacity={0.72}
              className="basemap-hibrido-referencia"
            />
          ) : null}

          {/* Capa: Comunas (polígonos SIG) */}
          {capas.comunas && comunasFiltradas ? (
            <GeoJSON
              key={`comunas-${comunasFiltradas.features.length}-${ubicacionObjetivo?.capa === "comunas" ? ubicacionObjetivo.titulo : ""}`}
              data={comunasFiltradas as any}
              style={(feature) => {
                if (destacado(feature)) {
                  return { color: "#facc15", weight: 4, fillColor: "#fde047", fillOpacity: 0.35 };
                }
                return basemap === "satelital"
                  ? { color: "#ffffff", weight: 2.2, fillColor: "#22d3ee", fillOpacity: 0.08 }
                  : { color: "#7c3aed", weight: 1.5, fillColor: "#8b5cf6", fillOpacity: 0.12 };
              }}
              onEachFeature={(feature, layer) => {
                const p = feature.properties ?? {};
                const nombre = texto(p.COMUNA || p.nombre) || "Comuna sin nombre";
                const ubicacion = lugar(
                  p.MUNICIPIO,
                  p.PARROQUIA,
                  `SITUR ${texto(p.COD_SITUR || p.FID) || "s/d"}`,
                );
                bindEtiquetaVector(layer, nombre, ubicacion);
                layer.bindPopup(
                  htmlPopupVector(nombre, lugar(p.MUNICIPIO, p.PARROQUIA), [
                    { etiqueta: "Código", valor: p.COD_SITUR || p.FID || "s/d" },
                    { etiqueta: "Capa", valor: "Comuna (SIG)" },
                  ]),
                );
              }}
            />
          ) : null}

          {/* Capa: Consejos Comunales SIG (polígonos) */}
          {capas.cc_sig && ccSigFiltradas ? (
            <GeoJSON
              key={`cc-sig-${ccSigFiltradas.features.length}-${ubicacionObjetivo?.capa === "cc_sig" ? ubicacionObjetivo.titulo : ""}`}
              data={ccSigFiltradas as any}
              style={(feature) =>
                destacado(feature)
                  ? { color: "#facc15", weight: 4, fillColor: "#fde047", fillOpacity: 0.38 }
                  : { color: "#b45309", weight: 0.8, fillColor: "#f59e0b", fillOpacity: 0.1 }
              }
              onEachFeature={(feature, layer) => {
                const p = feature.properties ?? {};
                const nombre = texto(p.NOMBRE || p.name) || "Consejo sin nombre";
                const ubicacion = lugar(p.MUNICIPIO, p.PARROQUIA);
                const detalle = `SITUR ${texto(p.COD_SITUR) || "s/d"}`;
                bindEtiquetaVector(layer, nombre, ubicacion, detalle);
                layer.bindPopup(
                  htmlPopupVector(nombre, ubicacion, [
                    { etiqueta: "SITUR", valor: p.COD_SITUR || "s/d" },
                    { etiqueta: "Población", valor: p.POB_TOT ?? "s/d" },
                    { etiqueta: "Familias", valor: p.TOT_FAM ?? "s/d" },
                    { etiqueta: "Capa", valor: "Consejo comunal (SIG)" },
                  ]),
                );
              }}
            />
          ) : null}

          {/* Capa: Salas de Gobierno (puntos BD) */}
          {capas.salas && salasFiltradas ? (
            <GeoJSON
              key={`salas-${salasFiltradas.features.length}`}
              data={salasFiltradas as never}
              pointToLayer={(_feature, latlng) =>
                L.circleMarker(latlng, {
                  radius: 6,
                  color: "#ffffff",
                  weight: 1.2,
                  fillColor: "#14508f",
                  fillOpacity: 0.92,
                })
              }
              onEachFeature={(feature, layer) => {
                const p = feature.properties as SalaProps;
                const nombre = texto(p.nombre) || "Sala sin nombre";
                const ubicacion = lugar(p.comuna, p.parroquia, p.municipio);
                const detalle = texto(p.direccion_exacta)
                  ? `Dirección: ${texto(p.direccion_exacta)}`
                  : undefined;
                bindEtiquetaVector(layer, nombre, ubicacion, detalle);
                layer.bindPopup(
                  htmlPopupVector(nombre, ubicacion, [
                    { etiqueta: "Código", valor: p.codigo || "s/d" },
                    { etiqueta: "Dirección", valor: p.direccion_exacta || "s/d" },
                    {
                      etiqueta: "Capacidad",
                      valor:
                        p.capacidad === null || p.capacidad === undefined
                          ? "s/d"
                          : `${formatNumero(p.capacidad)} personas`,
                    },
                    { etiqueta: "Responsable", valor: p.responsable || "s/d" },
                    { etiqueta: "Georreferencia", valor: p.geom_fuente || "s/d" },
                  ]),
                );
              }}
            />
          ) : null}

          {/* Capa: Consejos Comunales (puntos BD) */}
          {capas.consejos && consejosFiltrados ? (
            <GeoJSON
              key={`consejos-${consejosFiltrados.features.length}-${ubicacionObjetivo?.capa === "consejos_bd" ? ubicacionObjetivo.titulo : ""}`}
              data={consejosFiltrados as never}
              pointToLayer={(feature, latlng) => {
                const p = feature?.properties as ConsejoProps | undefined;
                const activo = destacado(feature);
                return L.circleMarker(latlng, {
                  radius: activo ? 10 : 3.4,
                  color: activo ? "#0f172a" : "#ffffff",
                  weight: activo ? 2.5 : 0.5,
                  fillColor: activo ? "#facc15" : colorConsejo(p?.estatus_efectivo ?? ""),
                  fillOpacity: activo ? 1 : 0.82,
                });
              }}
              onEachFeature={(feature, layer) => {
                const p = feature.properties as ConsejoProps;
                const nombre = texto(p.nombre) || "Consejo sin nombre";
                const ubicacion = lugar(p.comuna ?? "Sin comuna", p.parroquia, p.municipio);
                const detalle = `SITUR ${texto(p.codigo_situr) || "s/d"} · ${texto(p.estatus_efectivo) || "s/d"}`;
                bindEtiquetaVector(layer, nombre, ubicacion, detalle);
                layer.bindPopup(
                  htmlPopupVector(nombre, ubicacion, [
                    { etiqueta: "SITUR", valor: p.codigo_situr || "s/d" },
                    {
                      etiqueta: "Estatus",
                      valor: p.estatus_efectivo || "s/d",
                      color: colorConsejo(p.estatus_efectivo ?? ""),
                    },
                    { etiqueta: "Vence", valor: p.fecha_vencimiento || "s/f" },
                  ]),
                );
              }}
            />
          ) : null}

          {capas.inversion && heatPoints.length > 0 ? <HeatLayer points={heatPoints} /> : null}

          {ubicacionObjetivo ? (
            <CircleMarker
              center={ubicacionObjetivo.centro}
              radius={9}
              pathOptions={{ color: "#0f172a", weight: 2.5, fillColor: "#facc15", fillOpacity: 1 }}
            >
              <Popup>
                <div className="text-xs text-slate-800">
                  <strong className="block font-bold">{ubicacionObjetivo.titulo}</strong>
                  <span className="block text-[10px] text-slate-500">{ubicacionObjetivo.fuente}</span>
                  <span className="mt-1 block font-mono text-[11px]">
                    {ubicacionObjetivo.centro[0].toFixed(6)}, {ubicacionObjetivo.centro[1].toFixed(6)}
                  </span>
                  {ubicacionObjetivo.detalle ? (
                    <span className="block text-[10px] text-slate-500">{ubicacionObjetivo.detalle}</span>
                  ) : null}
                </div>
              </Popup>
            </CircleMarker>
          ) : null}
        </MapContainer>

        {objetivo ? (
          <div className="absolute bottom-4 right-3 z-[850] w-[248px] rounded-xl border border-cfg-200 bg-white/97 p-3 shadow-lg backdrop-blur-sm">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-cfg-700">
              <Crosshair size={12} /> Geolocalización
            </p>
            <p className="mt-1 text-xs font-bold text-cfg-900">
              {objetivo.tipo === "consejo"
                ? "Consejo comunal"
                : objetivo.tipo === "comuna"
                  ? "Comuna"
                  : "Territorio"}: {objetivo.nombre}
            </p>
            {ubicacionObjetivo ? (
              <>
                <p className="mt-1 font-mono text-[11px] text-slate-700">
                  {ubicacionObjetivo.centro[0].toFixed(6)}, {ubicacionObjetivo.centro[1].toFixed(6)}
                </p>
                <p className="mt-0.5 text-[9px] leading-snug text-slate-500">
                  {ubicacionObjetivo.fuente}
                  {ubicacionObjetivo.detalle ? ` · ${ubicacionObjetivo.detalle}` : ""}
                </p>
              </>
            ) : (
              <p className="mt-1 text-[10px] leading-snug text-slate-500">
                {alcance
                  ? "El territorio consultado está fuera de su alcance o no tiene geometría disponible."
                  : "Sin geometría disponible en las capas cargadas."}
              </p>
            )}
          </div>
        ) : null}

        {/* Leyenda */}
        <div className="map-legend pointer-events-none absolute bottom-4 left-3 z-[800]">
          <p className="mb-1 font-semibold text-cfg-900">Leyenda</p>
          <div className="space-y-0.5">
            {capas.salas && (
              <p><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-cfg-700" />Sala de Gobierno</p>
            )}
            {capas.consejos && (
              <>
                <p><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-vigente" />CC Vigente</p>
                <p><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-vencido" />CC Vencido</p>
                <p><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-renovado" />CC Renovado 2026</p>
              </>
            )}
            {capas.comunas && (
              <p><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: "#7c3aed" }} />Comunas (SIG)</p>
            )}
            {capas.cc_sig && (
              <p><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: "#b45309" }} />CC por SIG</p>
            )}
          </div>
          {capas.inversion ? (
            <div className="mt-2 border-t border-slate-200 pt-1.5">
              <p className="mb-1 font-semibold text-cfg-900">Inversión</p>
              <div className="h-1.5 w-28 rounded-full bg-gradient-to-r from-sky-300 via-amber-400 to-rose-600" />
              <p className="mt-1 text-[9px] text-slate-500">
                Menor a mayor · {formatBs(heatmap?.meta.maximo ?? 0)}
              </p>
            </div>
          ) : null}
        </div>

        {capas.inversion && heatPoints.length === 0 ? (
          <div className="absolute bottom-4 right-3 z-[800] max-w-[220px] rounded-lg bg-white/95 p-2.5 text-[10px] text-slate-600 shadow">
            Aún no hay proyectos con desembolsos y coordenadas para construir el heatmap de inversión.
          </div>
        ) : null}

        {loading ? (
          <div className="absolute inset-0 z-[900] flex items-center justify-center bg-white/50 backdrop-blur-[1px]">
            <span className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-cfg-800 shadow">
              Cargando capas geoespaciales…
            </span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
