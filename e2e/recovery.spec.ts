// Fluxo principal ponta a ponta sobre o seed de demonstração:
// cancelar → oferta no WhatsApp (simulador) → reservar com um toque → receita recuperada.
// Requer: npm run db:reset && npm run db:seed && app rodando com o simulador ligado.
import { expect, test, type Page } from "@playwright/test";

const shots = process.env.E2E_SCREENSHOTS;

// Ações destrutivas pedem confirmação (window.confirm): o teste aceita.
test.beforeEach(({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill("demo@vagacheia.com");
  await page.getByLabel("Senha").fill("demo1234");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await allowSendingAnyTime(page);
}

/**
 * A barbearia só envia mensagens na janela configurada (padrão 8h–21h). Para o
 * teste não depender do relógio, abre a janela para o dia inteiro.
 */
async function allowSendingAnyTime(page: Page) {
  await page.goto("/app/settings");
  await page.locator('input[name="sendFromHour"]').fill("0");
  await page.locator('input[name="sendUntilHour"]').fill("24");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Configurações salvas.")).toBeVisible();
}

/** Abre no simulador uma conversa com oferta ainda pendente. */
async function openPendingOffer(page: Page) {
  await page.goto("/dev/inbox");
  const reservar = page.locator("button:enabled", { hasText: /^Reservar \d{2}:\d{2}$/ }).first();
  for (const thread of await page.locator("ul li a").all()) {
    await thread.click();
    await page.waitForLoadState("networkidle");
    if (await reservar.count()) return reservar;
  }
  throw new Error("nenhuma oferta pendente no simulador");
}

/** Cancela o próximo horário comum (não recuperado) nos próximos dias. */
async function cancelUpcoming(page: Page) {
  await page.goto("/app/agenda");
  const buttons = page.locator('button[data-testid="agenda-appt"][data-recovered="false"]');
  const detail = page.getByTestId("agenda-detail");
  const cancelBtn = detail.getByRole("button", { name: "Cancelar e recuperar vaga" });
  // Começa amanhã: hoje o horário pode estar perto demais para virar vaga.
  for (let day = 1; day <= 14; day++) {
    const before = page.url();
    await page.getByRole("link", { name: "Próximo dia" }).click();
    await page.waitForURL((url) => url.toString() !== before);
    const count = await buttons.count();
    for (let i = 0; i < count; i++) {
      await buttons.nth(i).click();
      if (await cancelBtn.count()) {
        await cancelBtn.click();
        return;
      }
    }
  }
  throw new Error("nenhum horário para cancelar nos próximos 14 dias — rode npm run db:reset && npm run db:seed");
}

async function recoveredToday(page: Page) {
  await page.goto("/app");
  const hint = await page.getByText(/^\d+ horários? preenchidos?$/).first().innerText();
  return Number(hint.split(" ")[0]);
}

test("cancelamento vira horário recuperado", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page);
  const before = await recoveredToday(page);
  if (shots) await page.screenshot({ path: `${shots}/1-dashboard.png`, fullPage: true });

  await cancelUpcoming(page);
  // O cancelamento redireciona de volta para a agenda; a vaga recém-criada
  // aparece como um bloco de "vaga" no calendário — clica para ver os detalhes.
  await page.getByTestId("agenda-slot").first().click();
  await expect(page.getByTestId("agenda-detail").getByText("Vaga aberta ·")).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/2-agenda.png`, fullPage: true });

  // O cliente mais bem ranqueado recebeu a oferta no WhatsApp.
  const reservar = await openPendingOffer(page);
  if (shots) await page.screenshot({ path: `${shots}/3-whatsapp-oferta.png` });
  await reservar.click();
  await expect(page.getByText("Horário confirmado!")).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/4-whatsapp-confirmado.png` });

  // A campanha registra a trilha completa.
  await page.goto("/app/campaigns");
  // A campanha que acabou de ser preenchida (outros testes podem ter criado outras antes).
  await page.getByRole("row").filter({ hasText: "Preenchida" }).first().getByRole("link").click();
  await expect(page.getByText("Receita recuperada ·")).toBeVisible();
  await expect(page.getByText("Reservou")).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/5-campanha.png`, fullPage: true });

  expect(await recoveredToday(page)).toBe(before + 1);
});

test("link da oferta mostra vaga preenchida para quem chegou depois", async ({ page, request }) => {
  await login(page);
  await page.goto("/dev/inbox");
  // Outro candidato da campanha anterior: a oferta dele foi encerrada quando alguém reservou.
  let link: string | undefined;
  for (const thread of await page.locator("ul li a").all()) {
    await thread.click();
    const bubble = page.locator("div", { has: page.getByText("Oferta encerrada") }).last();
    if (await bubble.count()) {
      link = (await bubble.innerText()).match(/\/r\/[\w-]+/)?.[0];
      if (link) break;
    }
  }
  expect(link).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(link!);
  await expect(page.getByRole("heading", { name: "Esse horário já foi preenchido" })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/6-link-preenchido.png` });
  expect((await request.get("/api/cron/tick")).status()).toBe(401);
});

test("cliente reserva pelo link, sem cadastro", async ({ page }) => {
  await login(page);
  await cancelUpcoming(page);
  await openPendingOffer(page);
  const bubble = page
    .locator("div", { has: page.locator("button:enabled", { hasText: /^Reservar/ }) })
    .filter({ hasText: "/r/" })
    .last();
  const link = (await bubble.innerText()).match(/\/r\/[\w-]+/)?.[0];
  expect(link).toBeTruthy();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(link!);
  await expect(page.getByRole("heading", { name: "Confirmar horário" })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/7-link-confirmar.png` });
  await page.getByRole("button", { name: "Confirmar horário" }).click();
  await expect(page.getByRole("heading", { name: "Horário reservado!" })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/8-link-reservado.png` });
  expect((await page.request.get(`${link}/calendar.ics`)).status()).toBe(200);
});
