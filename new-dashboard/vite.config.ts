import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";
import { careinVersionJson, resolveBuildId } from "./buildVersion";

// The build id (see buildVersion.ts): one per production build, baked into the
// bundle AND written to version.json, so an open tab can tell when the server
// has moved on. The dev server gets "" — and an empty id means no checks.
export default defineConfig(({ command }) => {
  const buildId = command === "build" ? resolveBuildId() : "";
  return {
    plugins: [react(), tailwindcss(), careinVersionJson(buildId)],
    define: {
      __CAREIN_BUILD_ID__: JSON.stringify(buildId),
    },
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "client", "src"),
        "@shared": path.resolve(import.meta.dirname, "shared"),
        "@assets": path.resolve(import.meta.dirname, "attached_assets"),
      },
    },
    envDir: path.resolve(import.meta.dirname),
    root: path.resolve(import.meta.dirname, "client"),
    build: {
      outDir: path.resolve(import.meta.dirname, "dist/public"),
      emptyOutDir: true,
    },
    server: {
      port: 3005,
      strictPort: false,
      host: true,
      allowedHosts: ["localhost", "127.0.0.1"],
      proxy: {
        '/api/slot-markers': {
          target: 'http://localhost:5003',
          changeOrigin: true,
        },
      },
      fs: {
        strict: true,
        deny: ["**/.*"],
      },
    },
  };
});
