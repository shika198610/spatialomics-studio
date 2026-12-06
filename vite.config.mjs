import { defineConfig } from "vite";

export default defineConfig({
  server: {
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
});

