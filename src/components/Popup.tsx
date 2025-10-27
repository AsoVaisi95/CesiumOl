import React, { useEffect, useRef, useState, useCallback } from "react";
import Overlay from "ol/Overlay";
import * as Cesium from "cesium";
import CustomPopup from "./others/CustomPopup";
import type { ContractData } from "../types/types";
import { fetchContractData, fetchLayerFeatureInfo } from "../utils/mapDataService";
import { useMapContext } from "../context/MapContext";
import { useMapProfile } from "../context/MapProfileContext";

const PopupOverlay: React.FC = () => {
  // Separate refs for each popup container
  const olPopupRef = useRef<HTMLDivElement>(null);
  const cesiumPopupRef = useRef<HTMLDivElement>(null);

  // State Management
  const [popupData, setPopupData] = useState<ContractData | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [worldPosition, setWorldPosition] = useState<{ lon: number; lat: number } | null>(null);

  // Context Hooks
  const { map, viewer } = useMapContext();
  const { profile } = useMapProfile();
  const { mapType, isContractTool } = profile;

  // A single memoized function to close the popup
  const closePopup = useCallback(() => {
    setIsVisible(false);
    setPopupData(null);
    setWorldPosition(null);
  }, []);

  // --- Event Handlers ---

  // Memoized handler for OpenLayers map clicks
  const handleOlClick = useCallback(
    async (evt: any) => {
      if (!map || !isContractTool) return;
      const [lon, lat] = evt.coordinate;
      const bbox = [lon - 0.0001, lat - 0.0001, lon + 0.0001, lat + 0.0001].join(",");

      // Concurrently fetch data for better performance
      const [layerResult, contract] = await Promise.all([fetchLayerFeatureInfo({ bbox }), fetchContractData(lon, lat)]);

      if (!layerResult || !contract) {
        closePopup();
        return;
      }

      setPopupData({ ...contract, layer: layerResult.layer });
      setWorldPosition({ lon, lat });
      setIsVisible(true);
    },
    [map, isContractTool, closePopup]
  );

  // Memoized handler for Cesium map clicks
  const handleCesiumClick = useCallback(
    async (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      if (!viewer || !isContractTool) return;

      const cartesian = viewer.camera.pickEllipsoid(movement.position, viewer.scene.globe.ellipsoid);
      if (!cartesian) {
        closePopup();
        return;
      }

      const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
      const lon = Cesium.Math.toDegrees(cartographic.longitude);
      const lat = Cesium.Math.toDegrees(cartographic.latitude);
      const bbox = [lon - 0.0001, lat - 0.0001, lon + 0.0001, lat + 0.0001].join(",");

      const [layerResult, contract] = await Promise.all([fetchLayerFeatureInfo({ bbox }), fetchContractData(lon, lat)]);
      if (!layerResult || !contract) {
        closePopup();
        return;
      }

      setPopupData({ ...contract, layer: layerResult.layer });
      setWorldPosition({ lon, lat });
      setIsVisible(true);
    },
    [viewer, isContractTool, closePopup]
  );

  // --- Effects ---

  // Effect to manage OpenLayers overlay and click events
  // Create overlay once (no worldPosition dependency)
  useEffect(() => {
    if (mapType !== "2d" || !map || !olPopupRef.current) return;

    const overlay = new Overlay({
      element: olPopupRef.current,
      positioning: "bottom-center",
      stopEvent: true,
      autoPan: { animation: { duration: 250 } },
    });
    map.addOverlay(overlay);

    map.on("singleclick", handleOlClick);

    return () => {
      map.removeOverlay(overlay);
      map.un("singleclick", handleOlClick);
    };
  }, [map, mapType, handleOlClick]); // ← Removed worldPosition

  // Update position separately
  useEffect(() => {
    if (mapType !== "2d" || !map) return;

    const overlays = map.getOverlays().getArray();
    const overlay = overlays.find((o) => o.getElement() === olPopupRef.current);

    if (overlay && worldPosition) {
      overlay.setPosition([worldPosition.lon, worldPosition.lat]);
    }
  }, [map, mapType, worldPosition]);

  // Effect to manage Cesium click events
  useEffect(() => {
    if (mapType !== "3d" || !viewer) return;

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction(handleCesiumClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    return () => {
      handler.destroy();
    };
  }, [viewer, mapType, handleCesiumClick]);

  // Effect to update Cesium popup position
  useEffect(() => {
    if (mapType !== "3d" || !viewer || !worldPosition || !isVisible || !cesiumPopupRef.current) {
      return;
    }
    const POPUP_WIDTH = 320; // Fixed width for the popup
    const POPUP_OFFSET_Y = 20; // Offset from the point
    const EDGE_MARGIN = 10; // Margin from screen edges

    const updatePosition = () => {
      const cartesian = Cesium.Cartesian3.fromDegrees(worldPosition.lon, worldPosition.lat, 0);

      // Check if the point is behind the camera
      const cameraPosition = viewer.camera.position;
      const toFeature = Cesium.Cartesian3.subtract(cartesian, cameraPosition, new Cesium.Cartesian3());
      const cameraDirection = viewer.camera.direction;
      const dotProduct = Cesium.Cartesian3.dot(toFeature, cameraDirection);

      if (dotProduct > 0) {
        const screenPos = Cesium.SceneTransforms.worldToDrawingBufferCoordinates(viewer.scene, cartesian);

        if (screenPos && cesiumPopupRef.current) {
          const popupElement = cesiumPopupRef.current;

          // Calculate position with fixed width
          let leftPos = screenPos.x - POPUP_WIDTH / 2;
          let topPos = screenPos.y - POPUP_OFFSET_Y;

          // Keep popup within screen bounds horizontally
          if (leftPos < EDGE_MARGIN) {
            leftPos = EDGE_MARGIN;
          } else if (leftPos + POPUP_WIDTH > window.innerWidth - EDGE_MARGIN) {
            leftPos = window.innerWidth - POPUP_WIDTH - EDGE_MARGIN;
          }

          // Keep popup within screen bounds vertically
          const popupHeight = popupElement.offsetHeight || 400; // Fallback height
          if (topPos < EDGE_MARGIN) {
            topPos = screenPos.y + POPUP_OFFSET_Y; // Show below the point
          } else if (topPos - popupHeight < 0) {
            topPos = EDGE_MARGIN + popupHeight;
          }

          popupElement.style.display = "block";
          popupElement.style.left = `${leftPos}px`;
          popupElement.style.top = `${topPos}px`;
          popupElement.style.width = `${POPUP_WIDTH}px`;
          popupElement.style.transform = "translateY(-100%)";
        } else if (cesiumPopupRef.current) {
          cesiumPopupRef.current.style.display = "none";
        }
      } else if (cesiumPopupRef.current) {
        cesiumPopupRef.current.style.display = "none";
      }
    };

    const removeListener = viewer.scene.postRender.addEventListener(updatePosition);

    return () => {
      removeListener();
    };
  }, [viewer, mapType, worldPosition, isVisible]);

  // Effect to hide the popup when switching between 2D and 3D
  useEffect(() => {
    closePopup();
  }, [mapType, closePopup]);

  return (
    <>
      OpenLayers Popup Container
      <div ref={olPopupRef} >
        {mapType === "2d" && isVisible && popupData && <CustomPopup data={popupData} onClose={closePopup} />}
      </div>

      {/* Cesium Popup Container */}
      <div
        ref={cesiumPopupRef}
        className="fixed"
        style={{
          display: "none",
          zIndex: 20,
          direction: "rtl",
          minWidth: "320px",
          maxWidth: "320px",
          boxShadow: "8px",
        }}
      >
        {mapType === "3d" && isVisible && popupData && <CustomPopup data={popupData} onClose={closePopup} />}
      </div>
    </>
  );
};

export default PopupOverlay;
