# Banco de dados do GarimpaTrip (Supabase)

Este arquivo é o mapa do banco. Ele é atualizado a cada migração.

## Como funciona

| Pasta | Para que serve |
|---|---|
| `sql/migrations/` | Todas as mudanças no banco. Um arquivo por mudança, numerado (`000_`, `001_`...). Rodando todos em ordem num banco vazio, o banco inteiro é recriado. |
| `sql/_historico/` | SQLs antigos, rodados à mão antes deste controle. **Só para consulta, não rode de novo.** |

### Aplicar uma migração

1. Supabase → **SQL Editor** → **New query**.
2. Cole o conteúdo do próximo arquivo de `sql/migrations/` que ainda não rodou e clique em **Run**.
3. Confira o que já rodou:

```sql
SELECT * FROM public.schema_migrations ORDER BY applied_at;
```

Toda migração pode rodar duas vezes sem estragar nada e se registra sozinha em `schema_migrations`.
Para criar uma nova, copie `sql/migrations/_MODELO.sql`.

## Migrações

| Versão | Arquivo | O que faz | Etapa |
|---|---|---|---|
| 000 | `000_schema_migrations.sql` | Cria o controle de migrações | D1 |
| 001 | `001_base_atual.sql` | Registra o núcleo do site e o Radar como estavam em 15/12/2026 e tira das chaves públicas o acesso às funções de manutenção | R1 |
| 002 | `002_observabilidade.sql` | Acerta `pipeline_runs` e `site_events`, cria `api_calls` e as cotas com bloqueio em 90%, protege as views do Looker | R1 |
| 003 | `003_destinos_orcamento_cambio.sql` | Cria `destinations`, liga `trips` a ela e passa orçamento e câmbio de `package_items` para colunas próprias | R1 |
| 004 | `004_cotas_por_hora.sql` | Cotas aceitam limite por hora; cadastra Open-Meteo e Overpass | R2a |
| 005 | `005_orcamento_cambio_pelo_site.sql` | Site grava orçamento e câmbio direto nas colunas; sai o gatilho temporário da 003 | R2b |
| 006 | `006_limpeza_r2.sql` | Tira orçamento e câmbio do `meta_details`, aposenta as tabelas antigas (`_old_`) e apaga `increment_api_quota` | R2c |
| 007 | `007_cotas_geonames.sql` | Cadastra os limites do GeoNames, que passa a fazer a busca de destino | R2d |
| 008 | `008_retencao_observabilidade.sql` | Cria `purge_observability`: o robô do BigQuery apaga do Supabase eventos e chamadas de API com mais de 30 dias, depois de copiá-los | R3 |
| 009 | `009_destinos_foto_pais.sql` | `destinations` ganha `country_code` (código do país) e `photo_page_url` (página da foto no Wikimedia, para o crédito) | R6 |
| 010 | `010_pacotes_exemplo.sql` | `profiles.is_admin` (dona do site, sem limite de pacotes; o navegador não muda mais limites), `trips.is_sample` (exemplos com leitura pública dos itens), `touch_my_activity()` e `purge_inactive_accounts` poupando administradoras | R6d |
| 011 | `011_caminhadas.sql` | Cria `walking_segments`: trechos a pé já verificados na OpenRouteService (subidas e descidas), guardados pelo servidor e válidos por 180 dias | R7b |

## Tabelas

Legenda de quem usa: **N** = navegador (chave pública + RLS) · **S** = servidor do site na Vercel (service_role) · **R** = robô diário do GitHub Actions · **B** = sincronização com o BigQuery · **G** = Grafana (lê do BigQuery)

### Núcleo do site

| Tabela | Para que serve | Grava | Lê |
|---|---|---|---|
| `profiles` | Usuário: nome, foto, limites de viagens e alertas. Criada pelo gatilho `handle_new_user` no cadastro | N, S | N, B |
| `trips` | Cada viagem: origem, destino, datas, viajantes, teto. `destination_id` liga ao destino | N | N, B |
| `package_items` | Itens das 11 áreas do Meu Pacote, incluindo passagens, hospedagem e calendário | N | N |
| `destinations` | Um lugar por linha: país, fuso, moeda, coordenadas e foto. Preenchida pelo site desde a R6 (só o servidor grava) | S | N |

