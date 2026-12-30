import { defineConfig } from "vite";
import { resolve } from "node:path";

// EDIT: GitHub Pages needs the repository name in the base path.
// Both pages are explicit build entries so credits.html is included in dist.
export default defineConfig({
  base: "/StackBlitz/",
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        credits: resolve(__dirname, "credits.html"),
        finisherEditor: resolve(__dirname, "finisher-editor.html")
      }
    }
  }
});
