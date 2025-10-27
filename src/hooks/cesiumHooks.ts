import { useCallback, useRef, useState, useEffect } from "react";
import * as Cesium from "cesium";
import { addWMTSLayer, addXYZBasemap, load3DTileset, loadTerrain } from "../utils/cesiumDataLoader";
import { BASEMAPS, TERRAINS } from "../const/constants";
import { useMapProfile } from "../context/MapProfileContext";

// ---------------- Interfaces ----------------
interface LayerOpacity {
  visible: boolean;
  opacity: number;
}

// ---------------- Cesium Basemap Hook ----------------
export const useCesiumBasemap = (viewer: Cesium.Viewer | null, customLayers: any[] = []) => {
  const { profile, setBaseMap } = useMapProfile();
  const basemap = profile.baseMap;
  const ref = useRef<Cesium.ImageryLayer | null>(null);

  const handleChange = useCallback(
    (basemapId: string) => {
      if (!viewer || basemapId === profile.baseMap) return;

      viewer.imageryLayers.removeAll();
      if (ref.current) {
        viewer.imageryLayers.remove(ref.current);
        ref.current = null;
      }

      const allBasemaps = [...BASEMAPS, ...customLayers];
      const selected = allBasemaps.find((b) => b.id === basemapId);

      if (selected) {
        try {
          ref.current = addXYZBasemap(viewer, selected.url);
          setBaseMap(basemapId);
        } catch (err) {
          console.error("Failed to load basemap:", selected, err);
        }
      } else {
        console.warn("Basemap not found:", basemapId);
      }
    },
    [viewer, customLayers, profile.baseMap, setBaseMap]
  );

  useEffect(() => {
    if (viewer && !ref.current) {
      handleChange(basemap);
    }
  }, [viewer, handleChange, basemap]);

  return { basemap, handleChange };
};

// ---------------- Cesium Terrain Hook ----------------
export const useTerrain = (viewer: Cesium.Viewer | null, customTerrains: any[] = []) => {
  const [terrain, setTerrain] = useState("none");

  const handleChange = useCallback(
    async (terrainId: string) => {
      if (!viewer) return;

      if (terrainId === "none") {
        viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
        setTerrain("none");
        return;
      }

      const allTerrains = [...TERRAINS, ...customTerrains];
      const selected = allTerrains.find((t) => t.id === terrainId);

      if (selected) {
        await loadTerrain(viewer, selected.url || undefined);
        setTerrain(terrainId);
      } else {
        console.warn("Terrain not found:", terrainId);
      }
    },
    [viewer, customTerrains]
  );

  return { terrain, handleChange };
};

// ---------------- Orthophoto Layers Hook ----------------
export const useOrthophotoLayers = <T extends { id: string; name: string; url: string; opacity: number }>(
  viewer: Cesium.Viewer | null,
  layers: T[] = []
) => {
  const [state, setState] = useState<Record<string, LayerOpacity>>({});
  const refs = useRef<Record<string, Cesium.ImageryLayer>>({});

  const toggleLayer = useCallback(
    (id: string, visible: boolean) => {
      if (!viewer) return;
      const layer = layers.find((l) => l.id === id);
      if (!layer) return;

      if (visible) {
        const imagery = addXYZBasemap(viewer, layer.url);
        imagery.alpha = layer.opacity;
        refs.current[id] = imagery;
      } else if (refs.current[id]) {
        viewer.imageryLayers.remove(refs.current[id]);
        delete refs.current[id];
      }

      setState((prev) => ({
        ...prev,
        [id]: { visible, opacity: prev[id]?.opacity || layer.opacity },
      }));
    },
    [viewer, layers]
  );

  const updateOpacity = useCallback((id: string, opacity: number) => {
    if (refs.current[id]) refs.current[id].alpha = opacity;
    setState((prev) => ({ ...prev, [id]: { ...prev[id], opacity } }));
  }, []);

  const zoomToLayer = useCallback((id: string) => {
    console.log("Zoom to orthophoto", id);
  }, []);

  const getState = useCallback(
    (id: string) =>
      state[id] || {
        visible: false,
        opacity: layers.find((l) => l.id === id)?.opacity || 0.8,
      },
    [state, layers]
  );

  return { state, toggleLayer, updateOpacity, zoomToLayer, getState };
};