#### `package_items`: orçamento e câmbio

| Coluna | O que guarda |
|---|---|
| `estimated_cost`, `final_cost` | Sempre em reais. É o que o orçamento soma. O valor final prevalece; o previsto só conta se o final estiver vazio |
| `in_budget` | Checkbox "Somar no orçamento". Falso só quando a pessoa desmarca |
| `estimated_currency`, `estimated_amount_original`, `estimated_fx_rate`, `estimated_fx_date` | Valor previsto como foi digitado, em moeda estrangeira, e a cotação congelada (reais por 1 unidade) |
| `final_currency`, `final_amount_original`, `final_fx_rate`, `final_fx_date` | O mesmo para o valor final |

**Desde a R2c**, o site grava e lê orçamento e câmbio só nessas colunas. O gatilho `package_items_sync_money` saiu na migração 005 e as chaves `in_budget`, `fx_est` e `fx_fin` saíram do `meta_details` na 006.

Ainda ficam em `meta_details`: dados originais do parceiro (`raw_payload`, `provider`, `result_id`, `source_type`, `category_code`), cópias e notas do calendário (`cal_copies`, `cal_note`), checklist (`doc_key`) e `kind`.

### Radar e robô diário

| Tabela | Para que serve | Grava | Lê |
|---|---|---|---|
| `monitored_routes` | As 15 rotas fixas do Radar e as rotas dos alertas | R e RPC `create_route_alert` | N, B |
| `user_route_alerts` | Alertas de preço de cada usuário | N, só pela RPC `create_route_alert` | N |
| `price_history` | Histórico de tarifas | R | N, B |
| `exchange_rates` | Cotações do robô diário | R | ninguém ainda |
| `dim_calendar` | Dimensão de datas: feriados, férias, temporada | R | N |

### Subidas e descidas a pé (R7b, migração 011)

| Tabela | Para que serve | Grava | Lê |
|---|---|---|---|
| `walking_segments` | Um trecho a pé por linha (coordenadas arredondadas de ida, sem usuário): distância, tempo, subida, descida, trecho mais inclinado e nível (plano, moderado, forte). Verificado de novo depois de 180 dias | S | S |

### Observabilidade

| Tabela | Para que serve | Grava | Lê |
|---|---|---|---|
| `pipeline_runs` | Cada execução do robô: nome, status, duração, registros gravados, erro | R | B |
| `site_events` | Acessos, buscas, cliques em parceiros (`affiliate_click`), login, roteiros criados ou abandonados, com país, região e cidade | S (cliques em parceiros desde a R2c, pela rota `/api/redirect`; o resto na R5) | B, G |
| `api_calls` | Uma linha por chamada a uma API externa: sucesso, código, tempo, se foi barrada pela cota. `metadata.origem` diz se a chamada saiu do servidor ou do navegador | S (`src/lib/apiGate.ts`) e N (pela rota `/api/telemetry/api-call`) | B, G |
| `api_quota_limits` | Limite gratuito de cada API por minuto, dia ou mês, e o ponto de bloqueio (90%) | à mão, no SQL Editor | S |
| `api_quota_usage` | Contador de chamadas liberadas e barradas em cada período (minuto, hora, dia, mês). Só conta as chamadas do servidor | função `consume_api_quota` | B, G |

#### Cotas das APIs (conferidas em 14 e 15/12/2026)

| API | Limite gratuito | Bloqueio (90%) |
|---|---|---|
| OpenTripMap | 5.000 por dia | 4.500 |
| Travelpayouts | 600 por minuto | 540 |
| AwesomeAPI | 100 mil por mês (com chave) | 90 mil |
| Geoapify | 3.000 por dia | 2.700 |
| OpenRouteService | 2.000 por dia e 40 por minuto | 1.800 e 36 |
| GeoNames (busca de destino) | 1.000 por hora e 10.000 por dia | 900 e 9.000 |
| Open-Meteo (servidor) | 10.000 por dia, 5.000 por hora e 600 por minuto, só uso não comercial | 9.000, 4.500 e 540 |
| Overpass (terminais de balsa) | Sem número oficial para apps; cerca de 100 por dia | 90 |
| Photon, Wikipedia, Wikivoyage, ExchangeRate-API, autocompletar da Travelpayouts | Não publicam limite | só contadas |
| Brave (só no computador local) | 1.000 por mês | 900 |

