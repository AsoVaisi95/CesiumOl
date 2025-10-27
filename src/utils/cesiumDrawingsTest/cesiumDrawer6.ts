/*
  Modular Cesium Drawing Manager
  - Split into: types, PickHelper, SnapEngine, IDrawingTool, tools (Point, Polyline, Polygon, Circle, Rectangle), and CesiumDrawingManager
  - Supports picking on terrain & 3D models (scene.pickPosition when available), ellipsoid fallback
  - Snapping engine with vertex/edge/grid snapping (adapted from your original implementation)
  - Each tool manages its own ScreenSpaceEventHandler so tools are isolated and can be started/stopped independently

  Usage:
    const manager = new CesiumDrawingManager(viewer, (drawn) => console.log('created', drawn));
    manager.start('point');
    manager.setSnapSettings({ enabled: true });
    manager.destroy();
*/

import * as Cesium from "cesium";

/***********************
 * Types
 ***********************/
export type DrawingMode = "none" | "point" | "polyline" | "polygon" | "circle" | "rectangle";
export type MeasureMode = "none" | "distance" | "area" | "height";

export type DrawnEntity = {
  id: string;
  type: DrawingMode | MeasureMode;
  entity: Cesium.Entity;
  measurement?: { value: number; unit: string; label: string };
};

export interface SnapSettings {
  enabled: boolean;
  tolerance: number; // pixels
  snapToVertices: boolean;
  snapToEdges: boolean;
  snapToGrid: boolean;
  snapToIntersections: boolean;
  gridSize: number; // meters
  showSnapIndicator: boolean;
}

export interface SnapResult {
  position: Cesium.Cartesian3;
  type: "vertex" | "edge" | "grid" | "intersection" | "none";
  entity?: Cesium.Entity;
}

/***********************
 * IDrawingTool
 ***********************/
export interface IDrawingTool {
  start(): void;
  stop(): void;
  finish?(): void;
  isActive(): boolean;
}

/***********************
 * PickHelper: encapsulate picking logic
 ***********************/
// --- Drawing Helpers ---
// _pickPosition(windowPosition) {
//     const { scene } = this;
//     let cartesian;
//     if (scene.pickPositionSupported) {
//       cartesian = scene.pickPosition(windowPosition);
//       if (Cesium.defined(cartesian)) return cartesian;
//     }
//     return (
//       scene.camera.pickEllipsoid(windowPosition, scene.globe.ellipsoid) || null
//     );
//   }
export class PickHelper {
  constructor(private viewer: Cesium.Viewer) {}

  // Returns a Cartesian3 or null
  pickPosition(screenPos: Cesium.Cartesian2): Cesium.Cartesian3 | null {
    const scene = this.viewer.scene;

    // Try to pick an object (tileset, model, primitive)
    const picked = scene.pick(screenPos);

    if (picked) {
      // If depth is supported, get the precise 3D position on the surface
      if (scene.pickPositionSupported) {
        const pos = scene.pickPosition(screenPos);
        if (pos) return pos;
      }
    }

    // Fallback: pick on terrain or ellipsoid
    if (scene.globe) {
      const cartesian = this.viewer.camera.pickEllipsoid(screenPos, scene.globe.ellipsoid);
      if (cartesian) return cartesian;
    }

    return null;
  }
}

/***********************
 * SnapEngine
 * - Provides findSnap(screenPos) -> SnapResult
 * - Provides show/hide of a snap indicator entity when desired
 ***********************/
export class SnapEngine {
  private snapIndicator: Cesium.Entity | null = null;

  constructor(private viewer: Cesium.Viewer, public settings: SnapSettings) {}

  setSettings(settings: Partial<SnapSettings>) {
    this.settings = { ...this.settings, ...settings };
  }

  getSettings(): SnapSettings {
    return { ...this.settings };
  }

