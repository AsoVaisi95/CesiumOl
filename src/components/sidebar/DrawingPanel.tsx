import React, { useEffect, useRef, useState, useCallback } from "react";
import { useMapContext } from "../../context/MapContext";
import CesiumDrawingManager, { DrawingMode } from "../../utils/cesiumDrawingsTest/cesiumDrawer6";
import { Trash2, X, Loader2 } from "lucide-react";

// @ts-ignore
import MeasurementTool from "../../utils/cesiumDrawingsTest/cesiumMeasureClass6";
import ExportPanel from "./ExportPanel";

const DrawingPanel = () => {
  const { viewer } = useMapContext();
  const managerRef = useRef<CesiumDrawingManager | null>(null);
  const measuringRef = useRef<MeasurementTool | null>(null);
  const [activeMode, setActiveMode] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Key state to force ExportPanel rerender
  const [exportPanelKey, setExportPanelKey] = useState(0);

  // Trigger rerender on localStorage changes
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      // Check if the change is relevant to your export data
      if (e.key === null || e.key.includes("drawing") || e.key.includes("export")) {
        setExportPanelKey((prev) => prev + 1);
      }
    };

    // Listen to storage events (from other tabs/windows)
    window.addEventListener("storage", handleStorageChange);

    // Custom event for same-tab localStorage changes
    const handleCustomStorageChange = () => {
      setExportPanelKey((prev) => prev + 1);
    };
    window.addEventListener("localStorageUpdated", handleCustomStorageChange);

    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("localStorageUpdated", handleCustomStorageChange);
    };
  }, []);

  // Monitor entity collection changes
  useEffect(() => {
    if (!viewer) return;

    const entityCollection = viewer.entities;

    // Listener for entity additions
    const addListener = entityCollection.collectionChanged.addEventListener((collection: any, added: any[], removed: any[]) => {
      if (added.length > 0 || removed.length > 0) {
        // Force ExportPanel to rerender when entities change
        setExportPanelKey((prev) => prev + 1);
      }
    });

    return () => {
      if (addListener) {
        addListener();
      }
    };
  }, [viewer]);

  // Initialize tools with error handling
  useEffect(() => {
    if (!viewer) return;

    const initializeTools = async () => {
      if (managerRef.current) return; // Already initialized

      setIsInitializing(true);
      setError(null);

      try {
        managerRef.current = new CesiumDrawingManager(viewer, (drawn: any) => {
          console.log("✅ Created entity:", drawn);
          setActiveMode(null); // Reset active mode after drawing

          // Trigger ExportPanel rerender
          setExportPanelKey((prev) => prev + 1);
        });

        measuringRef.current = new MeasurementTool(viewer, {
          keepResults: false,
        });

        setIsInitializing(false);
      } catch (err) {
        console.error("Failed to initialize drawing tools:", err);
        setError("Failed to initialize drawing tools");
        setIsInitializing(false);
      }
    };

    initializeTools();

    return () => {
      try {
        managerRef.current?.destroy();
        measuringRef.current?.destroy();
      } catch (err) {
        console.error("Cleanup error:", err);
      } finally {
        managerRef.current = null;
        measuringRef.current = null;
        setActiveMode(null);
      }
    };
  }, [viewer]);

  // Memoized action handlers
  const handleDrawing = useCallback((mode: DrawingMode) => {
    if (!managerRef.current) {
      setError("Drawing manager not initialized");
      return;
    }

    try {
      // Stop any active operations first
      managerRef.current.stop();
      measuringRef.current?.cancel();

      // Small delay to ensure previous operation is fully stopped
      setTimeout(() => {
        managerRef.current?.start(mode);
        setActiveMode(`draw-${mode}`);
        setError(null);
      }, 100);
    } catch (err) {
      console.error(`Failed to start ${mode} drawing:`, err);
      setError(`Failed to start ${mode} drawing`);
      setActiveMode(null);
    }
  }, []);

  const handleMeasurement = useCallback((type: "distance" | "area" | "height") => {
    if (!measuringRef.current) {
      setError("Measurement tool not initialized");
      return;
    }

    try {
      // Stop any active operations first
      managerRef.current?.stop();
      measuringRef.current.cancel();

      // Small delay to ensure previous operation is fully stopped
      setTimeout(() => {
        if (type === "distance") measuringRef.current?.startDistance();
        else if (type === "area") measuringRef.current?.startArea();
        else if (type === "height") measuringRef.current?.startHeight();

        setActiveMode(`measure-${type}`);
        setError(null);
      }, 100);
    } catch (err) {
      console.error(`Failed to start ${type} measurement:`, err);
      setError(`Failed to start ${type} measurement`);
      setActiveMode(null);
    }
  }, []);

  const stopAllActions = useCallback(() => {
    try {
      managerRef.current?.stop();
      measuringRef.current?.cancel();
      setActiveMode(null);
      setError(null);
    } catch (err) {
      console.error("Failed to stop actions:", err);
    }
  }, []);

  const clearAll = useCallback(() => {
    if (!viewer) return;

    try {
      stopAllActions();
      viewer.entities.removeAll();
      setError(null);

      // Trigger ExportPanel rerender after clearing
      setExportPanelKey((prev) => prev + 1);
    } catch (err) {
      console.error("Failed to clear entities:", err);
      setError("Failed to clear entities");
    }
  }, [viewer, stopAllActions]);

  // Loading state
  if (isInitializing) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <div className="text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-zinc-400 mx-auto" />
          <p className="text-zinc-400 text-sm">{!viewer ? "Drawing tools require a 3D map view." : "Initializing tools..."}</p>
        </div>
      </div>
    );
  }

  // Enhanced button components with active state
  const ToolButton = ({ onClick, children, mode }: { onClick: () => void; children: React.ReactNode; mode: string }) => {
    const isActive = activeMode === mode;

    return (
      <button
        onClick={onClick}
        disabled={isInitializing}
        className={`
          w-full px-3 py-2.5 rounded-lg text-sm font-medium
          transition-all duration-200 transform
          ${
            isActive
              ? "bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-500/30 scale-95"
              : "text-zinc-200 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 hover:border-zinc-600 hover:scale-105"
          }
          disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100
          active:scale-95
        `}
      >
        {children}
      </button>
    );
  };

  const ActionButton = ({
    onClick,
    children,
    variant = "danger",
  }: {
    onClick: () => void;
    children: React.ReactNode;
    variant?: "danger" | "cancel";
  }) => (
    <button
      onClick={onClick}
      disabled={isInitializing}
      className={`
        w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium
        transition-all duration-200 transform hover:scale-105 active:scale-95
        disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100
        ${
          variant === "danger"
            ? "text-red-300 bg-red-900/40 hover:bg-red-800/50 border border-red-800/80 hover:border-red-700"
            : "text-zinc-300 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 hover:border-zinc-600"
        }
      `}
    >
      {children}
    </button>
  );

  return (
    <div className="space-y-4 text-white p-1">
      {error && <div className="px-3 py-2 rounded-lg bg-red-900/30 border border-red-800/50 text-red-300 text-xs">{error}</div>}
      {/* Error Display */}
      {viewer && (
        <div>
          {/* Drawing Tools Section */}
          <div className="space-y-2 text-right">
            <h3 className="text-sm font-semibold text-zinc-300 px-1 mb-3">ابزارهای ترسیم</h3>
            <div className="grid grid-cols-2 gap-2">
              <ToolButton onClick={() => handleDrawing("point")} mode="draw-point">
                نقطه
              </ToolButton>
              <ToolButton onClick={() => handleDrawing("polyline")} mode="draw-polyline">
                خط
              </ToolButton>
              <ToolButton onClick={() => handleDrawing("polygon")} mode="draw-polygon">
                چندضلعی
              </ToolButton>
              {/* <ToolButton onClick={() => handleDrawing("circle")} mode="draw-circle">
                دایره
              </ToolButton>
              <ToolButton onClick={() => handleDrawing("rectangle")} mode="draw-rectangle">
                مستطیل
              </ToolButton> */}
            </div>
          </div>

          <div className="space-y-2 text-right">
            <h3 className="text-sm font-medium text-gray-700">ابزارهای اندازه گیری</h3>
            <div className="grid grid-cols-2 gap-2">
              <ToolButton mode="draw-polyline" onClick={() => measuringRef?.current?.startDistance()}>فاصله</ToolButton>
              <ToolButton mode="draw-polygon" onClick={() => measuringRef?.current?.startArea()}>مساحت</ToolButton>
              <ToolButton mode="draw-height" onClick={() => measuringRef?.current?.startHeight()}>ارتفاع</ToolButton>
            </div>
          </div>

          {/* Gradient separator */}
          <div className="h-px bg-gradient-to-r from-transparent via-zinc-700 to-transparent" />

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2">
            <ActionButton onClick={stopAllActions} variant="cancel">
              <X size={16} /> لغو
            </ActionButton>
            <ActionButton onClick={clearAll} variant="danger">
              <Trash2 size={16} /> پاک کردن
            </ActionButton>
          </div>
        </div>
      )}
      <div>
        {/* Key prop forces ExportPanel to remount/rerender */}
        <ExportPanel key={exportPanelKey} />
      </div>
    </div>
  );
};

export default DrawingPanel;
