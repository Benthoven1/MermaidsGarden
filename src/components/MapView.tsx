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
  dark: boolean;
  initialView: { lat: number; lon: number; zoom: number } | null;
  lens: Lens;
  soilLayer: SoilLayer;
  plantTiles: string | null;
  pointTiles?: string | null;
  opacity: number;
  marker: { lat: number; lon: number } | null;
  flyTo: { lat: number; lon: number; zoom?: number; key: number } | null;
  onPick: (lat: number, lon: number) => void;
  onBounds?: (b: L.LatLngBounds, zoom: number) => void;
  /** Right-click, or a long press on touch screens. */
  onContextMenu?: (lat: number, lon: number, x: number, y: number) => void;
  onMap?: (m: L.Map) => void;
  /** Height covered by a sheet at the bottom (phones): a pin is kept in the part of the map that shows. */
  padBottom?: number;
}

const US_BOUNDS = L.latLngBounds([24, -125], [50, -66]);

// The dropped pin, drawn in the accent colour from the stylesheet (it drops in with a spring).
const PIN = L.divIcon({
  className: "pin",
  iconSize: [28, 38],
  iconAnchor: [14, 37],
  html: '<svg width="28" height="38" viewBox="0 0 28 38" aria-hidden="true"><path class="pin-body" d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.5 14 37 14 37s12.5-14.5 12.5-23.7C26.5 6.4 21 1 14 1Z"/><circle class="pin-dot" cx="14" cy="13.5" r="4.5"/></svg>',
});

