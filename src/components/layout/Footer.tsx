// R5: rodapé com o aviso de privacidade (LGPD).
// R6c: o aviso dos parceiros saiu da página inicial e veio para o rodapé de todas as páginas.
import Link from "next/link";
import styles from "@/styles/Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <p className={styles.partners}>
        Preços informados pelos parceiros podem mudar. A reserva é sempre feita no site oficial de cada parceiro.
      </p>
      <p>
        O GarimpaTrip registra as visitas de forma anônima (páginas, buscas e cliques) e a cidade
        aproximada da conexão, para entender como o site é usado. Não gravamos o seu IP.{" "}
        <Link href="/privacidade" className={styles.link}>Saiba mais sobre privacidade</Link>
      </p>
      <p className={styles.small}>© {new Date().getFullYear()} GarimpaTrip</p>
    </footer>
  );
}
