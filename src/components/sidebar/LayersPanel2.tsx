import React, { useState, useEffect, memo } from "react";
import { Mountain, Map, Image, Box, Square, Plus } from "lucide-react";
import { useMapContext } from "../../context/MapContext";
import { BASEMAPS, MODELS_3D, ORTHOPHOTOS, TERRAINS } from "../../const/constants";
import {
  use3DTileLayers,
  useCesiumBasemap,
  useTerrain,
  useWmtsLayers,
} from "../../hooks/cesiumHooks";
import {
  useOlBasemap,
  useOLWmtsLayers,
} from "../../hooks/olHooks";
import RadioGroup from "../others/RadioGroup";
import LayerGroup from "../others/LayerGroup";

// ---------------- AddLayerForm ----------------
type AddLayerFormProps = {
  onAdd: (layer: any) => void;
};

const AddLayerForm: React.FC<AddLayerFormProps> = ({ onAdd }) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  // Basic validation for XYZ-style URLs
  const validateUrl = (url: string) => {
    const pattern = /\{x\}.*\{y\}.*\{z\}/i;
    return pattern.test(url);
  };

  const handleSubmit = () => {
    if (!name || !url) {
      setError("Please provide both name and URL.");
      return;
    }
    // if (!validateUrl(url)) {
    //   setError("Invalid XYZ URL. Must contain {x}, {y}, and {z}.");
    //   return;
    // }

    onAdd({
      id: Date.now().toString(),
      name,
      url,
      type: "xyz",
      opacity: 1,
    });

    setName("");
    setUrl("");
    setError("");
    setOpen(false);
  };

  return (
    <div className="mb-2">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-1 text-xs px-2 py-1 border rounded bg-gray-100 hover:bg-gray-200"
        >
          <Plus className="w-3 h-3" /> Add Layer
        </button>
      ) : (
        <div className="flex flex-col gap-2 border p-2 rounded bg-zinc-800 text-white">
          <input
            placeholder="Layer name"
            className="border border-zinc-600 bg-zinc-900 px-2 py-1 rounded text-sm"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            placeholder="Layer URL (must include {x} {y} {z})"
            className="border border-zinc-600 bg-zinc-900 px-2 py-1 rounded text-sm"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={handleSubmit}
              className="px-2 py-1 bg-blue-500 text-white rounded text-xs"
            >
              Add
            </button>
            <button
              onClick={() => {
                setOpen(false);
                setError("");
              }}
              className="px-2 py-1 bg-gray-300 text-black rounded text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ---------------- Hook: Persistent Layers ----------------
function usePersistentLayers() {
  const key = "customLayers";

  const [customLayers, setCustomLayers] = useState<Record<string, any[]>>(() => {
    const saved = localStorage.getItem(key);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse layers from localStorage", e);
      }
    }
    return {
      basemap: [],
      orthophoto: [],
      vector: [],
      "3d": [],
      terrain: [],
    };
  });

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(customLayers));
  }, [customLayers]);

  return [customLayers, setCustomLayers] as const;
}

// ---------------- CESIUM Tab Content ----------------
type TabContentProps = {
  type: "basemap" | "terrain" | "orthophoto" | "3d" | "vector";
  customLayers: any[];
  onAddLayer: (layer: any) => void;
};

