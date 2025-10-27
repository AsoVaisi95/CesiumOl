import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "path";
import cesium from "vite-plugin-cesium";

export default defineConfig({
  plugins: [react(), tailwindcss(), cesium()],
  server: {
    fs: {
      allow: [".", "./node_modules/cesium/Build/Cesium"],
    },
  },
  optimizeDeps: {
    include: ["cesium"],
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
});
