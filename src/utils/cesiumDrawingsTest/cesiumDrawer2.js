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
        selectedColor: Cesium.Color.CYAN,
        snapColor: Cesium.Color.RED,
        snapDistance: 1, // pixels
        keepResults: true,
      },
      options
    );

    this._mode = null; // "point" | "polyline" | "polygon" | "circle" | "rectangle" | "square" | "select" | "edit"
    this._activePoints = [];
    this._entities = [];
    this._finished = false;
    
    // Selection and editing
    this._selectedEntity = null;
    this._selectedVertices = [];
    this._editingEntity = null;
    this._snapPoint = null;
    this._snapEntity = null;
    
    // Storage for all drawn entities
    this._drawnEntities = [];

    this._bindEscToCancel();
  }

  // API - Drawing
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

  // API - Selection
  selectMode() {
    this._start("select");
  }

  getSelectedEntity() {
    return this._selectedEntity;
  }

  selectEntity(entity) {
    this._clearSelection();
    this._selectedEntity = entity;
    this._highlightEntity(entity, true);
  }

  clearSelection() {
    this._clearSelection();
  }

  // API - Editing
  editMode() {
    if (!this._selectedEntity) {
      console.warn("No entity selected for editing");
      return;
    }
    this._start("edit");
  }

  // API - Delete
  deleteSelected() {
    if (!this._selectedEntity) return false;
    
    const index = this._drawnEntities.indexOf(this._selectedEntity);
    if (index > -1) {
      this._drawnEntities.splice(index, 1);
    }
    
    this.viewer.entities.remove(this._selectedEntity);
    this._selectedEntity = null;
    return true;
  }

  deleteAll() {
    this._drawnEntities.forEach(entity => {
      this.viewer.entities.remove(entity);
    });
    this._drawnEntities = [];
    this._clearSelection();
  }

  // API - Utility
  getAllDrawnEntities() {
    return [...this._drawnEntities];
  }

  cancel() {
    this._teardown(true);
  }

  clearAll() {
    this.deleteAll();
    this._teardown(false);
  }

  destroy() {
    this._detachHandlers();
    this._handler.destroy();
    if (this._keyListener) {
      window.removeEventListener("keydown", this._keyListener);
    }
  }

  // --- Internals ---
  _start(mode) {
    this._teardown(false);
    this._mode = mode;
    this._activePoints = [];
    this._entities = [];
    this._finished = false;

    if (mode === "select") {
      this._setupSelectionHandlers();
    } else if (mode === "edit") {
      this._setupEditHandlers();
    } else {
      this._setupDrawingHandlers();
    }

    this.canvas.style.cursor = mode === "select" ? "pointer" : "crosshair";
  }

  _setupDrawingHandlers() {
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
  }

  _setupSelectionHandlers() {
    this._handler.setInputAction(
      this._onSelectClick,
      Cesium.ScreenSpaceEventType.LEFT_CLICK
    );
  }

  _setupEditHandlers() {
    this._createEditVertices();
    this._handler.setInputAction(
      this._onEditMouseMove,
      Cesium.ScreenSpaceEventType.MOUSE_MOVE
    );
    this._handler.setInputAction(
      this._onEditLeftClick,
      Cesium.ScreenSpaceEventType.LEFT_CLICK
    );
    this._handler.setInputAction(
      this._onEditRightClick,
      Cesium.ScreenSpaceEventType.RIGHT_CLICK
    );
  }

  _finish = () => {
    if (this._finished) return;

    if (this._mode === "polyline" && this._activePoints.length < 2) return;
    if (this._mode === "polygon" && this._activePoints.length < 3) return;
    if (this._mode === "circle" && this._activePoints.length < 2) return;
    if (this._mode === "rectangle" && this._activePoints.length < 2) return;
    if (this._mode === "square" && this._activePoints.length < 2) return;

    this._finished = true;
    this._entities.forEach((e) => {
      e._dtTag = "drawing";
      e._drawingType = this._mode;
      e._originalPositions = this._activePoints.slice();
      this._drawnEntities.push(e);
    });
    this._detachHandlers();
    this.canvas.style.cursor = "";
  };

  _teardown(removeActive) {
    this._detachHandlers();
    this._clearSnapPoint();
    this._clearEditVertices();
    this.canvas.style.cursor = "";
    
    if (removeActive) {
      this._entities.forEach((e) => this.viewer.entities.remove(e));
    }
    
    this._entities = [];
    this._activePoints = [];
    this._mode = null;
    this._finished = false;
    this._editingEntity = null;
  }

  _detachHandlers() {
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
    this._handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
  }

  _bindEscToCancel() {
    const onKey = (e) => {
      if (e.key === "Escape") {
        if (this._mode === "edit") {
          this._finishEdit();
        } else {
          this.cancel();
        }
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        this.deleteSelected();
      }
    };
    this._keyListener = onKey;
    window.addEventListener("keydown", onKey);
  }

  // --- Selection Handlers ---
  _onSelectClick = (click) => {
    const picked = this.scene.pick(click.position);
    if (picked && picked.id && picked.id._dtTag === "drawing") {
      this.selectEntity(picked.id);
    } else {
      this._clearSelection();
    }
  };

  _clearSelection() {
    if (this._selectedEntity) {
      this._highlightEntity(this._selectedEntity, false);
      this._selectedEntity = null;
    }
  }

  _highlightEntity(entity, highlight) {
    const color = highlight ? this.opts.selectedColor : this.opts.outlineColor;
    
    if (entity.polyline) {
      entity.polyline.material = highlight ? color : this.opts.lineColor;
    }
    if (entity.polygon) {
      entity.polygon.outlineColor = color;
    }
    if (entity.ellipse) {
      entity.ellipse.outlineColor = color;
    }
    if (entity.rectangle) {
      entity.rectangle.outlineColor = color;
    }
  }

  // --- Edit Handlers ---
  _createEditVertices() {
    if (!this._selectedEntity) return;
    
    this._clearEditVertices();
    this._editingEntity = this._selectedEntity;
    
    const positions = this._getEntityPositions(this._selectedEntity);
    if (!positions) return;

    positions.forEach((pos, index) => {
      const vertex = this.viewer.entities.add({
        position: pos,
        point: {
          pixelSize: 8,
          color: this.opts.selectedColor,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        _dtTag: "editVertex",
        _vertexIndex: index,
        _parentEntity: this._selectedEntity,
      });
      this._selectedVertices.push(vertex);
    });
  }

  _clearEditVertices() {
    this._selectedVertices.forEach(vertex => {
      this.viewer.entities.remove(vertex);
    });
    this._selectedVertices = [];
  }

  _onEditMouseMove = (movement) => {
    this._updateSnapPoint(movement.endPosition);
  };

  _onEditLeftClick = (click) => {
    const picked = this.scene.pick(click.position);
    
    if (picked && picked.id && picked.id._dtTag === "editVertex") {
      this._startDragVertex(picked.id, click.position);
    } else {
      this._finishEdit();
    }
  };

  _onEditRightClick = (click) => {
    const picked = this.scene.pick(click.position);
    
    if (picked && picked.id && picked.id._dtTag === "editVertex") {
      // Delete vertex (if more than minimum required)
      this._deleteVertex(picked.id);
    }
  };

  _startDragVertex(vertex, startPosition) {
    const dragHandler = new Cesium.ScreenSpaceEventHandler(this.canvas);
    
    dragHandler.setInputAction((movement) => {
      const newPos = this._getSnapPosition(movement.endPosition) || 
                     this._pickPosition(movement.endPosition);
      if (newPos) {
        vertex.position = newPos;
        this._updateEntityFromVertices();
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    dragHandler.setInputAction(() => {
      dragHandler.destroy();
    }, Cesium.ScreenSpaceEventType.LEFT_UP);
  }

  _deleteVertex(vertex) {
    const index = vertex._vertexIndex;
    const parentEntity = vertex._parentEntity;
    const positions = this._getEntityPositions(parentEntity);
    
    if (positions && positions.length > 3) { // Keep minimum 3 for polygon
      positions.splice(index, 1);
      this._setEntityPositions(parentEntity, positions);
      this._createEditVertices(); // Recreate vertices
    }
  }

  _updateEntityFromVertices() {
    if (!this._editingEntity) return;
    
    const positions = this._selectedVertices.map(v => v.position._value || v.position);
    this._setEntityPositions(this._editingEntity, positions);
  }

  _finishEdit() {
    this._clearEditVertices();
    this._clearSnapPoint();
    this._editingEntity = null;
    this.selectMode();
  }

  // --- Snapping ---
  _updateSnapPoint(windowPosition) {
    this._clearSnapPoint();
    
    const snapResult = this._findSnapPoint(windowPosition);
    if (snapResult) {
      this._snapPoint = this.viewer.entities.add({
        position: snapResult.position,
        point: {
          pixelSize: 6,
          color: this.opts.snapColor,
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 1,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        _dtTag: "snapPoint",
      });
    }
  }

  _findSnapPoint(windowPosition) {
    const snapDistance = this.opts.snapDistance;
    let closestPoint = null;
    let closestDistance = snapDistance;

    // Check all drawn entities for snap points
    this._drawnEntities.forEach(entity => {
      if (entity === this._editingEntity) return; // Don't snap to self
      
      const positions = this._getEntityPositions(entity);
      if (!positions) return;

      positions.forEach(pos => {
        const screenPos = Cesium.SceneTransforms.wgs84ToWindowCoordinates(
          this.scene, pos
        );
        if (!screenPos) return;

        const distance = Cesium.Cartesian2.distance(windowPosition, screenPos);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestPoint = { position: pos, distance };
        }
      });
    });

    return closestPoint;
  }

  _getSnapPosition(windowPosition) {
    const snapResult = this._findSnapPoint(windowPosition);
    return snapResult ? snapResult.position : null;
  }

  _clearSnapPoint() {
    if (this._snapPoint) {
      this.viewer.entities.remove(this._snapPoint);
      this._snapPoint = null;
    }
  }

  // --- Entity Position Helpers ---
  _getEntityPositions(entity) {
    if (entity.polyline) {
      return entity.polyline.positions._value || entity.polyline.positions;
    }
    if (entity.polygon) {
      return entity.polygon.hierarchy._value.positions || entity.polygon.hierarchy.positions;
    }
    // For circles, rectangles, etc., you'd need to extract positions differently
    return null;
  }

  _setEntityPositions(entity, positions) {
    if (entity.polyline) {
      entity.polyline.positions = positions;
    }
    if (entity.polygon) {
      entity.polygon.hierarchy = positions;
    }
  }

  // --- Original Drawing Handlers ---
  _onLeftClick = (movement) => {
    const snapPos = this._getSnapPosition(movement.position);
    const pos = snapPos || this._pickPosition(movement.position);
    if (!pos) return;
    
    this._activePoints.push(pos);

    if (this._mode === "point") {
      this._addPoint(pos);
      this._finish();
      return;
    }

    // Live previews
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
    
    this._updateSnapPoint(movement.endPosition);
    
    const snapPos = this._getSnapPosition(movement.endPosition);
    const pos = snapPos || this._pickPosition(movement.endPosition);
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
          material: this.opts.lineColor,
        },
      });
      this._entities.push(this._polylineEntity);
    } else {
      this._polylineEntity.polyline.positions = pts;
    }
  }

  _updatePolygon(cursor) {
    const pts = this._activePoints.slice();
    if (cursor) pts.push(cursor);

    if (!this._polygonEntity) {
      // Use polyline for polygon preview, close the loop
      this._polygonEntity = this.viewer.entities.add({
        polyline: {
          positions: [...pts, pts[0]], // Close the polygon
          material: this.opts.lineColor,
          width: 4,
          clampToGround: true,
        },
      });
      this._entities.push(this._polygonEntity);
    } else {
      // Always close the polygon by repeating first point
      const closedPts = pts.length > 0 ? [...pts, pts[0]] : pts;
      this._polygonEntity.polyline.positions = closedPts;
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