declare module "arcgis-rest-api" {
    export interface Geometry {
      x?: number;
      y?: number;
      rings?: number[][][];
      paths?: number[][][];
      [key: string]: any;
    }
  
    export interface Feature {
      geometry: Geometry;
      attributes: Record<string, any>;
    }
  
    export interface FeatureSet {
      features: Feature[];
    }
  
    export interface SpatialReferenceWkid {
      wkid: number;
    }
  
    export interface Position {
      x: number;
      y: number;
    }
  
    export interface Point extends Geometry {}
    export interface Polyline extends Geometry {}
    export interface Polygon extends Geometry {}
    export interface Multipoint extends Geometry {}
    export interface HasZM {
      hasZ: boolean;
      hasM: boolean;
    }
  }
  