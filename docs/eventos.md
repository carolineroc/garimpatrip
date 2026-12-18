# Eventos do site (R5)

Tudo é gravado em `site_events` no Supabase (30 dias, migração 008) e enviado todo dia
ao BigQuery pelo robô (`site_events`, com `user_id` trocado por `user_hash`).

| event_type | Quem grava | Campos principais |
| --- | --- | --- |
| `page_view` | navegador → `/api/events` | `page_path`; na 1ª página da visita `metadata.landing`, `referrer_host`, `utm_*` |
| `search` | servidor, `/api/discover/search` | `destination`, `origin`, `search_term`, `found_results`, `metadata.month`, `metadata.results` |
| `signup` / `login` | servidor, retorno do login Google | `user_id`, `page_path` (página para onde voltou) |
| `trip_created` / `trip_deleted` | navegador | `destination` (criação), `metadata.source` |
| `package_item_added` | navegador | `metadata.source`, `metadata.category_id`, `metadata.count` |
| `affiliate_click` | servidor, `/api/redirect/[parceiro]` | `partner_name`, `category`, `url` |

Em todos os eventos:

- `country`, `region`, `city`: localização aproximada da conexão, informada pela Vercel (o IP não é gravado).
- `session_id` (cookie `gt_sid`): uma visita; expira após 30 min sem uso.
- `metadata.visitor_id` (cookie `gt_vid`): o mesmo navegador por até 1 ano (visitantes únicos).
- `metadata.channel` (cookie `gt_src`): google, bing, instagram, facebook, whatsapp, x, tiktok,
  youtube, linkedin, ia, email, direto, outro site, ou o `utm_source` do link.
- `metadata.device`: mobile, tablet ou desktop.
- Robôs (Googlebot, verificadores, scripts) não são gravados.

Exemplo no BigQuery (visitas por canal):

```sql
SELECT JSON_VALUE(metadata, '$.channel') AS canal, COUNT(DISTINCT session_id) AS visitas
FROM `garimpatrip.garimpatrip_analytics.site_events`
WHERE event_type = 'page_view'
GROUP BY canal ORDER BY visitas DESC;
```
