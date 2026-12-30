import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  build: { target: "es2023" },
  worker: { format: "es" },
  test: { include: ["test/**/*.test.ts"] },
});
