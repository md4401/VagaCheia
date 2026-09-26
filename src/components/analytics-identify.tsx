"use client";

import posthog from "posthog-js";
import { useEffect } from "react";

/** Associa os eventos do painel ao usuário e à barbearia no PostHog. */
export function AnalyticsIdentify({ userId, role, orgId, orgName }: { userId: string; role: string; orgId: string; orgName: string }) {
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return;
    posthog.identify(userId, { role });
    posthog.group("organization", orgId, { name: orgName });
  }, [userId, role, orgId, orgName]);
  return null;
}
