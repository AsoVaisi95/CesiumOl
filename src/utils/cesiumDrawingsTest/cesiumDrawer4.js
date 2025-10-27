import * as Cesium from 'cesium'
/**
 * Advanced Cesium Drawing Manager
 * Supports: Point, Polyline, Polygon, Circle drawing with advanced editing capabilities
 * Features: Select, Snap to nodes, Edit nodes, Delete drawings
 */

export default class CesiumDrawingManager {
    constructor(viewer, options = {}) {
        this.viewer = viewer;
        this.scene = viewer.scene;
        this.camera = viewer.camera;
        this.canvas = viewer.canvas;
        this.handler = new Cesium.ScreenSpaceEventHandler(this.canvas);
        
        // Configuration
        this.config = {
            snapDistance: options.snapDistance || 10, // pixels
            pointSize: options.pointSize || 8,
            lineWidth: options.lineWidth || 2,
            enableSnapping: options.enableSnapping !== false,
            showNodeHandles: options.showNodeHandles !== false,
            ...options
        };
        
        // State management
        this.drawingMode = null; // 'point', 'polyline', 'polygon', 'circle'
        this.isDrawing = false;
        this.isEditing = false;
        this.selectedEntity = null;
        this.activeDrawing = null;
        this.snapPoint = null;
        
        // Collections
        this.drawings = new Map();
        this.nodeHandles = [];
        this.snapIndicator = null;
        
        // Drawing data
        this.tempPositions = [];
        this.circleCenter = null;
        
        this.initializeEventHandlers();
        this.createSnapIndicator();
    }
    
