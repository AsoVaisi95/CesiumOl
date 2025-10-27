import * as Cesium from "cesium";
import proj4 from "proj4";

export default class MeasurementTool {
  constructor(viewer, options = {}) {
    if (!viewer) throw new Error("viewer is required");
    this.viewer = viewer;
    this.scene = viewer.scene;
    this.canvas = viewer.canvas;
    this._handler = new Cesium.ScreenSpaceEventHandler(this.canvas);

    // Improve picking on terrain/models
    this.scene.globe.depthTestAgainstTerrain = true;

    this.opts = Object.assign(
      {
        clampToSurface: true,
        labelFont: "14px/1.6 Roboto, sans-serif",
        labelColor: Cesium.Color.RED,
        lineColor: Cesium.Color.CYAN,
        pointColor: Cesium.Color.DEEPSKYBLUE.withAlpha(0.9),
        activePointColor: Cesium.Color.LIME.withAlpha(0.95),
        lastPointColor: Cesium.Color.ORANGE.withAlpha(0.95),
        keepResults: true,
        distanceMode: "2D", // "3D" or "2D"
        areaMode: "2D", // "2D" or "3D"
        enablePointInsertion: true, // New option to enable point insertion
        insertionRadius: 15, // Pixel radius for detecting insertion points
      },
      options
    );

    this._mode = null; // 'distance' | 'area' | 'height'
    this._activePoints = [];
    this._entities = [];
    this._pointEntities = [];
    this._liveLabel = null;
    this._finished = false;
    this._isInserting = false;
    this._insertionIndex = -1;
    this._hoveredSegment = null;
    this._insertionPreview = null;

    this._bindEscToCancel();
  }

  // Public API
  startDistance() {
    this._start("distance");
  }
  
  startArea() {
    this._start("area");
  }
  
  startHeight() {
    this._start("height");
  }
  
  cancel() {
    this._teardown(true);
  }

  clearAll() {
    this._teardown(false);
    const rm = [];
    this.viewer.entities.values.forEach((e) => {
      if (e._mtTag === "measurement") rm.push(e);
    });
    rm.forEach((e) => this.viewer.entities.remove(e));
  }

  setKeepResults(flag) {
    this.opts.keepResults = !!flag;
  }

  // New method to enable/disable point insertion
  setPointInsertionEnabled(enabled) {
    this.opts.enablePointInsertion = !!enabled;
  }

  destroy() {
    this._detachHandlers();
    this._handler.destroy();
    window.removeEventListener("keydown", this._keyListener);
  }

