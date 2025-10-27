import { Feature } from "ol";
import { Point, LineString, Polygon, Geometry } from "ol/geom";
import { saveAs } from "file-saver";
import { GeoJSON, KML } from "ol/format";
import { StoredDraw } from "src/types/types";
import shp from "shpjs";
import JSZip from "jszip";

// @ts-ignore
import shpwrite from "shp-write";

// Helper: triggers browser download
export const triggerDownload = (blob: Blob | string, filename: string): void => {
  if (typeof blob === "string") {
    const file = new Blob([blob], { type: "text/plain;charset=utf-8" });
    saveAs(file, filename);
  } else {
    saveAs(blob, filename);
  }
};

// Export utilities
export const downloadAsGeoJSON = (features: Feature[], filename = "data.geojson") => {
  try {
    const geojsonFormat = new GeoJSON();
    const geojsonStr = geojsonFormat.writeFeatures(features, {
      featureProjection: "EPSG:4326",
      dataProjection: "EPSG:4326",
    });
    triggerDownload(geojsonStr, filename);
  } catch (error) {
    console.error("GeoJSON export error:", error);
    throw error;
  }
};

export const downloadAsKML = (features: Feature[], filename = "data.kml") => {
  try {
    const kmlFormat = new KML();
    const kmlStr = kmlFormat.writeFeatures(features, {
      featureProjection: "EPSG:4326",
      dataProjection: "EPSG:4326",
    });
    triggerDownload(kmlStr, filename);
  } catch (error) {
    console.error("KML export error:", error);
    throw error;
  }
};

export const downloadAsDXF = (features: Feature[], filename = "data.dxf") => {
  try {
    const geojsonFormat = new GeoJSON();
    const geojson = JSON.parse(
      geojsonFormat.writeFeatures(features, {
        featureProjection: "EPSG:4326",
        dataProjection: "EPSG:4326",
      })
    );

    let dxf = "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n0\nENDSEC\n";
    dxf += "0\nSECTION\n2\nENTITIES\n";

    geojson.features.forEach((f: any) => {
      const geom = f.geometry;
      const layer = f.properties?.layer || "0";

      if (geom.type === "Point") {
        const [x, y] = geom.coordinates;
        dxf += `0\nPOINT\n8\n${layer}\n10\n${x}\n20\n${y}\n30\n0.0\n`;
      } else if (geom.type === "LineString") {
        dxf += `0\nLWPOLYLINE\n8\n${layer}\n90\n${geom.coordinates.length}\n70\n0\n`;
        geom.coordinates.forEach(([x, y]: number[]) => {
          dxf += `10\n${x}\n20\n${y}\n`;
        });
      } else if (geom.type === "Polygon") {
        const coords = geom.coordinates[0];
        dxf += `0\nLWPOLYLINE\n8\n${layer}\n90\n${coords.length}\n70\n1\n`;
        coords.forEach(([x, y]: number[]) => {
          dxf += `10\n${x}\n20\n${y}\n`;
        });
      }
    });

    dxf += "0\nENDSEC\n0\nEOF\n";
    triggerDownload(dxf, filename);
  } catch (error) {
    console.error("DXF export error:", error);
    throw error;
  }
};

export const downloadAsShapefile = async (features: Feature[], filename = "data"): Promise<void> => {
  try {
    if (!features?.length) throw new Error("No features to export");

    const geojsonFormat = new GeoJSON();
    const geojson = JSON.parse(
      geojsonFormat.writeFeatures(features, {
        featureProjection: "EPSG:4326",
        dataProjection: "EPSG:4326",
      })
    );

    // ✅ FIX: Standardize geometry types for shp-write
    // Loop through each feature and adjust the geometry type.
    geojson.features.forEach((feature: any) => {
      const geomType = feature.geometry.type;
      if (geomType === "LineString") {
        feature.geometry.type = "line"; // Change "LineString" to "line"
      } else if (geomType === "Polygon") {
        feature.geometry.type = "polygon"; // Standardize to lowercase
      } else if (geomType === "Point") {
        feature.geometry.type = "point"; // Standardize to lowercase
      }
    });

    const options = {
      folder: filename,
      types: {
        // These keys now perfectly match the modified geometry types
        point: "points",
        polygon: "polygons",
        line: "lines",
      },
    };

    // This should now work correctly
    shpwrite.download(geojson, options);
  } catch (error) {
    console.error("Shapefile export error:", error);
    throw error;
  }
};

// Convert stored draw to OL Feature
export const toFeature = (item: StoredDraw): Feature | null => {
  if (!item.coordinates?.length) return null;

  switch (item.type) {
    case "point":
      return new Feature({
        geometry: new Point([item.coordinates[0].lon, item.coordinates[0].lat, item.coordinates[0].height]),
        properties: { type: item.type, id: item.id },
      });
    case "polyline":
      return new Feature({
        geometry: new LineString(item.coordinates.map((c) => [c.lon, c.lat, c.height])),
        properties: { type: item.type, id: item.id },
      });
    case "polygon":
    case "rectangle":
    case "circle":
      return new Feature({
        geometry: new Polygon([item.coordinates.map((c) => [c.lon, c.lat, c.height])]),
        properties: { type: item.type, id: item.id },
      });
    default:
      return null;
  }
};

export const downloadAsKMZ = (features: Feature[], filename = "data.kmz") => {
  try {
    // Step 1: Ensure features have Z coordinates
    const features3D = features.map((f) => {
      const geom: Geometry | undefined = f.getGeometry();
      if (!geom) return f;

      const addZ = (c: any) => (c.length === 2 ? [c[0], c[1], 0] : c);

      if (geom instanceof Point) {
        geom.setCoordinates(addZ(geom.getCoordinates()));
      } else if (geom instanceof LineString) {
        geom.setCoordinates(geom.getCoordinates().map(addZ));
      } else if (geom instanceof Polygon) {
        geom.setCoordinates(
          geom.getCoordinates().map((ring) => ring.map(addZ))
        );
      }

      return f;
    });

    // Step 2: Convert features to KML
    const kmlFormat = new KML({ extractStyles: true });
    let kmlStr = kmlFormat.writeFeatures(features3D, {
      featureProjection: "EPSG:4326",
      dataProjection: "EPSG:4326",
    });

    // Step 3: Add altitudeMode=absolute if missing
    // Matches <LineString> or <Polygon> or <Point> that do NOT already have <altitudeMode>
    kmlStr = kmlStr.replace(
      /(<(LineString|Polygon|Point)[^>]*>)(?![\s\S]*<altitudeMode>)/g,
      "$1<altitudeMode>absolute</altitudeMode>"
    );

    // Step 4: Create ZIP (KMZ)
    const zip = new JSZip();
    zip.file("doc.kml", kmlStr);

    // Step 5: Generate and download
    zip.generateAsync({ type: "blob" }).then((blob) => {
      triggerDownload(blob, filename);
    });
  } catch (err) {
    console.error("KMZ export error:", err);
    throw err;
  }
};

