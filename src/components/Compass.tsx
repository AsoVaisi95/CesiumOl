import React, { useEffect, useState } from "react";
import { useMapContext } from "../context/MapContext";
import type View from "ol/View";
import * as Cesium from "cesium";
import CompassSvg from "../assets/CompassSvg";

interface CompassProps {
  size?: number;
  className?: string;
}

const Compass: React.FC<CompassProps> = ({ size = 56, className }) => {
  const { map, viewer } = useMapContext();
  const [rotation, setRotation] = useState<number>(0);

  const olView: View | undefined = map?.getView();
  const cesiumViewer: Cesium.Viewer | null = viewer;

  useEffect(() => {
    if (olView) {
      // OpenLayers rotation
      const updateRotation = () => setRotation(olView.getRotation());
      olView.on("change:rotation", updateRotation);
      updateRotation();
      return () => {
        olView.un("change:rotation", updateRotation);
      };
    } else if (cesiumViewer) {
      // Cesium camera heading
      const scene = cesiumViewer.scene;
      const updateRotation = () => {
        const heading = scene.camera.heading; // radians
        setRotation(-heading);
      };
      scene.postRender.addEventListener(updateRotation);
      updateRotation();
      return () => {
        scene.postRender.removeEventListener(updateRotation);
      };
    }
  }, [olView, cesiumViewer]);

  const resetNorth = () => {
    if (olView) {
      olView.animate({ rotation: 0, duration: 300 });
    } else if (cesiumViewer) {
      cesiumViewer.camera.flyTo({
        destination: cesiumViewer.camera.positionWC,
        orientation: {
          heading: 0,
          pitch: cesiumViewer.camera.pitch,
          roll: cesiumViewer.camera.roll,
        },
        duration: 0.5,
      });
    }
  };

  return (
    <div
      className={`rounded-full shadow-lg border 
                   flex items-center justify-center transition
                  ${className || "absolute top-4 right-4"}`}
      style={{ width: size, height: size, opacity: 0.85 }}
      onClick={resetNorth}
      title="Reset North"
    >
      <CompassSvg size={size} rotation={rotation}/>
    </div>
  );
};

export default Compass;
