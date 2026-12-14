# Banco de dados do GarimpaTrip (Supabase)

Este arquivo é o mapa do banco. Ele é atualizado a cada migração.

## Como funciona

| Pasta | Para que serve |
|---|---|
| `sql/migrations/` | Todas as mudanças no banco daqui para frente. Um arquivo por mudança, numerado (`000_`, `001_`...). |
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

## Tabelas

### Núcleo do site

| Tabela | Para que serve | Observação |
|---|---|---|
| `profiles` | Usuário: nome, foto, limites de viagens e alertas | Criada pelo gatilho `handle_new_user` no cadastro |
| `trips` | Cada viagem: origem, destino, datas, viajantes, teto | Ganha `destination_id` na etapa D4 |
| `package_items` | Itens das 11 áreas do Meu Pacote, incluindo passagens, hospedagem e calendário | Endereço, coordenadas, datas e horários são colunas próprias. `in_budget` e câmbio viram colunas na etapa D5 |

### Radar e engenharia de dados

| Tabela | Para que serve | Quem grava |
|---|---|---|
| `monitored_routes` | As 15 rotas fixas do Radar e as rotas dos alertas | Pipeline Python e RPC `create_route_alert` |
| `user_route_alerts` | Alertas de preço de cada usuário | Site, só pela RPC `create_route_alert` |
| `price_history` | Histórico de tarifas | Pipeline Python. Expurgo de 60 dias fica para a etapa do Radar |
| `exchange_rates` | Cotações do pipeline diário | Pipeline Python |
| `dim_calendar` | Dimensão de datas: feriados, férias, temporada | Pipeline Python |
| `pipeline_runs` | Execuções do pipeline (FinOps) | Pipeline Python |
| `site_events` | Acessos, buscas, cliques em parceiros, localidade | Site. Enviada ao BigQuery |

`site_events` e `pipeline_runs` foram criadas fora dos SQLs do projeto. A definição delas entra numa migração futura, para o banco poder ser recriado só a partir de `sql/migrations/`.

### Com problema (corrigidas nas próximas etapas)

| Tabela | Problema | Etapa |
|---|---|---|
| `api_telemetry_events` | O código envia colunas que ela não tem, e as gravações falham caladas | D2: substituída por `api_calls` |
| `api_monthly_usage` | Criada, mas o código não usa | D2: substituída por `api_quota_usage` |
| `api_errors_log` | Criada, mas o código não usa | D2: erro vira chamada com `success = false` em `api_calls` |
| `discoveries` | Resto da antiga Caixa (`/box`) | D3: renomeada para `_old_discoveries` e página `/box` removida |
| `schedule_items` | Resto do cronograma antigo | D3: renomeada para `_old_schedule_items` |

Tabelas que o código tenta usar mas **não existem**: `api_telemetry`, `api_quotas`, `affiliate_clicks`. Elas vinham de `_historico/02_telemetry_quotas_and_affiliates.sql`, que nunca foi aplicado.

## Decisões registradas

| Assunto | Decisão |
|---|---|
| Cliques em parceiros | Ficam em `site_events` com `event_type = 'affiliate_click'`. Não haverá `affiliate_clicks`. |
| Página `/box` (antiga Caixa) | Sai do site na etapa D3. |
| `calendar_entries` (uma linha por ocorrência no calendário) | Fica para depois que o Meu Pacote estabilizar. Por enquanto as cópias seguem em `package_items.meta_details.cal_copies`. |
| Tabelas aposentadas | Renomeadas para `_old_<nome>` e apagadas só depois de 30 dias sem problema. |

## Plano

| Etapa | O que faz |
|---|---|
| D1 | Pastas, `schema_migrations` e este README |
| D2 | `api_calls` e `api_quota_usage` e correção da telemetria e das cotas no código |
| D3 | Aposenta `discoveries` e `schedule_items` e remove `/box` |
| D4 | Tabela `destinations` (fuso, moeda, foto) ligada a `trips` |
| D5 | `in_budget` e câmbio como colunas em `package_items` e limpeza de `rain_b` |

## O que tem em `sql/_historico/`

| Arquivo | O que fez | Aplicado? |
|---|---|---|
| `01_schema.sql` | Esquema inicial: tabelas, RLS, gatilhos, limites e funções | Sim |
| `02_telemetry_and_brave_quota.sql` | `api_monthly_usage`, `api_telemetry_events` e `increment_api_quota` | Sim |
| `02_telemetry_quotas_and_affiliates.sql` | `api_quotas`, `api_telemetry`, `affiliate_clicks` | **Não** (as tabelas não existem) |
| `03_fix_profiles_and_trips.sql` | Correção do gatilho de perfis e `ensure_my_profile` | Provavelmente |
| `04_etapa1b_datas_transporte_hospedagem.sql` | Colunas de datas de transporte e hospedagem | Sim |
| `05_etapa2a_calendario.sql` | Endereço, coordenadas e colunas do calendário | Sim |
| `engenharia-de-dados.sql` | `exchange_rates`, teto de contas e limpeza de 60 dias | Sim |