function baseLayers(style: BaseStyle, dark: boolean): L.TileLayer[] {
  // Esri basemaps: no API key needed for development. For production traffic,
  // check Esri's terms or swap in your own tile provider here.
  const esri = (svc: string, attribution: string, ext = "") =>
    L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${svc}/MapServer/tile/{z}/{y}/{x}${ext}`, { maxZoom: 19, attribution });
  const imagery = () => esri("World_Imagery", "Imagery &copy; Esri, Maxar, Earthstar Geographics");
  switch (style) {
    case "map":
      // Dark is one night: the street map becomes Esri's dark canvas with its own labels.
      if (dark) return [esri("Canvas/World_Dark_Gray_Base", "Tiles &copy; Esri, HERE, Garmin, OpenStreetMap contributors"), esri("Canvas/World_Dark_Gray_Reference", "")];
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
  const markerRef = useRef<L.Marker | null>(null);
  const pickRef = useRef(props.onPick);
  const boundsRef = useRef(props.onBounds);
  pickRef.current = props.onPick;
  boundsRef.current = props.onBounds;
  const ctxRef = useRef(props.onContextMenu);
  ctxRef.current = props.onContextMenu;
  const initial = useRef(props.initialView);
  const pad = useRef(0);
  pad.current = props.padBottom ?? 0;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: false, worldCopyJump: true, minZoom: 3, attributionControl: false });
    const v = initial.current;
    if (v) m.setView([v.lat, v.lon], v.zoom);
    else m.fitBounds(US_BOUNDS);
    L.control.attribution({ position: "bottomright", prefix: false }).addTo(m);
    L.control.scale({ position: "bottomright", imperial: true, metric: false }).addTo(m);
    m.createPane("lens");
    m.getPane("lens")!.style.zIndex = "350";
    m.createPane("lensTop");
    m.getPane("lensTop")!.style.zIndex = "360";
    m.createPane("labels");
    m.getPane("labels")!.style.zIndex = "450";
    m.getPane("labels")!.style.pointerEvents = "none";
    m.on("click", (e: L.LeafletMouseEvent) => pickRef.current(e.latlng.lat, e.latlng.lng));
    m.on("contextmenu", (e: L.LeafletMouseEvent) => {
      e.originalEvent.preventDefault();
      const r = el.current!.getBoundingClientRect();
      ctxRef.current?.(e.latlng.lat, e.latlng.lng, r.left + e.containerPoint.x, r.top + e.containerPoint.y);
    });
    // The panel opening or closing changes the map's size: keep tiles and centre right.
    const ro = new ResizeObserver(() => m.invalidateSize({ pan: false }));
    ro.observe(el.current);
    const emit = () => boundsRef.current?.(m.getBounds(), m.getZoom());
    m.on("moveend", emit);
    map.current = m;
    props.onMap?.(m);
    emit();
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current!;
    baseRef.current.forEach((l) => l.remove());
    const layers = baseLayers(props.base, props.dark);
    layers.forEach((l, i) => {
      if (i > 0) l.options.pane = "labels";
      l.addTo(m);
    });
    baseRef.current = layers;
  }, [props.base, props.dark]);

  // Details: the overlay for the chosen lens. Each is built in zoom stages, so zooming in reveals finer data
  // rather than a bigger blur: hardiness turns from crisp cells to a soft wash, soil adds the measured survey
  // outlines, plants trade the heat map for individual sightings.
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
          className: "zone-tiles",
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
      }
      // Measured soil survey map units: always for the survey layer, and over the modelled layers from street level.
      layers.push(
        L.tileLayer.wms("https://SDMDataAccess.sc.egov.usda.gov/Spatial/SDM.wms", {
          layers: "mapunitpoly", format: "image/png", transparent: true, version: "1.1.1", pane: "lensTop",
          opacity: info.wms ? 0.5 : 1, minZoom: info.wms ? 13 : 12, maxZoom: 20,
          attribution: "Soil survey: USDA-NRCS SSURGO",
        }),
      );
    } else if (props.lens === "plants" && props.plantTiles) {
      layers.push(
        L.tileLayer(props.plantTiles, {
          pane: "lens", opacity, maxZoom: 12, maxNativeZoom: 12,
          attribution: 'Observations &copy; <a href="https://www.inaturalist.org">iNaturalist</a> contributors',
        }),
      );
      if (props.pointTiles) {
        layers.push(L.tileLayer(props.pointTiles, { pane: "lensTop", minZoom: 13, maxZoom: 20, maxNativeZoom: 19 }));
      }
    }
    layers.forEach((l) => l.addTo(m));
    lensRef.current = layers;
  }, [props.lens, props.soilLayer, props.plantTiles, props.pointTiles, props.opacity]);

  // As you zoom in, the lens steps back so streets, parcels and labels read through it.
  useEffect(() => {
    const m = map.current!;
    const pane = m.getPane("lens")!;
    const fade = (z: number) => {
      const f = props.lens === "plants" ? 1 : z <= 7 ? 1 : z >= 14 ? 0.5 : 1 - ((z - 7) / 7) * 0.5;
      pane.style.opacity = String(f);
      pane.classList.toggle("is-fine", z > 8);
    };
    const onAnim = (e: L.ZoomAnimEvent) => fade(e.zoom);
    const onEnd = () => fade(m.getZoom());
    fade(m.getZoom());
    m.on("zoomanim", onAnim);
    m.on("zoomend", onEnd);
    return () => {
      m.off("zoomanim", onAnim);
      m.off("zoomend", onEnd);
    };
  }, [props.lens]);

  useEffect(() => {
    const m = map.current!;
    markerRef.current?.remove();
    markerRef.current = null;
    if (props.marker) {
      markerRef.current = L.marker([props.marker.lat, props.marker.lon], { icon: PIN, keyboard: false, interactive: false }).addTo(m);
      const h = m.getSize().y;
      const y = m.latLngToContainerPoint([props.marker.lat, props.marker.lon]).y;
      if (pad.current && y > h - pad.current - 24) m.panBy([0, y - (h - pad.current) / 2], { animate: true });
    }
  }, [props.marker]);

  useEffect(() => {
    if (!props.flyTo) return;
    // Arcs: flyTo zooms out and back in along a curve, so the move reads as travel.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const m = map.current!;
    const z = props.flyTo.zoom ?? Math.max(m.getZoom(), 11);
    // Centre the place in the part of the map the sheet leaves showing.
    const target = m.unproject(m.project([props.flyTo.lat, props.flyTo.lon], z).add([0, pad.current / 2]), z);
    if (reduce) m.setView(target, z);
    else m.flyTo(target, z, { duration: 1.1 });
  }, [props.flyTo]);

  return <div ref={el} className={`map base-${props.base}`} role="application" aria-label="Map. Click or tap a place for its zone, soil and plants; right-click or long-press for more." />;
}
