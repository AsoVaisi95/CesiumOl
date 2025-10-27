import { Map } from "ol";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import { ParsedData } from "src/types/types";
import { dxfToFeatures } from "./dataParser";
import { Circle, Fill, Stroke, Style } from "ol/style";
import GeoJSON from "ol/format/GeoJSON";
import { KML } from "ol/format";
import proj4 from "proj4";
import { register } from "ol/proj/proj4";

register(proj4);

export const reprojectFeatures = (features: any[], sourceProj: string, targetProj: string) => {
  return features.map((f) => {
    f.getGeometry()?.applyTransform((coords: number[], dim: number) => {
      for (let i = 0; i < coords.length; i += dim) {
        const [x, y] = proj4(sourceProj, targetProj, [coords[i], coords[i + 1]]);
        coords[i] = x;
        coords[i + 1] = y;
      }
    });
    return f;
  });
};

export const createDefaultStyle = () =>
  new Style({
    stroke: new Stroke({ color: "#3388ff", width: 2 }),
    fill: new Fill({ color: "rgba(51, 136, 255, 0.2)" }),
    image: new Circle({
      radius: 5,
      fill: new Fill({ color: "#3388ff" }),
      stroke: new Stroke({ color: "#fff", width: 2 }),
    }),
  });

export const addVectorToOpenLayers = (
  map: Map | null,
  targetProj: string,
  parsedData: ParsedData
): VectorLayer<VectorSource> | undefined => {
  if (!map) return undefined;

  try {
    let vectorLayer: VectorLayer<VectorSource> | undefined;

    const readFeatures = (data: any, format: any) => {
      if (parsedData.type === "dxf") return dxfToFeatures(data); // DXF handled separately
      return format.readFeatures(data, {
        featureProjection: map.getView().getProjection(),
        dataProjection: targetProj,
      });
    };

    switch (parsedData.type) {
      case "geojson":
      case "shapefile":
      case "kml":
      case "kmz": {
        const format =
          parsedData.type === "geojson" || parsedData.type === "shapefile" ? new GeoJSON() : new KML({ extractStyles: true });
        const features = readFeatures(parsedData.data, format);
        vectorLayer = new VectorLayer({
          source: new VectorSource({ features }),
          style: createDefaultStyle(),
        });
        map.addLayer(vectorLayer);
        const extent = vectorLayer.getSource()?.getExtent();
        if (extent && extent.every((v) => isFinite(v))) map.getView().fit(extent, { padding: [50, 50, 50, 50], maxZoom: 16 });
        break;
      }
      case "dxf": {
        const features = readFeatures(parsedData.data, null);
        vectorLayer = new VectorLayer({
          source: new VectorSource({ features }),
          style: createDefaultStyle(),
        });
        map.addLayer(vectorLayer);
        const extent = vectorLayer.getSource()?.getExtent();
        if (extent && extent.every((v) => isFinite(v))) map.getView().fit(extent, { padding: [50, 50, 50, 50], maxZoom: 16 });
        break;
      }
    }

    return vectorLayer;
  } catch (err) {
    console.error("Error adding to OpenLayers:", err);
    return undefined;
  }
};
