import type { NextConfig } from "next";

// Cabeçalhos de segurança HTTP básicos, ausentes até aqui (achado de
// auditoria de segurança). CSP fica deliberadamente permissiva em
// script-src/style-src (Next.js injeta scripts de hidratação inline e o
// Tailwind usa estilos inline) — o objetivo aqui é fechar clickjacking,
// downgrade para HTTP e MIME-sniffing sem arriscar quebrar hidratação ou
// as integrações (Sentry, PostHog, Mercado Pago) sem um ciclo de teste
// dedicado a uma CSP restritiva por nonce.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://*.sentry.io https://*.ingest.sentry.io https://us.i.posthog.com https://us-assets.i.posthog.com https://api.mercadopago.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
