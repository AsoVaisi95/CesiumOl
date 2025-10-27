import React, { useState, useRef, useCallback, useEffect } from "react";
import { Upload, X, AlertCircle, Eye } from "lucide-react";
import { useMapContext } from "../../context/MapContext";
import { parseDXF, parseGeoJSON, parseKML, parseKMZ, parseShapefile } from "../../utils/dataParser";
import proj4 from "proj4";
import { register } from "ol/proj/proj4";
import { ImportedLayer, ParsedData, ProcessResult } from "src/types/types";
import { addVectorToOpenLayers } from "../../utils/olMethods";
import { addVectorToCesium } from "../../utils/cesiumMethods";

register(proj4);

const ImportPanel: React.FC = () => {
  const { map, viewer } = useMapContext();
  const [layers, setLayers] = useState<ImportedLayer[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [projection, setProjection] = useState<string>("EPSG:4326");
  const [utmZone, setUtmZone] = useState<number>(38);
  const [utmHemisphere, setUtmHemisphere] = useState<"N" | "S">("N");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ==================== UTILITY METHODS ====================
  const getUtmEpsg = (zone: number, hemi: "N" | "S"): string => {
    return `EPSG:${hemi === "N" ? 32600 + zone : 32700 + zone}`;
  };

  const getSelectedProjection = (): string => {
    if (projection === "UTM") {
      return getUtmEpsg(utmZone, utmHemisphere);
    }
    return projection;
  };

  const getFileExtension = (filename: string): string => {
    return filename.slice(((filename.lastIndexOf(".") - 1) >>> 0) + 2).toLowerCase();
  };

  // ==================== FILE PROCESSING ====================
  const processFile = async (file: File): Promise<ProcessResult> => {
    const ext = getFileExtension(file.name);
    let parsedData: ParsedData;

    try {
      switch (ext) {
        case "geojson":
        case "json":
          parsedData = await parseGeoJSON(file);
          break;
        case "kml":
          parsedData = await parseKML(file);
        case "kmz":
          parsedData = await parseKMZ(file);
          break;
        case "dxf":
          parsedData = await parseDXF(file);
          break;
        case "shp":
        case "zip":
          parsedData = await parseShapefile(file);
          break;
        default:
          throw new Error(`Unsupported format: ${ext}`);
      }

      const targetProj = getSelectedProjection();
      const olLayer = addVectorToOpenLayers(map, targetProj, parsedData);
      const cesiumDataSource = await addVectorToCesium(viewer, targetProj, parsedData);

      if (!olLayer && !cesiumDataSource) {
        throw new Error("No valid data to add to either viewer");
      }

      return {
        success: true,
        file: file.name,
        data: parsedData,
        olLayer,
        cesiumDataSource,
      };
    } catch (err) {
      return {
        success: false,
        file: file.name,
        error: (err as Error).message,
      };
    }
  };

  // ==================== EVENT HANDLERS ====================
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;

    const selectedFiles = Array.from(e.target.files);
    setLoading(true);
    setErrors([]);

    const results = await Promise.all(selectedFiles.map(processFile));

    const newErrors = results.filter((r) => !r.success).map((r) => `${r.file}: ${r.error}`);

    const successfulLayers = results
      .filter((r) => r.success)
      .map((r) => ({
        name: r.file,
        type: r.data!.type,
        parsedData: r.data,
        olLayer: r.olLayer,
        cesiumDataSource: r.cesiumDataSource,
        visible: true,
      }));

    setLayers((prev) => [...prev, ...successfulLayers]);
    setErrors(newErrors);
    setLoading(false);

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleProjectionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setProjection(e.target.value);
  };

  const handleUtmZoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUtmZone(Number(e.target.value));
  };

  const handleUtmHemisphereChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setUtmHemisphere(e.target.value as "N" | "S");
  };

  // ==================== LAYER MANAGEMENT ====================
  const toggleVisibility = useCallback((index: number) => {
    setLayers((prev) =>
      prev.map((layer, i) => {
        if (i !== index) return layer;
        const newVisible = !layer.visible;

        if (layer.olLayer) {
          layer.olLayer.setVisible(newVisible);
        }
        if (layer.cesiumDataSource) {
          layer.cesiumDataSource.show = newVisible;
        }

        return { ...layer, visible: newVisible };
      })
    );
  }, []);

  const zoomToLayer = useCallback(
    async (layer: ImportedLayer) => {
      if (map && layer.olLayer) {
        const extent = layer.olLayer.getSource()?.getExtent();
        if (extent && extent.every((val) => isFinite(val))) {
          map.getView().fit(extent, {
            padding: [50, 50, 50, 50],
            maxZoom: 16,
          });
        }
      }
      if (viewer && layer.cesiumDataSource) {
        viewer.flyTo(layer.cesiumDataSource);
      }
    },
    [map, viewer]
  );

  const removeLayer = useCallback(
    (index: number) => {
      setLayers((prev) => {
        const toRemove = prev[index];

        if (toRemove.olLayer && map) {
          map.removeLayer(toRemove.olLayer);
        }
        if (toRemove.cesiumDataSource && viewer) {
          viewer.dataSources.remove(toRemove.cesiumDataSource);
        }

        return prev.filter((_, i) => i !== index);
      });
    },
    [map, viewer]
  );

  const clearErrors = () => {
    setErrors([]);
  };

  // ==================== EFFECT: RE-ADD LAYERS ON VIEWER CHANGE ====================
  useEffect(() => {
    if (!map && !viewer) return;

    const reAddLayers = async () => {
      const targetProj = getSelectedProjection();
      const updatedLayers: ImportedLayer[] = [];

      for (const layer of layers) {
        let updatedLayer = { ...layer };

        // Handle OpenLayers
        if (map) {
          if (!layer.olLayer && layer.parsedData) {
            // Add to new OpenLayers map
            const olLayer = addVectorToOpenLayers(map, targetProj, layer.parsedData);
            if (olLayer) {
              olLayer.setVisible(layer.visible);
              updatedLayer.olLayer = olLayer;
            }
          } else if (layer.olLayer && layer.parsedData) {
            // Check if olLayer is still in current map, if not re-add
            const layersInMap = map.getLayers().getArray();
            if (!layersInMap.includes(layer.olLayer)) {
              const olLayer = addVectorToOpenLayers(map, targetProj, layer.parsedData);
              if (olLayer) {
                olLayer.setVisible(layer.visible);
                updatedLayer.olLayer = olLayer;
              }
            }
          }
        } else {
          // No map available, clear olLayer reference
          updatedLayer.olLayer = undefined;
        }

        // Handle Cesium
        if (viewer) {
          if (!layer.cesiumDataSource && layer.parsedData) {
            // Add to new Cesium viewer
            const cesiumDataSource = await addVectorToCesium(viewer, targetProj, layer.parsedData);
            if (cesiumDataSource) {
              cesiumDataSource.show = layer.visible;
              updatedLayer.cesiumDataSource = cesiumDataSource;
            }
          } else if (layer.cesiumDataSource && layer.parsedData) {
            // Check if cesiumDataSource is still in current viewer, if not re-add
            const dataSourcesInViewer = viewer.dataSources.getByName(layer.cesiumDataSource.name);
            if (!dataSourcesInViewer || dataSourcesInViewer.length === 0) {
              const cesiumDataSource = await addVectorToCesium(viewer, targetProj, layer.parsedData);
              if (cesiumDataSource) {
                cesiumDataSource.show = layer.visible;
                updatedLayer.cesiumDataSource = cesiumDataSource;
              }
            }
          }
        } else {
          // No viewer available, clear cesiumDataSource reference
          updatedLayer.cesiumDataSource = undefined;
        }

        updatedLayers.push(updatedLayer);
      }

      setLayers(updatedLayers);
    };

    reAddLayers();
  }, [map, viewer]);

  // ==================== JSX COMPONENTS ====================
  const ProjectionSelector = () => (
    <div className="flex flex-wrap items-center gap-4">
      <label className="text-white font-medium text-sm whitespace-nowrap">سیستم تصویر :</label>
      <select
        value={projection}
        onChange={handleProjectionChange}
        className="px-3 py-2 w-full bg-gray-800 border border-gray-600 rounded-md text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
      >
        <option value="EPSG:4326">WGS84 (EPSG:4326)</option>
        <option value="EPSG:3857">Web Mercator (EPSG:3857)</option>
        <option value="UTM">UTM</option>
      </select>

      {projection === "UTM" && (
        <div className="flex w-full items-center gap-2">
          <input
            type="number"
            min={1}
            max={60}
            value={utmZone}
            onChange={handleUtmZoneChange}
            className="px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors placeholder-gray-500"
            placeholder="Zone"
          />
          <select
            value={utmHemisphere}
            onChange={handleUtmHemisphereChange}
            className="px-3 py-2 bg-gray-800 border border-gray-600 rounded-md text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-colors"
          >
            <option value="N">N</option>
            <option value="S">S</option>
          </select>
        </div>
      )}
    </div>
  );

  const FileUploadArea = () => (
    <div>
      <div
        className="group border-2 border-dashed border-gray-600 rounded-xl p-8 text-center hover:border-blue-400 transition-all duration-200  bg-gray-800/30 hover:bg-gray-800/50"
        onClick={handleUploadClick}
      >
        <Upload className="mx-auto mb-3 text-gray-400 group-hover:text-blue-400 transition-colors duration-200" size={48} />
        <p className="text-xs text-gray-500 mt-1">Supported: .kml, .geojson, .json, .dxf, .shp, .zip .kmz</p>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".kml,.geojson,.json,.dxf,.shp,.zip,.kmz"
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  );

  const LoadingIndicator = () => (
    <div className="p-4 bg-blue-900/20 border border-blue-800/50 rounded-lg backdrop-blur-sm">
      <div className="flex items-center justify-center">
        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-400 mr-3"></div>
        <p className="text-blue-300 font-medium">در حال پردازش...</p>
      </div>
    </div>
  );

  const ErrorDisplay = () => (
    <div className="p-4 bg-red-900/20 border border-red-800/50 rounded-lg backdrop-blur-sm">
      <div className="flex items-start justify-between">
        <div className="flex items-start flex-1">
          <AlertCircle className="text-red-400 mr-3 flex-shrink-0 mt-0.5" size={20} />
          <div className="space-y-1">
            <p className="font-semibold text-red-300">Import Errors:</p>
            {errors.map((err, idx) => (
              <p key={idx} className="text-sm text-red-200">
                {err}
              </p>
            ))}
          </div>
        </div>
        <button onClick={clearErrors} className="text-red-400 hover:text-red-300 transition-colors ml-4 flex-shrink-0 p-1">
          <X size={20} />
        </button>
      </div>
    </div>
  );

  const LayerItem = ({ layer, index }: { layer: ImportedLayer; index: number }) => (
    <div className="flex justify-between p-4 bg-gray-800/30 border border-gray-700 rounded-lg hover:bg-gray-800/50 transition-all duration-150">
      <div className="flex items-center space-x-4">
        <input
          type="checkbox"
          checked={layer.visible}
          onChange={() => toggleVisibility(index)}
          className="h-4 w-4 text-blue-500 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 focus:ring-2  transition-colors"
        />
        <div>
          <p className="text-sm font-medium text-white">{layer.name}</p>
          <p className="text-xs text-gray-400 uppercase">{layer.type}</p>
        </div>
      </div>
      <div className="flex flex-item-left space-x-3">
        <button
          onClick={() => zoomToLayer(layer)}
          className="p-2 text-gray-400 hover:text-blue-400  rounded transition-colors duration-150 hover:bg-gray-700/30"
          title="Zoom to layer"
        >
          <Eye size={16} />
        </button>
        <button
          onClick={() => removeLayer(index)}
          className="p-2 text-gray-400 hover:text-red-400  rounded transition-colors duration-150 hover:bg-gray-700/30"
          title="Remove layer"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );

  const LayersList = () => (
    <div className="space-y-3">
      <h3 className="font-semibold text-white text-lg border-b border-gray-700 pb-3">فایل های آپلود شده:</h3>
      <div className="space-y-3">
        {layers.map((layer, idx) => (
          <LayerItem key={idx} layer={layer} index={idx} />
        ))}
      </div>
    </div>
  );

  // ==================== MAIN RENDER ====================
  return (
    <div className="w-full p-6 space-y-6">
      <ProjectionSelector />
      <FileUploadArea />
      {loading && <LoadingIndicator />}
      {errors.length > 0 && <ErrorDisplay />}
      {layers.length > 0 && <LayersList />}
    </div>
  );
};

export default ImportPanel;
