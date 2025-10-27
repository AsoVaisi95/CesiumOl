import * as Cesium from "cesium";

type DrawingMode =
  | "none"
  | "point"
  | "polyline"
  | "polygon"
  | "circle"
  | "rectangle";
type MeasureMode = "none" | "distance" | "area" | "height";

type DrawnEntity = {
  id: string;
  type: DrawingMode | MeasureMode;
  entity: Cesium.Entity;
  measurement?: {
    value: number;
    unit: string;
    label: string;
  };
};

interface SnapSettings {
  enabled: boolean;
  tolerance: number; // pixels
  snapToVertices: boolean;
  snapToEdges: boolean;
  snapToGrid: boolean;
  snapToIntersections: boolean;
  gridSize: number; // meters
  showSnapIndicator: boolean;
}

interface SnapResult {
  position: Cesium.Cartesian3;
  type: 'vertex' | 'edge' | 'grid' | 'intersection' | 'none';
  entity?: Cesium.Entity;
}

export default class CesiumDrawingManager {
  private viewer: Cesium.Viewer;
  private activePoints: Cesium.Cartesian3[] = [];
  private dynamicEntity: Cesium.Entity | null = null;
  private handler: Cesium.ScreenSpaceEventHandler;
  private onEntityCreated: (entity: DrawnEntity) => void;
  private pointEntities: Cesium.Entity[] = []; // Track intermediate points
  private dynamicPointEntity: Cesium.Entity | null = null; // Moving point
  private snapIndicator: Cesium.Entity | null = null;

  public snapSettings: SnapSettings = {
    enabled: true,
    tolerance: 15, // Increased for better usability
    snapToVertices: true,
    snapToEdges: true,
    snapToGrid: false,
    snapToIntersections: false,
    gridSize: 100, // 100 meters
    showSnapIndicator: true
  };

  constructor(
    viewer: Cesium.Viewer,
    onEntityCreated: (entity: DrawnEntity) => void
  ) {
    this.viewer = viewer;
    this.onEntityCreated = onEntityCreated;
    this.handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  }

  private createSnapIndicator(position: Cesium.Cartesian3, snapType: string): void {
    if (!this.snapSettings.showSnapIndicator) return;

    this.removeSnapIndicator();

    let color = Cesium.Color.LIME;
    let size = 12;
    let symbol = '⊕';

    switch (snapType) {
      case 'vertex':
        color = Cesium.Color.CYAN;
        symbol = '◯';
        size = 14;
        break;
      case 'edge':
        color = Cesium.Color.YELLOW;
        symbol = '⊡';
        size = 12;
        break;
      case 'grid':
        color = Cesium.Color.MAGENTA;
        symbol = '⊞';
        size = 10;
        break;
      case 'intersection':
        color = Cesium.Color.RED;
        symbol = '✕';
        size = 16;
        break;
    }

    this.snapIndicator = this.viewer.entities.add({
      position: position,
      point: {
        pixelSize: size,
        color: color.withAlpha(0.8),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scaleByDistance: new Cesium.NearFarScalar(1.5e2, 1.0, 1.5e7, 0.5),
      },
      label: {
        text: symbol,
        font: '16pt monospace',
        pixelOffset: new Cesium.Cartesian2(0, 0),
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scale: 0.8,
      }
    });
  }

  private removeSnapIndicator(): void {
    if (this.snapIndicator) {
      this.viewer.entities.remove(this.snapIndicator);
      this.snapIndicator = null;
    }
  }

