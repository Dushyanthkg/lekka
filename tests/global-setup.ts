import { execSync } from "node:child_process";
import type { TestProject } from "vitest/node";

// Brings the test database up to the latest schema. It never deletes data:
// every test creates its own fresh business, so tests don't see each other's rows.
export default function setup(project: TestProject) {
  const url = project.config.env.DATABASE_URL as string;
  // Safety net: tests must never run against a real database.
  if (!/test/i.test(new URL(url).pathname)) throw new Error(`Refusing to run tests on non-test database: ${url}`);
  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
    stdio: "pipe",
  });
}