  // Main entry
  findSnap(screenPos: Cesium.Cartesian3): SnapResult {
    if (!this.settings.enabled) {
      const fallback = this.viewer.camera.pickEllipsoid(screenPos, this.viewer.scene.globe.ellipsoid);
      return { position: fallback || new Cesium.Cartesian3(), type: "none" };
    }

    const tolerance = this.settings.tolerance;
    let best: SnapResult | null = null;
    let minDist = tolerance;

    // fallback world position
    const worldPos = this.viewer.camera.pickEllipsoid(screenPos, this.viewer.scene.globe.ellipsoid);
    if (!worldPos) return { position: new Cesium.Cartesian3(), type: "none" };

    // Vertex snap
    if (this.settings.snapToVertices) {
      const v = this.findVertexSnap(screenPos, tolerance);
      if (v && v.distance < minDist) {
        minDist = v.distance;
        best = { position: v.position, type: "vertex", entity: v.entity };
      }
    }

    // Edge snap (if no vertex found)
    if (this.settings.snapToEdges && !best) {
      const e = this.findEdgeSnap(screenPos, tolerance);
      if (e && e.distance < minDist) {
        minDist = e.distance;
        best = { position: e.position, type: "edge", entity: e.entity };
      }
    }

    // Grid snap (lowest priority)
    if (this.settings.snapToGrid && !best) {
      const grid = this.findGridSnap(worldPos);
      if (grid) {
        const gridScreen = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, grid);
        if (gridScreen && Cesium.Cartesian2.distance(screenPos, gridScreen) < tolerance) {
          best = { position: grid, type: "grid" };
        }
      }
    }

    const result = best || { position: worldPos, type: "none" };

    if (this.settings.showSnapIndicator) this.createSnapIndicator(result.position, result.type);