  private findSnapPoint(screenPosition: Cesium.Cartesian2): SnapResult {
    if (!this.snapSettings.enabled) {
      const worldPosition = this.viewer.camera.pickEllipsoid(
        screenPosition,
        this.viewer.scene.globe.ellipsoid
      );
      return {
        position: worldPosition || new Cesium.Cartesian3(),
        type: 'none'
      };
    }

    const tolerance = this.snapSettings.tolerance;
    let bestSnap: SnapResult | null = null;
    let minDistance = tolerance;

    // Get world position for fallback
    const worldPosition = this.viewer.camera.pickEllipsoid(
      screenPosition,
      this.viewer.scene.globe.ellipsoid
    );

    if (!worldPosition) {
      return { position: new Cesium.Cartesian3(), type: 'none' };
    }

    // Snap to vertices (highest priority)
    if (this.snapSettings.snapToVertices) {
      const vertexSnap = this.findVertexSnap(screenPosition, tolerance);
      if (vertexSnap && vertexSnap.distance < minDistance) {
        minDistance = vertexSnap.distance;
        bestSnap = {
          position: vertexSnap.position,
          type: 'vertex',
          entity: vertexSnap.entity
        };
      }
    }

    // Snap to edges (lower priority than vertices)
    if (this.snapSettings.snapToEdges && !bestSnap) {
      const edgeSnap = this.findEdgeSnap(screenPosition, tolerance);
      if (edgeSnap && edgeSnap.distance < minDistance) {
        minDistance = edgeSnap.distance;
        bestSnap = {
          position: edgeSnap.position,
          type: 'edge',
          entity: edgeSnap.entity
        };
      }
    }

    // Snap to grid (lowest priority)
    if (this.snapSettings.snapToGrid && !bestSnap) {
      const gridSnap = this.findGridSnap(worldPosition);
      if (gridSnap) {
        const gridScreenPos = Cesium.SceneTransforms.worldToWindowCoordinates(
          this.viewer.scene,
          gridSnap
        );
        if (gridScreenPos) {
          const distance = Cesium.Cartesian2.distance(screenPosition, gridScreenPos);
          if (distance < tolerance) {
            bestSnap = {
              position: gridSnap,
              type: 'grid'
            };
          }
        }
      }
    }

    return bestSnap || { position: worldPosition, type: 'none' };
  }

  private findVertexSnap(screenPosition: Cesium.Cartesian2, tolerance: number): { position: Cesium.Cartesian3, distance: number, entity: Cesium.Entity } | null {
    let closestVertex: { position: Cesium.Cartesian3, distance: number, entity: Cesium.Entity } | null = null;
    let minDistance = tolerance;

    // Get all entities except temporary ones
    const entities = this.viewer.entities.values.filter(entity => 
      !this.pointEntities.includes(entity) && 
      entity !== this.dynamicPointEntity && 
      entity !== this.snapIndicator &&
      entity !== this.dynamicEntity
    );

    for (const entity of entities) {
      const vertices: Cesium.Cartesian3[] = [];

      try {
        // Extract vertices from different entity types
        if (entity.position) {
          const pos = entity.position.getValue(this.viewer.clock.currentTime);
          if (pos) vertices.push(pos);
        }

        if (entity.polyline?.positions) {
          const positions = entity.polyline.positions.getValue(this.viewer.clock.currentTime);
          if (positions && Array.isArray(positions)) {
            vertices.push(...positions);
          }
        }

        if (entity.polygon?.hierarchy) {
          const hierarchy = entity.polygon.hierarchy.getValue(this.viewer.clock.currentTime);
          if (hierarchy instanceof Cesium.PolygonHierarchy && hierarchy.positions) {
            vertices.push(...hierarchy.positions);
          } else if (Array.isArray(hierarchy)) {
            vertices.push(...hierarchy);
          }
        }

        if (entity.rectangle?.coordinates) {
          const rect = entity.rectangle.coordinates.getValue(this.viewer.clock.currentTime);
          if (rect) {
            // Convert rectangle to corner positions
            const corners = [
              Cesium.Cartesian3.fromRadians(rect.west, rect.south),
              Cesium.Cartesian3.fromRadians(rect.east, rect.south),
              Cesium.Cartesian3.fromRadians(rect.east, rect.north),
              Cesium.Cartesian3.fromRadians(rect.west, rect.north)
            ];
            vertices.push(...corners);
          }
        }

        if (entity.ellipse && entity.position) {
          // For circles/ellipses, we can add some key points
          const center = entity.position.getValue(this.viewer.clock.currentTime);
          if (center) {
            vertices.push(center); // Center point
            // Could add more points like cardinal directions if needed
          }
        }

        // Check distance to each vertex
        for (const vertex of vertices) {
          const screenPos = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, vertex);
          if (screenPos) {
            const distance = Cesium.Cartesian2.distance(screenPosition, screenPos);
            if (distance < minDistance) {
              minDistance = distance;
              closestVertex = { position: vertex, distance, entity };
            }
          }
        }
      } catch (error) {
        // Skip entities that cause errors during vertex extraction
        continue;
      }
    }

