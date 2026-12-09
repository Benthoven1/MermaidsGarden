import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export type BaseStyle = "map" | "satellite" | "hybrid" | "terrain";
export type Lens = "none" | "hardiness" | "soil" | "plants";
export type SoilLayer = "ph" | "clay" | "sand" | "soc" | "survey";

export const SOIL_LAYERS: Record<SoilLayer, { label: string; wms?: { map: string; layer: string }; unit: string }> = {
  ph: { label: "Soil pH", wms: { map: "phh2o", layer: "phh2o_0-5cm_mean" }, unit: "pH × 10" },
  clay: { label: "Clay content", wms: { map: "clay", layer: "clay_0-5cm_mean" }, unit: "g/kg" },
  sand: { label: "Sand content", wms: { map: "sand", layer: "sand_0-5cm_mean" }, unit: "g/kg" },
  soc: { label: "Organic carbon", wms: { map: "soc", layer: "soc_0-5cm_mean" }, unit: "dg/kg" },
  survey: { label: "Soil survey map units", unit: "" },
};

export function soilLegendUrl(layer: SoilLayer): string | null {
  const w = SOIL_LAYERS[layer].wms;
  if (!w) return null;
  return `https://maps.isric.org/mapserv?map=/map/${w.map}.map&SERVICE=WMS&VERSION=1.3.0&REQUEST=GetLegendGraphic&FORMAT=image/png&SLD_VERSION=1.1.0&LAYER=${w.layer}`;
}

interface Props {
  base: BaseStyle;
  lens: Lens;
  soilLayer: SoilLayer;
  plantTiles: string | null;
  opacity: number;
  marker: { lat: number; lon: number } | null;
  flyTo: { lat: number; lon: number; zoom?: number; key: number } | null;
  onPick: (lat: number, lon: number) => void;
  onBounds?: (b: L.LatLngBounds, zoom: number) => void;
}

const US_BOUNDS = L.latLngBounds([24, -125], [50, -66]);

function baseLayers(style: BaseStyle): L.TileLayer[] {
  // Esri basemaps: no API key needed for development. For production traffic,
  // check Esri's terms or swap in your own tile provider here.
  const esri = (svc: string, attribution: string, ext = "") =>
    L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${svc}/MapServer/tile/{z}/{y}/{x}${ext}`, { maxZoom: 19, attribution });
  const imagery = () => esri("World_Imagery", "Imagery &copy; Esri, Maxar, Earthstar Geographics");
  switch (style) {
    case "map":
      return [esri("World_Street_Map", "Tiles &copy; Esri, HERE, Garmin, USGS, OpenStreetMap contributors")];
    case "satellite":
      return [imagery()];
    case "hybrid":
      return [imagery(), esri("Reference/World_Transportation", ""), esri("Reference/World_Boundaries_and_Places", "Labels &copy; Esri")];
    case "terrain":
      return [esri("World_Topo_Map", "Tiles &copy; Esri, USGS, NOAA")];
  }
}

export default function MapView(props: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const baseRef = useRef<L.TileLayer[]>([]);
  const lensRef = useRef<L.Layer[]>([]);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const pickRef = useRef(props.onPick);
  const boundsRef = useRef(props.onBounds);
  pickRef.current = props.onPick;
  boundsRef.current = props.onBounds;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, worldCopyJump: true, minZoom: 3 });
    m.fitBounds(US_BOUNDS);
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.control.scale({ position: "bottomleft", imperial: true, metric: false }).addTo(m);
    m.createPane("lens");
    m.getPane("lens")!.style.zIndex = "350";
    m.createPane("labels");
    m.getPane("labels")!.style.zIndex = "450";
    m.getPane("labels")!.style.pointerEvents = "none";
    m.on("click", (e: L.LeafletMouseEvent) => pickRef.current(e.latlng.lat, e.latlng.lng));
    const emit = () => boundsRef.current?.(m.getBounds(), m.getZoom());
    m.on("moveend", emit);
    map.current = m;
    emit();
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current!;
    baseRef.current.forEach((l) => l.remove());
    const layers = baseLayers(props.base);
    layers.forEach((l, i) => {
      if (i > 0) l.options.pane = "labels";
      l.addTo(m);
    });
    baseRef.current = layers;
  }, [props.base]);

  useEffect(() => {
    const m = map.current!;
    lensRef.current.forEach((l) => l.remove());
    const layers: L.Layer[] = [];
    const opacity = props.opacity;
    if (props.lens === "hardiness") {
      layers.push(
        L.tileLayer("/data/hardiness/{z}/{x}/{y}.png", {
          pane: "lens", opacity, minNativeZoom: 3, maxNativeZoom: 8, maxZoom: 20,
          bounds: L.latLngBounds([18, -180], [72, -64]),
          attribution: "Zones derived from PRISM / Oregon State 2023 USDA PHZM data (not the official map)",
          className: "pixelated",
        }),
      );
    } else if (props.lens === "soil") {
      const info = SOIL_LAYERS[props.soilLayer];
      if (info.wms) {
        layers.push(
          L.tileLayer.wms(`https://maps.isric.org/mapserv?map=/map/${info.wms.map}.map`, {
            layers: info.wms.layer, format: "image/png", transparent: true, version: "1.3.0", pane: "lens", opacity,
            attribution: "Soil data &copy; ISRIC SoilGrids (CC BY 4.0)",
          }),
        );
      } else {
        layers.push(
          L.tileLayer.wms("https://SDMDataAccess.sc.egov.usda.gov/Spatial/SDM.wms", {
            layers: "mapunitpoly", format: "image/png", transparent: true, version: "1.1.1", pane: "lens", opacity: 1, minZoom: 12,
            attribution: "Soil survey: USDA-NRCS SSURGO",
          }),
        );
      }
    } else if (props.lens === "plants" && props.plantTiles) {
      layers.push(
        L.tileLayer(props.plantTiles, {
          pane: "lens", opacity, maxZoom: 20, maxNativeZoom: 13,
          attribution: 'Observations &copy; <a href="https://www.inaturalist.org">iNaturalist</a> contributors',
        }),
      );
    }
    layers.forEach((l) => l.addTo(m));
    lensRef.current = layers;
  }, [props.lens, props.soilLayer, props.plantTiles, props.opacity]);

  useEffect(() => {
    const m = map.current!;
    markerRef.current?.remove();
    markerRef.current = null;
    if (props.marker) {
      markerRef.current = L.circleMarker([props.marker.lat, props.marker.lon], {
        radius: 9, color: "#fff", weight: 3, fillColor: "#c2185b", fillOpacity: 1,
      }).addTo(m);
    }
  }, [props.marker]);

  useEffect(() => {
    if (!props.flyTo) return;
    map.current!.flyTo([props.flyTo.lat, props.flyTo.lon], props.flyTo.zoom ?? 11, { duration: 1.2 });
  }, [props.flyTo]);

  return <div ref={el} className="map" role="application" aria-label="Map" />;
}
