import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serves the site at /<repo>/. Override with VITE_BASE_PATH in CI.
export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/prediction-market-calibration/",
  plugins: [react()],
  optimizeDeps: {
    exclude: ["@duckdb/duckdb-wasm"],
  },
});
