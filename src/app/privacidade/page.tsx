// R5: página de privacidade (LGPD).
// R6c: texto reescrito para quem usa o site: curto, direto e sem termos técnicos.
// R6d: contas sem uso há mais de 60 dias passam a ser apagadas pelo robô diário.
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacidade | GarimpaTrip" };

const EMAIL_CONTATO = "garimpatrip@gmail.com";

export default function PrivacidadePage() {
  return (
    <main
      className="gt-page"
      style={{ maxWidth: 780, margin: "0 auto", lineHeight: 1.6 }}>
      <h1>Seus dados no GarimpaTrip</h1>
      <p>
        Usamos o mínimo de dados para o site funcionar e para entender o que
        melhorar. Não vendemos seus dados e não mostramos anúncios.
      </p>

      <h2>Quando você entra com o Google</h2>
      <p>
        Guardamos seu nome, e-mail e foto da conta Google, e as viagens que você
        monta no site. Isso serve só para você encontrar seus pacotes de novo.
      </p>

      <h2>Enquanto você navega</h2>
      <p>
        Contamos as visitas sem saber quem você é: quais páginas foram abertas,
        quais destinos foram buscados e em quais ofertas houve clique. Também
        vemos se o acesso veio de celular ou computador, de onde a pessoa chegou
        (Google, Instagram etc.) e a cidade aproximada. Seu endereço IP não é
        guardado.
      </p>
      <p>
        Para isso o site usa três cookies próprios, com códigos aleatórios e sem
        nenhum dado pessoal. Não usamos cookies de anúncios.
      </p>

      <h2>Serviços que ajudam o site</h2>
      <p>
        Para sugerir o aeroporto de saída, mostrar a foto, o clima e o fuso do
        destino, o site consulta serviços parceiros (Travelpayouts, GeoNames,
        Wikipédia, MET Norway e NASA). Eles recebem só o nome do lugar, nunca
        seus dados de cadastro.
      </p>
      <p>
        Quando você pede para verificar se o trajeto do dia possui subidas e
        descidas, o site envia à OpenRouteService (HeiGIT) só as coordenadas de
        cada trecho, sem nome, e-mail ou dados do pacote. O resultado fica
        guardado para não precisar consultar de novo.
      </p>

      <h2>Ofertas de parceiros</h2>
      <p>
        Ao clicar em uma passagem, hotel ou passeio, você vai para o site do
        parceiro, que tem a própria política de privacidade. O GarimpaTrip pode
        ganhar uma comissão pela indicação, sem custo extra para você.
      </p>

      <h2>Por quanto tempo</h2>
      <p>
        As visitas ficam guardadas por 30 dias. Depois disso viram só números
        em relatórios, sem nome e sem e-mail.
      </p>
      <p>
        Se você ficar mais de 60 dias sem usar o site, sua conta e os seus
        roteiros são apagados automaticamente. Para manter tudo, basta entrar
        de vez em quando.
      </p>

      <h2>Quer ver ou apagar seus dados?</h2>
      <p>
        Escreva para{" "}
        <a href={`mailto:${EMAIL_CONTATO}`}>{EMAIL_CONTATO}</a> e respondemos o
        quanto antes. Se você excluir uma viagem no site, ela é apagada na hora.
      </p>
    </main>
  );
}
