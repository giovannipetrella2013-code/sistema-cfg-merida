import { useEffect, useMemo, useState } from 'react';
import { GeoJSON, MapContainer, TileLayer, useMap } from 'react-leaflet';
import { latLngBounds, type LatLngBounds, type Layer, type PathOptions } from 'leaflet';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { MapPinned } from 'lucide-react';
import { escapeHtml, formatNumero } from '../lib/format';

interface ConteoMunicipio {
  nombre: string;
  total: number;
}

interface Props {
  titulo: string;
  conteos: ConteoMunicipio[];
  seleccion?: string;
  onSeleccionar?: (nombre: string) => void;
  cargando?: boolean;
}

interface AtributosMunicipio {
  MUNICIPIO?: string;
  municipio?: string;
  NOMBRE?: string;
  nombre?: string;
}

interface MunicipioEsri {
  attributes: AtributosMunicipio;
  geometry: { rings: number[][][] };
}

type MunicipioFeature = Feature<Polygon, { nombre: string }>;

export function normalizarMunicipio(texto: string): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(MP\.|EDO\.|MUNICIPIO)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleUpperCase('es');
}

function limitesDe(feature: MunicipioFeature): LatLngBounds | null {
  const puntos = feature.geometry.coordinates.flat();
  if (!puntos.length) return null;
  const primero: [number, number] = [puntos[0][1], puntos[0][0]];
  const limites = latLngBounds(primero, primero);
  for (const punto of puntos) limites.extend([punto[1], punto[0]] as [number, number]);
  return limites;
}

function AjustarVista({ geo, seleccion }: { geo: FeatureCollection<Polygon, { nombre: string }> | null; seleccion?: string }) {
  const map = useMap();

  useEffect(() => {
    if (!geo || geo.features.length === 0) return;
    const normalizado = seleccion ? normalizarMunicipio(seleccion) : '';
    const objetivo = normalizado
      ? geo.features.find((feature) => normalizarMunicipio(feature.properties.nombre) === normalizado)
      : undefined;

    if (objetivo) {
      const limites = limitesDe(objetivo);
      if (limites?.isValid()) map.fitBounds(limites, { padding: [24, 24], maxZoom: 12 });
      return;
    }

    const general = geo.features.reduce<LatLngBounds | null>((acumulado, feature) => {
      const limites = limitesDe(feature);
      if (!limites) return acumulado;
      return acumulado ? acumulado.extend(limites) : limites;
    }, null);
    if (general?.isValid()) map.fitBounds(general, { padding: [12, 12], maxZoom: 9 });
  }, [geo, seleccion, map]);

  return null;
}

function colorPorTotal(total: number, maximo: number): string {
  if (maximo <= 0 || total <= 0) return '#e4e4e7';
  const proporcion = total / maximo;
  if (proporcion > 0.8) return '#1e3a5f';
  if (proporcion > 0.6) return '#2563eb';
  if (proporcion > 0.4) return '#3b82f6';
  if (proporcion > 0.2) return '#93c5fd';
  return '#bfdbfe';
}

