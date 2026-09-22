import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Dev-only: serves the approved prototype same-origin at /proto/ so the
      // React port can be diffed against it. Run `npx serve prototype -l 3111`
      // alongside `npm run dev`.
      "/proto": {
        target: "http://localhost:3111",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proto/, ""),
      },
    },
  },
  build: { target: "es2020", assetsInlineLimit: 0 },
});
