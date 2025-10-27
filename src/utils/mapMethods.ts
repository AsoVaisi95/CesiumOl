import proj4 from "proj4";
import * as Cesium from "cesium";
import type { LineString, Polygon } from "ol/geom";
import { getArea, getLength } from "ol/sphere";


// Tune these factors until OL and Cesium zoom feel aligned
const ZOOM_OFFSET = 0.5; // shifts OL zoom slightly
const SCALE_FACTOR = 1.07; // scales zoom for mid-ranges

export const heightToOlZoom = (height: number) => {
  const A = 40487.57;
  const B = 0.00007096758;
  const C = 91610.74;
  const D = -40467.74;

  let zoom = D + (A - D) / (1 + Math.pow(height / C, B));
  zoom = zoom * SCALE_FACTOR + ZOOM_OFFSET;
  return zoom;
};

export const olZoomToHeight = (zoom: number) => {
  const A = 40487.57;
  const B = 0.00007096758;
  const C = 91610.74;
  const D = -40467.74;

  // invert tuning
  const adjustedZoom = (zoom - ZOOM_OFFSET) / SCALE_FACTOR;
  return C * Math.pow((A - D) / (adjustedZoom - D) - 1, 1 / B);
};

export function computeProjectedArea(cartesians: Cesium.Cartesian3[]): number {
  if (cartesians.length < 3) return 0;

  const ellipsoid = Cesium.Ellipsoid.WGS84;
  const cartographics = cartesians.map((c) => ellipsoid.cartesianToCartographic(c));

  // Use centroid to choose UTM zone
  const avgLon = cartographics.reduce((s, c) => s + Cesium.Math.toDegrees(c.longitude), 0) / cartographics.length;
  const avgLat = cartographics.reduce((s, c) => s + Cesium.Math.toDegrees(c.latitude), 0) / cartographics.length;

  const projWGS84 = "EPSG:4326";
  const projUTM = getUTMZone(avgLon, avgLat);

  const points2D = cartographics.map((c) => {
    const lon = Cesium.Math.toDegrees(c.longitude);
    const lat = Cesium.Math.toDegrees(c.latitude);
    const [x, y] = proj4(projWGS84, projUTM, [lon, lat]);
    return { x, y };
  });

  // Shoelace formula
  let area = 0;
  for (let i = 0; i < points2D.length; i++) {
    const j = (i + 1) % points2D.length;
    area += points2D[i].x * points2D[j].y - points2D[j].x * points2D[i].y;
  }
  return Math.abs(area / 2.0);
}

function getUTMZone(longitude: number, latitude: number): string {
  const zone = Math.floor((longitude + 180) / 6) + 1;
  const hemisphere = latitude >= 0 ? "+north" : "+south";
  return `+proj=utm +zone=${zone} ${hemisphere} +datum=WGS84 +units=m +no_defs`;
}

export const formatLength = (line: LineString): string => {
  const length = getLength(line);
  return length > 100 ? `${(length / 1000).toFixed(2)} km` : `${length.toFixed(2)} m`;
};

export const formatArea = (polygon: Polygon): string => {
  const area = getArea(polygon);
  return area > 10000 ? `${(area / 1e6).toFixed(2)} km²` : `${area.toFixed(2)} m²`;
};

export const fmt = (v: number, digits = 6) => Number(v.toFixed(digits));

export const lonToUtmZone = (lon: number) => Math.floor((lon + 180) / 6) + 1;
export const isNorthern = (lat: number) => lat >= 0;

// src/utils/mapDataService.js

