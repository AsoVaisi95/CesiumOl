import React, { useEffect, useRef, memo } from "react";
import Map from "ol/Map";
import View from "ol/View";
import { useMapProfile } from "../context/MapProfileContext";
import { heightToOlZoom, olZoomToHeight } from "../utils/mapMethods";
import DragRotate from "ol/interaction/DragRotate";
import { platformModifierKeyOnly } from "ol/events/condition";
import { useMapContext } from "../context/MapContext";
import { defaults as defaultControls } from "ol/control";
import TileLayer from "ol/layer/Tile";
import { XYZ } from "ol/source";
import { BASEMAPS } from "../const/constants";

const InitOpenLayers: React.FC = () => {
  const mapEl = useRef<HTMLDivElement>(null);
  const { setMap } = useMapContext();
  const { profile, setPosition, setZoom, setHeading } = useMapProfile();

  useEffect(() => {
    if (!mapEl.current) return;

    const view = new View({
      projection: "EPSG:4326",
      center: [profile.position.longitude, profile.position.latitude],
      zoom: heightToOlZoom(profile.position.height ?? olZoomToHeight(profile.zoom)),
      rotation: (profile.heading ?? 0) * (Math.PI / 180),
      enableRotation: true,
    });

    if (profile.heading) {
      view.setRotation(-(profile.heading * Math.PI) / 180);
    }

    const olMap = new Map({
      target: mapEl.current,
      view,
      controls: defaultControls({ attribution: false, zoom: false, rotate: false }),
    });
    
    const initBasemap = new TileLayer({
      source: new XYZ(BASEMAPS.find((l) => l.id === profile.baseMap)),
      visible: true,
    });

    olMap.addLayer(initBasemap);

    olMap.addInteraction(
      new DragRotate({
        condition: platformModifierKeyOnly,
      })
    );

    setMap(olMap);

    // Sync OL -> profile
    const handleMoveEnd = () => {
      const v = olMap.getView();
      const center = v.getCenter();
      if (!center) return;

      const [lon, lat] = center as [number, number];
      const zoom = v.getZoom() ?? profile.zoom;
      const rotation = v.getRotation() ?? 0;

      setPosition({
        longitude: lon,
        latitude: lat,
        height: olZoomToHeight(zoom),
      });
      setZoom(zoom);

      let heading = (-rotation * 180) / Math.PI;
      heading = (heading + 360) % 360;
      setHeading(heading);
    };

    olMap.on("moveend", handleMoveEnd);

    return () => {
      olMap.setTarget(undefined);
      olMap.un("moveend", handleMoveEnd);
      setMap(null);
    };
  }, []);

  return <div ref={mapEl} dir="ltr" style={{ width: "100%", height: "100%", position: "relative" }} />;
};

export default memo(InitOpenLayers);
