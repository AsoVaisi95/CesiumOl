// import { useEffect, useRef, useState } from "react";
// import Map from "ol/Map";
// import Overlay from "ol/Overlay";

// interface PopupProps {
//   map: Map | null;
// }

// export default function FeaturePopup({ map }: PopupProps) {
//   const popupRef = useRef<HTMLDivElement | null>(null);
//   const [overlay, setOverlay] = useState<Overlay | null>(null);
//   const [content, setContent] = useState<any>(null);

//   useEffect(() => {
//     if (!map || !popupRef.current) return;

//     const ov = new Overlay({
//       element: popupRef.current,
//       autoPan: { animation: { duration: 250 } },
//       positioning: "bottom-center",
//       stopEvent: true,
//     });
//     map.addOverlay(ov);
//     setOverlay(ov);

//     // Handle click on map
//     const handleClick = (evt: any) => {
//       let found = false;
//       map.forEachFeatureAtPixel(evt.pixel, (feature) => {
//         found = true;
//         const props = feature.getProperties();
//         setContent(props); // save feature attributes
//         ov.setPosition(evt.coordinate);
//       });

//       if (!found) {
//         setContent(null);
//         ov.setPosition(undefined);
//       }
//     };

//     map.on("singleclick", handleClick);

//     return () => {
//       map.un("singleclick", handleClick);
//       map.removeOverlay(ov);
//     };
//   }, [map]);

//   return (
//     <div
//       ref={popupRef}
//       className="bg-white border border-gray-300 rounded-lg shadow-lg p-2 text-xs max-w-[200px]"
//       style={{ display: content ? "block" : "none" }}
//     >
//       {content ? (
//         <div>
//           <h4 className="font-bold mb-1">جزئیات</h4>
//           <ul className="space-y-1">
//             {Object.entries(content)
//               .filter(([k]) => k !== "geometry") // exclude raw geometry
//               .map(([key, value]) => (
//                 <li key={key}>
//                   <span className="font-semibold">{key}:</span> {String(value)}
//                 </li>
//               ))}
//           </ul>
//         </div>
//       ) : null}
//     </div>
//   );
// }
