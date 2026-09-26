import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Em ambientes com Chromium pré-instalado (ex.: containers de CI) usa o binário local.
const chromium = process.env.PW_CHROMIUM_PATH ?? "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // Os testes compartilham o banco de demonstração: um de cada vez.
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    launchOptions: existsSync(chromium) ? { executablePath: chromium } : {},
  },
});
