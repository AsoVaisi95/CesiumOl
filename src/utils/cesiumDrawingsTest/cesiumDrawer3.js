import * as Cesium from 'cesium'
// Base Event Emitter for modular communication
class EventEmitter {
  constructor() {
    this.events = {};
  }

  on(event, callback) {
    if (!this.events[event]) {
      this.events[event] = [];
    }
    this.events[event].push(callback);
  }

  off(event, callback) {
    if (!this.events[event]) return;
    this.events[event] = this.events[event].filter((cb) => cb !== callback);
  }

  emit(event, data) {
    if (!this.events[event]) return;
    this.events[event].forEach((callback) => callback(data));
  }
}

// Configuration Manager
class DrawingConfig {
  constructor(options = {}) {
    this.config = {
      // Colors
      pointColor: Cesium.Color.YELLOW,
      lineColor: Cesium.Color.ORANGE,
      polyColor: Cesium.Color.BLUE.withAlpha(0.3),
      outlineColor: Cesium.Color.WHITE,
      selectedColor: Cesium.Color.CYAN,
      snapColor: Cesium.Color.RED,
      hoverColor: Cesium.Color.LIME,

      // Drawing settings
      snapDistance: 10,
      snapEnabled: true,
      keepResults: true,
      showPreview: true,

      // Vertex settings
      vertexSize: 8,
      vertexOutlineWidth: 2,

      // Line settings
      lineWidth: 4,
      dashPattern: undefined, // [16.0, 8.0] for dashed

      // Polygon settings
      extrudeHeight: 100,
      clampToGround: true,

      // Circle/Ellipse settings
      numberOfPoints: 64,

      // Rectangle settings
      rotation: 0,

      // Performance
      maxVertices: 1000,
      enableDepthTest: true,

      // Interaction
      allowMultiSelect: false,
      doubleClickFinish: true,
      rightClickFinish: true,
      escapeCancel: true,
      deleteKey: true,

      ...options,
    };
  }

  get(key) {
    return key ? this.config[key] : this.config;
  }

  set(key, value) {
    if (typeof key === "object") {
      Object.assign(this.config, key);
    } else {
      this.config[key] = value;
    }
  }
}

// Utility functions
class DrawingUtils {
  static pickPosition(scene, windowPosition) {
    let cartesian;
    if (scene.pickPositionSupported) {
      cartesian = scene.pickPosition(windowPosition);
      if (Cesium.defined(cartesian)) return cartesian;
    }
    return (
      scene.camera.pickEllipsoid(windowPosition, scene.globe.ellipsoid) || null
    );
  }

  static calculateDistance(pos1, pos2) {
    return Cesium.Cartesian3.distance(pos1, pos2);
  }

  static calculateArea(positions) {
    if (positions.length < 3) return 0;

    // const ellipsoid = Cesium.Ellipsoid.WGS84;
    // const polygon = new Cesium.PolygonGeometry({
    //   polygonHierarchy: new Cesium.PolygonHierarchy(positions),
    //   ellipsoid: ellipsoid,
    // });

    return (50);
  }

  static calculatePerimeter(positions) {
    if (positions.length < 2) return 0;

    let perimeter = 0;
    for (let i = 0; i < positions.length - 1; i++) {
      perimeter += this.calculateDistance(positions[i], positions[i + 1]);
    }
    return perimeter;
  }

  static toRadians(degrees) {
    return (degrees * Math.PI) / 180;
  }

  static toDegrees(radians) {
    return (radians * 180) / Math.PI;
  }

  static clonePosition(position) {
    return Cesium.Cartesian3.clone(position);
  }

  static validatePositions(positions, minCount = 1) {
    return (
      Array.isArray(positions) &&
      positions.length >= minCount &&
      positions.every((pos) => pos && typeof pos === "object")
    );
  }
}

// Snapping System
class SnapManager extends EventEmitter {
  constructor(viewer, config) {
    super();
    this.viewer = viewer;
    this.config = config;
    this.snapPoint = null;
    this.snapEntities = [];
  }

  addSnapTarget(entity) {
    if (!this.snapEntities.includes(entity)) {
      this.snapEntities.push(entity);
    }
  }

  removeSnapTarget(entity) {
    const index = this.snapEntities.indexOf(entity);
    if (index > -1) {
      this.snapEntities.splice(index, 1);
    }
  }

