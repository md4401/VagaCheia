// Visão do barbeiro, modo "vagou 16h", assinatura, API de integração e relatórios.
import { expect, test, type Page } from "@playwright/test";

const shots = process.env.E2E_SCREENSHOTS;

// Ações destrutivas pedem confirmação (window.confirm): o teste aceita.
test.beforeEach(({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
});

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("demo1234");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/app/);
}

test("barbeiro vê só a própria agenda", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, "lucas@vagacheia.com");
  await expect(page.getByRole("heading", { name: "Minha agenda" })).toBeVisible();
  await expect(page.getByText("Resumo do dia")).toBeVisible();
  await expect(page.getByRole("link", { name: "Dashboard" })).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/10-barbeiro.png`, fullPage: true });
  await page.goto("/app/customers");
  await expect(page).toHaveURL(/\/app\/me/);
});

test("barbeiro avisa vaga pelo WhatsApp e o sistema responde", async ({ page }) => {
  await login(page, "demo@vagacheia.com");
  // Limpa vagas de madrugada deixadas por execuções anteriores (pela própria agenda).
  await page.goto("/app/agenda");
  await page.getByRole("link", { name: "Próximo dia" }).click();
  await page.waitForURL(/date=/);
  const leftovers = page.locator('button[data-testid="agenda-slot"]', { hasText: /^0[0-7]:\d{2} · Vaga/ });
  const detail = page.getByTestId("agenda-detail");
  for (let n = await leftovers.count(); n > 0; n--) {
    await leftovers.first().click();
    await detail.getByRole("button", { name: "Fechar vaga" }).click();
    await expect(leftovers).toHaveCount(n - 1);
  }
  // Madrugada de amanhã fica livre na agenda; se cair em cima de uma vaga de
  // execução anterior, o sistema responde com erro e tentamos outro horário.
  for (let attempt = 0; attempt < 5; attempt++) {
    const hour = Math.floor(Math.random() * 6);
    const minute = String(Math.floor(Math.random() * 60)).padStart(2, "0");
    await page.goto("/dev/inbox");
    await page.locator('select[name="phone"]').selectOption({ label: "Lucas Ferreira" });
    await page.locator('input[name="text"]').first().fill(`vagou amanhã ${hour}h${minute}`);
    await page.getByRole("button", { name: "Barbeiro avisa vaga" }).click();
    await page.getByRole("link", { name: /Lucas Ferreira/ }).first().click();
    const last = page.locator("p.whitespace-pre-wrap").last();
    await expect(last).toContainText(/Abri a vaga|Não consegui/);
    if ((await last.innerText()).includes(`Abri a vaga amanhã às 0${hour}:${minute}`)) break;
    expect(attempt, await last.innerText()).toBeLessThan(4);
  }
  if (shots) await page.screenshot({ path: `${shots}/11-barbeiro-whatsapp.png` });
});

test("assinatura em modo dev ativa o plano", async ({ page }) => {
  await login(page, "demo@vagacheia.com");
  await page.goto("/app/billing");
  const assinar = page.getByRole("button", { name: "Assinar" }).first();
  await assinar.click();
  await expect(page.getByText("Plano ativado")).toBeVisible();
  await expect(page.getByRole("button", { name: "Plano atual" })).toHaveCount(1);
  if (shots) await page.screenshot({ path: `${shots}/12-assinatura.png`, fullPage: true });
});

test("API de integração com chave criada no painel", async ({ page, request }) => {
  await login(page, "demo@vagacheia.com");
  await page.goto("/app/settings");
  await page.getByPlaceholder("Nome (ex.: Trinks)").fill("Teste e2e");
  await page.getByRole("button", { name: "Criar chave" }).click();
  const key = (await page.locator("code", { hasText: "vc_live_" }).innerText()).trim();
  const payload = {
    source: "e2e",
    external_id: `e2e-${Date.now()}`,
    // Atendimento histórico (como numa importação), em data aleatória de 2025:
    // não disputa a agenda futura com outros testes.
    starts_at: new Date(Date.UTC(2025, 0, 1) + Math.floor(Math.random() * 300 * 24 * 60) * 60_000).toISOString(),
    status: "completed",
    barber: { name: "Matheus Prado" },
    service: { name: "Corte" },
    customer: { name: "Cliente API", phone: "11955554444" },
  };
  const unauthorized = await request.post("/api/v1/appointments", { data: payload });
  expect(unauthorized.status()).toBe(401);
  const res = await request.post("/api/v1/appointments", { data: payload, headers: { Authorization: `Bearer ${key}` } });
  expect(res.status(), await res.text()).toBe(200);
  expect((await res.json()).results[0]).toMatchObject({ ok: true, action: "created" });
});

test("grupo de controle aparece nos relatórios", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page, "demo@vagacheia.com");
  await page.goto("/app/settings");
  await page.locator('input[name="holdoutPercent"]').fill("10");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Configurações salvas.")).toBeVisible();
  await page.goto("/app/reports");
  await expect(page.getByText("Receita/cliente (controle)")).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/13-relatorios.png`, fullPage: true });
});
