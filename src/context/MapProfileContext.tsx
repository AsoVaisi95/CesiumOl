import { createContext, useContext, useState, useEffect, type ReactNode } from "react";

type Position = {
  longitude: number;
  latitude: number;
  height?: number;
};

type DrawingShape = {
  id: string;
  type: "point" | "line" | "polygon" | "rectangle" | "square" | "circle";
  coordinates: any;
  properties?: Record<string, any>;
};

type MapProfile = {
  mapType: "2d" | "3d";
  isContractTool: boolean;
  baseMap: string;
  position: Position;
  zoom: number;
  tilt?: number;
  heading?: number;
  drawings: DrawingShape[];
  measurementUnits: "metric" | "imperial";
  layers: Record<string, boolean>;
  terrainEnabled: boolean;
  lastUpdated: number;
};

type MapProfileContextType = {
  profile: MapProfile;
  setMapType: (type: "2d" | "3d") => void;
  setIsContractTool: (enabled: boolean) => void;
  setBaseMap: (id: string) => void;
  setPosition: (pos: Position) => void;
  setZoom: (z: number) => void;
  setTilt: (tilt: number) => void;
  setHeading: (heading: number) => void;
  toggleLayer: (layerId: string, visible: boolean) => void;
  addDrawing: (shape: DrawingShape) => void;
  removeDrawing: (id: string) => void;
  clearDrawings: () => void;
  setMeasurementUnits: (u: "metric" | "imperial") => void;
  toggleTerrain: (enabled: boolean) => void;
  resetProfile: () => void;
};

const defaultProfile: MapProfile = {
  mapType: "3d",
  isContractTool: false,
  baseMap: "osm",
  position: { longitude: 51.389, latitude: 35.6892, height: 1000 }, // Default Tehran
  zoom: 15,
  tilt: 0,
  heading: 0,
  drawings: [],
  measurementUnits: "metric",
  layers: {},
  terrainEnabled: true,
  lastUpdated: Date.now(),
};

const MapProfileContext = createContext<MapProfileContextType | undefined>(undefined);

export const MapProfileProvider = ({ children }: { children: ReactNode }) => {
  const [profile, setProfile] = useState<MapProfile>(() => {
    const saved = localStorage.getItem("mapProfile");
    return saved ? JSON.parse(saved) : defaultProfile;
  });

  // Save to localStorage whenever profile changes
  useEffect(() => {
    localStorage.setItem("mapProfile", JSON.stringify(profile));
  }, [profile]);

  const updateProfile = (updates: Partial<MapProfile>) => {
    setProfile((prev) => ({
      ...prev,
      ...updates,
      lastUpdated: Date.now(),
    }));
  };

  const ctx: MapProfileContextType = {
    profile,
    setMapType: (type) => updateProfile({ mapType: type }),
    setIsContractTool: (enabled) => updateProfile({ isContractTool: enabled }),
    setBaseMap: (id) => updateProfile({ baseMap: id }),
    setPosition: (pos) => updateProfile({ position: pos }),
    setZoom: (z) => updateProfile({ zoom: z }),
    setTilt: (tilt) => updateProfile({ tilt }),
    setHeading: (heading) => updateProfile({ heading }),
    toggleLayer: (layerId, visible) =>
      updateProfile({
        layers: { ...profile.layers, [layerId]: visible },
      }),
    addDrawing: (shape) => updateProfile({ drawings: [...profile.drawings, shape] }),
    removeDrawing: (id) =>
      updateProfile({
        drawings: profile.drawings.filter((d) => d.id !== id),
      }),
    clearDrawings: () => updateProfile({ drawings: [] }),
    setMeasurementUnits: (u) => updateProfile({ measurementUnits: u }),
    toggleTerrain: (enabled) => updateProfile({ terrainEnabled: enabled }),
    resetProfile: () => updateProfile(defaultProfile),
  };

  return <MapProfileContext.Provider value={ctx}>{children}</MapProfileContext.Provider>;
};

export const useMapProfile = () => {
  const ctx = useContext(MapProfileContext);
  if (!ctx) throw new Error("useMapProfile must be used within MapProfileProvider");
  return ctx;
};
