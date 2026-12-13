import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const KNOWN_LARGE_CHUNK_LIMIT_KB = 5000;
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET;

export default defineConfig({
  cacheDir: process.env.MAUTH_VITE_CACHE_DIR,
  plugins: [react()],
  define: {
    __MAUTH_WEB_BUILD_ID__: JSON.stringify(process.env.MAUTH_WEB_BUILD_ID ?? new Date().toISOString()),
    __MAUTH_WEB_VERSION__: JSON.stringify(process.env.npm_package_version ?? "0.1.0"),
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "@mauth-studio/diagram-plotly": path.resolve(import.meta.dirname, "../../packages/diagram-plotly/src/index.ts"),
      "@mauth-studio/shared": path.resolve(import.meta.dirname, "../../packages/shared/src/index.ts"),
    },
  },
  server: {
    port: 5173,
    proxy: apiProxyTarget
      ? {
          "/api": {
            target: apiProxyTarget,
          },
        }
      : undefined,
  },
  build: {
    // Plotly is intentionally lazy-loaded by StatsChartDiagram, but the generated
    // dependency chunk is larger than Vite's generic 500 KB browser-app default.
    chunkSizeWarningLimit: KNOWN_LARGE_CHUNK_LIMIT_KB,
    rolldownOptions: {
      onLog(level, log, defaultHandler) {
        const isJsxGraphEvalWarning = level === "warn" && log.code === "EVAL" && Boolean(log.id?.includes("/jsxgraph/"));
        if (isJsxGraphEvalWarning) return;
        defaultHandler(level, log);
      },
      output: {
        codeSplitting: {
          groups: [
            { name: "plotly", test: /node_modules[\\/]plotly\.js-dist-min[\\/]/ },
            { name: "jsxgraph", test: /node_modules[\\/]jsxgraph[\\/]/ },
            {
              name: "math-rendering",
              test: /node_modules[\\/](mathjax-full|speech-rule-engine|wicked-good-xpath|@babel[\\/]runtime)[\\/]/,
            },
          ],
        },
      },
    },
  },
});
