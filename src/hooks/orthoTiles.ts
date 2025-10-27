import TileLayer from "ol/layer/Tile";
import XYZ from "ol/source/XYZ";
import axios from "axios";
import ImageTile from "ol/ImageTile";

function base64ToBlobUrl(base64: string, mime = "image/png"): string {
  const byteChars = atob(base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  const blob = new Blob([byteArray], { type: mime });
  return URL.createObjectURL(blob);
}

export function createOrthophotoLayer() {
  return new TileLayer({
    source: new XYZ({
      // dummy URL just to trigger tile coordinates {z}/{x}/{y}
      url: "http://dummy/{z}/{x}/{y}.png",
      tileLoadFunction: async (tile, src) => {
        try {
          // Extract z/x/y.png from the URL
          const match = src.match(/(\d+)\/(\d+)\/(\d+)\.png/);
          if (!match) return;
          const [, z, x, y] = match;

          // Build your API RouteExtension
          const routeExtension = `D${z}/${x}/${y}.png`;

          // Call your backend API
          const response = await axios.get(import.meta.env.VITE_ORTHOPHOTO_SERVICE_URL, {
            params: {
              Layer: 2,
              RouteExtension: routeExtension,
              Module: "Orthophoto",
              Method: "Tiles",
            },
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
              "RPK-Client-Id": import.meta.env.VITE_ORTHOPHOTO_SERVICE_CLIENT_ID,
              "RPK-Client-Secret": import.meta.env.VITE_ORTHOPHOTO_SERVICE_CLIENT_SECRET,
              Authorization: "Bearer null",
            },
            responseType: "json",
          });

          const base64 = response.data?.data;
          if (base64) {
            const url = base64ToBlobUrl(base64, "image/png");
            const imageTile = tile as ImageTile;
            (imageTile.getImage() as HTMLImageElement).src = url;
          }
        } catch (err) {
          console.error("Tile load error:", err);
        }
      },
    }),
  });
}
