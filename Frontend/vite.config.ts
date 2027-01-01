import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { viteStaticCopy } from "vite-plugin-static-copy";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  // Shown in Settings, to see at a glance which version is running.
  define: { __BUILT_AT__: JSON.stringify(new Date().toISOString()) },
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    viteStaticCopy({
      targets: ["cmaps", "standard_fonts", "wasm"].map((name) => ({ src: `node_modules/pdfjs-dist/${name}/*`, dest: `pdfjs/${name}`, rename: { stripBase: true } })),
    }),
    mode === "development" && componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@radix-ui") || id.includes("cmdk") || id.includes("sonner")) {
            return "vendor-ui";
          }
          if (id.includes("@tanstack")) return "vendor-query";
          if (id.includes("lucide-react")) return "vendor-icons";
          if (id.includes("react-router") || id.includes("/react/") || id.includes("/react-dom/")) {
            return "vendor-react";
          }
        },
      },
    },
  },
}));
