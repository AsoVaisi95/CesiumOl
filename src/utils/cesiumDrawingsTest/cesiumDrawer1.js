import * as Cesium from "cesium";

export default class CesiumDrawingClass {
  constructor(viewer, options = {}) {
    if (!viewer) throw new Error("viewer is required");
    this.viewer = viewer;
    this.scene = viewer.scene;
    this.canvas = viewer.canvas;
    this._handler = new Cesium.ScreenSpaceEventHandler(this.canvas);

    this.opts = Object.assign(
      {
        pointColor: Cesium.Color.YELLOW,
        lineColor: Cesium.Color.ORANGE,
        polyColor: Cesium.Color.BLUE.withAlpha(0.3),
        outlineColor: Cesium.Color.WHITE,
        keepResults: true,
      },
      options
    );

    this._mode = null; // "point" | "polyline" | "polygon" | "circle" | "rectangle" | "square"
    this._activePoints = [];
    this._entities = [];
    this._finished = false;

    this._bindEscToCancel();
  }

  // API
  drawPoint() {
    this._start("point");
  }
  drawPolyline() {
    this._start("polyline");
  }
  drawPolygon() {
    this._start("polygon");
  }
  drawCircle() {
    this._start("circle");
  }
  drawRectangle() {
    this._start("rectangle");
  }
  drawSquare() {
    this._start("square");
  }

  cancel() {
    this._teardown(true);
  }

  clearAll() {
    this._teardown(false);
    const rm = [];
    this.viewer.entities.values.forEach((e) => {
      if (e._dtTag === "drawing") rm.push(e);
    });
    rm.forEach((e) => this.viewer.entities.remove(e));
  }

  destroy() {
    this._detachHandlers();
    this._handler.destroy();
  }

  // --- Internals ---
  _start(mode) {
    this._teardown(false);
    this._mode = mode;
    this._activePoints = [];
    this._entities = [];
    this._finished = false;

    this._handler.setInputAction(
      this._onMouseMove,
      Cesium.ScreenSpaceEventType.MOUSE_MOVE
    );
    this._handler.setInputAction(
      this._onLeftClick,
      Cesium.ScreenSpaceEventType.LEFT_CLICK
    );
    this._handler.setInputAction(
      this._finish,
      Cesium.ScreenSpaceEventType.RIGHT_CLICK
    );
    this._handler.setInputAction(
      this._finish,
      Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK
    );

    this.canvas.style.cursor = "crosshair";
  }

  _finish = () => {
    if (this._finished) return;

    if (this._mode === "polyline" && this._activePoints.length < 2) return;
    if (this._mode === "polygon" && this._activePoints.length < 3) return;
    if (this._mode === "circle" && this._activePoints.length < 2) return;
    if (this._mode === "rectangle" && this._activePoints.length < 2) return;
    if (this._mode === "square" && this._activePoints.length < 2) return;

    this._finished = true;
    this._entities.forEach((e) => (e._dtTag = "drawing"));
    this._detachHandlers();
    this.canvas.style.cursor = "";
  };

  _teardown(removeActive) {
    this._detachHandlers();
    this.canvas.style.cursor = "";
    if (removeActive)
      this._entities.forEach((e) => this.viewer.entities.remove(e));
    this._entities = [];
    this._activePoints = [];
    this._mode = null;
    this._finished = false;
  }

  _detachHandlers() {
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    this._handler.removeInputAction(
      Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK
    );
  }

  _bindEscToCancel() {
    const onKey = (e) => {
      if (e.key === "Escape") this.cancel();
    };
    this._keyListener = onKey;
    window.addEventListener("keydown", onKey);
  }

  // --- Handlers ---
  _onLeftClick = (movement) => {
    const pos = this._pickPosition(movement.position);
    if (!pos) return;
    this._activePoints.push(pos);

    if (this._mode === "point") {
      this._addPoint(pos);
      this._finish();
      return;
    }

    // live previews
    if (this._mode === "polyline") this._updatePolyline();
    if (this._mode === "polygon") this._updatePolygon();
    if (this._mode === "circle" && this._activePoints.length === 2)
      this._updateCircle();
    if (this._mode === "rectangle" && this._activePoints.length === 2)
      this._updateRectangle();
    if (this._mode === "square" && this._activePoints.length === 2)
      this._updateSquare();
  };

