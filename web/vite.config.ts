import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const fn = path.resolve(__dirname, "../functions/src");
const shim = (f: string) => path.resolve(__dirname, "src/serverless/shims", f);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: "@shared", replacement: path.join(fn, "shared") },
      { find: "@fn", replacement: fn },
      // free (Spark) plan: server-only modules used by the API routes, swapped for browser versions
      { find: /^express$/, replacement: shim("express.ts") },
      { find: /^multer$/, replacement: shim("multer.ts") },
      { find: /^pdf-parse\/lib\/pdf-parse\.js$/, replacement: shim("pdf-parse.ts") },
      { find: /^mammoth$/, replacement: path.join(fn, "../node_modules/mammoth/mammoth.browser.js") },
      { find: /^exceljs$/, replacement: path.join(fn, "../node_modules/exceljs/dist/exceljs.min.js") },
      { find: /^buffer$/, replacement: path.resolve(__dirname, "node_modules/buffer/index.js") },
    ],
  },
  server: { port: 5173, proxy: { "/api": process.env.VITE_API_PROXY ?? "http://localhost:8787" }, fs: { allow: [".."] } },
  build: { outDir: "dist", chunkSizeWarningLimit: 4000, target: "es2022" },
  optimizeDeps: { esbuildOptions: { target: "es2022" } },
});