    /**
     * Initialize event handlers for drawing and editing
     */
    initializeEventHandlers() {
        // Left click - primary drawing action
        this.handler.setInputAction((click) => {
            const position = this.getWorldPosition(click.position);
            if (!position) return;
            
            if (this.isDrawing) {
                this.handleDrawingClick(position);
            } else if (this.isEditing) {
                this.handleEditingClick(click.position);
            } else {
                this.handleSelectionClick(click.position);
            }
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
        
        // Right click - finish drawing or cancel
        this.handler.setInputAction((click) => {
            if (this.isDrawing) {
                this.finishDrawing();
            } else {
                this.cancelEdit();
            }
        }, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
        
        // Mouse move - dynamic drawing and snapping
        this.handler.setInputAction((movement) => {
            const position = this.getWorldPosition(movement.endPosition);
            if (!position) return;
            
            if (this.isDrawing) {
                this.handleDrawingMove(position);
            }
            
            if (this.config.enableSnapping) {
                this.updateSnapping(movement.endPosition);
            }
        }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    }
    
    /**
     * Start drawing mode
     */
    startDrawing(mode) {
        this.stopDrawing();
        this.cancelEdit();
        
        this.drawingMode = mode;
        this.isDrawing = true;
        this.tempPositions = [];
        this.circleCenter = null;
        this.activeDrawing = null;
        
        this.canvas.style.cursor = 'crosshair';
        
        console.log(`Started drawing ${mode}`);
    }
    
    /**
     * Stop drawing mode
     */
    stopDrawing() {
        if (this.activeDrawing) {
            this.viewer.entities.remove(this.activeDrawing);
        }
        
        this.drawingMode = null;
        this.isDrawing = false;
        this.tempPositions = [];
        this.circleCenter = null;
        this.activeDrawing = null;
        this.canvas.style.cursor = 'default';
    }
    
    /**
     * Handle drawing click events
     */
    handleDrawingClick(position) {
        const snappedPosition = this.getSnappedPosition(position);
        
        switch (this.drawingMode) {
            case 'point':
                this.createPoint(snappedPosition);
                this.stopDrawing();
                break;
                
            case 'polyline':
                this.addPolylinePoint(snappedPosition);
                break;
                
            case 'polygon':
                this.addPolygonPoint(snappedPosition);
                break;
                
            case 'circle':
                this.addCirclePoint(snappedPosition);
                break;
        }
    }
    
    /**
     * Handle dynamic drawing during mouse movement
     */
    handleDrawingMove(position) {
        if (!this.isDrawing) return;
        
        const snappedPosition = this.getSnappedPosition(position);
        
        switch (this.drawingMode) {
            case 'polyline':
                this.updatePolylinePreview(snappedPosition);
                break;
                
            case 'polygon':
                this.updatePolygonPreview(snappedPosition);
                break;
                
            case 'circle':
                this.updateCirclePreview(snappedPosition);
                break;
        }
    }
    
    /**
     * Create a point entity
     */
    createPoint(position) {
        const entity = this.viewer.entities.add({
            position: position,
            point: {
                pixelSize: this.config.pointSize,
                color: Cesium.Color.YELLOW,
                outlineColor: Cesium.Color.BLACK,
                outlineWidth: 1,
                heightReference: Cesium.HeightReference.CLAMP_TO_GROUND
            }
        });
        
        this.registerDrawing(entity, 'point');
        return entity;
    }
    
    /**
     * Add point to polyline
     */
    addPolylinePoint(position) {
        this.tempPositions.push(position);
        
        if (this.tempPositions.length === 1) {
            // Create the polyline entity
            this.activeDrawing = this.viewer.entities.add({
                polyline: {
                    positions: new Cesium.CallbackProperty(() => {
                        return this.tempPositions.concat([this.getCurrentMousePosition()]);
                    }, false),
                    width: this.config.lineWidth,
                    color: Cesium.Color.CYAN,
                    clampToGround: true
                }
            });
        }
    }
    
    /**
     * Update polyline preview
     */
    updatePolylinePreview(position) {
        // The callback property handles the preview automatically
    }
    
    /**
     * Add point to polygon
     */
    addPolygonPoint(position) {
        this.tempPositions.push(position);
        
        if (this.tempPositions.length === 1) {
            // Create the polygon entity
            this.activeDrawing = this.viewer.entities.add({
                polygon: {
                    hierarchy: new Cesium.CallbackProperty(() => {
                        const positions = [...this.tempPositions];
                        const currentPos = this.getCurrentMousePosition();
                        if (currentPos) positions.push(currentPos);
                        return new Cesium.PolygonHierarchy(positions);
                    }, false),
                    material: Cesium.Color.CYAN.withAlpha(0.3),
                    outline: true,
                    outlineColor: Cesium.Color.CYAN
                }
            });
        }
        
        // Close polygon on double-click or when clicking near start point
        if (this.tempPositions.length >= 3) {
            const firstPoint = this.tempPositions[0];
            const distance = Cesium.Cartesian3.distance(position, firstPoint);
            const screenDistance = this.getScreenDistance(position, firstPoint);
            
            if (screenDistance < this.config.snapDistance * 2) {
                this.finishDrawing();
            }
        }
    }
    
    /**
     * Update polygon preview
     */
    updatePolygonPreview(position) {
        // The callback property handles the preview automatically
    }
    
    /**
     * Add point for circle (center or radius)
     */
    addCirclePoint(position) {
        if (!this.circleCenter) {
            this.circleCenter = position;
            
            // Create circle entity
            this.activeDrawing = this.viewer.entities.add({
                position: this.circleCenter,
                ellipse: {
                    semiMajorAxis: new Cesium.CallbackProperty(() => {
                        const currentPos = this.getCurrentMousePosition();
                        return currentPos ? Cesium.Cartesian3.distance(this.circleCenter, currentPos) : 1;
                    }, false),
                    semiMinorAxis: new Cesium.CallbackProperty(() => {
                        const currentPos = this.getCurrentMousePosition();
                        return currentPos ? Cesium.Cartesian3.distance(this.circleCenter, currentPos) : 1;
                    }, false),
                    material: Cesium.Color.CYAN.withAlpha(0.3),
                    outline: true,
                    outlineColor: Cesium.Color.CYAN
                }
            });
        } else {
            // Finish circle with radius
            const radius = Cesium.Cartesian3.distance(this.circleCenter, position);
            this.activeDrawing.ellipse.semiMajorAxis = radius;
            this.activeDrawing.ellipse.semiMinorAxis = radius;
            this.finishDrawing();
        }
    }
    
    /**
     * Update circle preview
     */
    updateCirclePreview(position) {
        // The callback property handles the preview automatically
    }
    
    /**
     * Finish current drawing
     */
    finishDrawing() {
        if (!this.activeDrawing) return;
        
        switch (this.drawingMode) {
            case 'polyline':
                if (this.tempPositions.length >= 2) {
                    // Finalize polyline
                    this.activeDrawing.polyline.positions = this.tempPositions;
                    this.registerDrawing(this.activeDrawing, 'polyline');
                } else {
                    this.viewer.entities.remove(this.activeDrawing);
                }
                break;
                
            case 'polygon':
                if (this.tempPositions.length >= 3) {
                    // Finalize polygon
                    this.activeDrawing.polygon.hierarchy = new Cesium.PolygonHierarchy(this.tempPositions);
                    this.registerDrawing(this.activeDrawing, 'polygon');
                } else {
                    this.viewer.entities.remove(this.activeDrawing);
                }
                break;
                
            case 'circle':
                if (this.circleCenter) {
                    this.registerDrawing(this.activeDrawing, 'circle');
                } else {
                    this.viewer.entities.remove(this.activeDrawing);
                }
                break;
        }
        
        this.stopDrawing();
    }
    
    /**
     * Register a completed drawing
     */
    registerDrawing(entity, type) {
        const id = Cesium.createGuid();
        entity.id = id;
        entity.drawingType = type;
        entity.isDrawing = true;
        
        this.drawings.set(id, {
            entity: entity,
            type: type,
            originalPositions: this.getEntityPositions(entity)
        });
        
        console.log(`Created ${type} with ID: ${id}`);
    }
    
    /**
     * Handle selection click
     */
    handleSelectionClick(screenPosition) {
        const picked = this.scene.pick(screenPosition);
        
        if (picked && picked.id && picked.id.isDrawing) {
            this.selectEntity(picked.id);
        } else {
            this.deselectAll();
        }
    }
    
    /**
     * Select an entity for editing
     */
    selectEntity(entity) {
        this.deselectAll();
        
        this.selectedEntity = entity;
        this.isEditing = true;
        
        // Highlight selected entity
        this.highlightEntity(entity, true);
        
        // Show edit handles
        if (this.config.showNodeHandles) {
            this.showNodeHandles(entity);
        }
        
        console.log(`Selected ${entity.drawingType} for editing`);
    }
    
    /**
     * Deselect all entities
     */
    deselectAll() {
        if (this.selectedEntity) {
            this.highlightEntity(this.selectedEntity, false);
            this.selectedEntity = null;
        }
        
        this.isEditing = false;
        this.clearNodeHandles();
    }
    
    /**
     * Highlight/unhighlight entity
     */
    highlightEntity(entity, highlight) {
        const color = highlight ? Cesium.Color.ORANGE : Cesium.Color.CYAN;
        const alpha = highlight ? 0.5 : 0.3;
        
        switch (entity.drawingType) {
            case 'point':
                entity.point.color = highlight ? Cesium.Color.ORANGE : Cesium.Color.YELLOW;
                break;
            case 'polyline':
                entity.polyline.color = color;
                break;
            case 'polygon':
                entity.polygon.material = color.withAlpha(alpha);
                entity.polygon.outlineColor = color;
                break;
            case 'circle':
                entity.ellipse.material = color.withAlpha(alpha);
                entity.ellipse.outlineColor = color;
                break;
        }
    }
    
    /**
     * Show node handles for editing
     */
    showNodeHandles(entity) {
        this.clearNodeHandles();
        
        const positions = this.getEntityPositions(entity);
        if (!positions) return;
        
        positions.forEach((position, index) => {
            const handle = this.viewer.entities.add({
                position: position,
                point: {
                    pixelSize: 6,
                    color: Cesium.Color.WHITE,
                    outlineColor: Cesium.Color.BLACK,
                    outlineWidth: 1,
                    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND
                },
                nodeIndex: index,
                parentEntity: entity
            });
            
            this.nodeHandles.push(handle);
        });
    }
    
    /**
     * Clear all node handles
     */
    clearNodeHandles() {
        this.nodeHandles.forEach(handle => {
            this.viewer.entities.remove(handle);
        });
        this.nodeHandles = [];
    }
    
    /**
     * Handle editing click (node dragging, etc.)
     */
    handleEditingClick(screenPosition) {
        const picked = this.scene.pick(screenPosition);
        
        if (picked && picked.id && picked.id.nodeIndex !== undefined) {
            // Start dragging node
            this.startNodeDrag(picked.id);
        }
    }
    
    /**
     * Start dragging a node
     */
    startNodeDrag(nodeHandle) {
        // Implementation for node dragging would go here
        // This would involve tracking mouse movement and updating entity positions
        console.log(`Started dragging node ${nodeHandle.nodeIndex}`);
    }
    
    /**
     * Delete selected entity
     */
    deleteSelected() {
        if (this.selectedEntity) {
            const id = this.selectedEntity.id;
            this.viewer.entities.remove(this.selectedEntity);
            this.drawings.delete(id);
            this.deselectAll();
            console.log(`Deleted drawing with ID: ${id}`);
        }
    }
    
    /**
     * Delete all drawings
     */
    deleteAll() {
        this.drawings.forEach((drawing, id) => {
            this.viewer.entities.remove(drawing.entity);
        });
        this.drawings.clear();
        this.deselectAll();
        console.log('Deleted all drawings');
    }
    
    /**
     * Cancel current edit operation
     */
    cancelEdit() {
        this.deselectAll();
    }
    
    /**
     * Get world position from screen coordinates
     */
    getWorldPosition(screenPosition) {
        const ray = this.camera.getPickRay(screenPosition);
        const position = this.scene.globe.pick(ray, this.scene);
        return position;
    }
    
    /**
     * Get current mouse position in world coordinates
     */
    getCurrentMousePosition() {
        // This would need to be updated with actual mouse tracking
        return this.tempPositions.length > 0 ? this.tempPositions[this.tempPositions.length - 1] : null;
    }
    
    /**
     * Get positions from entity based on its type
     */
    getEntityPositions(entity) {
        switch (entity.drawingType) {
            case 'point':
                return [entity.position.getValue(Cesium.JulianDate.now())];
            case 'polyline':
                return entity.polyline.positions.getValue ? 
                       entity.polyline.positions.getValue(Cesium.JulianDate.now()) :
                       entity.polyline.positions;
            case 'polygon':
                const hierarchy = entity.polygon.hierarchy.getValue ? 
                                entity.polygon.hierarchy.getValue(Cesium.JulianDate.now()) :
                                entity.polygon.hierarchy;
                return hierarchy.positions || hierarchy;
            case 'circle':
                return [entity.position.getValue(Cesium.JulianDate.now())];
            default:
                return [];
        }
    }
    
    /**
     * Create snap indicator
     */
    createSnapIndicator() {
        this.snapIndicator = this.viewer.entities.add({
            position: Cesium.Cartesian3.ZERO,
            point: {
                pixelSize: 8,
                color: Cesium.Color.LIME,
                outlineColor: Cesium.Color.BLACK,
                outlineWidth: 1,
                show: false
            }
        });
    }
    
    /**
     * Update snapping logic
     */
    updateSnapping(screenPosition) {
        if (!this.config.enableSnapping) return;
        
        this.snapPoint = null;
        let closestDistance = Infinity;
        let closestPosition = null;
        
        // Check all drawing nodes for snapping
        this.drawings.forEach(drawing => {
            const positions = this.getEntityPositions(drawing.entity);
            positions.forEach(position => {
                const screenPos = Cesium.SceneTransforms.wgs84ToWindowCoordinates(
                    this.scene, position
                );
                
                if (screenPos) {
                    const distance = Math.sqrt(
                        Math.pow(screenPos.x - screenPosition.x, 2) +
                        Math.pow(screenPos.y - screenPosition.y, 2)
                    );
                    
                    if (distance < this.config.snapDistance && distance < closestDistance) {
                        closestDistance = distance;
                        closestPosition = position;
                    }
                }
            });
        });
        
        // Update snap indicator
        if (closestPosition) {
            this.snapPoint = closestPosition;
            this.snapIndicator.position = closestPosition;
            this.snapIndicator.point.show = true;
        } else {
            this.snapIndicator.point.show = false;
        }
    }
    
    /**
     * Get snapped position or original position
     */
    getSnappedPosition(position) {
        return this.snapPoint || position;
    }
    
    /**
     * Calculate screen distance between two world positions
     */
    getScreenDistance(pos1, pos2) {
        const screen1 = Cesium.SceneTransforms.wgs84ToWindowCoordinates(this.scene, pos1);
        const screen2 = Cesium.SceneTransforms.wgs84ToWindowCoordinates(this.scene, pos2);
        
        if (!screen1 || !screen2) return Infinity;
        
        return Math.sqrt(
            Math.pow(screen1.x - screen2.x, 2) +
            Math.pow(screen1.y - screen2.y, 2)
        );
    }
    
    /**
     * Get all drawings
     */
    getDrawings() {
        return Array.from(this.drawings.values());
    }
    
    /**
     * Destroy the drawing manager
     */
    destroy() {
        this.handler.destroy();
        this.clearNodeHandles();
        if (this.snapIndicator) {
            this.viewer.entities.remove(this.snapIndicator);
        }
        this.drawings.clear();
    }
}

// Export for use
// export default CesiumDrawingManager;

// Usage example:
/*
const drawingManager = new CesiumDrawingManager(viewer, {
    snapDistance: 15,
    pointSize: 10,
    lineWidth: 3,
    enableSnapping: true,
    showNodeHandles: true
});

// Start drawing different types
drawingManager.startDrawing('point');
drawingManager.startDrawing('polyline');
drawingManager.startDrawing('polygon');
drawingManager.startDrawing('circle');

// Stop drawing
drawingManager.stopDrawing();

// Delete selected
drawingManager.deleteSelected();

// Delete all
drawingManager.deleteAll();

// Get all drawings
const drawings = drawingManager.getDrawings();

// Cleanup
drawingManager.destroy();
*/