import { useEffect, useMemo, useState } from 'react';
import { GeoJSON, MapContainer, TileLayer, useMap } from 'react-leaflet';
import { latLngBounds, type LatLngBounds, type Layer, type PathOptions } from 'leaflet';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { MapPinned } from 'lucide-react';
import { escapeHtml, formatNumero } from '../lib/format';

interface ConteoMunicipio {
  id: number;
  nombre: string;
  total: number;
}

interface Props {
  conteos: ConteoMunicipio[];
  seleccionado?: number | '';
  seleccionNombre?: string;
  foco?: number;
  onSeleccionar?: (municipioId: number) => void;
  deshabilitarSeleccion?: boolean;
  cargando?: boolean;
}

type MunicipioFeature = Feature<Geometry, { codigo_cne?: string; codigo?: string; nombre?: string; MUNICIPIO?: string }>;

function normalizar(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(MP\.|EDO\.|MUNICIPIO)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleUpperCase();
}

function nombreFeature(feature?: MunicipioFeature): string {
  return feature?.properties?.nombre ?? feature?.properties?.MUNICIPIO ?? 'Municipio';
}

function limitesDe(feature: MunicipioFeature): LatLngBounds | null {
  const puntos: [number, number][] = [];
  const recorrer = (valor: unknown): void => {
    if (!Array.isArray(valor)) return;
    if (typeof valor[0] === 'number' && typeof valor[1] === 'number') {
      puntos.push([valor[1] as number, valor[0] as number]);
      return;
    }
    for (const hijo of valor) recorrer(hijo);
  };
  recorrer((feature.geometry as { coordinates?: unknown } | undefined)?.coordinates);
  if (!puntos.length) return null;
  const limites = latLngBounds(puntos[0], puntos[0]);
  for (const punto of puntos) limites.extend(punto);
  return limites;
}

function AjustarVista({
  geo,
  seleccionNombre,
  foco,
}: {
  geo: FeatureCollection<Geometry, MunicipioFeature['properties']> | null;
  seleccionNombre?: string;
  foco?: number;
}) {
  const map = useMap();

  const featuresPorNombre = useMemo(() => {
    const mapa = new Map<string, MunicipioFeature>();
    for (const feature of geo?.features ?? []) mapa.set(normalizar(nombreFeature(feature)), feature);
    return mapa;
  }, [geo]);

  useEffect(() => {
    if (!geo || geo.features.length === 0) return;

    const objetivo = seleccionNombre ? featuresPorNombre.get(normalizar(seleccionNombre)) : undefined;
    const limites = objetivo ? limitesDe(objetivo) : null;
    if (limites?.isValid()) {
      map.flyToBounds(limites, { padding: [32, 32], maxZoom: 12, duration: 0.9 });
      return;
    }

    const general = geo.features.reduce<LatLngBounds | null>((acumulado, feature) => {
      const limitesFeature = limitesDe(feature);
      if (!limitesFeature) return acumulado;
      return acumulado ? acumulado.extend(limitesFeature) : limitesFeature;
    }, null);
    if (general?.isValid()) map.fitBounds(general, { padding: [16, 16], maxZoom: 9, animate: true });
  }, [geo, seleccionNombre, foco, featuresPorNombre, map]);

  return null;
}

function colorPorTotal(total: number, maximo: number): string {
  if (maximo <= 0 || total <= 0) return '#d4d4d8';
  const t = total / maximo;
  if (t > 0.8) return '#1e3a5f';
  if (t > 0.6) return '#2563eb';
  if (t > 0.4) return '#3b82f6';
  if (t > 0.2) return '#93c5fd';
  return '#bfdbfe';
}

export function MapaCoropleticoProyectos({
  conteos,
  seleccionado,
  seleccionNombre,
  foco,
  onSeleccionar,
  deshabilitarSeleccion,
  cargando,
}: Props) {
  const [geo, setGeo] = useState<FeatureCollection<Geometry, MunicipioFeature['properties']> | null>(null);

  useEffect(() => {
    let activo = true;
    fetch('/municipios.geojson')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('No se pudo cargar el mapa'))))
      .then((data) => {
        if (activo) setGeo(data);
      })
      .catch(() => {
        if (activo) setGeo(null);
      });
    return () => {
      activo = false;
    };
  }, []);

  const conteoPorNombre = useMemo(() => {
    const mapa = new Map<string, ConteoMunicipio>();
    for (const item of conteos) mapa.set(normalizar(item.nombre), item);
    return mapa;
  }, [conteos]);

  const maximo = useMemo(() => Math.max(0, ...conteos.map((c) => c.total)), [conteos]);
  const totalGeneral = useMemo(() => conteos.reduce((acc, c) => acc + c.total, 0), [conteos]);

  const estilo = (feature?: MunicipioFeature): PathOptions => {
    const nombre = normalizar(nombreFeature(feature));
    const item = conteoPorNombre.get(nombre);
    const total = item?.total ?? 0;
    const activo = seleccionado !== '' && seleccionado !== undefined && item?.id === seleccionado;
    return {
      fillColor: colorPorTotal(total, maximo),
      color: activo ? '#0f172a' : '#f8fafc',
      weight: activo ? 2.5 : 1.2,
      fillOpacity: 0.78,
      opacity: 1,
    };
  };

  const onEachFeature = (feature: MunicipioFeature, layer: Layer) => {
    const nombre = nombreFeature(feature);
    const item = conteoPorNombre.get(normalizar(nombre));
    const total = item?.total ?? 0;
    layer.bindTooltip(
      `<div class="choropleth-map-label"><span class="choropleth-map-name">${escapeHtml(nombre)}</span><span class="choropleth-map-count">${formatNumero(total)}</span></div>`,
      { permanent: true, direction: 'center', className: 'choropleth-count-label', opacity: 1 },
    );
    layer.on({
      mouseover: (e) => {
        const target = e.target as any;
        target.setStyle({ weight: 2.2, color: '#0f172a', fillOpacity: 0.9 });
        target.bringToFront?.();
      },
      mouseout: (e) => {
        (e.target as any).setStyle(estilo(feature));
      },
      click: () => {
        if (deshabilitarSeleccion) return;
        if (item?.id && onSeleccionar) onSeleccionar(item.id);
      },
    });
  };

  return (
    <section className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-cfg-900">
            <MapPinned size={16} className="text-cfg-700" />
            Proyectos por municipio
          </h3>
          <p className="text-[11px] text-slate-500">{formatNumero(totalGeneral)} proyectos � {conteos.length} municipios</p>
        </div>
        {cargando && <span className="text-[11px] font-semibold text-cfg-700">Actualizando...</span>}
      </div>

      <div className="mapa-contenedor relative min-h-[520px] flex-1 overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100 shadow-sm">
        <MapContainer center={[8.6, -71.2]} zoom={8} minZoom={7} maxZoom={12} scrollWheelZoom className="h-full min-h-[460px] w-full">
          <AjustarVista geo={geo} seleccionNombre={seleccionNombre} foco={foco} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://www.openstreetmap.de/">OSM.de</a>'
            url="https://tile.openstreetmap.de/{z}/{x}/{y}.png"
            subdomains="abc"
            className="basemap-gris"
          />
          {geo ? (
            <GeoJSON
              key={`${seleccionado ?? 'all'}-${maximo}-${conteos.length}`}
              data={geo as any}
              style={(feature) => estilo(feature as MunicipioFeature)}
              onEachFeature={(feature, layer) => onEachFeature(feature as MunicipioFeature, layer)}
            />
          ) : null}
        </MapContainer>
      </div>
    </section>
  );
}
