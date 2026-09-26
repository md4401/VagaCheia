import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/vagacheia_test",
      MESSAGING_PROVIDER: "dev",
      APP_URL: "http://localhost:3000",
    },
    globalSetup: ["tests/global-setup.ts"],
    // Os testes de integração compartilham o banco de teste.
    fileParallelism: false,
  },
});