const TabContentCesium: React.FC<TabContentProps> = ({ type, customLayers, onAddLayer }) => {
  const { viewer } = useMapContext();
  if (!viewer) return null;

  const basemap = useCesiumBasemap(viewer, customLayers);
  const terrain = useTerrain(viewer);
  const orthophotos = useWmtsLayers(viewer, ORTHOPHOTOS.concat(customLayers));
  const models3d = use3DTileLayers(viewer, MODELS_3D.concat(customLayers));

  switch (type) {
    case "basemap":
      return (
        <>
          <AddLayerForm onAdd={onAddLayer} />
          <RadioGroup
            name="basemap"
            options={BASEMAPS.concat(customLayers)}
            selected={basemap.basemap}
            onChange={basemap.handleChange}
          />
        </>
      );

    case "terrain":
      return (
        <RadioGroup
          name="terrain"
          options={TERRAINS.concat(customLayers)}
          selected={terrain.terrain}
          onChange={terrain.handleChange}
          showActive
        />
      );

    case "orthophoto":
      return (
        <LayerGroup
          layers={ORTHOPHOTOS.concat(customLayers)}
          getState={orthophotos.getState}
          toggleLayer={orthophotos.toggleLayer}
          updateOpacity={orthophotos.updateOpacity}
          zoomToLayer={orthophotos.zoomToLayer}
        />
      );

    case "3d":
      return (
        <>
          <AddLayerForm onAdd={onAddLayer} />
          <LayerGroup
            layers={MODELS_3D.concat(customLayers)}
            getState={models3d.getState}
            toggleLayer={models3d.toggleLayer}
            updateOpacity={models3d.updateOpacity}
            zoomToLayer={models3d.zoomToLayer}
          />
        </>
      );

    default:
      return null;
  }
};

// ---------------- OL Tab Content ----------------
const TabContentOl: React.FC<TabContentProps> = ({ type, customLayers, onAddLayer }) => {
  const { map } = useMapContext();
  if (!map) return null;

  const basemap = useOlBasemap(map, customLayers);
  const orthophotos = useOLWmtsLayers(map, ORTHOPHOTOS.concat(customLayers));

  switch (type) {
    case "basemap":
      return (
        <>
          <AddLayerForm onAdd={onAddLayer} />
          <RadioGroup
            name="basemap"
            options={BASEMAPS.concat(customLayers)}
            selected={basemap.basemap}
            onChange={basemap.handleChange}
          />
        </>
      );

    case "orthophoto":
      return (
        <LayerGroup
          layers={ORTHOPHOTOS.concat(customLayers)}
          getState={orthophotos.getState}
          toggleLayer={orthophotos.toggleLayer}
          updateOpacity={orthophotos.updateOpacity}
          zoomToLayer={orthophotos.zoomToLayer}
        />
      );

    default:
      return null;
  }
};

// ---------------- PANEL ----------------
const LayersPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<
    "basemap" | "terrain" | "orthophoto" | "3d" | "vector"
  >("basemap");
  const { viewer } = useMapContext();
  const [customLayers, setCustomLayers] = usePersistentLayers();

  const handleAddLayer = (tab: string, layer: any) => {
    setCustomLayers((prev) => ({
      ...prev,
      [tab]: [...prev[tab], layer],
    }));
  };

  const tabs = [
    { id: "basemap" as const, icon: Map, label: "Base", is2d: true },
    { id: "orthophoto" as const, icon: Image, label: "Ortho", is2d: true },
    { id: "vector" as const, icon: Square, label: "Vector", is2d: true },
    { id: "3d" as const, icon: Box, label: "3D", is2d: false },
    { id: "terrain" as const, icon: Mountain, label: "Terrain", is2d: false },
  ];

  return (
    <div>
      <div className="border-t">
        <div className="flex border-b">
          {tabs.map((tab) => {
            if (viewer || tab.is2d) {
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 p-3 text-xs font-medium flex flex-col items-center gap-1.5 transition-colors ${
                    activeTab === tab.id
                      ? "text-blue-400 border-b-2 border-blue-400"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                  }`}
                >
                  <tab.icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            }
            return null;
          })}
        </div>

        <div className="p-3 overflow-y-auto">
          {viewer ? (
            <TabContentCesium
              type={activeTab}
              customLayers={customLayers[activeTab]}
              onAddLayer={(layer) => handleAddLayer(activeTab, layer)}
            />
          ) : (
            <TabContentOl
              type={activeTab}
              customLayers={customLayers[activeTab]}
              onAddLayer={(layer) => handleAddLayer(activeTab, layer)}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default memo(LayersPanel);
