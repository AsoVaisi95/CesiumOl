import React, { useState, memo } from "react";
import { Mountain, Map, Image, Box } from "lucide-react";
import { useMapContext } from "../../context/MapContext";
import { BASEMAPS, MODELS_3D, ORTHOPHOTOS, TERRAINS } from "../../const/constants";
import { use3DTileLayers, useCesiumBasemap, useTerrain, useWmtsLayers } from "../../hooks/cesiumHooks";
import { useOlBasemap, useOLWmtsLayers } from "../../hooks/olHooks";
import RadioGroup from "../others/RadioGroup";
import LayerGroup from "../others/LayerGroup";

// ---------------- CESIUM -----------------
type TabContentProps = {
  type: "basemap" | "terrain" | "orthophoto" | "3d" | "vector";
};

const TabContentCesium: React.FC<TabContentProps> = ({ type }) => {
  const { viewer } = useMapContext();
  if (!viewer) return null;

  const basemap = useCesiumBasemap(viewer);
  const terrain = useTerrain(viewer);
  const orthophotos = useWmtsLayers(viewer, ORTHOPHOTOS);
  const models3d = use3DTileLayers(viewer, MODELS_3D);

  if (type === "basemap") {
    return <RadioGroup name="basemap" options={BASEMAPS} selected={basemap.basemap} onChange={basemap.handleChange} />;
  }

  if (type === "terrain") {
    return <RadioGroup name="terrain" options={TERRAINS} selected={terrain.terrain} onChange={terrain.handleChange} />;
  }

  if (type === "vector") {
    return <>vector layers</>;
  }

  if (type === "orthophoto") {
    return (
      <LayerGroup
        layers={ORTHOPHOTOS}
        getState={orthophotos.getState}
        toggleLayer={orthophotos.toggleLayer}
        updateOpacity={orthophotos.updateOpacity}
        zoomToLayer={orthophotos.zoomToLayer}
      />
    );
  }

  if (type === "3d") {
    return (
      <LayerGroup
        layers={MODELS_3D}
        getState={models3d.getState}
        toggleLayer={models3d.toggleLayer}
        updateOpacity={models3d.updateOpacity}
        zoomToLayer={models3d.zoomToLayer}
      />
    );
  }

  return null;
};

// ---------------- OPENLAYERS -----------------

const TabContentOl: React.FC<TabContentProps> = ({ type }) => {
  const { map } = useMapContext();

  const basemap = useOlBasemap(map);
  const orthophotos = useOLWmtsLayers(map, ORTHOPHOTOS);
  // const vectorLayers = useOLVectorLayers(map);

  if (type === "basemap") {
    return <RadioGroup name="basemap" options={BASEMAPS} selected={basemap.basemap} onChange={basemap.handleChange} />;
  }

  if (type === "orthophoto") {
    return (
      <LayerGroup
        layers={ORTHOPHOTOS}
        getState={orthophotos.getState}
        toggleLayer={orthophotos.toggleLayer}
        updateOpacity={orthophotos.updateOpacity}
        zoomToLayer={orthophotos.zoomToLayer}
      />
    );
  }

  // if (type === "vector") {
  //   return <LayerGroup layers={vectorLayers.layers} getState={vectorLayers.getState} toggleLayer={vectorLayers.toggleLayer} updateOpacity={vectorLayers.updateOpacity} zoomToLayer={vectorLayers.zoomToLayer} />;
  // }

  return null;
};

// ---------------- PANEL -----------------
const LayersPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"basemap" | "terrain" | "orthophoto" | "3d" | "vector">("basemap");
  const { viewer } = useMapContext();

  const tabs = [
    { id: "basemap" as const, icon: Map, label: "نقشه", is2d: true },
    { id: "orthophoto" as const, icon: Image, label: "ارتوفتو", is2d: true },
    { id: "vector" as const, icon: Mountain, label: "بردار", is2d: true },
    { id: "3d" as const, icon: Box, label: "3D", is2d: false },
    { id: "terrain" as const, icon: Mountain, label: "مدل ارتفاعی", is2d: false },
  ];
  const availableTabs = viewer ? tabs : tabs.filter(tab => !['3d', 'terrain'].includes(tab.id));

  return (
    // Changed: Removed outer div and border-t, as the sidebar provides borders
    <div dir="rtl">
      {/* Tabs */}
      <div className="flex border-b border-zinc-700">
        {availableTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            // Changed: Styling for dark mode tabs
            className={`flex-1 p-3 text-xs font-medium flex flex-col items-center gap-1.5 transition-colors ${
              activeTab === tab.id
                ? "text-blue-400 border-b-2 border-blue-400"
                : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            }`}
          >
            <tab.icon className="w-5 h-5" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="p-3 overflow-y-auto">
        {viewer ? <TabContentCesium type={activeTab} /> : <TabContentOl type={activeTab} />}
      </div>
    </div>
  );
};

export default memo(LayersPanel);
