declare module "topojson-specification" {
    export interface Topology {
      type: "Topology";
      objects: Record<string, any>;
      arcs: any[];
    }
    export interface GeometryCollection {
      type: "GeometryCollection";
      geometries: any[];
    }
    export interface GeometryObject {
      type: string;
      coordinates?: any;
      arcs?: any;
    }
    export interface Point extends GeometryObject {}
    export interface MultiPoint extends GeometryObject {}
    export interface LineString extends GeometryObject {}
    export interface MultiLineString extends GeometryObject {}
    export interface Polygon extends GeometryObject {}
    export interface MultiPolygon extends GeometryObject {}
  }
  