Para mudar um limite: `UPDATE public.api_quota_limits SET quota_limit = ... WHERE provider = '...' AND period = '...';`

Uso agora: `SELECT * FROM public.view_api_quota_now;`

### Retenção (R3, migração 008)

Depois de copiar tudo para o BigQuery, o robô chama `purge_observability(30)` e apaga do Supabase:

| O quê | Fica no Supabase |
|---|---|
| `site_events`, `api_calls` | 30 dias |
| `api_quota_usage` por minuto | 2 dias |
| `api_quota_usage` por hora e por dia | 30 dias |
| `api_quota_usage` por mês | para sempre |

Se a cópia para o BigQuery falhar, nada é apagado. Para mudar os 30 dias, altere `RETENTION_DAYS` em `data-pipeline/sync_to_bigquery.py` (mínimo 7).

### BigQuery (dataset `garimpatrip_analytics`, desde a R3)

O robô `data-pipeline/sync_to_bigquery.py` roda todo dia depois do Radar. Ele lê todas as páginas do Supabase (sem o corte de 1.000 linhas) e nunca apaga o histórico do BigQuery: as tabelas com data são divididas por dia, e só os últimos dias são recarregados. Rodar duas vezes não duplica nada.

| Tabela | Origem | Como é gravada |
|---|---|---|
| `api_quota_usage` | `api_quota_usage` (hora e dia) + limite e % de uso | por dia |
| `api_quota_monthly` | `api_quota_usage` (mês) + limite e % de uso | retrato completo |
| `api_quota_limits` | `api_quota_limits` + ponto de bloqueio | retrato completo |
| `api_calls` | `api_calls` (`call_origin` = servidor ou navegador) | por dia |
| `site_events` | `site_events` | por dia |
| `pipeline_runs` | `pipeline_runs` (Radar e a própria sincronização, `bigquery_sync`) | por dia |
| `radar_prices` | `price_history` + nome e aeroportos da rota | por dia |
| `exchange_rates` | `exchange_rates` | por dia |
| `finops_metrics` | contagens, tamanho do banco, minutos do GitHub, maior cota em uso | 1 linha por dia |
| `users` | `profiles`, sem nome e sem e-mail | histórico: conta excluída fica com `removed_detected_at` |
| `trips` | `trips`, sem o título | histórico: viagem apagada fica com `removed_detected_at` |

O código do usuário vai embaralhado (`user_hash`, com o segredo `USER_HASH_SALT` do GitHub). O mesmo usuário sempre tem o mesmo `user_hash`, então dá para contar pessoas sem saber quem são. **Nunca troque o `USER_HASH_SALT`**: os códigos novos não bateriam com os antigos.

### Views

| View | Para que serve |
|---|---|
| `view_api_quota_now` | Uso atual de cada cota |
| `view_looker_clicks_partners`, `view_looker_searches_ranking`, `view_looker_traffic_regions`, `view_looker_radar_summary`, `view_looker_finops_overview` | Prontas para o Looker Studio e o Power BI |

Todas usam `security_invoker`: só quem tem acesso às tabelas (service_role) enxerga os dados.

### Funções que podem ser chamadas pelo site (RPC)

| Função | Quem pode chamar |
|---|---|
| `create_route_alert`, `ensure_my_profile` | Usuário logado |
| `consume_api_quota` | Só o servidor (service_role) |
| `deactivate_inactive_alerts`, `purge_old_prices`, `purge_inactive_accounts`, `refresh_route_subscribers` | Só o robô e o servidor (service_role) |

### Aposentadas na R2c (migração 006)

| Tabela | Por quê |
|---|---|
| `discoveries` | Resto da antiga Caixa (`/box`). A página sai na R2 |
| `schedule_items` | Resto do cronograma antigo, ainda lido pelo Meu Pacote |
| `api_telemetry_events`, `api_monthly_usage`, `api_errors_log` | Substituídas por `api_calls` e pelas cotas |

Viraram `_old_<nome>` e podem ser apagadas a partir de 15/01/2027, numa migração nova, se nada der problema. A função `increment_api_quota` saiu na 006.

