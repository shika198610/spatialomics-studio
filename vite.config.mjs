import { defineConfig } from "vite";

const proxy = {
  "/api": {
    target: process.env.STUDIO_API_TARGET || "http://127.0.0.1:8000",
    changeOrigin: true,
  },
};

export default defineConfig({
  define: { __STUDIO_PUBLIC_DEMO__: JSON.stringify(process.env.STUDIO_PUBLIC_DEMO === "1") },
  server: {
    proxy,
    watch: {
      ignored: [
        "**/.qa/**",
        "**/.python-deps/**",
        "**/.venv/**",
        "**/data/raw/**",
        "**/docs/screenshots/**",
      ],
    },
  },
  preview: { proxy },
});

