import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 120000,
    env: {
      NODE_ENV: "test",
      JWT_SECRET: "test-secret-that-is-long-enough-for-hs256-signing",
      UPLOAD_DIR: "storage/test-uploads",
      JOBS_ENABLED: "false",
      AUTH_RATE_LIMIT: "1000",
      API_RATE_LIMIT: "100000",
    },
  },
});