    return result;
  }

  private createSnapIndicator(pos: Cesium.Cartesian3, snapType: string) {
    if (!this.settings.showSnapIndicator) return;
    this.removeSnapIndicator();

    let size = 12;
    let color = Cesium.Color.LIME;
    switch (snapType) {
      case "vertex":
        color = Cesium.Color.CYAN;
        size = 14;
        break;
      case "edge":
        color = Cesium.Color.YELLOW;
        size = 12;
        break;
      case "grid":
        color = Cesium.Color.MAGENTA;
        size = 10;
        break;
      case "intersection":
        color = Cesium.Color.RED;
        size = 16;
        break;
    }

    this.snapIndicator = this.viewer.entities.add({
      position: pos,
      point: {
        pixelSize: size,
        color: color.withAlpha(0.9),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  }

  private removeSnapIndicator() {
    if (this.snapIndicator) {
      this.viewer.entities.remove(this.snapIndicator);
      this.snapIndicator = null;
    }
  }

  // --- Vertex & Edge snapping helpers (adapted & simplified) ---
  private findVertexSnap(screenPos: Cesium.Cartesian2, tolerance: number) {
    let closest: {
      position: Cesium.Cartesian3;
      distance: number;
      entity: Cesium.Entity;
    } | null = null;
    const entities = this.viewer.entities.values;

    for (const entity of entities) {
      // Skip our temporary indicator
      if (entity === this.snapIndicator) continue;

      try {
        const vertices: Cesium.Cartesian3[] = [];

        if (entity.position) {
          const pos = entity.position.getValue(this.viewer.clock.currentTime);
          if (pos) vertices.push(pos);
        }

        if (entity.polyline && entity.polyline.positions) {
          const arr = entity.polyline.positions.getValue(this.viewer.clock.currentTime);
          if (arr && Array.isArray(arr)) vertices.push(...arr);
        }

        if (entity.polygon && entity.polygon.hierarchy) {
          const h = entity.polygon.hierarchy.getValue(this.viewer.clock.currentTime);
          if (h instanceof Cesium.PolygonHierarchy && Array.isArray(h.positions)) vertices.push(...h.positions);
          else if (Array.isArray(h)) vertices.push(...(h as unknown as Cesium.Cartesian3[]));
        }

        if (entity.rectangle && entity.rectangle.coordinates) {
          const rect = entity.rectangle.coordinates.getValue(this.viewer.clock.currentTime);
          if (rect) {
            const corners = [
              Cesium.Cartesian3.fromRadians(rect.west, rect.south),
              Cesium.Cartesian3.fromRadians(rect.east, rect.south),
              Cesium.Cartesian3.fromRadians(rect.east, rect.north),
              Cesium.Cartesian3.fromRadians(rect.west, rect.north),
            ];
            vertices.push(...corners);
          }
        }

        for (const v of vertices) {
          const screen = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, v);
          if (!screen) continue;
          const dist = Cesium.Cartesian2.distance(screenPos, screen);
          if (dist < tolerance && (closest === null || dist < closest.distance)) {
            closest = { position: v, distance: dist, entity };
          }
        }
      } catch (e) {
        // ignore entity extraction errors
      }
    }

    return closest;
  }

  private findEdgeSnap(screenPos: Cesium.Cartesian2, tolerance: number) {
    let closest: {
      position: Cesium.Cartesian3;
      distance: number;
      entity: Cesium.Entity;
    } | null = null;
    const entities = this.viewer.entities.values;

    for (const entity of entities) {
      if (entity === this.snapIndicator) continue;
      try {
        let edgePositions: Cesium.Cartesian3[] = [];

        if (entity.polyline && entity.polyline.positions) {
          const arr = entity.polyline.positions.getValue(this.viewer.clock.currentTime);
          if (arr && Array.isArray(arr)) edgePositions = arr;
        } else if (entity.polygon && entity.polygon.hierarchy) {
          const h = entity.polygon.hierarchy.getValue(this.viewer.clock.currentTime);
          if (h instanceof Cesium.PolygonHierarchy && Array.isArray(h.positions))
            edgePositions = [...h.positions, h.positions[0]];
          else if (Array.isArray(h))
            edgePositions = [...(h as unknown as Cesium.Cartesian3[]), (h as unknown as Cesium.Cartesian3[])[0]];
        } else if (entity.rectangle && entity.rectangle.coordinates) {
          const rect = entity.rectangle.coordinates.getValue(this.viewer.clock.currentTime);
          if (rect) {
            edgePositions = [
              Cesium.Cartesian3.fromRadians(rect.west, rect.south),
              Cesium.Cartesian3.fromRadians(rect.east, rect.south),
              Cesium.Cartesian3.fromRadians(rect.east, rect.north),
              Cesium.Cartesian3.fromRadians(rect.west, rect.north),
              Cesium.Cartesian3.fromRadians(rect.west, rect.south),
            ];
          }
        }

        for (let i = 0; i < edgePositions.length - 1; i++) {
          const start = edgePositions[i];
          const end = edgePositions[i + 1];
          const closestPoint = this.getClosestPointOnSegment(screenPos, start, end);
          if (!closestPoint) continue;
          const screen = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, closestPoint);
          if (!screen) continue;
          const dist = Cesium.Cartesian2.distance(screenPos, screen);
          if (dist < tolerance && (closest === null || dist < closest.distance)) {
            closest = { position: closestPoint, distance: dist, entity };
          }
        }
      } catch (e) {
        // ignore
      }
    }

    return closest;
  }

  private getClosestPointOnSegment(
    screenPos: Cesium.Cartesian2,
    start: Cesium.Cartesian3,
    end: Cesium.Cartesian3
  ): Cesium.Cartesian3 | null {
    try {
      const s = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, start);
      const e = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, end);
      if (!s || !e) return null;

      const line = Cesium.Cartesian2.subtract(e, s, new Cesium.Cartesian2());
      const pt = Cesium.Cartesian2.subtract(screenPos, s, new Cesium.Cartesian2());
      const lineLenSq = Cesium.Cartesian2.magnitudeSquared(line);
      if (lineLenSq === 0) return start;

      const t = Math.max(0, Math.min(1, Cesium.Cartesian2.dot(pt, line) / lineLenSq));
      return Cesium.Cartesian3.lerp(start, end, t, new Cesium.Cartesian3());
    } catch (e) {
      return null;
    }
  }

  private findGridSnap(worldPos: Cesium.Cartesian3): Cesium.Cartesian3 | null {
    try {
      const carto = Cesium.Cartographic.fromCartesian(worldPos);
      const grid = this.settings.gridSize;
      const earthRadius = 6371000;
      const meterToDeg = 1 / ((earthRadius * Math.PI) / 180);
      const gridDeg = grid * meterToDeg;
      const snappedLon = Math.round(carto.longitude / gridDeg) * gridDeg;
      const snappedLat = Math.round(carto.latitude / gridDeg) * gridDeg;
      return Cesium.Cartesian3.fromRadians(snappedLon, snappedLat, carto.height);
    } catch (e) {
      return null;
    }
  }

  destroy() {
    this.removeSnapIndicator();
  }
}

