#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GarimpaTrip - Etapa D1: organizar os SQLs
Python 3.9+. Pode rodar mais de uma vez (idempotente). Não mexe no código do site.

O que faz:
  1. Cria sql/migrations/ e sql/_historico/
  2. Move os SQLs antigos de sql/ para sql/_historico/ (nada é apagado)
  3. Cria sql/migrations/000_schema_migrations.sql (controle do que já rodou no banco)
  4. Cria sql/migrations/_MODELO.sql (modelo para as próximas migrações)
  5. Cria sql/README.md (mapa das tabelas e regras de uso)
  6. Atualiza no README.md e no AGENTS.md o caminho antigo sql/01_schema.sql

Como rodar: na pasta raiz do projeto (onde fica o package.json)
    python garimpatrip_etapaD1_organizar_sql.py
"""
import os
import shutil
import sys

BAK = ".bak_etapaD1"
LOG = []  # (rotulo, caminho)


def log(rotulo, caminho):
    LOG.append((rotulo, caminho.replace(os.sep, "/")))


def ler(p):
    with open(p, "r", encoding="utf-8") as f:
        return f.read()


def gravar(p, conteudo):
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(conteudo)


def escrever_arquivo(p, conteudo):
    """CRIADO se não existe; ALTERADO (com backup) se existe e é diferente."""
    if os.path.exists(p):
        if ler(p) == conteudo:
            return
        if not os.path.exists(p + BAK):
            shutil.copy2(p, p + BAK)
        gravar(p, conteudo)
        log("ALTERADO", p)
    else:
        os.makedirs(os.path.dirname(p), exist_ok=True)
        gravar(p, conteudo)
        log("CRIADO", p)


def trocar_texto(p, trocas):
    if not os.path.exists(p):
        print("  (aviso) não encontrei " + p + ", pulei.")
        return
    original = ler(p)
    novo = original
    for antigo, atual in trocas:
        if antigo in novo:
            novo = novo.replace(antigo, atual)
    if novo != original:
        if not os.path.exists(p + BAK):
            shutil.copy2(p, p + BAK)
        gravar(p, novo)
        log("ALTERADO", p)


# --------------------------------------------------------------------------
MIGRATION_000 = """-- =============================================================================
-- GarimpaTrip | Migração 000: controle de migrações
-- Cria a tabela schema_migrations, que registra cada SQL aplicado no banco.
-- Pode rodar mais de uma vez sem estragar nada.
-- =============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version     TEXT PRIMARY KEY,                 -- '000', '001', '002'...
  description TEXT NOT NULL,                    -- o que a migração faz
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.schema_migrations IS
  'Registro das migrações aplicadas (pasta sql/migrations do projeto).';

-- Só o SQL Editor e o service_role acessam. O site (anon/authenticated) não vê.
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schema_migrations FROM anon, authenticated;

-- Marco zero: tudo o que existia antes deste controle veio dos SQLs de sql/_historico
INSERT INTO public.schema_migrations (version, description, applied_at)
VALUES ('_historico', 'SQLs antigos aplicados à mão antes do controle (ver sql/_historico)', now())
ON CONFLICT (version) DO NOTHING;

INSERT INTO public.schema_migrations (version, description)
VALUES ('000', 'Cria o controle de migrações (schema_migrations)')
ON CONFLICT (version) DO NOTHING;

COMMIT;

-- Conferência (rode depois, se quiser):
-- SELECT * FROM public.schema_migrations ORDER BY applied_at;
"""

MODELO = """-- =============================================================================
-- GarimpaTrip | Migração NNN: <título curto>
-- O que faz: <uma ou duas frases>
-- Pode rodar mais de uma vez sem estragar nada (use IF NOT EXISTS / IF EXISTS).
-- =============================================================================
-- Regras:
--   * Copie este arquivo como NNN_nome_curto.sql (próximo número livre).
--   * Uma mudança por arquivo. Nunca edite uma migração que já rodou:
--     se precisar corrigir, crie a próxima.
--   * Tabela nova sempre com RLS ligado e políticas explícitas.
--   * Não apague tabela de cara: renomeie para _old_<nome> e apague 30 dias depois.
--   * Atualize o sql/README.md (tabelas e lista de migrações).
-- =============================================================================
BEGIN;