  findSnapPoint(windowPosition, excludeEntity = null) {
    if (!this.config.get("snapEnabled")) return null;

    const snapDistance = this.config.get("snapDistance");
    let closestPoint = null;
    let closestDistance = snapDistance;

    this.snapEntities.forEach((entity) => {
      if (entity === excludeEntity) return;

      const positions = this._getEntityPositions(entity);
      if (!positions) return;

      positions.forEach((pos, index) => {
        const screenPos = Cesium.SceneTransforms.worldToWindowCoordinates(
          this.viewer.scene,
          pos
        );
        if (!screenPos) return;

        const distance = Cesium.Cartesian2.distance(windowPosition, screenPos);
        if (distance < closestDistance) {
          closestDistance = distance;
          closestPoint = {
            position: pos,
            distance,
            entity,
            vertexIndex: index,
          };
        }
      });
    });

    return closestPoint;
  }

  updateSnapPoint(windowPosition, excludeEntity = null) {
    this.clearSnapPoint();

    const snapResult = this.findSnapPoint(windowPosition, excludeEntity);
    if (snapResult) {
      this.snapPoint = this.viewer.entities.add({
        position: snapResult.position,
        point: {
          pixelSize: 6,
          color: this.config.get("snapColor"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 1,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        _dtTag: "snapPoint",
      });
      this.emit("snap", snapResult);
    }
    return snapResult;
  }

  clearSnapPoint() {
    if (this.snapPoint) {
      this.viewer.entities.remove(this.snapPoint);
      this.snapPoint = null;
      this.emit("snapClear");
    }
  }

  _getEntityPositions(entity) {
    if (entity.polyline) {
      return entity.polyline.positions._value || entity.polyline.positions;
    }
    if (entity.polygon) {
      const hierarchy =
        entity.polygon.hierarchy._value || entity.polygon.hierarchy;
      return hierarchy.positions || hierarchy;
    }
    if (entity.position) {
      return [entity.position._value || entity.position];
    }
    return null;
  }
}

// Selection Manager
class SelectionManager extends EventEmitter {
  constructor(viewer, config) {
    super();
    this.viewer = viewer;
    this.config = config;
    this.selectedEntities = [];
    this.highlightedEntity = null;
  }

  select(entity, addToSelection = false) {
    if (!entity || !entity._dtTag === "drawing") return false;

    if (!addToSelection || !this.config.get("allowMultiSelect")) {
      this.clearSelection();
    }

    if (!this.selectedEntities.includes(entity)) {
      this.selectedEntities.push(entity);
      this._highlightEntity(entity, true);
      this.emit("entitySelected", { entity, selection: this.selectedEntities });
    }

    return true;
  }

  deselect(entity) {
    const index = this.selectedEntities.indexOf(entity);
    if (index > -1) {
      this.selectedEntities.splice(index, 1);
      this._highlightEntity(entity, false);
      this.emit("entityDeselected", {
        entity,
        selection: this.selectedEntities,
      });
    }
  }

  clearSelection() {
    this.selectedEntities.forEach((entity) => {
      this._highlightEntity(entity, false);
    });
    const previousSelection = [...this.selectedEntities];
    this.selectedEntities = [];
    this.emit("selectionCleared", { previousSelection });
  }

  isSelected(entity) {
    return this.selectedEntities.includes(entity);
  }

  getSelection() {
    return [...this.selectedEntities];
  }

  hover(entity) {
    if (this.highlightedEntity === entity) return;

    if (this.highlightedEntity && !this.isSelected(this.highlightedEntity)) {
      this._highlightEntity(this.highlightedEntity, false, "hover");
    }

    this.highlightedEntity = entity;
    if (entity && !this.isSelected(entity)) {
      this._highlightEntity(entity, true, "hover");
    }
  }

  _highlightEntity(entity, highlight, type = "selection") {
    const color = highlight
      ? type === "hover"
        ? this.config.get("hoverColor")
        : this.config.get("selectedColor")
      : this.config.get("outlineColor");

    if (entity.polyline) {
      entity.polyline.material = highlight
        ? color
        : this.config.get("lineColor");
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
    if (entity.point) {
      entity.point.color = highlight ? color : this.config.get("pointColor");
    }
  }
}

// Drawing Tools Base Class
class DrawingTool extends EventEmitter {
  constructor(name, viewer, config) {
    super();
    this.name = name;
    this.viewer = viewer;
    this.config = config;
    this.isActive = false;
    this.activePoints = [];
    this.previewEntity = null;
    this.finished = false;
  }

  activate() {
    this.isActive = true;
    this.activePoints = [];
    this.finished = false;
    this.emit("activated", { tool: this.name });
  }

  deactivate() {
    this.isActive = false;
    this.cleanup();
    this.emit("deactivated", { tool: this.name });
  }

  onMouseMove(position, snapResult) {
    if (!this.isActive || this.finished) return;
    this.updatePreview(position, snapResult);
  }

  onLeftClick(position, snapResult) {
    if (!this.isActive || this.finished) return;

    const finalPosition = snapResult ? snapResult.position : position;
    this.addPoint(finalPosition);
  }

  onRightClick() {
    if (!this.isActive) return;
    this.finish();
  }

  onDoubleClick() {
    if (!this.isActive) return;
    if (this.config.get("doubleClickFinish")) {
      this.finish();
    }
  }

  addPoint(position) {
    if (this.activePoints.length >= this.config.get("maxVertices")) {
      console.warn(
        `Maximum vertices (${this.config.get("maxVertices")}) reached`
      );
      return;
    }

    this.activePoints.push(position);
    this.emit("pointAdded", { position, points: this.activePoints });
  }

  updatePreview(position, snapResult) {
    // Override in subclasses
  }

  finish() {
    if (!this.canFinish()) return;

    this.finished = true;
    const entity = this.createFinalEntity();
    if (entity) {
      entity._dtTag = "drawing";
      entity._drawingType = this.name;
      entity._originalPositions = [...this.activePoints];
      entity._metadata = this.getMetadata();

      this.emit("finished", {
        entity,
        tool: this.name,
        points: this.activePoints,
      });
    }
    this.cleanup();
  }

  canFinish() {
    return this.activePoints.length > 0;
  }

  createFinalEntity() {
    // Override in subclasses
    return null;
  }

  getMetadata() {
    return {
      created: new Date().toISOString(),
      pointCount: this.activePoints.length,
      tool: this.name,
    };
  }

  cleanup() {
    if (this.previewEntity) {
      this.viewer.entities.remove(this.previewEntity);
      this.previewEntity = null;
    }
  }

  cancel() {
    this.cleanup();
    this.emit("cancelled", { tool: this.name });
  }
}

// Specific Drawing Tools
class PointTool extends DrawingTool {
  constructor(viewer, config) {
    super("point", viewer, config);
  }

  canFinish() {
    return this.activePoints.length >= 1;
  }

  addPoint(position) {
    super.addPoint(position);
    this.finish(); // Auto-finish after one point
  }

  createFinalEntity() {
    return this.viewer.entities.add({
      position: this.activePoints[0],
      point: {
        pixelSize: 10,
        color: this.config.get("pointColor"),
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 1,
        disableDepthTestDistance: this.config.get("enableDepthTest")
          ? undefined
          : Number.POSITIVE_INFINITY,
      },
    });
  }

  getMetadata() {
    return {
      ...super.getMetadata(),
      coordinates: this.activePoints[0],
    };
  }
}

class PolylineTool extends DrawingTool {
  constructor(viewer, config) {
    super("polyline", viewer, config);
  }

  canFinish() {
    return this.activePoints.length >= 2;
  }

  updatePreview(position, snapResult) {
    const finalPosition = snapResult ? snapResult.position : position;
    const previewPoints = [...this.activePoints, finalPosition];

    if (!this.previewEntity && this.activePoints.length > 0) {
      this.previewEntity = this.viewer.entities.add({
        polyline: {
          positions: previewPoints,
          width: this.config.get("lineWidth"),
          material: this.config.get("lineColor"),
          clampToGround: this.config.get("clampToGround"),
        },
      });
    } else if (this.previewEntity) {
      this.previewEntity.polyline.positions = previewPoints;
    }
  }

  createFinalEntity() {
    return this.viewer.entities.add({
      polyline: {
        positions: this.activePoints,
        width: this.config.get("lineWidth"),
        material: this.config.get("lineColor"),
        clampToGround: this.config.get("clampToGround"),
        dashPattern: this.config.get("dashPattern"),
      },
    });
  }

  getMetadata() {
    return {
      ...super.getMetadata(),
      length: DrawingUtils.calculatePerimeter(this.activePoints),
      coordinates: this.activePoints,
    };
  }
}

class PolygonTool extends DrawingTool {
  constructor(viewer, config) {
    super("polygon", viewer, config);
  }

  canFinish() {
    return this.activePoints.length >= 3;
  }

  updatePreview(position, snapResult) {
    const finalPosition = snapResult ? snapResult.position : position;
    const previewPoints = [...this.activePoints, finalPosition];

    if (!this.previewEntity && this.activePoints.length > 0) {
      this.previewEntity = this.viewer.entities.add({
        polyline: {
          positions: [...previewPoints, previewPoints[0]], // Close the loop
          width: this.config.get("lineWidth"),
          material: this.config.get("lineColor"),
          clampToGround: this.config.get("clampToGround"),
        },
      });
    } else if (this.previewEntity && previewPoints.length > 0) {
      this.previewEntity.polyline.positions = [
        ...previewPoints,
        previewPoints[0],
      ];
    }
  }

  createFinalEntity() {
    return this.viewer.entities.add({
      polygon: {
        hierarchy: this.activePoints,
        material: this.config.get("polyColor"),
        outline: true,
        outlineColor: this.config.get("outlineColor"),
        extrudedHeight: this.config.get("extrudeHeight"),
      },
    });
  }

  getMetadata() {
    return {
      ...super.getMetadata(),
      area: DrawingUtils.calculateArea(this.activePoints),
      perimeter: DrawingUtils.calculatePerimeter([
        ...this.activePoints,
        this.activePoints[0],
      ]),
      coordinates: this.activePoints,
    };
  }
}

class CircleTool extends DrawingTool {
  constructor(viewer, config) {
    super("circle", viewer, config);
  }

  canFinish() {
    return this.activePoints.length >= 2;
  }

  addPoint(position) {
    super.addPoint(position);
    if (this.activePoints.length === 2) {
      this.finish(); // Auto-finish after two points
    }
  }

  updatePreview(position, snapResult) {
    if (this.activePoints.length !== 1) return;

    const center = this.activePoints[0];
    const edge = snapResult ? snapResult.position : position;
    const radius = DrawingUtils.calculateDistance(center, edge);

    if (!this.previewEntity) {
      this.previewEntity = this.viewer.entities.add({
        position: center,
        ellipse: {
          semiMajorAxis: radius,
          semiMinorAxis: radius,
          material: this.config.get("polyColor"),
          outline: true,
          outlineColor: this.config.get("outlineColor"),
        },
      });
    } else {
      this.previewEntity.ellipse.semiMajorAxis = radius;
      this.previewEntity.ellipse.semiMinorAxis = radius;
    }
  }

  createFinalEntity() {
    const center = this.activePoints[0];
    const edge = this.activePoints[1];
    const radius = DrawingUtils.calculateDistance(center, edge);

    return this.viewer.entities.add({
      position: center,
      ellipse: {
        semiMajorAxis: radius,
        semiMinorAxis: radius,
        material: this.config.get("polyColor"),
        outline: true,
        outlineColor: this.config.get("outlineColor"),
      },
    });
  }

  getMetadata() {
    const radius = DrawingUtils.calculateDistance(
      this.activePoints[0],
      this.activePoints[1]
    );
    return {
      ...super.getMetadata(),
      radius: radius,
      area: Math.PI * radius * radius,
      circumference: 2 * Math.PI * radius,
      center: this.activePoints[0],
      coordinates: this.activePoints,
    };
  }
}

// Main Drawing Manager
class CesiumDrawingManager extends EventEmitter {
  constructor(viewer, options = {}) {
    super();

    if (!viewer) throw new Error("Cesium viewer is required");

    this.viewer = viewer;
    this.scene = viewer.scene;
    this.canvas = viewer.canvas;
    this.config = new DrawingConfig(options);

    // Core systems
    this.snapManager = new SnapManager(viewer, this.config);
    this.selectionManager = new SelectionManager(viewer, this.config);

    // Drawing tools
    this.tools = new Map([
      ["point", new PointTool(viewer, this.config)],
      ["polyline", new PolylineTool(viewer, this.config)],
      ["polygon", new PolygonTool(viewer, this.config)],
      ["circle", new CircleTool(viewer, this.config)],
    ]);

    // State
    this.activeTool = null;
    this.drawnEntities = [];
    this.isInSelectMode = false;

    // Input handling
    this.handler = new Cesium.ScreenSpaceEventHandler(this.canvas);
    this.keyListener = null;

    this._setupEventListeners();
    this._setupInputHandlers();
  }

  // Public API - Drawing
  drawPoint() {
    return this.setActiveTool("point");
  }
  drawPolyline() {
    return this.setActiveTool("polyline");
  }
  drawPolygon() {
    return this.setActiveTool("polygon");
  }
  drawCircle() {
    return this.setActiveTool("circle");
  }

  setActiveTool(toolName) {
    if (this.activeTool) {
      this.activeTool.deactivate();
    }

    this.isInSelectMode = false;
    this.activeTool = this.tools.get(toolName);

    if (this.activeTool) {
      this.activeTool.activate();
      this.canvas.style.cursor = "crosshair";
      this.emit("toolChanged", { tool: toolName });
      return true;
    }

    console.warn(`Tool '${toolName}' not found`);
    return false;
  }

  // Public API - Selection
  selectMode() {
    if (this.activeTool) {
      this.activeTool.deactivate();
      this.activeTool = null;
    }

    this.isInSelectMode = true;
    this.canvas.style.cursor = "pointer";
    this.emit("modeChanged", { mode: "select" });
  }

  getSelectedEntities() {
    return this.selectionManager.getSelection();
  }

  selectEntity(entity) {
    return this.selectionManager.select(entity);
  }

  clearSelection() {
    this.selectionManager.clearSelection();
  }

  // Public API - Entity Management
  deleteSelected() {
    const selected = this.selectionManager.getSelection();
    selected.forEach((entity) => {
      this.deleteEntity(entity);
    });
    this.selectionManager.clearSelection();
    return selected.length > 0;
  }

  deleteEntity(entity) {
    const index = this.drawnEntities.indexOf(entity);
    if (index > -1) {
      this.drawnEntities.splice(index, 1);
      this.snapManager.removeSnapTarget(entity);
      this.viewer.entities.remove(entity);
      this.emit("entityDeleted", { entity });
      return true;
    }
    return false;
  }

  deleteAll() {
    const entities = [...this.drawnEntities];
    entities.forEach((entity) => {
      this.deleteEntity(entity);
    });
    this.emit("allEntitiesDeleted", { count: entities.length });
  }

  getAllDrawnEntities() {
    console.log('aaa:::::', this.drawnEntities);
    return [...this.drawnEntities];
  }

  // Public API - Configuration
  configure(options) {
    this.config.set(options);
    this.emit("configChanged", { config: this.config.get() });
  }

  getConfig(key) {
    return this.config.get(key);
  }

  // Public API - Export/Import
  exportDrawings() {
    return this.drawnEntities.map((entity) => ({
      id: entity.id,
      type: entity._drawingType,
      positions: entity._originalPositions,
      metadata: entity._metadata,
    }));
  }

  importDrawings(drawings) {
    drawings.forEach((drawing) => {
      const tool = this.tools.get(drawing.type);
      if (tool) {
        tool.activePoints = drawing.positions;
        const entity = tool.createFinalEntity();
        if (entity) {
          entity._dtTag = "drawing";
          entity._drawingType = drawing.type;
          entity._originalPositions = drawing.positions;
          entity._metadata = drawing.metadata;
          this.drawnEntities.push(entity);
          this.snapManager.addSnapTarget(entity);
        }
      }
    });
  }

  // Public API - Utility
  cancel() {
    if (this.activeTool) {
      this.activeTool.cancel();
    }
  }

  destroy() {
    // Cleanup tools
    this.tools.forEach((tool) => tool.deactivate());

    // Cleanup handlers
    this.handler.destroy();
    if (this.keyListener) {
      window.removeEventListener("keydown", this.keyListener);
    }

    // Cleanup entities
    this.deleteAll();

    // Cleanup managers
    this.snapManager.clearSnapPoint();
    this.selectionManager.clearSelection();

    this.emit("destroyed");
  }

  // Private Methods
  _setupEventListeners() {
    // Tool events
    this.tools.forEach((tool) => {
      tool.on("finished", (data) => {
        this.drawnEntities.push(data.entity);
        this.snapManager.addSnapTarget(data.entity);
        this.emit("entityDrawn", data);
      });

      tool.on("cancelled", (data) => {
        this.emit("drawingCancelled", data);
      });
    });

    // Selection events
    this.selectionManager.on("entitySelected", (data) => {
      this.emit("entitySelected", data);
    });

    this.selectionManager.on("selectionCleared", (data) => {
      this.emit("selectionCleared", data);
    });
  }

  _setupInputHandlers() {
    // Mouse handlers
    this.handler.setInputAction(
      this._onMouseMove.bind(this),
      Cesium.ScreenSpaceEventType.MOUSE_MOVE
    );

    this.handler.setInputAction(
      this._onLeftClick.bind(this),
      Cesium.ScreenSpaceEventType.LEFT_CLICK
    );

    this.handler.setInputAction(
      this._onRightClick.bind(this),
      Cesium.ScreenSpaceEventType.RIGHT_CLICK
    );

    this.handler.setInputAction(
      this._onDoubleClick.bind(this),
      Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK
    );

    // Keyboard handler
    this.keyListener = this._onKeyDown.bind(this);
    window.addEventListener("keydown", this.keyListener);
  }

  _onMouseMove(movement) {
    const position = DrawingUtils.pickPosition(
      this.scene,
      movement.endPosition
    );
    if (!position) return;

    const snapResult = this.snapManager.updateSnapPoint(movement.endPosition);

    if (this.activeTool) {
      this.activeTool.onMouseMove(position, snapResult);
    } else if (this.isInSelectMode) {
      // Handle hover selection
      const picked = this.scene.pick(movement.endPosition);
      if (picked && picked.id && picked.id._dtTag === "drawing") {
        this.selectionManager.hover(picked.id);
      } else {
        this.selectionManager.hover(null);
      }
    }
  }

  _onLeftClick(click) {
    const position = DrawingUtils.pickPosition(this.scene, click.position);
    if (!position) return;

    const snapResult = this.snapManager.findSnapPoint(click.position);

    if (this.activeTool) {
      this.activeTool.onLeftClick(position, snapResult);
    } else if (this.isInSelectMode) {
      const picked = this.scene.pick(click.position);
      if (picked && picked.id && picked.id._dtTag === "drawing") {
        this.selectionManager.select(picked.id);
      } else {
        this.selectionManager.clearSelection();
      }
    }
  }

  _onRightClick(click) {
    if (this.activeTool && this.config.get("rightClickFinish")) {
      this.activeTool.onRightClick();
    }
  }

  _onDoubleClick(click) {
    if (this.activeTool) {
      this.activeTool.onDoubleClick();
    }
  }

  _onKeyDown(event) {
    if (event.key === "Escape" && this.config.get("escapeCancel")) {
      if (this.activeTool) {
        this.activeTool.cancel();
      } else {
        this.selectionManager.clearSelection();
      }
    }

    if (
      (event.key === "Delete" || event.key === "Backspace") &&
      this.config.get("deleteKey")
    ) {
      this.deleteSelected();
    }
  }
}

// Usage Example:
/*
  const drawingManager = new CesiumDrawingManager(viewer, {
    snapDistance: 15,
    lineWidth: 6,
    allowMultiSelect: true
  });
  
  // Event handling
  drawingManager.on('entityDrawn', (data) => {
    console.log(`Drew ${data.tool}:`, data.entity._metadata);
  });
  
  drawingManager.on('entitySelected', (data) => {
    console.log('Selected:', data.entity);
  });
  
  // Drawing
  drawingManager.drawPolygon();
  drawingManager.drawCircle();
  drawingManager.selectMode();
  
  // Configuration
  drawingManager.configure({
    pointColor: Cesium.Color.RED,
    snapDistance: 20
  });
  
  // Export/Import
  const drawings = drawingManager.exportDrawings();
  drawingManager.importDrawings(drawings);
  */

export default CesiumDrawingManager;
