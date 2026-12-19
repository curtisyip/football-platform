/// <reference types="vitest/config" />
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    // Same origin in development: the browser only talks to Vite, which forwards /api
    // to the NestJS app. Session cookies then need no CORS (CLAUDE.md, Auth).
    proxy: {
      // The end-to-end tests point this at their own API (e2e/playwright.config.ts).
      "/api": {
        target: process.env.API_PROXY_TARGET ?? "http://localhost:3000",
        changeOrigin: false,
      },
      // Public pages and their images are rendered by the API too (decision 0009).
      // Regexes, so "/t/" does not catch the organiser app's "/tournaments".
      "^/t/": { target: process.env.API_PROXY_TARGET ?? "http://localhost:3000" },
      "^/static/": { target: process.env.API_PROXY_TARGET ?? "http://localhost:3000" },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