-- ... comandos aqui ...

INSERT INTO public.schema_migrations (version, description)
VALUES ('NNN', '<título curto>')
ON CONFLICT (version) DO NOTHING;

COMMIT;
"""

README_SQL = """# Banco de dados do GarimpaTrip (Supabase)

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
"""


def main():
    raiz = os.getcwd()
    if not (os.path.exists(os.path.join(raiz, "package.json")) and os.path.isdir(os.path.join(raiz, "sql"))):
        print("ERRO: rode este script na pasta raiz do GarimpaTrip (onde ficam package.json e sql/).")
        sys.exit(1)

    sql = "sql"
    hist = os.path.join(sql, "_historico")
    mig = os.path.join(sql, "migrations")

    for d in (hist, mig):
        if not os.path.isdir(d):
            os.makedirs(d)
            log("CRIADO", d + "/")

    # 2. mover os .sql soltos em sql/ para sql/_historico/
    for nome in sorted(os.listdir(sql)):
        origem = os.path.join(sql, nome)
        if not (os.path.isfile(origem) and nome.lower().endswith(".sql")):
            continue
        destino = os.path.join(hist, nome)
        if os.path.exists(destino):
            if ler(destino) == ler(origem):
                os.remove(origem)
                log("MOVIDO", origem + " -> " + destino)
            else:
                print("  (aviso) " + destino + " já existe e é diferente; deixei " + origem + " onde está.")
            continue
        shutil.move(origem, destino)
        log("MOVIDO", origem + " -> " + destino)

    # 3, 4, 5
    escrever_arquivo(os.path.join(mig, "000_schema_migrations.sql"), MIGRATION_000)
    escrever_arquivo(os.path.join(mig, "_MODELO.sql"), MODELO)
    escrever_arquivo(os.path.join(sql, "README.md"), README_SQL)

    # 6. caminhos antigos na documentação
    trocar_texto("AGENTS.md", [
        ("enforced by RLS policies and triggers in sql/01_schema.sql, not by UI code.",
         "enforced by RLS policies and triggers (see sql/README.md; schema changes go in sql/migrations/), not by UI code."),
    ])
    trocar_texto("README.md", [
        ("No painel do Supabase abra **SQL Editor → New query**, cole todo o conteúdo de `sql/01_schema.sql` e clique em **Run**.",
         "Veja `sql/README.md`. Mudanças no banco ficam em `sql/migrations/`, numeradas, e cada uma é rodada no **SQL Editor** do Supabase. Os SQLs antigos estão em `sql/_historico/`, só para consulta."),
        ("- `sql/01_schema.sql` — Tabelas, índices, regras de segurança (RLS), limites e funções.",
         "- `sql/README.md` — Mapa das tabelas do banco. Migrações em `sql/migrations/`, SQLs antigos em `sql/_historico/`."),
    ])

    print("")
    print("=" * 64)
    print(" GarimpaTrip - Etapa D1: organizar os SQLs")
    print("=" * 64)
    if not LOG:
        print(" Nada a fazer: a etapa D1 já estava aplicada.")
    else:
        for rotulo, caminho in LOG:
            print(" {:<9} {}".format(rotulo, caminho))
    print("")
    print(" Legenda: CRIADO = arquivo novo | ALTERADO = arquivo modificado")
    print("          (backup com final " + BAK + ") | MOVIDO = mudou de pasta, conteúdo igual")
    print("")
    print(" Próximo passo: rodar sql/migrations/000_schema_migrations.sql")
    print(" no SQL Editor do Supabase.")
    print("=" * 64)


if __name__ == "__main__":
    main()
