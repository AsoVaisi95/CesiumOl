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
        keepResults: true,
        distanceMode: "2D", // "3D" or "2D"
        areaMode: "2D", // "2D" or "3D"
      },
      options
    );

    this._mode = null; // 'distance' | 'area' | 'height'
    this._activePoints = [];
    this._entities = [];
    this._liveLabel = null;
    this._finished = false;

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
    this._distanceLine = null;
    this._areaPoly = null;
    this._areaEdge = null;
    this._heightLine = null;

    this._liveLabel = this._addLabel("Click to add points", new Cesium.Cartesian3());

    this._handler.setInputAction(this._onMouseMove, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    this._handler.setInputAction(this._onLeftClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    this._handler.setInputAction(this._finish, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    // this._handler.setInputAction(this._finish, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

    this.canvas.style.cursor = "crosshair";
  }

  _finish = () => {
    if (this._finished) return;
    if (this._mode === "distance" && this._activePoints.length < 2) return;
    if (this._mode === "area" && this._activePoints.length < 3) return;
    if (this._mode === "height" && this._activePoints.length < 2) return;
    
    this._finished = true;
    // Keep label visible and static
    if (this._liveLabel) {
      const now = Cesium.JulianDate.now();
      const text = this._liveLabel.label.text?.getValue ? this._liveLabel.label.text.getValue(now) : this._liveLabel.label.text;
      this._liveLabel.label.text = text; // fix label text
      this._liveLabel._mtTag = "measurement";
      this._liveLabel = null; // drop reference
    }

    this._detachHandlers();
    this.canvas.style.cursor = "";
    this.viewer.trackedEntity = undefined;
    this._entities.forEach((e) => (e._mtTag = "measurement"));
  };

  _teardown(removeActive) {
    this._detachHandlers();
    this.canvas.style.cursor = "";
    if (removeActive) this._entities.forEach((e) => this.viewer.entities.remove(e));
    this._entities = [];
    this._activePoints = [];
    if (this._liveLabel) this.viewer.entities.remove(this._liveLabel);
    this._liveLabel = null;
    this._mode = null;
    this._finished = false;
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
      if (e.key === "Escape") this.cancel();
    };
    window.addEventListener("keydown", this._keyListener);
  }

  _onLeftClick = (movement) => {
    const pos = this._pickPosition(movement.position);
    if (!pos) return;

    this._activePoints.push(pos);
    const point = this.viewer.entities.add({
      position: pos,
      point: {
        pixelSize: 10,
        color: this._activePoints.length === 1 ? this.opts.activePointColor : this.opts.pointColor,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 1,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    this._entities.push(point);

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
        width: 2,
        material: this.opts.lineColor,
        clampToGround: false,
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

    this._liveLabel.label.text = `Total: ${this._formatMeters(total)}\n${segments.length > 0 ? `Last: ${this._formatMeters(segments[segments.length - 1])}` : ""}`;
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
      const d = Cesium.Cartesian3.distance(ellipsoid.cartographicToCartesian(new Cesium.Cartographic(c0.longitude, c0.latitude, 0)), ellipsoid.cartographicToCartesian(new Cesium.Cartographic(c1.longitude, c1.latitude, 0)));
      segs.push(d);
      total += d;
    }
    return { total, segments: segs };
  }

  // --- Area Updates ---
  // _updateAreaPreview(cursorPos) {
  //   const pts = this._activePoints.slice();
  //   if (cursorPos) pts.push(cursorPos);
  //   if (pts.length < 3) {
  //     // this._liveLabel.label.text = `Vertices: ${pts.length}`;
  //     if (!this._areaEdge) this._areaEdge = this._addPolyline(pts);
  //     else this._areaEdge.polyline.positions = pts;
  //     return;
  //   }

  //   if (!this._areaPoly) this._areaPoly = this._addPolygon(pts);
  //   else this._areaPoly.polygon.hierarchy = new Cesium.PolygonHierarchy(pts);

  //   const area2D = this._compute2DArea(pts); // UTM-based accurate small area
  //   const area3D = this._compute3DArea(pts); // Newell’s method
  //   const perimeter = this._compute3DLength(pts.concat([pts[0]])).total;

  //   this._liveLabel.label.text = `2D Area: ${this._formatArea(area2D)}\n` + `3D Area: ${this._formatArea(area3D)}\n` + `Perimeter: ${this._formatMeters(perimeter)}`;
  // }

  _updateAreaPreview(cursorPos) {
    const pts = this._activePoints.slice();
    if (cursorPos) pts.push(cursorPos);
    if (pts.length < 3) {
      this._liveLabel.label.text = `Vertices: ${pts.length}`;
      if (!this._areaEdge) this._areaEdge = this._addPolyline(pts);
      else this._areaEdge.polyline.positions = pts;
      return;
    }

    if (!this._areaPoly) this._areaPoly = this._addPolygon(pts);
    else this._areaPoly.polygon.hierarchy = new Cesium.PolygonHierarchy(pts);

    const area = this._compute2DArea(pts);
    console.log("area", area);

    const perimeter = this.opts.distanceMode === "2D" ? this._compute2DLength(pts.concat([pts[0]])).total : this._compute3DLength(pts.concat([pts[0]])).total;

    this._liveLabel.label.text = `Local Area: ${this._formatArea(area * 0.9996)}\n Area: ${this._formatArea(area)}\nPerimeter: ${this._formatMeters(perimeter)}`;
  }

  _compute3DArea(pts) {
    // Using Newell's method for polygon area in 3D
    let normal = new Cesium.Cartesian3();
    let centroid = new Cesium.Cartesian3();
    for (let i = 0; i < pts.length; i++) {
      const current = pts[i];
      const next = pts[(i + 1) % pts.length];
      normal.x += (current.y - next.y) * (current.z + next.z);
      normal.y += (current.z - next.z) * (current.x + next.x);
      normal.z += (current.x - next.x) * (current.y + next.y);
      centroid.x += current.x;
      centroid.y += current.y;
      centroid.z += current.z;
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

  _angleAtVertex(prev, center, next) {
    const vPrev = this._toUnitVec(prev);
    const vCenter = this._toUnitVec(center);
    const vNext = this._toUnitVec(next);
    const a = Cesium.Cartesian3.cross(vCenter, vPrev, new Cesium.Cartesian3());
    const b = Cesium.Cartesian3.cross(vCenter, vNext, new Cesium.Cartesian3());
    Cesium.Cartesian3.normalize(a, a);
    Cesium.Cartesian3.normalize(b, b);
    let dot = Cesium.Cartesian3.dot(a, b);
    dot = Math.min(1, Math.max(-1, dot));
    return Math.acos(dot);
  }

  _toUnitVec(cartographic) {
    const lon = cartographic.longitude;
    const lat = cartographic.latitude;
    const x = Math.cos(lat) * Math.cos(lon);
    const y = Math.cos(lat) * Math.sin(lon);
    const z = Math.sin(lat);
    return new Cesium.Cartesian3(x, y, z);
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
