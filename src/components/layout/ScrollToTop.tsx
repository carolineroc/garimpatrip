"use client";
// R6c: botão flutuante no canto inferior direito para voltar ao topo da página.
// Aparece depois que a pessoa rola um pouco a página.
import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import styles from "@/styles/ScrollToTop.module.css";

export function ScrollToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 400);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;
  return (
    <button
      type="button"
      className={styles.button}
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Voltar ao topo da página"
      title="Voltar ao topo">
      <ArrowUp size={22} strokeWidth={2.4} />
    </button>
  );
}
