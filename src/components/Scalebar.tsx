import React, { useEffect, useRef } from "react";
import * as Cesium from "cesium";
import { useMapContext } from "../context/MapContext";
import { getDistance } from "ol/sphere";
import { Projection } from "ol/proj";

const niceRound = (num: number) => {
  const pow10 = Math.pow(10, Math.floor(Math.log10(num)));
  const d = num / pow10;
  let r;
  if (d < 1.5) r = 1;
  else if (d < 3) r = 2;
  else if (d < 7.5) r = 5;
  else r = 10;
  return r * pow10;
};

const ScaleBar: React.FC = () => {
  const divRef = useRef<HTMLDivElement>(null);
  const { map, viewer } = useMapContext();

  const updateScale = () => {
    let metersPerPixel = 0;

    if (map) {
      const view = map.getView();
      const resolution = view.getResolution();
      const projection = view.getProjection();
      const center = view.getCenter();
      if (resolution && center) {
        if (projection.getCode() === "EPSG:4326") {
          // Geographic coordinates: degrees → meters
          const lon = center[0];
          const lat = center[1];
          const dx = resolution; // degrees per pixel
          const p1: [number, number] = [lon - dx / 2, lat];
          const p2: [number, number] = [lon + dx / 2, lat];
          metersPerPixel = getDistance(p1, p2);
        } else if (typeof (projection as Projection & { getPointResolution?: Function }).getPointResolution === "function") {
          // Cast to Projection type that may have getPointResolution
          metersPerPixel = (projection as Projection & { getPointResolution(res: number, coord: number[]): number }).getPointResolution(resolution, center);
        } else {
          metersPerPixel = resolution; // fallback
        }
      }
    } else if (viewer) {
      // Cesium
      const scene = viewer.scene;
      const canvas = scene.canvas;

      const left = new Cesium.Cartesian2(0, canvas.height / 2);
      const right = new Cesium.Cartesian2(canvas.width, canvas.height / 2);

      const leftCarto = scene.camera.pickEllipsoid(left, scene.globe.ellipsoid);
      const rightCarto = scene.camera.pickEllipsoid(right, scene.globe.ellipsoid);

      if (leftCarto && rightCarto) {
        const leftPos = Cesium.Cartographic.fromCartesian(leftCarto);
        const rightPos = Cesium.Cartographic.fromCartesian(rightCarto);
        const geodesic = new Cesium.EllipsoidGeodesic(leftPos, rightPos);
        const distance = geodesic.surfaceDistance;
        metersPerPixel = distance / canvas.width;
      }
    }

    if (metersPerPixel > 0 && divRef.current) {
      const maxWidth = 150; // px
      const targetMeters = metersPerPixel * maxWidth;
      const niceMeters = niceRound(targetMeters);
      const barWidth = niceMeters / metersPerPixel;

      let label;
      if (niceMeters >= 1000) {
        label = `${(niceMeters / 1000).toFixed(0)} km`;
      } else {
        label = `${niceMeters.toFixed(0)} m`;
      }

      divRef.current.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;">
          <span style="color:white;font-size:10px;direction:ltr">${label}</span>
          <div style="width:${barWidth}px;height:4px;background:white;"></div>
        </div>
      `;
    }
  };
  // useEffect(() => {
  //   setLayers((prev) =>
  //     prev.map((layer) => {
  //       layer.olLayer?.setVisible(false);
  //       if (layer.cesiumDataSource) {
  //         layer.cesiumDataSource.show = false;
  //       }
  //       return { ...layer, visible: false };
  //     })
  //   );
  // }, [map]);

  // OpenLayers: update scale on postrender for smooth updates
  useEffect(() => {
    if (map) {
      map.on("postrender", updateScale);
      updateScale();
      return () => map.un("postrender", updateScale);
    }
  }, [map]);

  // Cesium: update scale on camera move
  useEffect(() => {
    if (viewer) {
      const remove = viewer.camera.moveEnd.addEventListener(updateScale);
      updateScale();
      return () => remove();
    }
  }, [viewer]);

  return <div ref={divRef} className="px-1 py-0.5" style={{ pointerEvents: "none" }} />;
};

export default ScaleBar;