/***********************
 * BaseTool: common utilities for tools
 ***********************/
abstract class BaseTool implements IDrawingTool {
  protected handler: Cesium.ScreenSpaceEventHandler | null = null;
  protected active = false;

  constructor(protected viewer: Cesium.Viewer, protected pick: PickHelper, protected snap: SnapEngine) {}

  abstract start(): void;
  abstract stop(): void;
  isActive() {
    return this.active;
  }

  protected createHandler() {
    if (this.handler) this.handler.destroy();
    this.handler = new Cesium.ScreenSpaceEventHandler(this.viewer.scene.canvas);
  }

  protected destroyHandler() {
    if (this.handler) {
      this.handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
      this.handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
      this.handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
      this.handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
      this.handler.destroy();
      this.handler = null;
    }
  }

  protected addVisiblePoint(position: Cesium.Cartesian3, isTemporary = true): Cesium.Entity {
    return this.viewer.entities.add({
      position: position,
      point: {
        pixelSize: isTemporary ? 8 : 10,
        color: isTemporary ? Cesium.Color.ORANGE.withAlpha(0.9) : Cesium.Color.YELLOW,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        // heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  }

  protected saveToLocalStorage(
    id: string,
    type: DrawingMode,
    coordinates: Cesium.Cartesian3[] | Cesium.Cartesian3,
    additionalData?: any
  ) {
    try {
      // Convert Cartesian3 to EPSG:4326
      const toLonLat = (c: Cesium.Cartesian3) => {
        const carto = Cesium.Cartographic.fromCartesian(c);
        return {
          lon: Cesium.Math.toDegrees(carto.longitude),
          lat: Cesium.Math.toDegrees(carto.latitude),
          height: carto.height,
        };
      };

      const serializableCoords = Array.isArray(coordinates) ? coordinates.map(toLonLat) : toLonLat(coordinates);

      const drawingData = {
        id,
        type,
        coordinates: serializableCoords,
        timestamp: new Date().toISOString(),
        ...additionalData,
      };

      // Get existing drawings
      const existingData = localStorage.getItem("cesium_drawings");
      const drawings = existingData ? JSON.parse(existingData) : [];

      // Add new drawing
      drawings.push(drawingData);

      // Save back to localStorage
      localStorage.setItem("cesium_drawings", JSON.stringify(drawings));

      console.log("Drawing saved to localStorage (EPSG:4326):", drawingData);
    } catch (error) {
      console.error("Failed to save to localStorage:", error);
    }
  }
}

/***********************
 * PointTool
 ***********************/
export class PointTool extends BaseTool {
  private dynamicPoint: Cesium.Entity | null = null;
  private onCreated: (entity: DrawnEntity) => void;

  constructor(viewer: Cesium.Viewer, pick: PickHelper, snap: SnapEngine, onCreated: (entity: DrawnEntity) => void) {
    super(viewer, pick, snap);
    this.onCreated = onCreated;
  }

  start() {
    this.active = true;
    this.createHandler();

    this.handler!.setInputAction((click: any) => {
      const snap = this.snap.findSnap(click.position);
      // console.log("snappppp point ", snap);
      // console.log("pickkkkkk point", this.pick.pickPosition(click.position));

      //   const pos = snap?.position || this.pick.pickPosition(click.position);
      const pos = this.pick.pickPosition(click.position);

      if (!pos) return;

      const entity = this.viewer.entities.add({
        position: pos,
        point: { pixelSize: 12, color: Cesium.Color.YELLOW },
        label: {
          text: "Point",
          font: "12pt sans-serif",
          pixelOffset: new Cesium.Cartesian2(0, -30),
        },
      });
      this.saveToLocalStorage(entity.id, "point", pos);

      this.onCreated({ id: entity.id, type: "point", entity });
      this.stop();
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler!.setInputAction((move: any) => {
      const snap = this.snap.findSnap(move.endPosition);
      const pos = snap?.position || this.pick.pickPosition(move.endPosition);
      if (!pos) return;

      if (!this.dynamicPoint) {
        this.dynamicPoint = this.addVisiblePoint(pos, true);
      } else {
        this.dynamicPoint.position = new Cesium.ConstantPositionProperty(pos);
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  }

  stop() {
    this.active = false;
    if (this.dynamicPoint) {
      this.viewer.entities.remove(this.dynamicPoint);
      this.dynamicPoint = null;
    }
    this.destroyHandler();
  }
}

/***********************
 * PolylineTool
 ***********************/
export class PolylineTool extends BaseTool {
  private points: Cesium.Cartesian3[] = [];
  private dynamicEntity: Cesium.Entity | null = null;
  private tempPoints: Cesium.Entity[] = [];
  private onCreated: (entity: DrawnEntity) => void;

  constructor(viewer: Cesium.Viewer, pick: PickHelper, snap: SnapEngine, onCreated: (entity: DrawnEntity) => void) {
    super(viewer, pick, snap);
    this.onCreated = onCreated;
  }

  start() {
    this.active = true;
    this.createHandler();


    this.handler!.setInputAction((click: any) => {
      // const snap = this.snap.findSnap(click.position);

      // const pos = snap?.position || this.pick.pickPosition(click.position);
      const pos = this.pick.pickPosition(click.position);

      if (!pos) return;

      this.points.push(pos);
      this.tempPoints.push(this.addVisiblePoint(pos));

      if (!this.dynamicEntity) {
        this.dynamicEntity = this.viewer.entities.add({
          polyline: {
            positions: new Cesium.CallbackProperty(() => this.points, false),
            width: 3,
            clampToGround: false,
            material: Cesium.Color.CYAN,
          },
        });
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler!.setInputAction((move: any) => {
      const snap = this.snap.findSnap(move.endPosition);
      // console.log("ssssnaaa::::", snap);

      const pos = snap?.position || this.pick.pickPosition(move.endPosition);
      if (!pos) return;

      // dynamic rendering
      if (this.points.length > 0 && this.dynamicEntity && this.dynamicEntity.polyline) {
        const arr = [...this.points, pos];
        // Replace callback's function by creating a new callback property is simpler
        (this.dynamicEntity.polyline.positions as any) = new Cesium.CallbackProperty(() => arr, false);
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    // finish on double click
    this.handler!.setInputAction(() => {
      if (this.points.length > 1) this.finish();
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  }

  finish() {
    // create final entity
    const entity = this.viewer.entities.add({
      polyline: {
        positions: this.points,
        width: 3,
        clampToGround: false,
        material: Cesium.Color.CYAN,
      },
    });
    this.saveToLocalStorage(entity.id, "polyline", this.points);

    this.onCreated({ id: entity.id, type: "polyline", entity });
    this.cleanup();
    this.stop();
  }

  stop() {
    this.active = false;
    this.cleanup();
    this.destroyHandler();
  }

  private cleanup() {
    this.tempPoints.forEach((p) => this.viewer.entities.remove(p));
    this.tempPoints = [];
    if (this.dynamicEntity) {
      this.viewer.entities.remove(this.dynamicEntity);
      this.dynamicEntity = null;
    }
    this.points = [];
  }
}

/***********************
 * PolygonTool
 ***********************/
export class PolygonTool extends BaseTool {
  private points: Cesium.Cartesian3[] = [];
  private dynamicEntity: Cesium.Entity | null = null;
  private tempPoints: Cesium.Entity[] = [];
  private onCreated: (entity: DrawnEntity) => void;

  constructor(viewer: Cesium.Viewer, pick: PickHelper, snap: SnapEngine, onCreated: (entity: DrawnEntity) => void) {
    super(viewer, pick, snap);
    this.onCreated = onCreated;
  }

  start() {
    this.active = true;
    this.createHandler();

    this.handler!.setInputAction((click: any) => {
      // const snap = this.snap.findSnap(click.position);
      //   const pos = snap?.position || this.pick.pickPosition(click.position);
      const pos = this.pick.pickPosition(click.position);

      if (!pos) return;

      this.points.push(pos);
      this.tempPoints.push(this.addVisiblePoint(pos));

      if (!this.dynamicEntity) {
        this.dynamicEntity = this.viewer.entities.add({
          polygon: {
            hierarchy: new Cesium.CallbackProperty(() => new Cesium.PolygonHierarchy(this.points), false),
            material: Cesium.Color.BLUE.withAlpha(0.5),
            outline: true,
            outlineColor: Cesium.Color.BLUE,
          },
        });
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler!.setInputAction((move: any) => {
      // const snap = this.snap.findSnap(move.endPosition);
      //   const pos = snap?.position || this.pick.pickPosition(move.endPosition);
      const pos = this.pick.pickPosition(move.endPosition);

      if (!pos) return;

      if (this.points.length > 0 && this.dynamicEntity && this.dynamicEntity.polygon) {
        const arr = [...this.points, pos];
        (this.dynamicEntity.polygon.hierarchy as any) = new Cesium.CallbackProperty(
          () => new Cesium.PolygonHierarchy(arr),
          false
        );
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    this.handler!.setInputAction(() => {
      if (this.points.length > 2) this.finish();
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  }

  finish() {
    const entity = this.viewer.entities.add({
      polygon: {
        hierarchy: this.points,
        material: Cesium.Color.BLUE.withAlpha(0.5),
        outline: true,
        outlineColor: Cesium.Color.BLUE,
      },
    });
    this.saveToLocalStorage(entity.id, "polygon", this.points);

    this.onCreated({ id: entity.id, type: "polygon", entity });
    this.cleanup();
    this.stop();
  }

  stop() {
    this.active = false;
    this.cleanup();
    this.destroyHandler();
  }

  private cleanup() {
    this.tempPoints.forEach((p) => this.viewer.entities.remove(p));
    this.tempPoints = [];
    if (this.dynamicEntity) {
      this.viewer.entities.remove(this.dynamicEntity);
      this.dynamicEntity = null;
    }
    this.points = [];
  }
}

/***********************
 * CircleTool
 ***********************/
export class CircleTool extends BaseTool {
  private center: Cesium.Cartesian3 | null = null;
  private radius = 0;
  private dynamicEntity: Cesium.Entity | null = null;
  private centerPointEntity: Cesium.Entity | null = null;
  private onCreated: (entity: DrawnEntity) => void;

  constructor(viewer: Cesium.Viewer, pick: PickHelper, snap: SnapEngine, onCreated: (entity: DrawnEntity) => void) {
    super(viewer, pick, snap);
    this.onCreated = onCreated;
  }

  start() {
    this.active = true;
    this.createHandler();

    this.handler!.setInputAction((click: any) => {
      const snap = this.snap.findSnap(click.position);
      const pos = snap?.position || this.pick.pickPosition(click.position);
      if (!pos) return;

      if (!this.center) {
        this.center = pos;
        this.centerPointEntity = this.addVisiblePoint(pos);

        this.dynamicEntity = this.viewer.entities.add({
          position: this.center,
          ellipse: {
            semiMinorAxis: new Cesium.CallbackProperty(() => this.radius, false),
            semiMajorAxis: new Cesium.CallbackProperty(() => this.radius, false),
            material: Cesium.Color.RED.withAlpha(0.5),
            outline: true,
            outlineColor: Cesium.Color.RED,
          },
        });
      } else {
        this.finish();
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler!.setInputAction((move: any) => {
      const snap = this.snap.findSnap(move.endPosition);
      const pos = snap?.position || this.pick.pickPosition(move.endPosition);
      if (!pos || !this.center) return;

      this.radius = Cesium.Cartesian3.distance(this.center, pos);
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  }

  finish() {
    if (!this.center) return;
    const entity = this.viewer.entities.add({
      position: this.center,
      ellipse: {
        semiMinorAxis: this.radius,
        semiMajorAxis: this.radius,
        material: Cesium.Color.RED.withAlpha(0.5),
        outline: true,
        outlineColor: Cesium.Color.RED,
      },
    });
    this.onCreated({ id: entity.id, type: "circle", entity });
    this.cleanup();
    this.stop();
  }

  stop() {
    this.active = false;
    this.cleanup();
    this.destroyHandler();
  }

  private cleanup() {
    if (this.centerPointEntity) {
      this.viewer.entities.remove(this.centerPointEntity);
      this.centerPointEntity = null;
    }
    if (this.dynamicEntity) {
      this.viewer.entities.remove(this.dynamicEntity);
      this.dynamicEntity = null;
    }
    this.center = null;
    this.radius = 0;
  }
}

/***********************
 * RectangleTool
 ***********************/
export class RectangleTool extends BaseTool {
  private startPoint: Cesium.Cartesian3 | null = null;
  private dynamicEntity: Cesium.Entity | null = null;
  private startPointEntity: Cesium.Entity | null = null;
  private onCreated: (entity: DrawnEntity) => void;

  constructor(viewer: Cesium.Viewer, pick: PickHelper, snap: SnapEngine, onCreated: (entity: DrawnEntity) => void) {
    super(viewer, pick, snap);
    this.onCreated = onCreated;
  }

  start() {
    this.active = true;
    this.createHandler();

    this.handler!.setInputAction((click: any) => {
      const snap = this.snap.findSnap(click.position);
      const pos = snap?.position || this.pick.pickPosition(click.position);
      if (!pos) return;

      if (!this.startPoint) {
        this.startPoint = pos;
        this.startPointEntity = this.addVisiblePoint(pos);
      } else {
        this.finish(pos);
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler!.setInputAction((move: any) => {
      const snap = this.snap.findSnap(move.endPosition);
      const pos = snap?.position || this.pick.pickPosition(move.endPosition);
      if (!pos) return;

      if (this.startPoint) {
        const startCart = Cesium.Cartographic.fromCartesian(this.startPoint!);
        const endCart = Cesium.Cartographic.fromCartesian(pos);
        const rect = Cesium.Rectangle.fromCartographicArray([startCart, endCart]);

        if (!this.dynamicEntity) {
          this.dynamicEntity = this.viewer.entities.add({
            rectangle: {
              coordinates: new Cesium.CallbackProperty(() => rect, false),
              material: Cesium.Color.GREEN.withAlpha(0.5),
              outline: true,
              outlineColor: Cesium.Color.GREEN,
            },
          });
        } else {
          (this.dynamicEntity.rectangle!.coordinates as any) = new Cesium.CallbackProperty(() => rect, false);
        }
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  }

  private finish(end: Cesium.Cartesian3) {
    if (!this.startPoint) return;
    const startCart = Cesium.Cartographic.fromCartesian(this.startPoint);
    const endCart = Cesium.Cartographic.fromCartesian(end);
    const rect = Cesium.Rectangle.fromCartographicArray([startCart, endCart]);

    const entity = this.viewer.entities.add({
      rectangle: {
        coordinates: rect,
        material: Cesium.Color.GREEN.withAlpha(0.5),
        outline: true,
        outlineColor: Cesium.Color.GREEN,
      },
    });
    this.onCreated({ id: entity.id, type: "rectangle", entity });

    this.cleanup();
    this.stop();
  }

  stop() {
    this.active = false;
    this.cleanup();
    this.destroyHandler();
  }

  private cleanup() {
    if (this.startPointEntity) {
      this.viewer.entities.remove(this.startPointEntity);
      this.startPointEntity = null;
    }
    if (this.dynamicEntity) {
      this.viewer.entities.remove(this.dynamicEntity);
      this.dynamicEntity = null;
    }
    this.startPoint = null;
  }
}

/***********************
 * CesiumDrawingManager: orchestrates tools
 ***********************/
export default class CesiumDrawingManager {
  private pick: PickHelper;
  private snap: SnapEngine;
  private currentTool: IDrawingTool | null = null;
  private toolInstances: Partial<Record<DrawingMode, IDrawingTool>> = {};

  constructor(
    private viewer: Cesium.Viewer,
    private onEntityCreated: (entity: DrawnEntity) => void,
    snapSettings?: Partial<SnapSettings>
  ) {
    this.pick = new PickHelper(viewer);
    this.snap = new SnapEngine(viewer, {
      enabled: true,
      tolerance: 15,
      snapToVertices: true,
      snapToEdges: true,
      snapToGrid: false,
      snapToIntersections: false,
      gridSize: 100,
      showSnapIndicator: true,
      ...snapSettings,
    });

    // lazy tool creation
  }

  // Start a drawing tool by mode
  start(mode: DrawingMode) {
    this.stop();

    switch (mode) {
      case "point":
        this.ensureTool("point", () => new PointTool(this.viewer, this.pick, this.snap, this.onEntityCreated));
        break;
      case "polyline":
        this.ensureTool("polyline", () => new PolylineTool(this.viewer, this.pick, this.snap, this.onEntityCreated));
        break;
      case "polygon":
        this.ensureTool("polygon", () => new PolygonTool(this.viewer, this.pick, this.snap, this.onEntityCreated));
        break;
      case "circle":
        this.ensureTool("circle", () => new CircleTool(this.viewer, this.pick, this.snap, this.onEntityCreated));
        break;
      case "rectangle":
        // this.ensureTool('rectangle', () => new RectangleTool(this.viewer, this.pick, this.snap, this.onEntityCreated));
        break;
      default:
        return;
    }

    const tool = this.toolInstances[mode] as IDrawingTool;
    tool.start();
    this.currentTool = tool;
  }

  private ensureTool(mode: DrawingMode, create: () => IDrawingTool) {
    if (!this.toolInstances[mode]) this.toolInstances[mode] = create();
  }

  stop() {
    if (this.currentTool) {
      this.currentTool.stop();
      this.currentTool = null;
    }
  }

  setSnapSettings(settings: Partial<SnapSettings>) {
    this.snap.setSettings(settings);
  }

  getSnapSettings(): SnapSettings {
    return this.snap.getSettings();
  }

  toggleSnapping(enabled?: boolean) {
    const s = this.snap.getSettings();
    this.snap.setSettings({
      enabled: enabled === undefined ? !s.enabled : enabled,
    });
    if (!this.snap.getSettings().enabled) this.snap.destroy();
  }

  destroy() {
    // destroy tools
    for (const k in this.toolInstances) {
      try {
        this.toolInstances[k as DrawingMode]?.stop();
      } catch (e) {}
    }
    this.toolInstances = {};
    this.stop();
    this.snap.destroy();
  }
}