export function MapaCoropleticoTerritorio({ titulo, conteos, seleccion, onSeleccionar, cargando }: Props) {
  const [geo, setGeo] = useState<FeatureCollection<Polygon, { nombre: string }> | null>(null);

  useEffect(() => {
    let activo = true;
    fetch('/MunicipiosMerida.json')
      .then((respuesta) => (respuesta.ok ? respuesta.json() : Promise.reject(new Error('mapa_no_disponible'))))
      .then((datos: { features?: MunicipioEsri[] }) => {
        const features: MunicipioFeature[] = (datos.features ?? [])
          .filter((item) => item.geometry?.rings?.length)
          .map((item, indice) => {
            const nombre = item.attributes.MUNICIPIO ?? item.attributes.municipio ?? item.attributes.NOMBRE ?? item.attributes.nombre ?? `Municipio ${indice + 1}`;
            return {
              type: 'Feature',
              properties: { nombre },
              geometry: { type: 'Polygon', coordinates: item.geometry.rings },
            };
          });
        if (activo) setGeo({ type: 'FeatureCollection', features });
      })
      .catch(() => {
        if (activo) setGeo(null);
      });
    return () => {
      activo = false;
    };
  }, []);

  const conteoPorNombre = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const item of conteos) mapa.set(normalizarMunicipio(item.nombre), item.total);
    return mapa;
  }, [conteos]);

  const maximo = useMemo(() => Math.max(0, ...conteos.map((item) => item.total)), [conteos]);
  const totalGeneral = useMemo(() => conteos.reduce((acc, item) => acc + item.total, 0), [conteos]);
  const seleccionNormalizada = seleccion ? normalizarMunicipio(seleccion) : '';

  const estilo = (feature?: MunicipioFeature): PathOptions => {
    const nombre = feature?.properties?.nombre ?? '';
    const total = conteoPorNombre.get(normalizarMunicipio(nombre)) ?? 0;
    const activo = seleccionNormalizada !== '' && normalizarMunicipio(nombre) === seleccionNormalizada;
    return {
      fillColor: colorPorTotal(total, maximo),
      color: activo ? '#0f172a' : '#f8fafc',
      weight: activo ? 2.5 : 1.2,
      fillOpacity: 0.78,
      opacity: 1,
    };
  };

  const alCargarLayer = (feature: MunicipioFeature, layer: Layer) => {
    const nombre = feature.properties.nombre;
    const total = conteoPorNombre.get(normalizarMunicipio(nombre)) ?? 0;
    layer.bindTooltip(
      `<div class="choropleth-map-label"><span class="choropleth-map-name">${escapeHtml(nombre)}</span><span class="choropleth-map-count">${formatNumero(total)}</span></div>`,
      { permanent: true, direction: 'center', className: 'choropleth-count-label', opacity: 1 },
    );
    layer.on({
      mouseover: (event) => {
        const objetivo = event.target as { setStyle: (estilo: PathOptions) => void; bringToFront?: () => void };
        objetivo.setStyle({ weight: 2.2, color: '#0f172a', fillOpacity: 0.9 });
        objetivo.bringToFront?.();
      },
      mouseout: (event) => {
        (event.target as { setStyle: (estilo: PathOptions) => void }).setStyle(estilo(feature));
      },
      click: () => {
        if (onSeleccionar) onSeleccionar(nombre);
      },
    });
  };

  return (
    <section className="flex min-h-0 flex-col gap-3 rounded-xl border border-slate-200/70 bg-white p-4 shadow-card">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-cfg-900">
            <MapPinned size={16} className="text-cfg-700" />
            {titulo}
          </h3>
          <p className="text-[11px] text-slate-500">
            {formatNumero(totalGeneral)} filas · {conteos.length} municipios
          </p>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Toque un municipio: ambos mapas hacen zoom sobre él y las dos listas se filtran.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {seleccion && (
            <span className={`rounded-full bg-cfg-100 px-2 py-1 text-[10px] font-bold text-cfg-800 ${cargando ? 'animate-pulse' : ''}`}>
              Sincronizado: {seleccion}
            </span>
          )}
          {cargando && <span className="text-[11px] font-semibold text-cfg-700">Actualizando...</span>}
        </div>
      </div>
      <div className="mapa-contenedor relative min-h-[420px] flex-1 overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100">
        <MapContainer center={[8.6, -71.2]} zoom={8} minZoom={7} maxZoom={12} scrollWheelZoom className="h-full min-h-[400px] w-full">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://www.openstreetmap.de/">OSM.de</a>'
            url="https://tile.openstreetmap.de/{z}/{x}/{y}.png"
            subdomains="abc"
            className="basemap-gris"
          />
          <AjustarVista geo={geo} seleccion={seleccion} />
          {geo ? (
            <GeoJSON
              key={`${titulo}-${seleccionNormalizada}-${maximo}-${conteos.length}`}
              data={geo}
              style={(feature) => estilo(feature as MunicipioFeature)}
              onEachFeature={(feature, layer) => alCargarLayer(feature as MunicipioFeature, layer)}
            />
          ) : null}
        </MapContainer>
      </div>
    </section>
  );
}
