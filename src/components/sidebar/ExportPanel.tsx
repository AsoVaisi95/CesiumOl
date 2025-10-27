import React, { useEffect, useState } from "react";
import { Feature } from "ol";
import { Trash } from "lucide-react";
import { StoredDraw } from "../../types/types";
import { downloadAsDXF, downloadAsGeoJSON, downloadAsKML, downloadAsKMZ, downloadAsShapefile, toFeature } from "../../utils/exportUtils";

const ExportPanel: React.FC = () => {
  const [data, setData] = useState<StoredDraw[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);

  //  Load data once from localStorage
  useEffect(() => {
    const raw = localStorage.getItem("cesium_drawings");
    if (raw) {
      try {
        setData(JSON.parse(raw));
      } catch {
        console.warn("Invalid drawings in localStorage");
      }
    }
  }, []);

  //  Toggle item selection
  const toggleSelect = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  //  Toggle all selections
  const toggleSelectAll = () => {
    if (selectAll) {
      setSelected([]);
    } else {
      setSelected(data.map((d) => d.id));
    }
    setSelectAll(!selectAll);
  };

  //  Handle export logic
  const exportSelected = async (format: "geojson" | "kml" | "dxf" | "shp" | "kmz") => {
    const selectedItems = data.filter((d) => selected.includes(d.id));
    const features = selectedItems.map(toFeature).filter(Boolean) as Feature[];

    if (!features.length) {
      alert("هیچ آیتمی انتخاب نشده است!");
      return;
    }

    try {
      switch (format) {
        case "geojson":
          downloadAsGeoJSON(features, "drawings.geojson");
          break;
        case "kml":
          downloadAsKML(features, "drawings.kml");
          break;
        case "dxf":
          downloadAsDXF(features, "drawings.dxf");
          break;
        case "shp":
          await downloadAsShapefile(features, "drawings.zip");
        case "kmz":
          downloadAsKML(features, "drawings.kmz");
          break;
      }
    } catch (error) {
      console.error("Export error:", error);
      alert("خطا در دانلود فایل!");
    }
  };

  //  Delete selected drawings
  const deleteSelected = () => {
    if (!selected.length) {
      alert("هیچ آیتمی برای حذف انتخاب نشده است!");
      return;
    }

    if (confirm(`آیا مطمئن هستید که می‌خواهید ${selected.length} آیتم را حذف کنید؟`)) {
      const newData = data.filter((d) => !selected.includes(d.id));
      setData(newData);
      localStorage.setItem("cesium_drawings", JSON.stringify(newData));
      setSelected([]);
      setSelectAll(false);
    }
  };

  //  Label helper
  const getTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      point: "نقطه",
      polyline: "خط",
      polygon: "چندضلعی",
      circle: "دایره",
      rectangle: "مستطیل",
    };
    return labels[type] || type;
  };

  //  Common export buttons config
  const exportButtons = [
    { label: "📄 GeoJSON", color: "bg-blue-600 hover:bg-blue-500", format: "geojson" },
    { label: "🗺️ KML", color: "bg-green-600 hover:bg-green-500", format: "kml" },
    // { label: "🗺️ KMZ", color: "bg-purple-600 hover:bg-purple-500", format: "kmz" },
    { label: "📐 DXF", color: "bg-yellow-600 hover:bg-yellow-500", format: "dxf" },
    // { label: "📦 Shapefile", color: "bg-purple-600 hover:bg-purple-500", format: "shp" },
  ] as const;

  return (
    <div className="p-4 text-gray-200 rounded-xl shadow-lg space-y-4 border border-gray-700">
      {/* ✅ Header controls */}
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={selectAll} onChange={toggleSelectAll} className="w-4 h-4 accent-blue-500" />
          <span className="text-sm">{selectAll ? "لغو انتخاب همه" : "انتخاب همه"}</span>
        </label>

        <button
          onClick={deleteSelected}
          disabled={!selected.length}
          className="flex items-center gap-1 text-red-500 disabled:text-gray-500 disabled:cursor-not-allowed hover:text-red-400 transition"
        >
          <Trash className="w-4 h-4" />
          <span className="text-sm">حذف انتخاب‌شده‌ها</span>
        </button>
      </div>

      {/* ✅ Data list */}
      <div className="max-h-80 overflow-y-auto space-y-2 border border-gray-700 rounded-lg p-2">
        {data.length === 0 && <p className="text-gray-500 text-sm text-center py-8">هیچ داده‌ای یافت نشد.</p>}

        {data.map((item) => (
          <label
            key={item.id}
            className={`flex items-center justify-between p-3 rounded transition ${
              selected.includes(item.id) ? "bg-blue-600/30 border border-blue-500" : "hover:bg-gray-800 border border-transparent"
            }`}
          >
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                onChange={() => toggleSelect(item.id)}
                className="w-4 h-4 accent-blue-500"
              />
              <div>
                <p className="text-sm font-medium">{getTypeLabel(item.type)}</p>
                <p className="text-xs text-gray-400">
                  {item.timestamp
                    ? new Date(item.timestamp).toLocaleString("fa-IR", {
                        year: "numeric",
                        month: "long",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "تاریخ نامشخص"}
                </p>
              </div>
            </div>
            <span className="text-xs text-gray-500">{item.coordinates.length} نقطه</span>
          </label>
        ))}
      </div>

      {/* ✅ Export Buttons */}
      <div>
        <p className="text-sm text-gray-400 mb-2">انتخاب فرمت دانلود:</p>
        <div className="grid grid-cols-2 gap-2">
          {exportButtons.map((btn) => (
            <button
              key={btn.format}
              onClick={() => exportSelected(btn.format)}
              disabled={!selected.length}
              className={`${btn.color} disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded py-2.5 text-sm transition font-medium`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ExportPanel;
