import React, { createContext, useContext, useState } from "react";
import { Map as OlMap } from "ol";
import * as Cesium from "cesium";

interface MapContextType {
  map: OlMap | null;
  setMap: (map: OlMap | null) => void;
  viewer: Cesium.Viewer | null;
  setViewer: (viewer: Cesium.Viewer | null) => void;
}

const MapContext = createContext<MapContextType | undefined>(undefined);

export const MapProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [map, setMap] = useState<OlMap | null>(null);
  const [viewer, setViewer] = useState<Cesium.Viewer | null>(null);

  return (
    <MapContext.Provider value={{ map, setMap, viewer, setViewer }}>
      {children}
    </MapContext.Provider>
  );
};

export const useMapContext = () => {
  const ctx = useContext(MapContext);
  if (!ctx) throw new Error("useMapContext must be used inside MapProvider");
  return ctx;
};
