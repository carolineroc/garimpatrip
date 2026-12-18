// Página inicial: banner de busca + as 11 áreas do pacote em Bento Grid.
// R6d: cada card tem um botão que abre o pacote de exemplo direto naquela área.
import React from "react";
import Link from "next/link";
import {
  Plane,
  Building2,
  Ticket,
  Car,
  FileCheck,
  Utensils,
  Banknote,
  CalendarDays,
  PiggyBank,
  ListChecks,
  ArrowUpRight,
  Compass,
} from "lucide-react";
import { HeroSearch } from "@/components/home/HeroSearch";
import { PACKAGE_AREAS, areaNumber } from "@/lib/categories";
import styles from "@/styles/Home.module.css";

const ICONS = [
  Plane,
  Building2,
  Ticket,
  Car,
  FileCheck,
  Utensils,
  Banknote,
  CalendarDays,
  PiggyBank,
  ListChecks,
  Compass,
];

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ login?: string }>;
}) {
  const { login } = await searchParams;

  return (
    <main className={styles.main}>
      {login && (
        <div className={styles.loginAlert}>
          <div className="gt-error">
            {login === "config"
              ? "O login ainda não está configurado: preencha as chaves do Supabase no .env.local."
              : "Não foi possível concluir o login com Google. Tente novamente."}
          </div>
        </div>
      )}

      {/* HERO SECTION COM FUSÃO LAYOUT 1 + 3 */}
      <section className={styles.heroSection}>
        <div className={styles.heroBanner}>
          <span className={styles.heroTag}>
            Planejamento Inteligente & Transparente
          </span>
          <h1 className={styles.heroTitle}>
            Garimpe a viagem perfeita sem 30 abas abertas.
          </h1>
          <p className={styles.heroSubtitle}>
            Pesquise voos com histórico real, hospede-se onde cabe no bolso,
            descubra atrações e controle seu orçamento com transparência total.
          </p>
          <HeroSearch />
        </div>
      </section>

      {/* BENTO GRID DAS 11 ÁREAS */}
      <section className={styles.bentoSection}>
        <div className={styles.sectionHeader}>
          <div>
            <span className={styles.sectionSub}>As 11 Áreas do Pacote</span>
            <h2 className={styles.sectionTitle}>
              Explore por Categoria Modular
            </h2>
          </div>
          <p className={styles.sectionDesc}>
            Recolha ideias na sua Caixa de Descobertas e monte seu pacote
            completo sem compromisso financeiro antecipado.
          </p>
        </div>

        <div className={styles.bentoGrid}>
          {/* Etapa 2a: calendário primeiro, nova numeração */}
          {PACKAGE_AREAS.map((cat) => {
            const Icon = ICONS[cat.id - 1] || Compass;
            return (
              <div /* R6d: o card leva ao mesmo número no pacote de exemplo */
                key={cat.id}
                id={`home-area-${cat.id}`}
                className={styles.bentoCard}
                style={{ backgroundColor: cat.bg, borderColor: cat.border }}>
                <div className={styles.cardTop}>
                  <div className={styles.iconBox} style={{ color: cat.color }}>
                    <Icon size={24} strokeWidth={2.2} />
                  </div>
                  <span className={styles.cardBadge}>{cat.badge}</span>
                </div>
                <div>
                  <h3 className={styles.cardTitle}>
                    <span>
                      {areaNumber(cat.id)}. {cat.title}
                    </span>
                  </h3>
                  <p className={styles.cardDesc}>{cat.description}</p>
                  <Link
                    href={`/package?exemplo=1#area-${cat.id}`}
                    className={styles.sampleLink}
                    style={{ color: cat.color, borderColor: cat.border }}>
                    Ver no roteiro de exemplo <ArrowUpRight size={15} />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* COMO FUNCIONA: SEARCH, LOOK AND REDIRECT */}
      <section className={styles.howSection}>
        <span className={styles.sectionSub}>Search, Look and Redirect</span>
        <h2 className={styles.sectionTitle}>Como o GarimpaTrip funciona</h2>
        <div className={styles.howGrid}>
          <div className={styles.howStep}>
            <div className={styles.howNumber}>1</div>
            <h3 className={styles.howTitle}>Garimpe</h3>
            <p className="gt-muted">
              Buscamos voos, hospedagens, passeios e ideias da web em fontes
              oficiais e parceiros.
            </p>
          </div>
          <div className={styles.howStep}>
            <div className={styles.howNumber}>2</div>
            <h3 className={styles.howTitle}>Separe na Caixa</h3>
            <p className="gt-muted">
              Guarde o que interessar na Caixa de Descobertas e compare com
              calma.
            </p>
          </div>
          <div className={styles.howStep}>
            <div className={styles.howNumber}>3</div>
            <h3 className={styles.howTitle}>Monte o Pacote</h3>
            <p className="gt-muted">
              Transfira os escolhidos para as 11 áreas, acompanhe o orçamento e
              reserve direto no site do parceiro.
            </p>
          </div>
        </div>
      </section>

    </main>
  );
}
