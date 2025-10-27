import { useState } from "react";
import { Menu, Search, Layers, Settings, Info, UploadCloud, Ruler, Anchor, ChevronRight } from "lucide-react";
import ToolsPanel from "./ToolsPanel";
import DrawingPanel from "./DrawingPanel";
import LayerManager from "./LayersPanel2";
import { useMapProfile } from "../../context/MapProfileContext";
import SearchPanel from "./SearchPanel";
import InfoPanel from "./InfoPanel";
import ImportPanel from "./ImportPanel";

// Note: I've updated some icons to ones that might fit the theme better, like Ruler and UploadCloud.
// You can use your original icons if you prefer.
export default function Sidebar() {
  const [sidebarOpen, setSidebarOpen] = useState(true); // Default to open for better initial view
  const [activePanel, setActivePanel] = useState("layers");
  const { profile, setMapType, setIsContractTool } = useMapProfile();
  const mapType = profile.mapType;

  const sidebarPanels = [
    { id: "search", icon: Search, title: "جستجو", component: <SearchPanel /> },
    { id: "layers", icon: Layers, title: "لایه ها", component: <LayerManager /> },
    { id: "measure", icon: Ruler, title: "ترسیم و اندازه گیری", component: <DrawingPanel /> },
    { id: "import", icon: UploadCloud, title: "بارگزاری", component: <ImportPanel /> },
    // { id: "export", icon: Download, title: "خروجی", component: <ExportPanel /> },
    { id: "tools", icon: Settings, title: "ابزار", component: <ToolsPanel /> },
    { id: "info", icon: Info, title: "اطلاعات", component: <InfoPanel /> },
  ];

  const currentPanel = sidebarPanels.find((p) => p.id === activePanel);

  return (
    // Changed: Main container with dark, blurred background
    <div className="absolute top-0 right-0 h-full z-30 flex flex-row-reverse">
      {/* Sidebar Panel */}
      <div
        // Changed: Smooth transition for width
        className={`bg-zinc-900/80 backdrop-blur-md border-r border-zinc-700 flex flex-col transition-all duration-300 ease-in-out ${
          sidebarOpen ? "w-80" : "w-0"
        }`}
      >
        {/* Changed: Hide content when collapsed */}
        <div className={`flex flex-col min-w-[20rem] h-full ${!sidebarOpen && "hidden"}`}>
          <div className="p-4 border-b border-zinc-700 flex justify-between items-center">
            <h2 className="font-semibold text-zinc-100">{currentPanel?.title}</h2>
            <button
              onClick={() => setSidebarOpen(false)}
              className="p-1 text-zinc-400 hover:text-white hover:bg-zinc-700 rounded-md"
              title="Collapse"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {currentPanel?.component || <div className="text-sm text-zinc-400">Select a panel.</div>}
          </div>
        </div>
      </div>

      {/* Icon Rail */}
      <div className="w-16 bg-zinc-900/80 backdrop-blur-md border-r border-zinc-700 flex flex-col items-center">
        {/* Changed: Hamburger menu now outside the main panel flow */}
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-4 text-zinc-400 hover:text-white hover:bg-zinc-800"
          title={sidebarOpen ? "Collapse" : "Expand"}
        >
          {/* Changed: Logic to show menu icon only when sidebar is closed */}
          {!sidebarOpen && <Menu className="w-5 h-5" />}
        </button>

        <div className="flex-1 flex flex-col items-center space-y-2 mt-2">
          {sidebarPanels.map((panel) => {
            const Icon = panel.icon;
            // Changed: Active state is now a solid blue background
            const isActive = activePanel === panel.id && sidebarOpen;
            return (
              <button
                key={panel.id}
                onClick={() => {
                  setActivePanel(panel.id);
                  if (!sidebarOpen) setSidebarOpen(true);
                }}
                className={`p-3 rounded-lg transition-colors ${
                  isActive ? "bg-blue-600 text-white" : "text-zinc-400 hover:bg-zinc-800 hover:text-white"
                }`}
                title={panel.title}
              >
                <Icon className="w-5 h-5" />
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center mb-2 space-y-2">
          <button
            onClick={() => setIsContractTool(!profile.isContractTool)}
            className={`p-2 rounded-lg ${
              profile.isContractTool ? "bg-blue-600 text-white" : "text-zinc-400 hover:bg-zinc-800 hover:text-white"
            }`}
            title="Contract Tool"
          >
            <Anchor size={18} />
          </button>

          {/* Changed: Subtle separator */}
          <div className="w-8 h-[1px] bg-zinc-700 my-1" />

          {/* 2D / 3D Switcher */}
          <div className="bg-zinc-800 rounded-lg p-1 flex flex-col space-y-1">
            {["2d", "3d"].map((mode) => (
              <button
                key={mode}
                onClick={() => setMapType(mode as "2d" | "3d")}
                className={`px-2 py-1 text-xs font-semibold rounded-md ${
                  mapType === mode ? "bg-red-600 text-white" : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                {mode.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
