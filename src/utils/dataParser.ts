import DxfParser from "dxf-parser";
import shp from "shpjs";
import { Feature } from "ol";
import { LineString, Point, Polygon } from "ol/geom";
import * as Cesium from "cesium";

interface ParsedData {
  type: "geojson" | "kml" | "dxf" | "shapefile" | "kmz";
  data: any;
  filename: string;
  raw?: string;
}

export const parseGeoJSON = async (file: File): Promise<ParsedData> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e: ProgressEvent<FileReader>) => {
      try {
        if (!e.target?.result) {
          reject(new Error("Failed to read file content"));
          return;
        }
        const geojson = JSON.parse(e.target.result as string);

        // Validate GeoJSON structure
        if (!geojson.type) {
          reject(new Error("Invalid GeoJSON: missing type property"));
          return;
        }

        resolve({ type: "geojson", data: geojson, filename: file.name });
      } catch (err) {
        reject(new Error(`Invalid GeoJSON: ${(err as Error).message}`));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
};

export const parseKML = async (file: File): Promise<ParsedData> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e: ProgressEvent<FileReader>) => {
      try {
        if (!e.target?.result) {
          reject(new Error("Failed to read file content"));
          return;
        }
        const parser = new DOMParser();
        const kml = parser.parseFromString(e.target.result as string, "text/xml");

        if (kml.getElementsByTagName("parsererror").length > 0) {
          reject(new Error("Invalid KML format"));
          return;
        }

        resolve({ type: "kml", data: kml, filename: file.name });
      } catch (err) {
        reject(new Error(`KML parsing error: ${(err as Error).message}`));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
};

export const parseKMZ = async (file: File): Promise<ParsedData> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e: ProgressEvent<FileReader>) => {
      try {
        if (!e.target?.result) {
          reject(new Error("Failed to read file content"));
          return;
        }
        const parser = new DOMParser();
        const kmz = parser.parseFromString(e.target.result as string, "text/xml");

        if (kmz.getElementsByTagName("parsererror").length > 0) {
          reject(new Error("Invalid KMZ format"));
          return;
        }

        resolve({ type: "kmz", data: kmz, filename: file.name });
      } catch (err) {
        reject(new Error(`KMZ parsing error: ${(err as Error).message}`));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
};

export const parseDXF = async (file: File): Promise<ParsedData> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e: ProgressEvent<FileReader>) => {
      try {
        if (!e.target?.result) {
          reject(new Error("Failed to read file content"));
          return;
        }

        const parser = new DxfParser();
        const dxf = parser.parseSync(e.target.result as string);

        if (!dxf || !dxf.entities) {
          reject(new Error("Invalid DXF file structure"));
          return;
        }

        resolve({
          type: "dxf",
          data: dxf,
          filename: file.name,
          raw: e.target.result as string,
        });
      } catch (err) {
        reject(new Error(`DXF parsing error: ${(err as Error).message}`));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsText(file);
  });
};

export const parseShapefile = async (file: File): Promise<ParsedData> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e: ProgressEvent<FileReader>) => {
      try {
        if (!e.target?.result) {
          reject(new Error("Failed to read file content"));
          return;
        }

        // shpjs can handle both .shp files and .zip archives
        const geojson = await shp(e.target.result as ArrayBuffer);

        if (!geojson) {
          reject(new Error("Failed to parse shapefile"));
          return;
        }

        resolve({
          type: "shapefile",
          data: geojson,
          filename: file.name,
        });
      } catch (err) {
        reject(new Error(`Shapefile parsing error: ${(err as Error).message}`));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsArrayBuffer(file);
  });
};

// Convert DXF entities to OpenLayers features
export const dxfToFeatures = (dxf: any): Feature[] => {
  const features: Feature[] = [];

  if (!dxf.entities || dxf.entities.length === 0) {
    return features;
  }

  dxf.entities.forEach((entity: any) => {
    try {
      switch (entity.type) {
        case "LINE":
          if (entity.vertices && entity.vertices.length >= 2) {
            const coords = entity.vertices.map((v: any) => [v.x, v.y]);
            const line = new LineString(coords);
            features.push(new Feature({ geometry: line }));
          }
          break;

        case "LWPOLYLINE":
        case "POLYLINE":
          if (entity.vertices && entity.vertices.length >= 2) {
            const coords = entity.vertices.map((v: any) => [v.x, v.y]);
            if (entity.shape) {
              // Closed polyline - create polygon
              const polygon = new Polygon([coords]);
              features.push(new Feature({ geometry: polygon }));
            } else {
              // Open polyline - create line
              const line = new LineString(coords);
              features.push(new Feature({ geometry: line }));
            }
          }
          break;

        case "CIRCLE":
          if (entity.center) {
            const center = [entity.center.x, entity.center.y];
            const point = new Point(center);
            features.push(new Feature({ geometry: point }));
          }
          break;

        case "ARC":
          if (entity.center && entity.startAngle !== undefined && entity.endAngle !== undefined) {
            // Approximate arc with line segments
            const segments = 32;
            const coords: number[][] = [];
            const startAngle = entity.startAngle;
            const endAngle = entity.endAngle;
            const radius = entity.radius;

            for (let i = 0; i <= segments; i++) {
              const angle = startAngle + (endAngle - startAngle) * (i / segments);
              const x = entity.center.x + radius * Math.cos(angle);
              const y = entity.center.y + radius * Math.sin(angle);
              coords.push([x, y]);
            }

            const line = new LineString(coords);
            features.push(new Feature({ geometry: line }));
          }
          break;

        case "POINT":
          if (entity.position) {
            const point = new Point([entity.position.x, entity.position.y]);
            features.push(new Feature({ geometry: point }));
          }
          break;
      }
    } catch (err) {
      console.warn(`Failed to convert DXF entity: ${entity.type}`, err);
    }
  });

  return features;
};
