import React from "react";
import { MapProfileProvider } from "./context/MapProfileContext";
import { MapProvider } from "./context/MapContext";
import Layout from "./components/Layout";
import "./index.css";
// import "cesium/Build/Cesium/Widgets/widgets.css";

const App: React.FC = () => {
  return (
    <div className="font-sans">
      <MapProvider>
        <MapProfileProvider>
          <Layout />
        </MapProfileProvider>
      </MapProvider>
    </div>
  );
};

export default App;
