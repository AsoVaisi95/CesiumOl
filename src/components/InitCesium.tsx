import React, { useEffect, useRef, memo } from "react";
import * as Cesium from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { useMapProfile } from "../context/MapProfileContext";
import { heightToOlZoom, olZoomToHeight } from "../utils/mapMethods";
import { useMapContext } from "../context/MapContext";
import { addXYZBasemap } from "../utils/cesiumDataLoader";
import { BASEMAPS } from "../const/constants";

const InitCesium: React.FC = () => {
  const viewerEl = useRef<HTMLDivElement>(null);
  const { setViewer } = useMapContext();
  const { profile, setPosition, setZoom, setHeading } = useMapProfile();

  useEffect(() => {
    if (!viewerEl.current) return;

    (async () => {
      viewerEl.current!.innerHTML = "";
      const cesiumViewer = new Cesium.Viewer(viewerEl.current as HTMLElement, {
        baseLayer: false,
        geocoder: false,
        homeButton: false,
        infoBox: false,
        vrButton: false,
        skyBox: false,
        selectionIndicator: false,
        useBrowserRecommendedResolution: false,
        baseLayerPicker: false,
        timeline: false,
        animation: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        fullscreenButton: false,
      });

      setViewer(cesiumViewer);

      // Hide Cesium credit
      (cesiumViewer.cesiumWidget.creditContainer as HTMLElement).style.display = "none";

      // Initial view from profile
      const destination = Cesium.Cartesian3.fromDegrees(
        profile.position.longitude,
        profile.position.latitude,
        profile.position.height ?? olZoomToHeight(profile.zoom)
      );
      cesiumViewer.camera.setView({
        destination,
        orientation: {
          heading: Cesium.Math.toRadians(profile.heading ?? 0),
          pitch: Cesium.Math.toRadians(-90),
          roll:0
        },
      });
      const initBasemap = BASEMAPS?.find((l) => l.id === profile.baseMap)?.url;
      if (!initBasemap) return;

      addXYZBasemap(cesiumViewer, initBasemap);

      // Sync profile <- Cesium camera
      cesiumViewer.camera.moveEnd.addEventListener(() => {
        const carto = cesiumViewer.camera.positionCartographic!;
        setPosition({
          longitude: Cesium.Math.toDegrees(carto.longitude),
          latitude: Cesium.Math.toDegrees(carto.latitude),
          height: carto.height,
        });
        setZoom(heightToOlZoom(carto.height));
        setHeading(Cesium.Math.toDegrees(cesiumViewer.camera.heading));
        // setTilt(Cesium.Math.toDegrees(cesiumViewer.camera.pitch));
      });
    })();

    return () => {
      try {
        // viewer?.destroy();
        setViewer(null);
      } catch {}
    };
  }, []);

  return <div ref={viewerEl} style={{ width: "100%", height: "100%", position: "relative" }} />;
};

export default memo(InitCesium);
