import { useCallback, useEffect, useRef, useState } from "react";
import Map from "ol/Map";
import TileLayer from "ol/layer/Tile";
import VectorTileLayer from "ol/layer/VectorTile";
import XYZ from "ol/source/XYZ";
import WMTS from "ol/source/WMTS";
import VectorTileSource from "ol/source/VectorTile";
import MVT from "ol/format/MVT";
import { get as getProjection } from "ol/proj";
import WMTSTileGrid from "ol/tilegrid/WMTS";
import { BASEMAPS } from "../const/constants";
import { useMapProfile } from "../context/MapProfileContext";

interface LayerState {
  visible: boolean;
  opacity: number;
}

// ---------------- OL Basemap Hook ----------------
export const useOlBasemap = (map: Map | null, customLayers: any[] = []) => {
  const { profile, setBaseMap } = useMapProfile();
  const basemap = profile.baseMap;
  const ref = useRef<TileLayer<XYZ> | null>(null);

  const handleChange = useCallback(
    (basemapId: string) => {
      if (!map || basemapId === profile.baseMap) return;

      if (ref.current) {
        map.removeLayer(ref.current);
        ref.current = null;
      }

      const allBasemaps = [...BASEMAPS, ...customLayers];
      const selected = allBasemaps.find((b) => b.id === basemapId);

      if (selected) {
        try {
          const newLayer = new TileLayer({
            source: new XYZ({ url: selected.url }),
            visible: true,
          });
          map.addLayer(newLayer);
          ref.current = newLayer;
          setBaseMap(basemapId);
        } catch (err) {
          console.error("Failed to load basemap:", selected, err);
        }
      } else {
        console.warn("Basemap not found:", basemapId);
      }
    },
    [map, profile.baseMap, setBaseMap, customLayers]
  );

  useEffect(() => {
    if (map && !ref.current) handleChange(basemap);
  }, [map, handleChange, basemap]);

  return { basemap, handleChange };
};

// ---------------- OL WMTS Hook ----------------
export const useOLWmtsLayers = <T extends { id: string; name: string; url: string; layer: string; opacity: number; style?: string; format?: string; matrixSet?: string; center?: [number, number] }>(
  map: Map | null,
  layers: T[] = []
) => {
  const [state, setState] = useState<Record<string, LayerState>>({});
  const refs = useRef<Record<string, TileLayer>>({});

  const toggleLayer = useCallback(
    (id: string, visible: boolean) => {
      if (!map) return;
      const cfg = layers.find((l) => l.id === id);
      if (!cfg) return;

      if (visible) {
        const projection = getProjection("EPSG:4326")!;
        const extent = projection.getExtent();
        const maxZoom = 21;
        const resolutions = Array.from({ length: maxZoom + 1 }, (_, z) => (extent[2] - extent[0]) / 512 / 2 ** z);
        const matrixIds = resolutions.map((_, z) => "EPSG:4326:" + z);

        const source = new WMTS({
          url: cfg.url,
          layer: cfg.layer,
          matrixSet: cfg.matrixSet || "EPSG:4326",
          format: cfg.format || "image/png",
          projection,
          tileGrid: new WMTSTileGrid({
            origin: [-180, 90],
            resolutions,
            matrixIds,
            tileSize: [256, 256],
          }),
          style: cfg.style || "",
          wrapX: true,
        });

        const tileLayer = new TileLayer({ source });
        tileLayer.setOpacity(cfg.opacity);
        map.addLayer(tileLayer);
        refs.current[id] = tileLayer;
      } else if (refs.current[id]) {
        map.removeLayer(refs.current[id]);
        delete refs.current[id];
      }

      setState((prev) => ({
        ...prev,
        [id]: { visible, opacity: prev[id]?.opacity || cfg.opacity },
      }));
    },
    [map, layers]
  );

  const updateOpacity = useCallback((id: string, opacity: number) => {
    if (refs.current[id]) refs.current[id].setOpacity(opacity);
    setState((prev) => ({ ...prev, [id]: { ...prev[id], opacity } }));
  }, []);

  const zoomToLayer = useCallback(
    (id: string) => {
      if (!map) return;
      const cfg = layers.find((l) => l.id === id);
      if (cfg?.center) {
        map.getView().setCenter(cfg.center);
        map.getView().setZoom(16);
      }
    },
    [map, layers]
  );

  const getState = useCallback(
    (id: string) => state[id] || { visible: false, opacity: layers.find((l) => l.id === id)?.opacity || 0.8 },
    [state, layers]
  );

  return { state, toggleLayer, updateOpacity, zoomToLayer, getState };
};

// ---------------- OL Vector Layers Hook ----------------
export const useOLVectorLayers = <T extends { id: string; name: string; url: string; opacity: number }>(
  map: Map | null,
  layers: T[] = []
) => {
  const [state, setState] = useState<Record<string, LayerState>>({});
  const refs = useRef<Record<string, VectorTileLayer>>({});

  const toggleLayer = useCallback(
    (id: string, visible: boolean) => {
      if (!map) return;
      const cfg = layers.find((l) => l.id === id);
      if (!cfg) return;

      if (visible) {
        const vectorLayer = new VectorTileLayer({
          source: new VectorTileSource({
            format: new MVT(),
            url: cfg.url,
          }),
        });
        vectorLayer.setOpacity(cfg.opacity);
        map.addLayer(vectorLayer);
        refs.current[id] = vectorLayer;
      } else if (refs.current[id]) {
        map.removeLayer(refs.current[id]);
        delete refs.current[id];
      }

      setState((prev) => ({
        ...prev,
        [id]: { visible, opacity: prev[id]?.opacity || cfg.opacity },
      }));
    },
    [map, layers]
  );

  const updateOpacity = useCallback((id: string, opacity: number) => {
    if (refs.current[id]) refs.current[id].setOpacity(opacity);
    setState((prev) => ({ ...prev, [id]: { ...prev[id], opacity } }));
  }, []);

  const zoomToLayer = useCallback((id: string) => {
    console.log("Zoom to vector layer:", id);
  }, []);

  const getState = useCallback(
    (id: string) => state[id] || { visible: false, opacity: layers.find((l) => l.id === id)?.opacity || 0.8 },
    [state, layers]
  );

  return { state, toggleLayer, updateOpacity, zoomToLayer, getState };
};
