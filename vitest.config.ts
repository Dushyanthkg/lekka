import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests run against a separate database (lekka_test) that is wiped before each run.
// Override with TEST_DATABASE_URL; by default it's DATABASE_URL with the name swapped.
try {
  process.loadEnvFile(".env");
} catch {} // no .env file (e.g. CI): use the environment as-is
const env = process.env;
function testDbUrl() {
  if (env.TEST_DATABASE_URL) return env.TEST_DATABASE_URL;
  if (!env.DATABASE_URL) throw new Error("Set DATABASE_URL or TEST_DATABASE_URL");
  const u = new URL(env.DATABASE_URL);
  u.pathname = "/lekka_test";
  return u.toString();
}

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/empty.ts"),
    },
  },
  test: {
    environment: "node",
    globalSetup: ["tests/global-setup.ts"],
    env: { DATABASE_URL: testDbUrl(), SESSION_SECRET: "test-secret-test-secret-test-secret-123" },
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
