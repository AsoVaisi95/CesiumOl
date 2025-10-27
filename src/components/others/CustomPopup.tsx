import React from "react";
import type { ContractData } from "../../types/types";

// --- Sub-components for better organization ---

// A reusable component for table rows to avoid repetition
const InfoRow: React.FC<{ label: string; value?: string | number | null }> = ({ label, value }) => (
  <tr>
    <td className="border px-2 py-1 bg-gray-100 font-semibold">{label}</td>
    <td className="border px-2 py-1">{value || "-"}</td>
  </tr>
);

// A reusable component for download links
const DownloadLink: React.FC<{ url?: string | null }> = ({ url }) => {
  if (!url) return <span>-</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="text-blue-600 underline hover:text-blue-800 transition-colors"
    >
      دانلود
    </a>
  );
};

// --- Main Popup Component ---

interface CustomPopupProps {
  data: ContractData;
  onClose: () => void;
}

const CustomPopup: React.FC<CustomPopupProps> = ({ data, onClose }) => {
  return (
    // Added a max-width and white background for better container styling
    <div dir="rtl" className="p-3 bg-white rounded shadow-lg max-w-sm w-full">
      <table className="w-full border-collapse border border-gray-300 text-[13px] text-right">
        <tbody>
          <InfoRow label="نام لایه" value={data.layer} />
          <InfoRow label="طول جغرافیایی" value={data.lon?.toFixed(6)} />
          <InfoRow label="عرض جغرافیایی" value={data.lat?.toFixed(6)} />
          <InfoRow label="شماره قرارداد" value={data.contractID} />
          <InfoRow label="پیمانکار" value={data.company} />
          <tr>
            <td className="border px-2 py-1 bg-gray-100 font-semibold">فایل اکسل</td>
            <td className="border px-2 py-1">
              <DownloadLink url={data.data_url} />
            </td>
          </tr>
          <tr>
            <td className="border px-2 py-1 bg-gray-100 font-semibold">فایل اورتوفوتو</td>
            <td className="border px-2 py-1">
              <DownloadLink url={data.ortho_url} />
            </td>
          </tr>
          <tr>
            <td className="border px-2 py-1 bg-gray-100 font-semibold">تصاویر خام</td>
            <td className="border px-2 py-1">
              {data.raw_files?.length
                ? data.raw_files.map((file, index) => (
                    <a
                      key={index}
                      href={file}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 underline hover:text-blue-800 transition-colors mx-1"
                    >
                      فایل {index + 1}
                    </a>
                  ))
                : "-"}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="text-center mt-3">
        <button
          onClick={onClose}
          className="bg-gray-200 px-4 py-1.5 rounded text-xs font-bold text-gray-700 hover:bg-gray-300 transition-colors focus:outline-none focus:ring-2 focus:ring-gray-400"
        >
          بستن
        </button>
      </div>
    </div>
  );
};

export default CustomPopup;
