// R5: o navegador avisa o servidor que algo aconteceu (/api/events).
// Usa sendBeacon: não atrasa a tela e funciona mesmo se a pessoa sair da página.
import type { ClientEvent } from "@/lib/events/shared";

type Details = {
  destination?: string | null;
  category?: string | null;
  source?: "descobrir" | "meu_pacote" | "minhas_viagens" | "exemplo"; // R6d: cópia de exemplo
  category_id?: number;
  count?: number;
};

function send(payload: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  try {
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon && navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" }))) return;
    void fetch("/api/events", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  } catch {
    // evento é opcional: nunca atrapalha o site
  }
}

export function trackEvent(type: Exclude<ClientEvent, "page_view">, details: Details = {}) {
  send({ type, path: window.location.pathname, ...details });
}

export function trackPageView() {
  const q = new URLSearchParams(window.location.search);
  send({
    type: "page_view",
    path: window.location.pathname,
    referrer: document.referrer || null,
    utm: {
      source: q.get("utm_source"),
      medium: q.get("utm_medium"),
      campaign: q.get("utm_campaign"),
    },
  });
}
