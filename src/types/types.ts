import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";

export interface MatchData {
  filename: string;
  lat: string;
  lon: string;
  alt_m: string;
  yaw_deg: string;
  pitch_deg: string;
  roll_deg: string;
}

export interface ContractData {
  layer: string;
  lon: number;
  lat: number;
  contractID: string;
  company: string;
  data_url: string;
  ortho_url: string;
  raw_files: string[];
  matches: MatchData[];
}

export interface ParsedData {
  type: "geojson" | "kml" | "dxf" | "shapefile" | "kmz";
  data: any;
  filename: string;
  raw?: string;
}

export interface ImportedLayer {
  name: string;
  type: string;
  parsedData?: ParsedData;
  olLayer?: VectorLayer<VectorSource>;
  cesiumDataSource?: any;
  visible: boolean;
}

export interface ProcessResult {
  success: boolean;
  file: string;
  data?: ParsedData;
  olLayer?: VectorLayer<VectorSource>;
  cesiumDataSource?: any;
  error?: string;
}

// Type for stored drawing data
export interface StoredDraw {
  id: string;
  type: "point" | "polyline" | "polygon" | "circle" | "rectangle";
  coordinates: { lon: number; lat: number; height: number }[];
  timestamp?: string;
}
