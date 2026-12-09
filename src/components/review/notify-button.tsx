"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Bell, BellOff, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

type State = "checking" | "off" | "busy" | "on" | "blocked" | "unavailable";

function supported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function keyBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * "Notify me when it's ready" while documents are being prepared: a browser notification
 * when the job finishes, even if this tab is closed. Hidden where the browser or the server
 * can't do it. Without a project in the URL (states gallery) it is just the button.
 */
export function NotifyButton() {
  const params = useParams<{ projectId?: string }>();
  const projectId = params?.projectId;
  const [state, setState] = useState<State>("checking");
  const [key, setKey] = useState<string | null>(null);
  const api = projectId ? `/api/projects/${projectId}/notify` : null;

  useEffect(() => {
    let live = true;
    (async () => {
      if (!api) return live && setState("off");
      if (!supported()) return live && setState("unavailable");
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const existing = await reg.pushManager.getSubscription();
        const q = existing ? `?endpoint=${encodeURIComponent(existing.endpoint)}` : "";
        const res = await fetch(api + q);
        const body = (await res.json()) as { publicKey: string | null; subscribed: boolean };
        if (!live) return;
        if (!res.ok || !body.publicKey) return setState("unavailable");
        setKey(body.publicKey);
        setState(body.subscribed ? "on" : Notification.permission === "denied" ? "blocked" : "off");
      } catch {
        if (live) setState("unavailable");
      }
    })();
    return () => {
      live = false;
    };
  }, [api]);

  const turnOn = async () => {
    if (!api || !key) return;
    setState("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setState(permission === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
      const res = await fetch(api, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      setState(res.ok ? "on" : "off");
    } catch {
      setState("off");
    }
  };

  const turnOff = async () => {
    if (!api) return;
    setState("busy");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch(api, {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
      }
    } finally {
      setState("off");
    }
  };

  if (state === "unavailable") return null;
  if (state === "blocked") {
    return (
      <p className="m-0 flex items-center gap-2 text-[13px] leading-[18px] text-text-2">
        <BellOff size={16} strokeWidth={1.8} aria-hidden />
        Notifications are turned off for Docfit in your browser settings.
      </p>
    );
  }
  // Only where a notification can really be sent; elsewhere the page keeps its own "you can close this page" line.
  const hint = (
    <span data-notify-hint className="text-[14px] leading-5 text-text-2">
      You don&apos;t need to wait here. We&apos;ll notify you as soon as they&apos;re ready.
    </span>
  );
  if (state === "on") {
    return (
      <>
        <Button variant="secondary" aria-pressed onClick={turnOff} title="Stop the notification">
          <Check size={16} strokeWidth={2.4} className="text-leaf" aria-hidden />
          We&apos;ll notify you when it&apos;s ready
        </Button>
        {hint}
      </>
    );
  }
  return (
    <>
      <Button
        variant="secondary"
        aria-pressed={false}
        disabled={state === "busy" || state === "checking"}
        onClick={turnOn}
      >
        <Bell size={16} strokeWidth={1.8} aria-hidden />
        Notify me when it&apos;s ready
      </Button>
      {hint}
    </>
  );
}
