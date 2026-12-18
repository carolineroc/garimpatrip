"use client";
// R5: registra cada página aberta (inclusive ao navegar pelo menu, sem recarregar).
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { trackPageView } from "@/lib/events/client";

export function PageViewTracker() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!pathname || last.current === pathname) return;
    last.current = pathname;
    trackPageView();
  }, [pathname]);
  return null;
}
