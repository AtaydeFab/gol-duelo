import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Colyseus usa process.send si existe (integración con PM2); con hilos no hay canal IPC.
    pool: "threads",
    testTimeout: 20_000,
    fileParallelism: false,
  },
});
