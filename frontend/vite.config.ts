import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import tailwindcss from "@tailwindcss/vite"

const demoOnly = process.env.VITE_DEMO_ONLY === "true"

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: demoOnly
        ? {
            demo: fileURLToPath(new URL("./demo.html", import.meta.url)),
          }
        : {
            main: fileURLToPath(new URL("./index.html", import.meta.url)),
            demo: fileURLToPath(new URL("./demo.html", import.meta.url)),
          },
    },
  },
})