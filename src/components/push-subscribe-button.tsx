"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { subscribePushAction, unsubscribePushAction } from "@/app/app/account/actions";
import { Button } from "./ui";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const base64Safe = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64Safe);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

type Status = "checking" | "unsupported" | "off" | "on" | "busy";

function supportsPush() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
}

/** Só é renderizado quando NEXT_PUBLIC_VAPID_PUBLIC_KEY está configurada (ver página). */
export function PushSubscribeButton({ vapidPublicKey }: { vapidPublicKey: string }) {
  const [status, setStatus] = useState<Status>(() => (supportsPush() ? "checking" : "unsupported"));

  useEffect(() => {
    if (status !== "checking") return;
    navigator.serviceWorker.getRegistration().then(async (reg) => {
      const sub = await reg?.pushManager.getSubscription();
      setStatus(sub ? "on" : "off");
    });
  }, [status]);

  async function activate() {
    setStatus("busy");
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("off");
        return;
      }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await subscribePushAction({ endpoint: json.endpoint, keys: json.keys });
      setStatus("on");
    } catch (err) {
      console.error("[push] falha ao ativar:", err);
      setStatus("off");
    }
  }

  async function deactivate() {
    setStatus("busy");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePushAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setStatus("off");
    } catch (err) {
      console.error("[push] falha ao desativar:", err);
      setStatus("on");
    }
  }

  if (status === "unsupported") return null;
  if (status === "checking") return null;

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      disabled={status === "busy"}
      onClick={status === "on" ? deactivate : activate}
    >
      <BellRing className="size-4" />
      {status === "on" ? "Notificações ativadas neste aparelho" : "Ativar notificações no navegador"}
    </Button>
  );
}
