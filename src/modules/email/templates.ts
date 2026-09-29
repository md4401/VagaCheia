import { formatMoney, percent } from "@/lib/format";
import { esc, layout, type Email } from "./index";

const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const button = (href: string, label: string) =>
  `<p style="margin:24px 0 0"><a href="${href}" style="display:inline-block;background:#0f172a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${esc(label)}</a></p>`;

export function welcomeEmail(to: string, name: string, shopName: string): Email {
  return {
    to,
    subject: `Bem-vindo ao VagaCheia, ${name.split(" ")[0]}!`,
    html: layout(
      `A ${shopName} está pronta para recuperar horários`,
      `<p style="line-height:1.6">Seu teste grátis de 30 dias começou. Três passos para a primeira vaga recuperada:</p>
<ol style="line-height:1.8"><li>Cadastre os barbeiros e confira os serviços.</li>
<li>Importe seus clientes (colar a lista da planilha já funciona).</li>
<li>Na agenda, cancele um horário ou marque uma vaga livre. O resto é automático.</li></ol>
${button(`${appUrl()}/app`, "Abrir o painel")}`,
    ),
  };
}

export function verifyEmailEmail(to: string, token: string): Email {
  return {
    to,
    subject: "Confirme seu e-mail no VagaCheia",
    html: layout(
      "Confirme seu e-mail",
      `<p style="line-height:1.6">Um último passo: confirme que este é mesmo o seu e-mail. É por ele que os convites de barbeiro, o aviso de fim de teste e a recuperação de senha chegam.</p>
${button(`${appUrl()}/verify/${encodeURIComponent(token)}`, "Confirmar e-mail")}
<p style="margin-top:24px;color:#64748b;font-size:13px;line-height:1.6">O link vale por 24 horas. Se não foi você que criou a conta, ignore este e-mail.</p>`,
    ),
  };
}

export function trialReminderEmail(to: string[], shopName: string, daysLeft: number): Email {
  return {
    to,
    subject: daysLeft <= 1 ? "Seu teste grátis termina amanhã" : `Faltam ${daysLeft} dias do seu teste grátis`,
    html: layout(
      "Seu teste grátis está acabando",
      `<p style="line-height:1.6">${daysLeft <= 1 ? "Amanhã" : `Em ${daysLeft} dias`} o teste grátis da ${esc(shopName)} termina. Sem um plano ativo, as campanhas de recuperação de vaga pausam automaticamente — o resto do painel continua funcionando.</p>
${button(`${appUrl()}/app/billing`, "Escolher um plano")}`,
    ),
  };
}

export function barberInviteEmail(to: string, shopName: string, password: string): Email {
  return {
    to,
    subject: `Seu acesso ao VagaCheia — ${shopName}`,
    html: layout(
      "Sua agenda no celular",
      `<p style="line-height:1.6">A ${esc(shopName)} liberou seu acesso ao VagaCheia: você vê sua agenda, os horários recuperados e pode avisar uma vaga livre com um toque.</p>
<p style="line-height:1.6">E-mail: <b>${esc(to)}</b><br>Senha provisória: <b>${esc(password)}</b></p>
${button(`${appUrl()}/login`, "Entrar")}`,
    ),
  };
}

export type WeeklyReport = {
  shopName: string;
  weekCents: number;
  weekCount: number;
  incrementalCents: number;
  recoveryRate: number | null;
  monthCents: number;
  planCents: number;
};

export function weeklyReportEmail(to: string[], r: WeeklyReport): Email {
  const roi = r.planCents > 0 ? r.monthCents / r.planCents : null;
  return {
    to,
    subject: `${formatMoney(r.weekCents)} recuperados na semana — ${r.shopName}`,
    html: layout(
      `Você recuperou ${formatMoney(r.weekCents)} na última semana`,
      `<table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;font-size:14px">
<tr><td style="padding:8px 0;color:#64748b">Horários preenchidos</td><td align="right"><b>${r.weekCount}</b></td></tr>
<tr><td style="padding:8px 0;color:#64748b">Receita nova (clientes sumidos/novos)</td><td align="right"><b>${formatMoney(r.incrementalCents)}</b></td></tr>
<tr><td style="padding:8px 0;color:#64748b">Taxa de recuperação no mês</td><td align="right"><b>${r.recoveryRate === null ? "—" : percent(r.recoveryRate)}</b></td></tr>
<tr><td style="padding:8px 0;color:#64748b">Recuperado no mês</td><td align="right"><b>${formatMoney(r.monthCents)}</b></td></tr>
</table>
${roi !== null && roi >= 1 ? `<p style="margin:20px 0 0;padding:12px 16px;background:#dcfce7;border-radius:8px;color:#166534">Neste mês o VagaCheia já rendeu <b>${roi.toFixed(1)}x</b> o valor do plano.</p>` : ""}
${button(`${appUrl()}/app`, "Ver o dashboard")}`,
    ),
  };
}

export type DailySummary = {
  shopName: string;
  appointmentsToday: number;
  revenueTodayCents: number;
  recoveredTodayCents: number;
  recoveredTodayCount: number;
  occupancy: number | null;
};

export function dailySummaryEmail(to: string[], r: DailySummary): Email {
  return {
    to,
    subject: `Fechamento do dia — ${r.shopName}`,
    html: layout(
      `${r.appointmentsToday} ${r.appointmentsToday === 1 ? "atendimento" : "atendimentos"} hoje`,
      `<table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;font-size:14px">
<tr><td style="padding:8px 0;color:#64748b">Faturamento do dia</td><td align="right"><b>${formatMoney(r.revenueTodayCents)}</b></td></tr>
<tr><td style="padding:8px 0;color:#64748b">Recuperado hoje</td><td align="right"><b>${formatMoney(r.recoveredTodayCents)} (${r.recoveredTodayCount})</b></td></tr>
<tr><td style="padding:8px 0;color:#64748b">Agenda ocupada</td><td align="right"><b>${r.occupancy === null ? "—" : percent(r.occupancy)}</b></td></tr>
</table>
${button(`${appUrl()}/app`, "Ver o dashboard")}`,
    ),
  };
}

export function churnRiskEmail(to: string[], r: { shopName: string; reason: "inactive" | "no_campaigns" }): Email {
  return {
    to,
    subject: `Precisando de ajuda com o VagaCheia, ${r.shopName}?`,
    html: layout(
      "Faz um tempo que a gente não te vê",
      `<p style="line-height:1.6">
${
  r.reason === "inactive"
    ? "Notamos que ninguém acessou o painel do VagaCheia nas últimas duas semanas."
    : "Notamos que nenhuma vaga foi recuperada este mês."
}
Se algo não está funcionando como esperado, ou se falta alguma configuração, responda este e-mail — a gente ajuda a destravar.</p>
${button(`${appUrl()}/app`, "Abrir o painel")}`,
    ),
  };
}

export function passwordResetEmail(to: string, token: string): Email {
  return {
    to,
    subject: "Redefinir sua senha do VagaCheia",
    html: layout(
      "Redefinir senha",
      `<p style="line-height:1.6">Recebemos um pedido para redefinir a senha da sua conta. O link vale por 1 hora.</p>
${button(`${appUrl()}/reset/${encodeURIComponent(token)}`, "Criar nova senha")}
<p style="margin-top:24px;color:#64748b;font-size:13px;line-height:1.6">Se não foi você, ignore este e-mail: sua senha continua a mesma.</p>`,
    ),
  };
}