  _onMouseMove = (movement) => {
    if (!this._mode || this._finished) return;
    const pos = this._pickPosition(movement.endPosition);
    if (!pos) return;

    if (this._mode === "polyline") this._updatePolyline(pos);
    if (this._mode === "polygon") this._updatePolygon(pos);
    if (this._mode === "circle" && this._activePoints.length === 1)
      this._updateCircle(pos);
    if (this._mode === "rectangle" && this._activePoints.length === 1)
      this._updateRectangle(pos);
    if (this._mode === "square" && this._activePoints.length === 1)
      this._updateSquare(pos);
  };

  // --- Drawing Helpers ---
  _pickPosition(windowPosition) {
    const { scene } = this;
    let cartesian;
    if (scene.pickPositionSupported) {
      cartesian = scene.pickPosition(windowPosition);
      if (Cesium.defined(cartesian)) return cartesian;
    }
    return (
      scene.camera.pickEllipsoid(windowPosition, scene.globe.ellipsoid) || null
    );
  }

  _addPoint(position) {
    const p = this.viewer.entities.add({
      position,
      point: {
        pixelSize: 10,
        color: this.opts.pointColor,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 1,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    this._entities.push(p);
    return p;
  }

  _updatePolyline(cursor) {
    const pts = this._activePoints.slice();
    if (cursor) pts.push(cursor);

    if (!this._polylineEntity) {
      this._polylineEntity = this.viewer.entities.add({
        polyline: {
          positions: pts,
          width: 4,
          material: Cesium.Color.RED,
        },
      });
      this._entities.push(this._polylineEntity);
    } else {
      console.log('sss', pts);
      this._polylineEntity.polyline.positions = pts;
    }
  }

  _updatePolygon(cursor) {
    const pts = this._activePoints.slice();
    if (cursor) pts.push(cursor);

    if (!this._polygonEntity) {
      this._polygonEntity = this.viewer.entities.add({
        polyline: {
          positions: pts,
          material: Cesium.Color.RED,
          width: 4,
        },
      });
      this._entities.push(this._polygonEntity);
    } else {
      console.log('ddd',pts);
      this._polylineEntity.polyline.positions = [...pts, pts[0]];
    }
  }

  _updateCircle(cursor) {
    const [center, edge] = cursor
      ? [this._activePoints[0], cursor]
      : this._activePoints;
    if (!center || !edge) return;

    const radius = Cesium.Cartesian3.distance(center, edge);

    if (!this._circleEntity) {
      this._circleEntity = this.viewer.entities.add({
        position: center,
        ellipse: {
          semiMajorAxis: radius,
          semiMinorAxis: radius,
          material: this.opts.polyColor,
          outline: true,
          outlineColor: this.opts.outlineColor,
        },
      });
      this._entities.push(this._circleEntity);
    } else {
      this._circleEntity.ellipse.semiMajorAxis = radius;
      this._circleEntity.ellipse.semiMinorAxis = radius;
    }
  }

  _updateRectangle(cursor) {
    const [corner1, corner2] = cursor
      ? [this._activePoints[0], cursor]
      : this._activePoints;
    if (!corner1 || !corner2) return;

    const rect = Cesium.Rectangle.fromCartesianArray(
      [corner1, corner2],
      Cesium.Ellipsoid.WGS84
    );

    if (!this._rectEntity) {
      this._rectEntity = this.viewer.entities.add({
        rectangle: {
          coordinates: rect,
          material: this.opts.polyColor,
          outline: true,
          outlineColor: this.opts.outlineColor,
        },
      });
      this._entities.push(this._rectEntity);
    } else {
      this._rectEntity.rectangle.coordinates = rect;
    }
  }

  _updateSquare(cursor) {
    const [corner1, corner2] = cursor
      ? [this._activePoints[0], cursor]
      : this._activePoints;
    if (!corner1 || !corner2) return;

    const ellipsoid = Cesium.Ellipsoid.WGS84;
    const c1 = ellipsoid.cartesianToCartographic(corner1);
    const c2 = ellipsoid.cartesianToCartographic(corner2);

    const dx = c2.longitude - c1.longitude;
    const dy = c2.latitude - c1.latitude;
    const size = Math.max(Math.abs(dx), Math.abs(dy));

    const rect = Cesium.Rectangle.fromRadians(
      c1.longitude,
      c1.latitude,
      c1.longitude + Math.sign(dx) * size,
      c1.latitude + Math.sign(dy) * size
    );

    if (!this._squareEntity) {
      this._squareEntity = this.viewer.entities.add({
        rectangle: {
          coordinates: rect,
          material: this.opts.polyColor,
          outline: true,
          outlineColor: this.opts.outlineColor,
        },
      });
      this._entities.push(this._squareEntity);
    } else {
      this._squareEntity.rectangle.coordinates = rect;
    }
  }
}