## Decisões registradas

| Assunto | Decisão |
|---|---|
| BigQuery (R3) | Histórico completo fica no BigQuery; o Supabase guarda 30 dias de eventos e chamadas de API. Usuário vai como `user_hash`. Viagens vão sem o título. |
| Chamadas a APIs (R2a) | Toda chamada do servidor passa por `src/lib/apiGate.ts`: conta a cota, bloqueia em 90% e grava em `api_calls`. Resposta vinda do cache não gasta cota. Se o Supabase não responder, a chamada é liberada. |
| APIs chamadas pelo navegador | Photon, Open-Meteo (achar a cidade no mapa) e o autocompletar da Travelpayouts continuam saindo do navegador, porque limitam por IP e na Vercel todos os visitantes dividiriam um IP só. O navegador avisa `/api/telemetry/api-call`, que grava em `api_calls`. Não consomem cota. |
| Cliques em parceiros | Ficam em `site_events` com `event_type = 'affiliate_click'`. Não haverá `affiliate_clicks`. |
| Página `/box` (antiga Caixa) | Sai do site na R2. |
| `calendar_entries` (uma linha por ocorrência no calendário) | Fica para depois que o Meu Pacote estabilizar. Por enquanto as cópias seguem em `meta_details.cal_copies`. |
| Tabelas aposentadas | Renomeadas para `_old_<nome>` e apagadas só depois de 30 dias sem problema. |
| Cotas | Bloqueio em 90% do limite gratuito. Nenhuma API cobra sozinha: passar do limite só faz a API recusar. |
| Brave Search | Só no computador local. No site online, Wikivoyage e buscas externas. |
| País e moeda do destino (R2c) | Vêm do catálogo de destinos, comparando o nome sem os parênteses ("Bali" = "Bali (Denpasar)") e, se preciso, o código do aeroporto. Desde a R6, se o catálogo não reconhecer o lugar, vale a moeda gravada em `destinations`. |
| Destino da viagem (R6) | Ao criar a viagem (ou ao abrir no Meu Pacote uma viagem antiga), o servidor procura o lugar em `destinations` pelo nome e pelas coordenadas da lista. Se não existir, pega o fuso e o país no GeoNames (1 crédito), a foto na Wikipédia e o autor/licença no Wikimedia Commons, grava a linha e liga `trips.destination_id`. Lugares com o mesmo nome a mais de 60 km (Ilha Grande RJ x PI) viram linhas diferentes. A futura supertabela de lugares pode substituir essa busca sem mudar `trips`. |

## Plano

| Etapa | O que faz |
|---|---|
| R1 | Migrações 001 a 003 (este arquivo) |
| R2 | Site usa as tabelas novas: tipos gerados, `api_calls`, cotas reais, colunas de orçamento e câmbio; sai `/box`, `schedule_items` e as tabelas antigas |
| R3 | Robô e BigQuery: sem corte de 1.000 linhas, histórico diário, cotas no BigQuery |
| R4 | Grafana: painéis reescritos |
| R5 | Site registra eventos de uso |
| R6 | Meu Pacote: sessão, datas, fusos, banner com foto e clima, modo resumido |
| R7 | Radar |
| R8 | Testes e onboarding |

## O que tem em `sql/_historico/`

| Arquivo | O que fez | Aplicado? |
|---|---|---|
| `01_schema.sql` | Esquema inicial: tabelas, RLS, gatilhos, limites e funções | Sim |
| `02_telemetry_and_brave_quota.sql` | `api_monthly_usage`, `api_telemetry_events` e `increment_api_quota` | Sim |
| `02_telemetry_quotas_and_affiliates.sql` | `api_quotas`, `api_telemetry`, `affiliate_clicks` | **Não** (as tabelas não existem) |
| `03_fix_profiles_and_trips.sql` | Correção do gatilho de perfis e `ensure_my_profile` | Sim |
| `04_etapa1b_datas_transporte_hospedagem.sql` | Colunas de datas de transporte e hospedagem | Sim |
| `05_etapa2a_calendario.sql` | Endereço, coordenadas e colunas do calendário | Sim |
| `engenharia-de-dados.sql` | `exchange_rates`, teto de contas e limpeza de 60 dias | Sim |