    return closestVertex;
  }

  private findEdgeSnap(screenPosition: Cesium.Cartesian2, tolerance: number): { position: Cesium.Cartesian3, distance: number, entity: Cesium.Entity } | null {
    let closestEdge: { position: Cesium.Cartesian3, distance: number, entity: Cesium.Entity } | null = null;
    let minDistance = tolerance;

    // Get all entities except temporary ones
    const entities = this.viewer.entities.values.filter(entity => 
      !this.pointEntities.includes(entity) && 
      entity !== this.dynamicPointEntity && 
      entity !== this.snapIndicator &&
      entity !== this.dynamicEntity
    );

    for (const entity of entities) {
      let edgePositions: Cesium.Cartesian3[] = [];

      try {
        if (entity.polyline?.positions) {
          const positions = entity.polyline.positions.getValue(this.viewer.clock.currentTime);
          if (positions && Array.isArray(positions)) {
            edgePositions = positions;
          }
        } else if (entity.polygon?.hierarchy) {
          const hierarchy = entity.polygon.hierarchy.getValue(this.viewer.clock.currentTime);
          if (hierarchy instanceof Cesium.PolygonHierarchy && hierarchy.positions) {
            edgePositions = [...hierarchy.positions, hierarchy.positions[0]]; // Close the polygon
          } else if (Array.isArray(hierarchy)) {
            edgePositions = [...hierarchy, hierarchy[0]]; // Close the polygon
          }
        } else if (entity.rectangle?.coordinates) {
          const rect = entity.rectangle.coordinates.getValue(this.viewer.clock.currentTime);
          if (rect) {
            // Convert rectangle to corner positions and close it
            const corners = [
              Cesium.Cartesian3.fromRadians(rect.west, rect.south),
              Cesium.Cartesian3.fromRadians(rect.east, rect.south),
              Cesium.Cartesian3.fromRadians(rect.east, rect.north),
              Cesium.Cartesian3.fromRadians(rect.west, rect.north),
              Cesium.Cartesian3.fromRadians(rect.west, rect.south) // Close the rectangle
            ];
            edgePositions = corners;
          }
        }

        // Check each edge segment
        for (let i = 0; i < edgePositions.length - 1; i++) {
          const start = edgePositions[i];
          const end = edgePositions[i + 1];
          
          const closestPoint = this.getClosestPointOnLineSegment(screenPosition, start, end);
          if (closestPoint) {
            const screenPos = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, closestPoint);
            if (screenPos) {
              const distance = Cesium.Cartesian2.distance(screenPosition, screenPos);
              if (distance < minDistance) {
                minDistance = distance;
                closestEdge = { position: closestPoint, distance, entity };
              }
            }
          }
        }
      } catch (error) {
        // Skip entities that cause errors during edge extraction
        continue;
      }
    }

    return closestEdge;
  }

  private getClosestPointOnLineSegment(screenPosition: Cesium.Cartesian2, start: Cesium.Cartesian3, end: Cesium.Cartesian3): Cesium.Cartesian3 | null {
    try {
      // Convert world positions to screen coordinates
      const startScreen = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, start);
      const endScreen = Cesium.SceneTransforms.worldToWindowCoordinates(this.viewer.scene, end);
      
      if (!startScreen || !endScreen) return null;

      // Find closest point on line segment in screen space
      const lineVec = Cesium.Cartesian2.subtract(endScreen, startScreen, new Cesium.Cartesian2());
      const pointVec = Cesium.Cartesian2.subtract(screenPosition, startScreen, new Cesium.Cartesian2());
      
      const lineLengthSq = Cesium.Cartesian2.magnitudeSquared(lineVec);
      if (lineLengthSq === 0) return start;

      const t = Math.max(0, Math.min(1, Cesium.Cartesian2.dot(pointVec, lineVec) / lineLengthSq));
      
      // Interpolate in world space
      return Cesium.Cartesian3.lerp(start, end, t, new Cesium.Cartesian3());
    } catch (error) {
      return null;
    }
  }

  private findGridSnap(worldPosition: Cesium.Cartesian3): Cesium.Cartesian3 | null {
    try {
      const cartographic = Cesium.Cartographic.fromCartesian(worldPosition);
      const gridSize = this.snapSettings.gridSize;
      
      // Convert to a more reasonable grid system
      const earthRadius = 6371000; // meters
      const meterToDegree = 1 / (earthRadius * Math.PI / 180);
      
      const gridSizeDegrees = gridSize * meterToDegree;
      
      const snappedLon = Math.round(cartographic.longitude / gridSizeDegrees) * gridSizeDegrees;
      const snappedLat = Math.round(cartographic.latitude / gridSizeDegrees) * gridSizeDegrees;
      
      return Cesium.Cartesian3.fromRadians(snappedLon, snappedLat, cartographic.height);
    } catch (error) {
      return null;
    }
  }

  private getSnappedPosition(screenPosition: Cesium.Cartesian2): Cesium.Cartesian3 {
    const snapResult = this.findSnapPoint(screenPosition);
    
    if (snapResult.type !== 'none' && this.snapSettings.showSnapIndicator) {
      this.createSnapIndicator(snapResult.position, snapResult.type);
    } else {
      this.removeSnapIndicator();
    }
    
    return snapResult.position;
  }

  private addVisiblePoint(position: Cesium.Cartesian3, isTemporary: boolean = false): Cesium.Entity {
    const point = this.viewer.entities.add({
      position: new Cesium.ConstantPositionProperty(position),
      point: {
        pixelSize: isTemporary ? 8 : 10,
        color: isTemporary ? Cesium.Color.ORANGE.withAlpha(0.8) : Cesium.Color.YELLOW,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scaleByDistance: new Cesium.NearFarScalar(1.5e2, 1.0, 1.5e7, 0.5),
      },
    });

    if (!isTemporary) {
      this.pointEntities.push(point);
    }

    return point;
  }

  private updateDynamicPoint(position: Cesium.Cartesian3) {
    if (this.dynamicPointEntity) {
      this.dynamicPointEntity.position = new Cesium.ConstantPositionProperty(position);
    } else {
      this.dynamicPointEntity = this.addVisiblePoint(position, true);
    }
  }

  private clearTemporaryEntities() {
    // Remove all temporary point entities
    this.pointEntities.forEach(point => {
      this.viewer.entities.remove(point);
    });
    this.pointEntities = [];

    // Remove dynamic point
    if (this.dynamicPointEntity) {
      this.viewer.entities.remove(this.dynamicPointEntity);
      this.dynamicPointEntity = null;
    }

    // Remove dynamic entity
    if (this.dynamicEntity) {
      this.viewer.entities.remove(this.dynamicEntity);
      this.dynamicEntity = null;
    }

    // Remove snap indicator
    this.removeSnapIndicator();
  }

  startDrawing(mode: DrawingMode) {
    this.stopDrawing();
    this.activePoints = [];

    switch (mode) {
      case "point":
        this.drawPoint();
        break;
      case "polyline":
        this.drawPolyline();
        break;
      case "polygon":
        this.drawPolygon();
        break;
      case "circle":
        this.drawCircle();
        break;
      case "rectangle":
        this.drawRectangle();
        break;
    }
  }

  private drawPoint() {
    this.handler.setInputAction((click: any) => {
      const pickedPosition = this.getSnappedPosition(click.position);
      if (!pickedPosition) return;

      const entity = this.viewer.entities.add({
        position: pickedPosition,
        point: {
          pixelSize: 12,
          color: Cesium.Color.YELLOW,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: "Point",
          font: "12pt sans-serif",
          pixelOffset: new Cesium.Cartesian2(0, -40),
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        },
      });

      this.onEntityCreated({
        id: entity.id,
        type: "point",
        entity,
      });

      this.stopDrawing();
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    // Show dynamic point on mouse move
    this.handler.setInputAction((movement: any) => {
      const pickedPosition = this.getSnappedPosition(movement.endPosition);
      if (pickedPosition) {
        this.updateDynamicPoint(pickedPosition);
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  }

  private drawPolyline() {
    this.handler.setInputAction((click: any) => {
      const pickedPosition = this.getSnappedPosition(click.position);
      if (!pickedPosition) return;

      this.activePoints.push(pickedPosition);
      this.addVisiblePoint(pickedPosition); // Add visible point

      if (this.activePoints.length === 1) {
        this.dynamicEntity = this.viewer.entities.add({
          polyline: {
            positions: new Cesium.CallbackProperty(
              () => this.activePoints,
              false
            ),
            width: 3,
            clampToGround: true,
            material: Cesium.Color.CYAN,
          },
        });
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler.setInputAction((movement: any) => {
      if (this.activePoints.length > 0) {
        const pickedPosition = this.getSnappedPosition(movement.endPosition);
        if (pickedPosition) {
          // Update dynamic point
          this.updateDynamicPoint(pickedPosition);

          // Update dynamic line
          const dynamicPoints = [...this.activePoints, pickedPosition];
          if (this.dynamicEntity && this.dynamicEntity.polyline) {
            (this.dynamicEntity.polyline.positions as Cesium.CallbackProperty).setCallback(() => dynamicPoints, false);
          }
        }
      } else {
        // Show potential start point
        const pickedPosition = this.getSnappedPosition(movement.endPosition);
        if (pickedPosition) {
          this.updateDynamicPoint(pickedPosition);
        }
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    this.handler.setInputAction(() => {
      if (this.activePoints.length > 1) {
        this.finishPolyline();
      }
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  }

  private finishPolyline() {
    this.clearTemporaryEntities();

    const entity = this.viewer.entities.add({
      polyline: {
        positions: this.activePoints,
        width: 3,
        clampToGround: true,
        material: Cesium.Color.CYAN,
      },
    });

    this.onEntityCreated({
      id: entity.id,
      type: "polyline",
      entity,
    });

    this.stopDrawing();
  }

  private drawPolygon() {
    this.handler.setInputAction((click: any) => {
      const pickedPosition = this.getSnappedPosition(click.position);
      if (!pickedPosition) return;

      this.activePoints.push(pickedPosition);
      this.addVisiblePoint(pickedPosition); // Add visible point

      if (this.activePoints.length === 1) {
        this.dynamicEntity = this.viewer.entities.add({
          polygon: {
            hierarchy: new Cesium.CallbackProperty(
              () => new Cesium.PolygonHierarchy(this.activePoints),
              false
            ),
            material: Cesium.Color.BLUE.withAlpha(0.5),
            outline: true,
            outlineColor: Cesium.Color.BLUE,
          },
        });
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler.setInputAction((movement: any) => {
      if (this.activePoints.length > 0) {
        const pickedPosition = this.getSnappedPosition(movement.endPosition);
        if (pickedPosition) {
          // Update dynamic point
          this.updateDynamicPoint(pickedPosition);

          // Update dynamic polygon
          const dynamicPoints = [...this.activePoints, pickedPosition];
          if (this.dynamicEntity && this.dynamicEntity.polygon) {
            (this.dynamicEntity.polygon.hierarchy as Cesium.CallbackProperty).setCallback(
              () => new Cesium.PolygonHierarchy(dynamicPoints),
              false
            );
          }
        }
      } else {
        // Show potential start point
        const pickedPosition = this.getSnappedPosition(movement.endPosition);
        if (pickedPosition) {
          this.updateDynamicPoint(pickedPosition);
        }
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    this.handler.setInputAction(() => {
      if (this.activePoints.length > 2) {
        this.finishPolygon();
      }
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  }

  private finishPolygon() {
    this.clearTemporaryEntities();

    const entity = this.viewer.entities.add({
      polygon: {
        hierarchy: this.activePoints,
        material: Cesium.Color.BLUE.withAlpha(0.5),
        outline: true,
        outlineColor: Cesium.Color.BLUE,
      },
    });

    this.onEntityCreated({
      id: entity.id,
      type: "polygon",
      entity,
    });

    this.stopDrawing();
  }

  private drawCircle() {
    let centerPoint: Cesium.Cartesian3 | null = null;
    let radius = 0;

    this.handler.setInputAction((click: any) => {
      const pickedPosition = this.getSnappedPosition(click.position);
      if (!pickedPosition) return;

      if (!centerPoint) {
        centerPoint = pickedPosition;
        this.addVisiblePoint(centerPoint); // Add center point

        this.dynamicEntity = this.viewer.entities.add({
          position: centerPoint,
          ellipse: {
            semiMinorAxis: new Cesium.CallbackProperty(() => radius, false),
            semiMajorAxis: new Cesium.CallbackProperty(() => radius, false),
            material: Cesium.Color.RED.withAlpha(0.5),
            outline: true,
            outlineColor: Cesium.Color.RED,
          },
        });
      } else {
        this.finishCircle(centerPoint, radius);
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler.setInputAction((movement: any) => {
      const pickedPosition = this.getSnappedPosition(movement.endPosition);
      if (pickedPosition) {
        if (centerPoint) {
          radius = Cesium.Cartesian3.distance(centerPoint, pickedPosition);
          this.updateDynamicPoint(pickedPosition); // Show radius point
        } else {
          // Show potential center point
          this.updateDynamicPoint(pickedPosition);
        }
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  }

  private finishCircle(center: Cesium.Cartesian3, radius: number) {
    this.clearTemporaryEntities();

    const entity = this.viewer.entities.add({
      position: center,
      ellipse: {
        semiMinorAxis: radius,
        semiMajorAxis: radius,
        material: Cesium.Color.RED.withAlpha(0.5),
        outline: true,
        outlineColor: Cesium.Color.RED,
      },
    });

    this.onEntityCreated({
      id: entity.id,
      type: "circle",
      entity,
    });

    this.stopDrawing();
  }

  private drawRectangle() {
    let startPoint: Cesium.Cartesian3 | null = null;

    this.handler.setInputAction((click: any) => {
      const pickedPosition = this.getSnappedPosition(click.position);
      if (!pickedPosition) return;

      if (!startPoint) {
        startPoint = pickedPosition;
        this.addVisiblePoint(startPoint); // Add start point
      } else {
        this.finishRectangle(startPoint, pickedPosition);
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    this.handler.setInputAction((movement: any) => {
      const pickedPosition = this.getSnappedPosition(movement.endPosition);
      if (!pickedPosition) return;

      if (startPoint) {
        // Update dynamic point for end position
        this.updateDynamicPoint(pickedPosition);

        const startCartographic = Cesium.Cartographic.fromCartesian(startPoint);
        const endCartographic = Cesium.Cartographic.fromCartesian(pickedPosition);

        if (!this.dynamicEntity) {
          this.dynamicEntity = this.viewer.entities.add({
            rectangle: {
              coordinates: new Cesium.CallbackProperty(() => {
                return Cesium.Rectangle.fromCartographicArray([
                  startCartographic,
                  endCartographic,
                ]);
              }, false),
              material: Cesium.Color.GREEN.withAlpha(0.5),
              outline: true,
              outlineColor: Cesium.Color.GREEN,
            },
          });
        }
      } else {
        // Show potential start point
        this.updateDynamicPoint(pickedPosition);
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  }

  private finishRectangle(start: Cesium.Cartesian3, end: Cesium.Cartesian3) {
    this.clearTemporaryEntities();

    const startCartographic = Cesium.Cartographic.fromCartesian(start);
    const endCartographic = Cesium.Cartographic.fromCartesian(end);
    const rectangle = Cesium.Rectangle.fromCartographicArray([
      startCartographic,
      endCartographic,
    ]);

    const entity = this.viewer.entities.add({
      rectangle: {
        coordinates: rectangle,
        material: Cesium.Color.GREEN.withAlpha(0.5),
        outline: true,
        outlineColor: Cesium.Color.GREEN,
      },
    });

    this.onEntityCreated({
      id: entity.id,
      type: "rectangle",
      entity,
    });

    this.stopDrawing();
  }

  // Public method to configure snapping
  setSnapSettings(settings: Partial<SnapSettings>) {
    this.snapSettings = { ...this.snapSettings, ...settings };
  }

// Public method to toggle snapping on/off
  toggleSnapping(enabled?: boolean) {
    this.snapSettings.enabled = enabled !== undefined ? enabled : !this.snapSettings.enabled;
    if (!this.snapSettings.enabled) {
      this.removeSnapIndicator();
    }
  }

  // Public method to get current snap settings
  getSnapSettings(): SnapSettings {
    return { ...this.snapSettings };
  }

  stopDrawing() {
    this.handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
    this.handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    this.handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    this.handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    
    this.clearTemporaryEntities();
    this.activePoints = [];
  }

  destroy() {
    this.stopDrawing();
    this.handler.destroy();
    this.clearTemporaryEntities();
  }
}