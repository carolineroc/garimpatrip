# Painel do Grafana (R4)

Arquivo: `grafana/painel_garimpatrip.json` (Dashboard-as-Code).

## Como atualizar no Grafana Cloud
1. Abra este arquivo no VS Code e copie todo o conteúdo.
2. No Grafana: **Dashboards → New → Import**, cole o JSON e clique em **Load**.
3. Clique em **Import**. Se o Grafana avisar que o painel já existe (mesmo uid `garimpatrip-painel`), escolha substituir.
4. No topo do painel, em **BigQuery**, escolha a conexão do BigQuery.

Sempre que mudar o painel pelo Grafana, use **Share → Export → Save to file** (ou "Export as JSON")
e substitua este arquivo, para o Git guardar a versão nova.

## Seções
1. **Cotas gratuitas**: pico de uso por hora e por dia no período escolhido, mês atual, bloqueios,
   banco do Supabase, minutos do GitHub Actions, teto de contas e horas desde a última cópia.
2. **Chamadas de API**: chamadas por dia, erros, bloqueios, latência média e p95, últimos erros.
3. **Saúde do robô**: última execução de cada robô, OK x falhou por dia e histórico.
4. **Crescimento**: contas, viagens, cliques em parceiros, destinos e cidade/estado dos cliques.

## Observações
- Os dados chegam uma vez por dia (03:00 de Brasília). O painel não é tempo real.
- O nome `garimpatrip.garimpatrip_analytics` (projeto.dataset) fica na variável escondida `tabelas`
  (Settings → Variables), caso o projeto do Google Cloud mude.
- Faro (RUM) e Monitoramento Sintético são configurados direto no Grafana Cloud, fora deste arquivo.
