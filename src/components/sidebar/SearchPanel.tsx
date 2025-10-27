import React, { useState } from "react";
import { fromLonLat } from "ol/proj";
import * as Cesium from "cesium";
import proj4 from "proj4";
import { useMapContext } from "../../context/MapContext";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import { Feature } from "ol";
import Point from "ol/geom/Point";
import { Style, Icon } from "ol/style";
import iconMarker from "../../assets/location-pin.png?url"; // ✅ Use ?url for Vite

interface CustomInputProps {
  type?: string;
  placeholder: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const CustomInput: React.FC<CustomInputProps> = ({
  type = "text",
  placeholder,
  value,
  onChange,
}) => (
  <input
    type={type}
    placeholder={placeholder}
    value={value}
    onChange={onChange}
    className="w-full border border-gray-300 rounded px-2 py-1 focus:ring-2 focus:ring-blue-400 outline-none transition"
  />
);

const SearchPanel: React.FC = () => {
  const { map, viewer } = useMapContext();
  const [mode, setMode] = useState<"4326" | "utm">("4326");
  const [lon, setLon] = useState("");
  const [lat, setLat] = useState("");
  const [zone, setZone] = useState("");
  const [easting, setEasting] = useState("");
  const [northing, setNorthing] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const markerLayerId = "search-marker-layer";
  let cesiumMarker: Cesium.Entity | null = null;

  // 🔹 Convert UTM → Lat/Lon
  const utmToLatLon = (easting: number, northing: number, zoneNumber: number) => {
    const utmProj = `+proj=utm +zone=${zoneNumber} +datum=WGS84 +units=m +no_defs`;
    const wgs84 = "EPSG:4326";
    return proj4(utmProj, wgs84, [easting, northing]);
  };

  // 🔹 Add marker to both Cesium and OL
  const addMarker = (lon: number, lat: number) => {
    if (map) {
      // Remove old marker layer
      map.getLayers().forEach((layer) => {
        if ((layer as any).id === markerLayerId) map.removeLayer(layer);
      });

      const markerFeature = new Feature({
        geometry: new Point(fromLonLat([lon, lat], "EPSG:4326")),
      });

      const markerStyle = new Style({
        image: new Icon({
          src: iconMarker,
          anchor: [0.5, 1],
          scale: 0.08,
        }),
      });

      const vectorSource = new VectorSource({ features: [markerFeature] });
      const vectorLayer = new VectorLayer({ source: vectorSource, style: markerStyle });
      (vectorLayer as any).id = markerLayerId;
      vectorLayer.setZIndex(999);
      map.addLayer(vectorLayer);
    }

    if (viewer) {
      if (cesiumMarker) viewer.entities.remove(cesiumMarker);
      cesiumMarker = viewer.entities.add({
        position: Cesium.Cartesian3.fromDegrees(lon, lat),
        billboard: {
          image: iconMarker,
          width: 32,
          height: 32,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        },
      });
    }
  };

  // 🔹 Handle search action
  const handleGoTo = () => {
    let lonNum: number, latNum: number;

    try {
      setLoading(true);
      if (mode === "4326") {
        lonNum = parseFloat(lon);
        latNum = parseFloat(lat);
      } else {
        const [lonConverted, latConverted] = utmToLatLon(
          parseFloat(easting),
          parseFloat(northing),
          parseInt(zone, 10)
        );
        lonNum = lonConverted;
        latNum = latConverted;
      }

      if (isNaN(lonNum) || isNaN(latNum)) {
        throw new Error("مختصات نامعتبر است");
      }

      setError(null);
      addMarker(lonNum, latNum);

      // Animate camera
      if (map) {
        map.getView().animate({
          center: fromLonLat([lonNum, latNum],"EPSG:4326"),
          zoom: 16,
          duration: 800,
        });
      }

      if (viewer) {
        viewer.camera.flyTo({
          destination: Cesium.Cartesian3.fromDegrees(lonNum, latNum, 2000),
        });
      }
    } catch (err: any) {
      setError(err.message || "⚠️ خطا در تبدیل مختصات");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 text-sm space-y-3">
      {/* Mode Toggle */}
      <div className="flex gap-3">
        {[
          { id: "4326", label: "WGS84 (Lon/Lat)" },
          { id: "utm", label: "UTM" },
        ].map((m) => (
          <button
            key={m.id}
            onClick={() => setMode(m.id as "4326" | "utm")}
            className={`px-3 py-1  transition ${
              mode === m.id
                ? "bg-blue-600 text-white"
                : "bg-gray-100 hover:bg-gray-200"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Input Section */}
      {mode === "4326" ? (
        <div className="space-y-2 text-white">
          <CustomInput
            placeholder="طول جغرافیایی (X)"
            value={lon}
            onChange={(e) => setLon(e.target.value)}
          />
          <CustomInput
            placeholder="عرض جغرافیایی (Y)"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
          />
        </div>
      ) : (
        <div className="space-y-2 text-white">
          <CustomInput
            placeholder="زون"
            value={zone}
            onChange={(e) => setZone(e.target.value)}
          />
          <CustomInput
            placeholder="Easting (X)"
            value={easting}
            onChange={(e) => setEasting(e.target.value)}
          />
          <CustomInput
            placeholder="Northing (Y)"
            value={northing}
            onChange={(e) => setNorthing(e.target.value)}
          />
        </div>
      )}

      {error && <div className="text-red-600 text-sm">{error}</div>}

      <button
        onClick={handleGoTo}
        disabled={loading}
        className={`w-full py-2 rounded text-white transition ${
          loading
            ? "bg-gray-400 cursor-not-allowed"
            : "bg-green-600 hover:bg-green-700"
        }`}
      >
        {loading ? "در حال پردازش..." : "برو به موقعیت"}
      </button>
    </div>
  );
};

export default SearchPanel;
