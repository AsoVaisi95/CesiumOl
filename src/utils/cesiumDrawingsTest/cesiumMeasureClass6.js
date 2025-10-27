import * as Cesium from "cesium";
import proj4 from "proj4";

export default class MeasurementTool {
  constructor(viewer, options = {}) {
    if (!viewer) throw new Error("viewer is required");
    this.viewer = viewer;
    this.scene = viewer.scene;
    this.canvas = viewer.canvas;
    this._handler = new Cesium.ScreenSpaceEventHandler(this.canvas);

    this.scene.globe.depthTestAgainstTerrain = true;

    this.opts = Object.assign(
      {
        clampToSurface: true,
        labelFont: "bold 15px/1.5 'Segoe UI', Roboto, Arial, sans-serif",
        labelColor: Cesium.Color.WHITE,
        labelBackgroundColor: Cesium.Color.fromCssColorString("rgba(40, 44, 52, 0.9)"),
        lineColor: Cesium.Color.fromCssColorString("#00D9FF"),
        polygonFillColor: Cesium.Color.fromCssColorString("rgba(0, 217, 255, 0.15)"),
        pointColor: Cesium.Color.fromCssColorString("#00D9FF").withAlpha(0.9),
        activePointColor: Cesium.Color.fromCssColorString("#00FF88").withAlpha(0.95),
        keepResults: true,
        distanceMode: "2D",
        areaMode: "2D",
        defaultLayerName: "Measurements", // 🔹 New: default layer name
      },
      options
    );

    this._mode = null;
    this._activePoints = [];
    this._entities = [];
    this._liveLabel = null;
    this._finished = false;
    this._measurements = [];
    this._currentLayerName = this.opts.defaultLayerName; // 🔹 New: track current layer

    this._bindEscToCancel();
  }

  // 🔹 New: Set layer name for next measurement
  setLayerName(layerName) {
    this._currentLayerName = layerName || this.opts.defaultLayerName;
  }

