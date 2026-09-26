// E-mail transacional via Resend. Sem RESEND_API_KEY, só registra no log
// (desenvolvimento), para nenhum fluxo depender de e-mail para funcionar.

export type Email = { to: string | string[]; subject: string; html: string; text?: string };

export async function sendEmail(email: Email) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[email:dev] para=${[email.to].flat().join(",")} assunto="${email.subject}"`);
    return { id: null, skipped: true as const };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "VagaCheia <ola@vagacheia.com>", ...email }),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) throw new Error(json.message ?? `HTTP ${res.status}`);
    return { id: json.id ?? null, skipped: false as const };
  } catch (err) {
    // E-mail nunca derruba o fluxo principal.
    console.error("[email] falha:", err);
    return { id: null, skipped: true as const };
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Layout simples e compatível com clientes de e-mail. */
export function layout(title: string, body: string) {
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f6f7f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e2e8f0;border-radius:12px">
<tr><td style="padding:28px 32px">
<p style="margin:0 0 24px;font-weight:bold;font-size:16px">✂ VagaCheia</p>
<h1 style="margin:0 0 16px;font-size:20px">${esc(title)}</h1>
${body}
</td></tr></table></td></tr></table></body></html>`;
}

export { esc };
