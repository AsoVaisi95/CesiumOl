import { Viewer, GeoJsonDataSource, KmlDataSource, Color, DataSource } from "cesium";
import GeoJSON from "ol/format/GeoJSON";
import { ParsedData } from "src/types/types";
import { dxfToFeatures } from "./dataParser";
import * as Cesium from "cesium";

/**
 * Adds parsed vector data (GeoJSON, KML, DXF, Shapefile) to Cesium viewer.
 * Cleans up on error and reprojects if needed.
 */
export const addVectorToCesium = async (
  viewer: Viewer | null,
  targetProj: string,
  parsedData: ParsedData
): Promise<DataSource | undefined> => {
  if (!viewer) return undefined;

  // Try to safely remove broken previous sources
  const cleanup = (ds?: DataSource) => {
    if (ds && viewer.dataSources.contains(ds)) viewer.dataSources.remove(ds, true);
  };

  try {
    let dataSource: DataSource | undefined;
    const format = new GeoJSON();

    // --- Handle DXF: convert → GeoJSON
    if (parsedData.type === "dxf") {
      console.log(parsedData.data);

      const features = dxfToFeatures(parsedData.data);
      const geojson = JSON.parse(
        format.writeFeatures(features, {
          featureProjection: "EPSG:4326",
          dataProjection: "EPSG:4326",
        })
      );

      dataSource = await GeoJsonDataSource.load(geojson, {
        stroke: Color.CYAN,
        fill: Color.CYAN.withAlpha(0.3),
        strokeWidth: 3,
        clampToGround: false,
      });

      viewer.dataSources.add(dataSource);
      // viewer.flyTo(dataSource);
      return dataSource;
    }

    // --- Handle GeoJSON or Shapefile
    if (parsedData.type === "geojson" || parsedData.type === "shapefile") {
      console.log(parsedData.data);

      const features = format.readFeatures(parsedData.data, {
        featureProjection: "EPSG:4326",
        dataProjection: targetProj,
      });
      const geojson = JSON.parse(format.writeFeatures(features));

      dataSource = await GeoJsonDataSource.load(geojson, {
        stroke: Color.ORANGE,
        fill: Color.ORANGE.withAlpha(0.3),
        strokeWidth: 2,
        clampToGround: false,
      });

      viewer.dataSources.add(dataSource);
      // viewer.flyTo(dataSource);
      return dataSource;
    }

    // --- Handle KML
    if (parsedData.type === "kml" || parsedData.type === "kmz") {
      let kmlString = new XMLSerializer().serializeToString(parsedData.data);

      // Inject altitudeMode if missing
      const kmlStrFix = kmlString.replace(
        /(<(LineString|Polygon|Point)[^>]*>)(?![\s\S]*<altitudeMode>)/g,
        "$1<altitudeMode>absolute</altitudeMode>"
      );
      const blob = new Blob([kmlStrFix], {
        type: "application/vnd.google-earth.kml+xml",
      });
      dataSource = await KmlDataSource.load(blob, { clampToGround: false });
      viewer.dataSources.add(dataSource);
      // viewer.flyTo(dataSource);
      // ✅ Define your color
      const color = Cesium.Color.CYAN.withAlpha(0.8);
      const colorMaterial = new Cesium.ColorMaterialProperty(color);

      // ✅ Iterate through entities and apply proper MaterialProperty types
      dataSource.entities.values.forEach((entity) => {
        // --- Polygon ---
        if (entity.polygon) {
          entity.polygon.material = colorMaterial;
          entity.polygon.outline = new Cesium.ConstantProperty(true);
          entity.polygon.outlineColor = new Cesium.ConstantProperty(color);
        }

        // --- Polyline ---
        if (entity.polyline) {
          entity.polyline.material = colorMaterial;
          entity.polyline.width = new Cesium.ConstantProperty(3);
        }

        // --- Point ---
        if (entity.point) {
          entity.point.color = new Cesium.ConstantProperty(color);
          entity.point.pixelSize = new Cesium.ConstantProperty(10);
        }
      });
      return dataSource;
    }

    // --- If type unsupported
    console.warn("Unsupported parsedData type for Cesium:", parsedData.type);
    return undefined;
  } catch (err) {
    console.error("Error adding to Cesium:", err);
    return undefined;
  }
};
