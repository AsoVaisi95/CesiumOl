import { ZoomIn } from "lucide-react";
import type React from "react";

const LayerGroup: React.FC<{
  layers: { id: string; name: string }[];
  getState: (id: string) => { visible: boolean; opacity: number };
  toggleLayer: (id: string, visible: boolean) => void;
  updateOpacity: (id: string, value: number) => void;
  zoomToLayer: (id: string) => void;
}> = ({ layers, getState, toggleLayer, updateOpacity, zoomToLayer }) => (
  <div className="space-y-3">
    {layers.map((layer) => {
      const state = getState(layer.id);
      return (
        <div
          key={layer.id}
          className="border rounded p-2 transition-colors
                     border-gray-700
                     "
        >
          <div className="flex items-center justify-between mb-2">
            <label className="flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={state.visible}
                onChange={(e) => toggleLayer(layer.id, e.target.checked)}
                className="ml-2 accent-blue-400"
              />
              <span className="text-sm font-medium  text-gray-200">
                {layer.name}
              </span>
            </label>
            <button
              onClick={() => zoomToLayer(layer.id)}
              className="p-1 rounded hover:bg-gray-700 transition-colors"
              title="Zoom to layer"
            >
              <ZoomIn className="w-4 h-4 text-gray-300" />
            </button>
          </div>

          {state.visible && (
            <div className="space-y-1">
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={state.opacity}
                onChange={(e) =>
                  updateOpacity(layer.id, parseFloat(e.target.value))
                }
                className="w-full accent-blue-400"
              />
            </div>
          )}
        </div>
      );
    })}
  </div>
);

export default LayerGroup;
