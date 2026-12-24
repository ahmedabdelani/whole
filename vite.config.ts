import { defineConfig } from "vite";

export default defineConfig({
  appType: "spa",
  server: {
    hmr: process.env.DISABLE_HMR !== "true",
    watch: process.env.DISABLE_HMR === "true" ? null : {},
  },
});
