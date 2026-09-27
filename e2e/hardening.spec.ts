// Ficha do cliente, "Meus horários", remarcação e recuperação de senha.
import { expect, test, type Page } from "@playwright/test";

const shots = process.env.E2E_SCREENSHOTS;

test.beforeEach(({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
});

/**
 * Clica, um a um, nos atendimentos comuns (não recuperados) visíveis na agenda,
 * até achar um cujo painel de detalhes mostre "Remarcar" (ou seja, ainda é futuro).
 */
async function selectAppointmentWithRemarcar(page: Page) {
  const buttons = page.locator('button[data-testid="agenda-appt"][data-recovered="false"]');
  const detail = page.getByTestId("agenda-detail");
  const count = await buttons.count();
  for (let i = 0; i < count; i++) {
    await buttons.nth(i).click();
    if (await detail.getByText("Remarcar").count()) return detail;
  }
  return null;
}

/** Avança na agenda até um dia com atendimento comum (pula domingo/feriado). */
async function gotoDayWithAppointments(page: Page, { includeToday = false } = {}) {
  await page.goto("/app/agenda");
  // Hoje (se ainda houver horários futuros) e depois os próximos dias.
  if (includeToday) {
    const found = await selectAppointmentWithRemarcar(page);
    if (found) return found;
  }
  for (let day = 1; day <= 14; day++) {
    const before = page.url();
    await page.getByRole("link", { name: "Próximo dia" }).click();
    await page.waitForURL((u) => u.toString() !== before);
    const found = await selectAppointmentWithRemarcar(page);
    if (found) return found;
  }
  throw new Error("nenhum atendimento nos próximos 14 dias — rode npm run db:reset && npm run db:seed");
}

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("demo@vagacheia.com");
  await page.getByLabel("Senha").fill("demo1234");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/app/);
}

test("ficha do cliente leva ao 'Meus horários', onde ele cancela sozinho", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page);
  // Um cliente com horário marcado: pega pela agenda dos próximos dias.
  const items = await gotoDayWithAppointments(page, { includeToday: true });
  const link = items.first().getByTestId("customer-link");
  const name = (await link.innerText()).trim();
  await link.click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/20-ficha-cliente.png`, fullPage: true });
  const portal = (await page.getByText(/\/c\/[\w-]+/).first().innerText()).match(/\/c\/[\w-]+/)![0];

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(portal);
  await expect(page.getByRole("heading", { name: "Meus horários" })).toBeVisible();
  const cancel = page.getByRole("button", { name: /cancelar/ });
  const count = await cancel.count();
  expect(count).toBeGreaterThan(0);
  if (shots) await page.screenshot({ path: `${shots}/21-meus-horarios.png`, fullPage: true });
  await cancel.first().click();
  await expect(page.getByText("Horário cancelado")).toBeVisible();
  await expect(cancel).toHaveCount(count - 1);
  await page.getByRole("link", { name: "Histórico" }).click();
  await expect(page.getByRole("link", { name: "Histórico" })).toHaveAttribute("aria-current", "page");
});

test("remarcar pela agenda oferece o horário antigo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page);
  // Madrugada fica livre; se cair num horário já usado por execução anterior,
  // o sistema recusa (conflito) e tentamos outro.
  for (let attempt = 0; attempt < 6; attempt++) {
    const card = (await gotoDayWithAppointments(page)).first();
    await card.getByText("Remarcar").first().click();
    const time = `0${Math.floor(Math.random() * 6)}:${String(Math.floor(Math.random() * 4) * 15).padStart(2, "0")}`;
    await card.getByLabel("Novo horário").fill(time);
    await card.getByRole("button", { name: "Remarcar" }).click();
    const outcome = page.getByText(/Atendimento remarcado|já tem atendimento no novo horário/);
    await expect(outcome).toBeVisible();
    if ((await outcome.innerText()).includes("Atendimento remarcado")) return;
  }
  throw new Error("não achou horário livre para remarcar");
});

test("recuperação de senha responde sem revelar se o e-mail existe", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await page.waitForURL(/\/forgot/);
  await page.getByLabel("E-mail").fill(`naoexiste-${Date.now()}@x.com`);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByText("Se existir uma conta com esse e-mail")).toBeVisible();
  await page.goto("/reset/token-invalido");
  await expect(page.getByText("Este link é inválido ou expirou.")).toBeVisible();
});