// ---------------- 3D Tiles Layers Hook ----------------
export const use3DTileLayers = <T extends { id: string; name: string; url: string; opacity: number }>(
  viewer: Cesium.Viewer | null,
  layers: T[] = []
) => {
  const [state, setState] = useState<Record<string, LayerOpacity>>({});
  const refs = useRef<Record<string, Cesium.Cesium3DTileset>>({});

  const toggleLayer = useCallback(
    async (id: string, visible: boolean) => {
      if (!viewer) return;
      const layer = layers.find((l) => l.id === id);
      if (!layer) return;

      if (visible) {
        const tileset = (await load3DTileset(viewer, layer.url)) as Cesium.Cesium3DTileset;
        tileset.style = new Cesium.Cesium3DTileStyle({
          color: `rgba(255,255,255,${layer.opacity})`,
        });
        refs.current[id] = tileset;
      } else if (refs.current[id]) {
        viewer.scene.primitives.remove(refs.current[id]);
        delete refs.current[id];
      }

      setState((prev) => ({
        ...prev,
        [id]: { visible, opacity: prev[id]?.opacity || layer.opacity },
      }));
    },
    [viewer, layers]
  );

  const updateOpacity = useCallback((id: string, opacity: number) => {
    if (refs.current[id]) {
      refs.current[id].style = new Cesium.Cesium3DTileStyle({
        color: `rgba(255,255,255,${opacity})`,
      });
    }
    setState((prev) => ({ ...prev, [id]: { ...prev[id], opacity } }));
  }, []);

  const zoomToLayer = useCallback(
    async (id: string) => {
      if (viewer && refs.current[id]) await viewer.zoomTo(refs.current[id]);
    },
    [viewer]
  );

  const getState = useCallback(
    (id: string) =>
      state[id] || {
        visible: false,
        opacity: layers.find((l) => l.id === id)?.opacity || 0.8,
      },
    [state, layers]
  );

  return { state, toggleLayer, updateOpacity, zoomToLayer, getState };
};

// ---------------- WMTS Layers Hook ----------------
export const useWmtsLayers = <
  T extends {
    id: string;
    name: string;
    url: string;
    layer: string;
    opacity: number;
    style?: string;
    format?: string;
    tileMatrixSetID?: string;
    tileMatrixLabels?: string[];
    maximumLevel?: number;
    credit?: string;
    center?: [number, number];
  }
>(
  viewer: Cesium.Viewer | null,
  layers: T[] = []
) => {
  const [state, setState] = useState<Record<string, LayerOpacity>>({});
  const refs = useRef<Record<string, Cesium.ImageryLayer>>({});

  const toggleLayer = useCallback(
    (id: string, visible: boolean) => {
      if (!viewer) return;
      const layer = layers.find((l) => l.id === id);
      if (!layer) return;

      if (visible) {
        const imagery = addWMTSLayer(viewer, layer);
        imagery.alpha = layer.opacity;
        refs.current[id] = imagery;
      } else if (refs.current[id]) {
        viewer.imageryLayers.remove(refs.current[id]);
        delete refs.current[id];
      }

      setState((prev) => ({
        ...prev,
        [id]: { visible, opacity: prev[id]?.opacity || layer.opacity },
      }));
    },
    [viewer, layers]
  );

  const updateOpacity = useCallback((id: string, opacity: number) => {
    if (refs.current[id]) refs.current[id].alpha = opacity;
    setState((prev) => ({ ...prev, [id]: { ...prev[id], opacity } }));
  }, []);

  const zoomToLayer = useCallback(
    (id: string) => {
      if (!viewer) return;
      const layer = layers.find((l) => l.id === id);
      if (!layer?.center) return;

      const [lon, lat] = layer.center;
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(lon, lat, 1500),
        duration: 1.5,
      });
    },
    [viewer, layers]
  );

  const getState = useCallback(
    (id: string) =>
      state[id] || {
        visible: false,
        opacity: layers.find((l) => l.id === id)?.opacity || 0.8,
      },
    [state, layers]
  );

  return { state, toggleLayer, updateOpacity, zoomToLayer, getState };
};
