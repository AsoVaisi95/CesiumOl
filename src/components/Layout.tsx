// src/components/Layout.tsx
import React from "react";
import { useMapProfile } from "../context/MapProfileContext";
import Sidebar from "./sidebar/Sidebar";
import MousePositionBar from "./MousePositionBar";
import ScaleBar from "./Scalebar";
import InitCesium from "./InitCesium";
import InitOl from "./InitOl";
import Compass from "./Compass";
import PopupOverlay from "./Popup";

const Layout: React.FC = () => {
  const { profile } = useMapProfile();
  const mapType = profile.mapType;

  return (
    <main dir="rtl" className="relative w-screen h-screen bg-gray-900">
      <PopupOverlay />

      <Sidebar />

      <div className="absolute top-0 left-0 w-full h-full pl-16">
        <div className="absolute inset-0 transition-opacity duration-500">{mapType === "3d" ? <InitCesium /> : <InitOl />}</div>
      </div>

      <div className="z-1000 bg-gray-800 absolute bottom-0 left-0 p-1 flex flex-row gap-1" style={{ opacity: 0.7 }}>
        <MousePositionBar />
        <ScaleBar />
      </div>

      <Compass size={80} className="absolute bottom-10 left-5 bg-gray-800" />
    </main>
  );
};

export default Layout;
