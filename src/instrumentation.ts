import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("../sentry.server.config");
}

// Erros de Server Components, Server Actions e rotas vão para o Sentry.
export const onRequestError = Sentry.captureRequestError;
