import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    cssCodeSplit: true,
  },
  server: {
    port: 5173,
    proxy: {
      // Keep the browser-facing Host header so the Worker's same-origin check
      // and local direct-upload URL rewriting see localhost:5173.
      "/api": { target: "http://127.0.0.1:8788", changeOrigin: false },
      // Local Cloudflare Images mock (direct upload + delivery) when using the
      // optional Vite HMR server against a separately running `dev:worker`.
      "/__cf_local": { target: "http://127.0.0.1:8788", changeOrigin: false },
    },
  },
});
