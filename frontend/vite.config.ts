import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // API_PROXY_TARGET lets the E2E harness (port 8123) stay same-origin.
    proxy: {
      "/api/v1": process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8000",
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith("/src/i18n/enDictionary.ts")) return "en-dictionary";
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/react-router")
          ) {
            return "react-vendor";
          }
          if (
            id.includes("node_modules/lucide-react") ||
            id.includes("node_modules/@radix-ui")
          ) {
            return "ui-primitives";
          }
          if (
            id.includes("node_modules/react-markdown") ||
            id.includes("node_modules/remark-") ||
            id.includes("node_modules/micromark") ||
            id.includes("node_modules/mdast-") ||
            id.includes("node_modules/dompurify")
          ) {
            return "markdown-vendor";
          }
        },
      },
    },
  },
});