  // 🔹 New: Get current layer name
  getLayerName() {
    return this._currentLayerName;
  }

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
    this._measurements = [];
  }

  // 🔹 New: Clear measurements by layer name
  clearLayer(layerName) {
    const rm = [];
    this.viewer.entities.values.forEach((e) => {
      if (e._mtTag === "measurement" && e._mtLayerName === layerName) rm.push(e);
    });
    rm.forEach((e) => this.viewer.entities.remove(e));
    this._measurements = this._measurements.filter((m) => m.layerName !== layerName);
  }

  // 🔹 New: Clear measurement by ID
  clearById(id) {
    const rm = [];
    this.viewer.entities.values.forEach((e) => {
      if (e._mtTag === "measurement" && e._mtMeasurementId === id) rm.push(e);
    });
    rm.forEach((e) => this.viewer.entities.remove(e));
    this._measurements = this._measurements.filter((m) => m.id !== id);
  }

  setKeepResults(flag) {
    this.opts.keepResults = !!flag;
  }

  getAllMeasurements() {
    return this._measurements.map((m) => ({
      id: m.id,
      type: m.type,
      layerName: m.layerName, // 🔹 Include layer name
      points: m.points.map((p) => ({
        cartesian: p,
        cartographic: Cesium.Ellipsoid.WGS84.cartesianToCartographic(p),
        longitude: Cesium.Math.toDegrees(Cesium.Ellipsoid.WGS84.cartesianToCartographic(p).longitude),
        latitude: Cesium.Math.toDegrees(Cesium.Ellipsoid.WGS84.cartesianToCartographic(p).latitude),
        height: Cesium.Ellipsoid.WGS84.cartesianToCartographic(p).height,
      })),
      data: m.data,
      timestamp: m.timestamp,
    }));
  }

  // 🔹 New: Get measurements by layer
  getMeasurementsByLayer(layerName) {
    return this.getAllMeasurements().filter((m) => m.layerName === layerName);
  }

  exportAsGeoJSON() {
    const features = this._measurements.map((m) => {
      const coords = m.points.map((p) => {
        const carto = Cesium.Ellipsoid.WGS84.cartesianToCartographic(p);
        return [Cesium.Math.toDegrees(carto.longitude), Cesium.Math.toDegrees(carto.latitude), carto.height || 0];
      });

      let geometry;
      if (m.type === "area") {
        coords.push(coords[0]);
        geometry = { type: "Polygon", coordinates: [coords] };
      } else {
        geometry = { type: "LineString", coordinates: coords };
      }

      return {
        type: "Feature",
        properties: {
          id: m.id, // 🔹 Include ID
          layerName: m.layerName, // 🔹 Include layer name
          measurementType: m.type,
          ...m.data,
          timestamp: m.timestamp,
        },
        geometry,
      };
    });

    return { type: "FeatureCollection", features };
  }

  destroy() {
    this._detachHandlers();
    this._handler.destroy();
    window.removeEventListener("keydown", this._keyListener);
  }

  _start(mode) {
    this._teardown(false);
    this._mode = mode;
    this._finished = false;
    this._activePoints = [];
    this._entities = [];
    this._lastClickTime = 0;

    this._liveLabel = this._addLabel("Click to add points", new Cesium.Cartesian3());

    this._handler.setInputAction(this._onMouseMove, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    this._handler.setInputAction(this._onLeftClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    this._handler.setInputAction(this._finish, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    this._handler.setInputAction(this._onRightClick, Cesium.ScreenSpaceEventType.RIGHT_CLICK);

    this.canvas.style.cursor = "crosshair";
  }

  _onRightClick = () => {
    if (this._activePoints.length === 0 || this._finished) return;
    const lastEntity = this._entities.pop();
    if (lastEntity) this.viewer.entities.remove(lastEntity);
    this._activePoints.pop();

    if (this._mode === "distance") this._updateDistancePreview();
    else if (this._mode === "area") this._updateAreaPreview();
  };

  _finish = () => {
    if (this._finished) return;

    // 🔹 Prevent camera lock on double-click
    this.viewer.scene.screenSpaceCameraController.enableInputs = true;

    this.canvas.style.cursor = "";

    if (this._mode === "distance" && this._activePoints.length < 2) return;
    if (this._mode === "area" && this._activePoints.length < 3) return;
    if (this._mode === "height" && this._activePoints.length < 2) return;

    const n = this._activePoints.length;
    if (n >= 2) {
      const a = this._activePoints[n - 1];
      const b = this._activePoints[n - 2];
      if (Cesium.Cartesian3.distance(a, b) < 0.01) this._activePoints.pop();
    }

    this._finished = true;

    // 🔹 Generate unique ID for this measurement
    const measurementId = Cesium.createGuid();

    if (this._mode === "area" && this._liveLabel) {
      const centroid = this._computeCentroid(this._activePoints);
      this._liveLabel.position = centroid;

      const area = this._compute2DArea(this._activePoints);
      const perimeter =
        this.opts.distanceMode === "2D"
          ? this._compute2DLength(this._activePoints.concat([this._activePoints[0]])).total
          : this._compute3DLength(this._activePoints.concat([this._activePoints[0]])).total;

      this._liveLabel.label.text = `Area: ${this._formatArea(area)}\nPerimeter: ${this._formatMeters(perimeter)}`;

      this._measurements.push({
        id: measurementId,
        type: "area",
        layerName: this._currentLayerName, // 🔹 Add layer name
        points: [...this._activePoints],
        data: { area, perimeter },
        timestamp: new Date().toISOString(),
      });
    }

    if (this._mode === "distance" && this._liveLabel) {
      const { total } = this.opts.distanceMode === "2D" ? this._compute2DLength(this._activePoints) : this._compute3DLength(this._activePoints);

      const totalArea = this.opts.areaMode === "2D" ? this._compute2DArea([...this._activePoints, this._activePoints[0]]) : this._compute3DArea([...this._activePoints, this._activePoints[0]]);

      this._liveLabel.label.text = `محیط: ${this._formatMeters(total)}\nمساحت: ${this._formatArea(totalArea)}`;
      this._liveLabel.position = this._activePoints[this._activePoints.length - 1];

      this._measurements.push({
        id: measurementId,
        type: "distance",
        layerName: this._currentLayerName, // 🔹 Add layer name
        points: [...this._activePoints],
        data: { total, area: totalArea },
        timestamp: new Date().toISOString(),
      });
    }

    if (this._mode === "height" && this._liveLabel) {
      const ellipsoid = Cesium.Ellipsoid.WGS84;
      const a = this._activePoints[0];
      const b = this._activePoints[1];
      const ac = ellipsoid.cartesianToCartographic(a);
      const bc = ellipsoid.cartesianToCartographic(b);
      const dh = (bc.height || 0) - (ac.height || 0);

      this._measurements.push({
        id: measurementId,
        type: "height",
        layerName: this._currentLayerName, // 🔹 Add layer name
        points: [...this._activePoints],
        data: { heightDifference: dh },
        timestamp: new Date().toISOString(),
      });
    }

    // 🔹 Tag all entities with measurement ID and layer name - DO NOT REMOVE THEM
    if (this._liveLabel) {
      this._liveLabel._mtTag = "measurement";
      this._liveLabel._mtMeasurementId = measurementId;
      this._liveLabel._mtLayerName = this._currentLayerName;
      // 🔹 DO NOT set to null - keep the label visible
    }

    this._entities.forEach((e) => {
      e._mtTag = "measurement";
      e._mtMeasurementId = measurementId;
      e._mtLayerName = this._currentLayerName;
    });

    this._detachHandlers();

    // 🔹 Ensure camera is not locked to any entity
    if (this.viewer.trackedEntity) {
      this.viewer.trackedEntity = undefined;
    }

    // 🔹 Re-enable camera controls
    this.viewer.scene.screenSpaceCameraController.enableRotate = true;
    this.viewer.scene.screenSpaceCameraController.enableTranslate = true;
    this.viewer.scene.screenSpaceCameraController.enableZoom = true;
    this.viewer.scene.screenSpaceCameraController.enableTilt = true;
    this.viewer.scene.screenSpaceCameraController.enableLook = true;

    // 🔹 Reset for next measurement without removing current entities
    this._activePoints = [];
    this._entities = [];
    this._liveLabel = null;
    this._distanceLine = null;
    this._areaPoly = null;
    this._areaEdge = null;
    this._heightLine = null;
  };

  _onLeftClick = (movement) => {
    const now = Date.now();
    if (now - this._lastClickTime < 500) {
      return;
    }
    this._lastClickTime = now;

    const pos = this._pickPosition(movement.position);
    if (!pos || this._finished) return;

    this._activePoints.push(pos);
    const point = this.viewer.entities.add({
      position: pos,
      point: {
        pixelSize: 10,
        color: this._activePoints.length === 1 ? this.opts.activePointColor : this.opts.pointColor,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    this._entities.push(point);

    if (this._mode === "distance") this._updateDistancePreview();
    else if (this._mode === "area") this._updateAreaPreview();
    else if (this._mode === "height" && this._activePoints.length === 2) this._updateHeightPreview();
  };

  _teardown(removeActive) {
    this._detachHandlers();
    this.canvas.style.cursor = "";

    // 🔹 Only remove entities if explicitly requested (cancel), not on normal finish
    if (removeActive) {
      this._entities.forEach((e) => this.viewer.entities.remove(e));
      if (this._liveLabel) this.viewer.entities.remove(this._liveLabel);
    }

    this._entities = [];
    this._activePoints = [];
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

  _onMouseMove = (movement) => {
    if (!this._mode || this._finished) return;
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
        backgroundColor: this.opts.labelBackgroundColor,
        showBackground: true,
        backgroundPadding: new Cesium.Cartesian2(10, 8),
        style: Cesium.LabelStyle.FILL,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, -15),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        scaleByDistance: new Cesium.NearFarScalar(1000, 1.0, 50000, 0.6),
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
        clampToGround: false,
        depthFailMaterial: this.opts.lineColor.withAlpha(0.3),
      },
    });
    this._entities.push(pl);
    return pl;
  }

  _addPolygon(positions) {
    const poly = this.viewer.entities.add({
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(positions),
        material: this.opts.polygonFillColor,
        outline: true,
        outlineColor: this.opts.lineColor,
        outlineWidth: 3,
      },
    });
    this._entities.push(poly);
    return poly;
  }

  _updateDistancePreview(cursorPos) {
    const pts = this._activePoints.slice();
    if (cursorPos) pts.push(cursorPos);
    if (pts.length < 2) {
      this._liveLabel.label.text = "Click to add points";
      return;
    }

    if (!this._distanceLine) this._distanceLine = this._addPolyline(pts);
    else this._distanceLine.polyline.positions = [...pts, pts[0]];

    const { total, segments } = this.opts.distanceMode === "2D" ? this._compute2DLength(pts) : this._compute3DLength(pts);

    const totalArea = this.opts.areaMode === "2D" ? this._compute2DArea([...pts, pts[0]]) : this._compute3DArea([...pts, pts[0]]);

    if (cursorPos && segments.length > 0) {
      this._liveLabel.label.text = `Segment: ${this._formatMeters(segments[segments.length - 1])}\nمحیط: ${this._formatMeters(total)}\nمساحت: ${this._formatArea(totalArea)}`;
    } else {
      this._liveLabel.label.text = `Perimeter: ${this._formatMeters(total)}\nArea: ${this._formatArea(totalArea)}`;
    }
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

  _updateAreaPreview(cursorPos) {
    const pts = this._activePoints.slice();
    if (cursorPos) pts.push(cursorPos);

    if (pts.length < 3) {
      this._liveLabel.label.text = `Vertices: ${pts.length}/3`;
      if (!this._areaEdge) this._areaEdge = this._addPolyline(pts);
      else this._areaEdge.polyline.positions = pts;
      return;
    }

    if (!this._areaPoly) this._areaPoly = this._addPolygon(pts);
    else this._areaPoly.polygon.hierarchy = new Cesium.PolygonHierarchy(pts);

    const area = this._compute2DArea(pts);
    const perimeter = this.opts.distanceMode === "2D" ? this._compute2DLength(pts.concat([pts[0]])).total : this._compute3DLength(pts.concat([pts[0]])).total;

    this._liveLabel.label.text = `Area: ${this._formatArea(area)}\nPerimeter: ${this._formatMeters(perimeter)}`;
  }

  _compute3DArea(pts) {
    let normal = new Cesium.Cartesian3();
    for (let i = 0; i < pts.length; i++) {
      const current = pts[i];
      const next = pts[(i + 1) % pts.length];
      normal.x += (current.y - next.y) * (current.z + next.z);
      normal.y += (current.z - next.z) * (current.x + next.x);
      normal.z += (current.x - next.x) * (current.y + next.y);
    }
    return Cesium.Cartesian3.magnitude(normal) / 2;
  }

  _compute2DArea(cartesians) {
    if (cartesians.length < 3) return 0;

    const ellipsoid = Cesium.Ellipsoid.WGS84;
    const cartographics = cartesians.map((c) => ellipsoid.cartesianToCartographic(c));

    const avgLon = cartographics.reduce((s, c) => s + Cesium.Math.toDegrees(c.longitude), 0) / cartographics.length;
    const avgLat = cartographics.reduce((s, c) => s + Cesium.Math.toDegrees(c.latitude), 0) / cartographics.length;

    const projWGS84 = "EPSG:4326";
    const projUTM = this._getUTMZone(avgLon, avgLat);

    const points2D = cartographics.map((c) => {
      const lon = Cesium.Math.toDegrees(c.longitude);
      const lat = Cesium.Math.toDegrees(c.latitude);
      const [x, y] = proj4(projWGS84, projUTM, [lon, lat]);
      return { x, y };
    });

    let area = 0;
    for (let i = 0; i < points2D.length; i++) {
      const j = (i + 1) % points2D.length;
      area += points2D[i].x * points2D[j].y - points2D[j].x * points2D[i].y;
    }
    return Math.abs(area / 2.0);
  }

  _computeCentroid(cartesians) {
    if (cartesians.length === 0) return new Cesium.Cartesian3();

    const sum = cartesians.reduce((acc, pt) => {
      return Cesium.Cartesian3.add(acc, pt, acc);
    }, new Cesium.Cartesian3());

    return Cesium.Cartesian3.divideByScalar(sum, cartesians.length, new Cesium.Cartesian3());
  }

  _getUTMZone(longitude, latitude) {
    const zone = Math.floor((longitude + 180) / 6) + 1;
    const hemisphere = latitude >= 0 ? "+north" : "+south";
    return `+proj=utm +zone=${zone} ${hemisphere} +datum=WGS84 +units=m +no_defs`;
  }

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

    this._liveLabel.label.text = `Δh: ${this._formatMeters(dh)}\nHorizontal: ${this._formatMeters(horizontal)}\nSlant: ${this._formatMeters(slant)}`;
  }

  _formatMeters(m) {
    const v = Math.abs(m);
    if (v >= 1000) return `${(m / 1000).toFixed(3)} km`;
    if (v >= 1) return `${m.toFixed(2)} m`;
    return `${(m * 100).toFixed(1)} cm`;
  }

  _formatArea(a) {
    if (a >= 1e6) return `${(a / 1e6).toFixed(4)} km²`;
    if (a >= 1e4) return `${(a / 1e4).toFixed(4)} ha`;
    if (a >= 1) return `${a.toFixed(2)} m²`;
    return `${(a * 1e4).toFixed(2)} cm²`;
  }
}