  // Internals
  _start(mode) {
    this._teardown(false);
    this._mode = mode;
    this._finished = false;
    this._activePoints = [];
    this._entities = [];
    this._pointEntities = [];
    this._distanceLine = null;
    this._areaPoly = null;
    this._areaEdge = null;
    this._heightLine = null;
    this._isInserting = false;
    this._insertionIndex = -1;

    this._liveLabel = this._addLabel("Click to add points", new Cesium.Cartesian3());

    this._handler.setInputAction(this._onMouseMove, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    this._handler.setInputAction(this._onLeftClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    this._handler.setInputAction(this._finish, Cesium.ScreenSpaceEventType.RIGHT_CLICK);

    this.canvas.style.cursor = "crosshair";
  }

  _finish = () => {
    if (this._finished) return;
    if (this._mode === "distance" && this._activePoints.length < 2) return;
    if (this._mode === "area" && this._activePoints.length < 3) return;
    if (this._mode === "height" && this._activePoints.length < 2) return;
    
    this._finished = true;
    this._isInserting = false;
    
    // Keep label visible and static
    if (this._liveLabel) {
      const now = Cesium.JulianDate.now();
      const text = this._liveLabel.label.text?.getValue ? this._liveLabel.label.text.getValue(now) : this._liveLabel.label.text;
      this._liveLabel.label.text = text; // fix label text
      this._liveLabel._mtTag = "measurement";
      this._liveLabel = null; // drop reference
    }

    // Enable point insertion mode for finished measurements
    if (this.opts.enablePointInsertion && (this._mode === "distance" || this._mode === "area")) {
      this._enablePointInsertionMode();
    } else {
      this._detachHandlers();
      this.canvas.style.cursor = "";
    }

    this.viewer.trackedEntity = undefined;
    this._entities.forEach((e) => (e._mtTag = "measurement"));
    this._pointEntities.forEach((e) => (e._mtTag = "measurement"));
  };

  _enablePointInsertionMode() {
    // Switch to insertion mode
    this._detachHandlers();
    this._handler.setInputAction(this._onInsertionMouseMove, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    this._handler.setInputAction(this._onInsertionClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    this.canvas.style.cursor = "pointer";
    
    // Add instruction label
    if (this._liveLabel) {
      this._liveLabel.label.text = "Click on a segment to insert a point, or press ESC to exit";
    }
  }

  _teardown(removeActive) {
    this._detachHandlers();
    this.canvas.style.cursor = "";
    if (removeActive) {
      this._entities.forEach((e) => this.viewer.entities.remove(e));
      this._pointEntities.forEach((e) => this.viewer.entities.remove(e));
    }
    this._entities = [];
    this._pointEntities = [];
    this._activePoints = [];
    if (this._liveLabel) this.viewer.entities.remove(this._liveLabel);
    if (this._insertionPreview) this.viewer.entities.remove(this._insertionPreview);
    this._liveLabel = null;
    this._insertionPreview = null;
    this._mode = null;
    this._finished = false;
    this._isInserting = false;
    this._distanceLine = null;
    this._areaPoly = null;
    this._areaEdge = null;
    this._heightLine = null;
  }

  _detachHandlers() {
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
  }

  _bindEscToCancel() {
    this._keyListener = (e) => {
      if (e.key === "Escape") {
        if (this._isInserting) {
          this._isInserting = false;
          this._detachHandlers();
          this.canvas.style.cursor = "";
          if (this._insertionPreview) {
            this.viewer.entities.remove(this._insertionPreview);
            this._insertionPreview = null;
          }
        } else {
          this.cancel();
        }
      }
    };
    window.addEventListener("keydown", this._keyListener);
  }

  _onLeftClick = (movement) => {
    const pos = this._pickPosition(movement.position);
    if (!pos) return;

    this._activePoints.push(pos);
    const isLastPoint = this._activePoints.length > 1;
    const isFirstPoint = this._activePoints.length === 1;
    
    const point = this.viewer.entities.add({
      position: pos,
      point: {
        pixelSize: 12,
        color: isFirstPoint ? this.opts.activePointColor : 
               isLastPoint && this._mode !== "height" ? this.opts.lastPointColor : 
               this.opts.pointColor,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        heightReference: this.opts.clampToSurface ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
      },
    });
    
    this._entities.push(point);
    this._pointEntities.push(point);

    // Update colors of previous points
    if (this._pointEntities.length > 2 && this._mode !== "height") {
      // Make previous last point regular color
      const prevLastPoint = this._pointEntities[this._pointEntities.length - 2];
      prevLastPoint.point.color = this.opts.pointColor;
    }

    if (this._mode === "distance") this._updateDistancePreview();
    else if (this._mode === "area") this._updateAreaPreview();
    else if (this._mode === "height" && this._activePoints.length === 2) this._updateHeightPreview();
  };

  _onMouseMove = (movement) => {
    if (!this._mode) return;
    const pos = this._pickPosition(movement.endPosition);
    if (!pos) return;
    if (this._liveLabel) this._liveLabel.position = pos;

    if (this._mode === "distance") this._updateDistancePreview(pos);
    else if (this._mode === "area") this._updateAreaPreview(pos);
    else if (this._mode === "height" && this._activePoints.length === 1) this._updateHeightPreview(pos);
  };

  // New insertion mode handlers
  _onInsertionMouseMove = (movement) => {
    const pos = this._pickPosition(movement.endPosition);
    if (!pos) {
      this._clearInsertionPreview();
      return;
    }

    const insertionPoint = this._findInsertionPoint(movement.endPosition, pos);
    if (insertionPoint) {
      this._showInsertionPreview(insertionPoint.position, insertionPoint.index);
      this.canvas.style.cursor = "crosshair";
    } else {
      this._clearInsertionPreview();
      this.canvas.style.cursor = "pointer";
    }
  };

  _onInsertionClick = (movement) => {
    const pos = this._pickPosition(movement.position);
    if (!pos) return;

    const insertionPoint = this._findInsertionPoint(movement.position, pos);
    if (insertionPoint) {
      this._insertPoint(insertionPoint.position, insertionPoint.index);
    }
  };

  _findInsertionPoint(screenPos, worldPos) {
    const points = this._activePoints;
    if (points.length < 2) return null;

    const endIndex = this._mode === "area" ? points.length : points.length - 1;
    
    for (let i = 0; i < endIndex; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      
      // Project to screen space
      const screen1 = Cesium.SceneTransforms.worldToWindowCoordinates(this.scene, p1);
      const screen2 = Cesium.SceneTransforms.worldToWindowCoordinates(this.scene, p2);
      
      if (!screen1 || !screen2) continue;

      // Calculate distance from click point to line segment
      const dist = this._distanceToSegment(screenPos, screen1, screen2);
      
      if (dist < this.opts.insertionRadius) {
        // Find the insertion point on the 3D line
        const insertPos = this._projectToSegment(worldPos, p1, p2);
        return { position: insertPos, index: i + 1 };
      }
    }
    
    return null;
  }

  _distanceToSegment(point, segStart, segEnd) {
    const A = point.x - segStart.x;
    const B = point.y - segStart.y;
    const C = segEnd.x - segStart.x;
    const D = segEnd.y - segStart.y;

    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    let param = -1;
    
    if (lenSq !== 0) param = dot / lenSq;

    let xx, yy;
    if (param < 0) {
      xx = segStart.x;
      yy = segStart.y;
    } else if (param > 1) {
      xx = segEnd.x;
      yy = segEnd.y;
    } else {
      xx = segStart.x + param * C;
      yy = segStart.y + param * D;
    }

    const dx = point.x - xx;
    const dy = point.y - yy;
    return Math.sqrt(dx * dx + dy * dy);
  }

  _projectToSegment(point, segStart, segEnd) {
    const line = Cesium.Cartesian3.subtract(segEnd, segStart, new Cesium.Cartesian3());
    const toPoint = Cesium.Cartesian3.subtract(point, segStart, new Cesium.Cartesian3());
    
    const lineLength = Cesium.Cartesian3.magnitude(line);
    const lineDir = Cesium.Cartesian3.normalize(line, new Cesium.Cartesian3());
    
    const projLength = Cesium.Cartesian3.dot(toPoint, lineDir);
    const clampedLength = Math.max(0, Math.min(lineLength, projLength));
    
    const projPoint = Cesium.Cartesian3.multiplyByScalar(lineDir, clampedLength, new Cesium.Cartesian3());
    return Cesium.Cartesian3.add(segStart, projPoint, new Cesium.Cartesian3());
  }

  _showInsertionPreview(position, index) {
    if (!this._insertionPreview) {
      this._insertionPreview = this.viewer.entities.add({
        position: position,
        point: {
          pixelSize: 8,
          color: Cesium.Color.YELLOW.withAlpha(0.8),
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 1,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
    } else {
      this._insertionPreview.position = position;
    }
    this._insertionIndex = index;
  }

  _clearInsertionPreview() {
    if (this._insertionPreview) {
      this.viewer.entities.remove(this._insertionPreview);
      this._insertionPreview = null;
    }
    this._insertionIndex = -1;
  }

  _insertPoint(position, index) {
    // Insert the new point into the active points array
    this._activePoints.splice(index, 0, position);
    
    // Create new point entity
    const point = this.viewer.entities.add({
      position: position,
      point: {
        pixelSize: 12,
        color: this.opts.pointColor,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        heightReference: this.opts.clampToSurface ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
      },
    });
    point._mtTag = "measurement";
    this._pointEntities.splice(index, 0, point);

    // Update the geometry
    if (this._mode === "distance") {
      this._updateDistanceGeometry();
    } else if (this._mode === "area") {
      this._updateAreaGeometry();
    }

    // Update last point color
    this._updatePointColors();
    
    // Clear preview
    this._clearInsertionPreview();
    
    console.log(`Point inserted at index ${index}. Total points: ${this._activePoints.length}`);
  }

  _updatePointColors() {
    if (this._mode === "height") return;
    
    this._pointEntities.forEach((entity, i) => {
      if (i === 0) {
        entity.point.color = this.opts.activePointColor; // First point
      } else if (i === this._pointEntities.length - 1) {
        entity.point.color = this.opts.lastPointColor; // Last point
      } else {
        entity.point.color = this.opts.pointColor; // Regular points
      }
    });
  }

  _updateDistanceGeometry() {
    if (this._distanceLine) {
      this._distanceLine.polyline.positions = this._activePoints;
    }
    
    // Update measurements
    const { total, segments } = this.opts.distanceMode === "2D" ? 
      this._compute2DLength(this._activePoints) : 
      this._compute3DLength(this._activePoints);

    if (this._liveLabel) {
      this._liveLabel.label.text = `Total: ${this._formatMeters(total)}\nSegments: ${segments.length}\nClick segment to insert point`;
      // Position label at the last point
      if (this._activePoints.length > 0) {
        this._liveLabel.position = this._activePoints[this._activePoints.length - 1];
      }
    }
  }

  _updateAreaGeometry() {
    if (this._areaPoly) {
      this._areaPoly.polygon.hierarchy = new Cesium.PolygonHierarchy(this._activePoints);
    }

    // Update measurements
    const area = this._compute2DArea(this._activePoints);
    const perimeter = this.opts.distanceMode === "2D" ? 
      this._compute2DLength(this._activePoints.concat([this._activePoints[0]])).total : 
      this._compute3DLength(this._activePoints.concat([this._activePoints[0]])).total;

    if (this._liveLabel) {
      this._liveLabel.label.text = `Area: ${this._formatArea(area)}\nPerimeter: ${this._formatMeters(perimeter)}\nVertices: ${this._activePoints.length}\nClick segment to insert point`;
      // Position label at centroid
      const centroid = this._computeCentroid(this._activePoints);
      if (centroid) {
        this._liveLabel.position = centroid;
      }
    }
  }

  _computeCentroid(points) {
    if (points.length === 0) return null;
    
    const sum = points.reduce((acc, point) => {
      return Cesium.Cartesian3.add(acc, point, acc);
    }, new Cesium.Cartesian3(0, 0, 0));
    
    return Cesium.Cartesian3.divideByScalar(sum, points.length, new Cesium.Cartesian3());
  }

  _pickPosition(windowPosition) {
    const { scene } = this;
    let cartesian;
    if (scene.pickPositionSupported) {
      cartesian = scene.pickPosition(windowPosition);
      if (Cesium.defined(cartesian)) return cartesian;
    }
    return scene.camera.pickEllipsoid(windowPosition, scene.globe.ellipsoid) || null;
  }

  _addLabel(text, position) {
    const label = this.viewer.entities.add({
      position,
      label: {
        text,
        font: this.opts.labelFont,
        fillColor: this.opts.labelColor,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        outlineWidth: 2,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, -12),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    this._entities.push(label);
    return label;
  }

  _addPolyline(positions) {
    const pl = this.viewer.entities.add({
      polyline: {
        positions,
        width: 3,
        material: this.opts.lineColor,
        clampToGround: this.opts.clampToSurface,
        depthFailMaterial: this.opts.lineColor.withAlpha(0.5),
      },
    });
    this._entities.push(pl);
    return pl;
  }

  _addPolygon(positions) {
    const poly = this.viewer.entities.add({
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(positions),
        material: this.opts.lineColor.withAlpha(0.2),
        outline: true,
        outlineColor: this.opts.lineColor,
        heightReference: this.opts.clampToSurface ? Cesium.HeightReference.CLAMP_TO_GROUND : Cesium.HeightReference.NONE,
      },
    });
    this._entities.push(poly);
    return poly;
  }

  // --- Distance Updates ---
  _updateDistancePreview(cursorPos) {
    const pts = this._activePoints.slice();
    if (cursorPos) pts.push(cursorPos);
    if (pts.length < 2) {
      this._liveLabel.label.text = "Click to add points";
      return;
    }

    if (!this._distanceLine) this._distanceLine = this._addPolyline(pts);
    else this._distanceLine.polyline.positions = pts;

    const { total, segments } = this.opts.distanceMode === "2D" ? this._compute2DLength(pts) : this._compute3DLength(pts);

    this._liveLabel.label.text = `Total: ${this._formatMeters(total)}\n${segments.length > 0 ? `Last: ${this._formatMeters(segments[segments.length - 1])}` : ""}\nRight-click to finish`;
  }

  _compute3DLength(positions) {
    let total = 0;
    const segs = [];
    for (let i = 1; i < positions.length; i++) {
      const d = Cesium.Cartesian3.distance(positions[i - 1], positions[i]);
      segs.push(d);
      total += d;
    }
    return { total, segments: segs };
  }

  _compute2DLength(positions) {
    const ellipsoid = Cesium.Ellipsoid.WGS84;
    let total = 0;
    const segs = [];
    for (let i = 1; i < positions.length; i++) {
      const c0 = ellipsoid.cartesianToCartographic(positions[i - 1]);
      const c1 = ellipsoid.cartesianToCartographic(positions[i]);
      const d = Cesium.Cartesian3.distance(
        ellipsoid.cartographicToCartesian(new Cesium.Cartographic(c0.longitude, c0.latitude, 0)), 
        ellipsoid.cartographicToCartesian(new Cesium.Cartographic(c1.longitude, c1.latitude, 0))
      );
      segs.push(d);
      total += d;
    }
    return { total, segments: segs };
  }

  // --- Area Updates ---
  _updateAreaPreview(cursorPos) {
    const pts = this._activePoints.slice();
    if (cursorPos) pts.push(cursorPos);
    if (pts.length < 3) {
      this._liveLabel.label.text = `Vertices: ${pts.length} (need 3+)`;
      if (!this._areaEdge) this._areaEdge = this._addPolyline(pts);
      else this._areaEdge.polyline.positions = pts;
      return;
    }

    if (!this._areaPoly) this._areaPoly = this._addPolygon(pts);
    else this._areaPoly.polygon.hierarchy = new Cesium.PolygonHierarchy(pts);

    const area = this._compute2DArea(pts);
    const perimeter = this.opts.distanceMode === "2D" ? 
      this._compute2DLength(pts.concat([pts[0]])).total : 
      this._compute3DLength(pts.concat([pts[0]])).total;

    this._liveLabel.label.text = `Area: ${this._formatArea(area)}\nPerimeter: ${this._formatMeters(perimeter)}\nVertices: ${pts.length}\nRight-click to finish`;
  }

  _compute3DArea(pts) {
    // Using Newell's method for polygon area in 3D
    let normal = new Cesium.Cartesian3();
    for (let i = 0; i < pts.length; i++) {
      const current = pts[i];
      const next = pts[(i + 1) % pts.length];
      normal.x += (current.y - next.y) * (current.z + next.z);
      normal.y += (current.z - next.z) * (current.x + next.x);
      normal.z += (current.x - next.x) * (current.y + next.y);
    }
    const area = Cesium.Cartesian3.magnitude(normal) / 2;
    return area;
  }

  /**
   * Compute 2D area using UTM projection (good for small polygons like houses)
   */
  _compute2DArea(cartesians) {
    if (cartesians.length < 3) return 0;

    const ellipsoid = Cesium.Ellipsoid.WGS84;
    const cartographics = cartesians.map((c) => ellipsoid.cartesianToCartographic(c));

    // Use centroid of polygon to detect proper UTM zone
    const avgLon = cartographics.reduce((s, c) => s + Cesium.Math.toDegrees(c.longitude), 0) / cartographics.length;
    const avgLat = cartographics.reduce((s, c) => s + Cesium.Math.toDegrees(c.latitude), 0) / cartographics.length;

    const projWGS84 = "EPSG:4326";
    const projUTM = this._getUTMZone(avgLon, avgLat);

    // Project points to UTM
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

  /**
   * Detect proper UTM zone for given lon/lat
   */
  _getUTMZone(longitude, latitude) {
    const zone = Math.floor((longitude + 180) / 6) + 1;
    const hemisphere = latitude >= 0 ? "+north" : "+south";
    return `+proj=utm +zone=${zone} ${hemisphere} +datum=WGS84 +units=m +no_defs`;
  }

  // --- Height ---
  _updateHeightPreview(cursorPos) {
    const pts = this._activePoints.slice();
    if (cursorPos) pts.push(cursorPos);
    if (pts.length < 2) {
      this._liveLabel.label.text = "Pick second point";
      return;
    }
    const a = pts[0];
    const b = pts[1];
    const ellipsoid = Cesium.Ellipsoid.WGS84;
    const ac = ellipsoid.cartesianToCartographic(a);
    const bc = ellipsoid.cartesianToCartographic(b);
    const dh = (bc.height || 0) - (ac.height || 0);
    const aPrime = ellipsoid.cartographicToCartesian(new Cesium.Cartographic(ac.longitude, ac.latitude, bc.height || 0));
    
    if (!this._heightLine) this._heightLine = this._addPolyline([a, aPrime, b]);
    else this._heightLine.polyline.positions = [a, aPrime, b];

    const horizontal = Cesium.Cartesian3.distance(aPrime, b);
    const slant = Cesium.Cartesian3.distance(a, b);

    this._liveLabel.label.text = `Δh: ${this._formatMeters(dh)}\nHorizontal: ${this._formatMeters(horizontal)}\n3D: ${this._formatMeters(slant)}`;
  }

  _formatMeters(m) {
    const v = Math.abs(m);
    if (v >= 1000) return `${(m / 1000).toFixed(2)} km`;
    if (v >= 1) return `${m.toFixed(2)} m`;
    return `${(m * 100).toFixed(1)} cm`;
  }

  _formatArea(a) {
    if (a >= 1e6) return `${(a / 1e6).toFixed(2)} km²`;
    if (a >= 1e4) return `${a.toFixed(0)} m²`;
    return `${a.toFixed(2)} m²`;
  }
}