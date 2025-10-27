import React, { useEffect, useRef } from "react";
import proj4 from "proj4";
import * as Cesium from "cesium";
import { useMapContext } from "../context/MapContext";

const getUtmProjection = (lon: number, lat: number) => {
  const zone = Math.floor((lon + 180) / 6) + 1;
  const hemisphere = lat >= 0 ? "+north" : "+south";
  const code = `EPSG:326${zone.toString().padStart(2, "0")}`;

  if (!(proj4 as any).defs[code]) {
    proj4.defs(
      code,
      `+proj=utm +zone=${zone} ${hemisphere} +datum=WGS84 +units=m +no_defs`
    );
  }

  return { code, zone };
};

const MousePositionBar: React.FC = () => {
  const divRef = useRef<HTMLDivElement>(null);
  const { map, viewer } = useMapContext();

  const updateDisplay = (lon: number, lat: number, height?: number) => {
    const { code, zone } = getUtmProjection(lon, lat);
    const [x, y] = proj4("EPSG:4326", code, [lon, lat]);

    let text = `4326: ${lon.toFixed(6)}, ${lat.toFixed(6)} | `;
    text += `UTM(${zone}): ${x.toFixed(2)}, ${y.toFixed(2)} m`;
    if (height !== undefined) text += ` | Height: ${height.toFixed(2)} m`;

    if (divRef.current) {
      divRef.current.innerText = text;
    }
  };

  // OpenLayers mouse move
  useEffect(() => {
    if (!map) return;

    const handler = (evt: any) => {
      // Coordinates are already in 4326
      const [lon, lat] = evt.coordinate as [number, number];
      updateDisplay(lon, lat);
    };

    map.on("pointermove", handler);
    return () => map.un("pointermove", handler);
  }, [map]);

  // Cesium mouse move
  useEffect(() => {
    if (!viewer) return;

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

    handler.setInputAction((movement: any) => {
      const scene = viewer.scene;

      // Pick 3D position (tiles/mesh)
      const picked = scene.pickPosition(movement.endPosition);

      if (picked) {
        const carto = Cesium.Cartographic.fromCartesian(picked);
        const lon = Cesium.Math.toDegrees(carto.longitude);
        const lat = Cesium.Math.toDegrees(carto.latitude);
        const height = carto.height;
        updateDisplay(lon, lat, height);
      } else {
        // Fallback: ellipsoid
        const ellipsoidCartesian = viewer.camera.pickEllipsoid(
          movement.endPosition,
          scene.globe.ellipsoid
        );
        if (ellipsoidCartesian) {
          const carto = Cesium.Cartographic.fromCartesian(ellipsoidCartesian);
          const lon = Cesium.Math.toDegrees(carto.longitude);
          const lat = Cesium.Math.toDegrees(carto.latitude);
          const terrainHeight = scene.globe.getHeight(carto) ?? carto.height;
          updateDisplay(lon, lat, terrainHeight);
        }
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    return () => handler.destroy();
  }, [viewer]);

  return (
    <div ref={divRef} dir="ltr" className="text-white text-xs px-2 py-1">
      Move mouse to see coordinates
    </div>
  );
};

export default MousePositionBar;
