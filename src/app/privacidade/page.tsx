// R5: página de privacidade (LGPD). Preencha EMAIL_CONTATO para mostrar o contato.
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacidade | GarimpaTrip" };

const EMAIL_CONTATO = "garimpatrip@gmail.com"; // ex.: "contato@seudominio.com"

export default function PrivacidadePage() {
  return (
    <main
      className="gt-page"
      style={{ maxWidth: 780, margin: "0 auto", lineHeight: 1.6 }}>
      <h1>Privacidade no GarimpaTrip</h1>
      <p>
        Esta página explica quais dados o GarimpaTrip usa, para quê e por quanto
        tempo.
      </p>

      <h2>Se você entra com a conta Google</h2>
      <p>
        Guardamos o nome, o e-mail e a foto da sua conta Google, e as viagens,
        pacotes e alertas que você cria. Esses dados servem para o site
        funcionar e para falarmos com você sobre a sua conta.
      </p>

      <h2>Visitas ao site</h2>
      <p>
        Registramos de forma anônima as páginas abertas, as buscas de destino,
        os cliques em parceiros, os cadastros e as viagens e itens criados.
        Junto vão o tipo de aparelho (celular, tablet ou computador), o site de
        onde você veio (por exemplo Google ou Instagram) e o país, o estado e a
        cidade aproximados da sua conexão, informados pela nossa hospedagem
        (Vercel). O seu endereço IP não é gravado.
      </p>
      <p>
        Para contar visitas usamos três cookies próprios com códigos aleatórios,
        sem dado pessoal: gt_vid (reconhece o mesmo navegador por até 1 ano),
        gt_sid (uma visita, expira após 30 minutos sem uso) e gt_src (de onde
        veio a visita). Não usamos cookies de anúncios.
      </p>

      <h2>Cidade de origem automática</h2>
      <p>
        Para sugerir o aeroporto de saída, o endereço da sua conexão é
        consultado na Travelpayouts no momento da busca. O resultado não é
        guardado.
      </p>

      <h2>Foto, clima e fuso do destino</h2>
      <p>
        No Meu Pacote, o nome e as coordenadas do destino (nunca dados seus)
        são consultados no GeoNames, na Wikipédia, na MET Norway e na NASA
        POWER. A foto do destino é carregada direto do Wikimedia Commons pelo
        seu navegador, como acontece ao abrir qualquer página da Wikipédia.
      </p>

      <h2>Por quanto tempo</h2>
      <p>
        Os registros de visitas ficam 30 dias no nosso banco de dados. Depois
        disso ficam só em relatórios de uso no Google BigQuery, sem nome nem
        e-mail; quem estava logado aparece com um código embaralhado.
      </p>

      <h2>Links de parceiros</h2>
      <p>
        Ao clicar em uma oferta você vai para o site do parceiro (companhias
        aéreas, hotéis, passeios), que tem a própria política de privacidade. O
        GarimpaTrip pode receber comissão por essas indicações.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode pedir para ver, corrigir ou apagar os seus dados a qualquer
        momento
        {EMAIL_CONTATO ? (
          <>
            , escrevendo para{" "}
            <a href={`mailto:${EMAIL_CONTATO}`}>{EMAIL_CONTATO}</a>
          </>
        ) : null}
        . Ao excluir uma viagem no site, ela e os itens dela são apagados na
        hora.
      </p>
    </main>
  );
}
