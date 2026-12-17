#!/usr/bin/env python3
"""
==============================================================================
GARIMPATRIP - SINCRONIZAÇÃO SUPABASE -> DuckDB -> Parquet -> BigQuery (R3)
Roda todo dia no GitHub Actions, depois do robô do Radar.

O que mudou na R3:
  * Sem corte de 1.000 linhas: lê todas as páginas do Supabase.
  * Histórico: nada é apagado no BigQuery. As tabelas de eventos são
    divididas por dia (partição) e só os últimos dias são recarregados.
    Rodar duas vezes no mesmo dia não duplica nada.
  * Cotas das APIs (por hora, dia e mês), chamadas de API, câmbio,
    usuários e viagens também vão para o BigQuery.
  * O código do usuário vai embaralhado (user_hash): dá para contar pessoas,
    não dá para saber quem é. E-mail e nome nunca saem do Supabase.
  * Só depois de tudo dar certo, apaga do Supabase os eventos e as chamadas
    de API com mais de 30 dias (função purge_observability, migração 008).

Tabelas no BigQuery (dataset garimpatrip_analytics):
  Por dia (partição):  site_events, api_calls, pipeline_runs, radar_prices,
                       exchange_rates, api_quota_usage (hora e dia),
                       finops_metrics (1 linha por dia)
  Retrato completo:    api_quota_limits, api_quota_monthly
  Com histórico:       users, trips (quem sai do Supabase fica marcado
                       como removido, não some)

Variáveis (Secrets do GitHub): NEXT_PUBLIC_SUPABASE_URL,
SUPABASE_SERVICE_ROLE_KEY, GCP_PROJECT_ID, GCP_SA_KEY, USER_HASH_SALT.

Teste no computador, sem mandar nada ao BigQuery e sem apagar nada:
  python data-pipeline/sync_to_bigquery.py --local
  (grava os arquivos Parquet em data-pipeline/_saida/)
==============================================================================
"""

import datetime as dt
import hashlib
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

import duckdb
import pyarrow as pa
import requests

SUPABASE_URL = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
GCP_PROJECT_ID = os.getenv("GCP_PROJECT_ID", "")
GCP_SA_KEY = os.getenv("GCP_SA_KEY", "")
USER_HASH_SALT = os.getenv("USER_HASH_SALT", "")
DATASET_ID = "garimpatrip_analytics"

PAGE_SIZE = 1000          # o Supabase entrega no máximo 1.000 linhas por vez
RELOAD_MIN_DAYS = 3       # sempre recarrega hoje e os 2 dias anteriores
RELOAD_MAX_DAYS = 30      # se o robô ficou parado, recupera até 30 dias
RETENTION_DAYS = 30       # eventos e chamadas de API ficam 30 dias no Supabase
SCHEMA_TAG = "R3"         # marca nas tabelas do BigQuery criadas por este script

LOCAL = "--local" in sys.argv
BASE_DIR = Path(__file__).resolve().parent
PARQUET_DIR = (BASE_DIR / "_saida") if LOCAL else Path("/tmp/parquet")
PARQUET_DIR.mkdir(parents=True, exist_ok=True)

TODAY = dt.datetime.now(dt.timezone.utc).date()


# ============================================================================
# Conversões
# ============================================================================
_FRAC = re.compile(r"\.(\d+)")


def to_ts(v: Any) -> Optional[dt.datetime]:
    """Texto do Supabase -> data e hora em UTC. Aceita 'Z' e frações de 1 a 9 dígitos."""
    if v in (None, ""):
        return None
    if isinstance(v, dt.datetime):
        return v if v.tzinfo else v.replace(tzinfo=dt.timezone.utc)
    s = str(v).strip().replace(" ", "T", 1)
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    s = _FRAC.sub(lambda m: "." + (m.group(1) + "000000")[:6], s, count=1)
    if re.search(r"[+-]\d\d$", s):
        s += ":00"
    d = dt.datetime.fromisoformat(s)
    if d.tzinfo is None:
        d = d.replace(tzinfo=dt.timezone.utc)
    return d.astimezone(dt.timezone.utc)


def to_date(v: Any) -> Optional[dt.date]:
    if v in (None, ""):
        return None
    if isinstance(v, dt.date) and not isinstance(v, dt.datetime):
        return v
    return dt.date.fromisoformat(str(v)[:10])


def to_float(v: Any) -> Optional[float]:
    return None if v in (None, "") else float(v)


def to_int(v: Any) -> Optional[int]:
    return None if v in (None, "") else int(float(v))


def to_json(v: Any) -> Optional[str]:
    if v in (None, "", {}, []):
        return None
    return v if isinstance(v, str) else json.dumps(v, ensure_ascii=False, sort_keys=True)


def to_str(v: Any) -> Optional[str]:
    return None if v is None else str(v)


def user_hash(uid: Any) -> Optional[str]:
    """Código do usuário embaralhado. O mesmo usuário sempre gera o mesmo código."""
    if not uid:
        return None
    return hashlib.sha256(f"{USER_HASH_SALT}:{uid}".encode("utf-8")).hexdigest()[:32]


# ============================================================================
# Supabase (API REST com service_role)
# ============================================================================
def sb_headers(extra: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    h = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"}
    if extra:
        h.update(extra)
    return h


def sb_get_all(table: str, select: str = "*", filters: Optional[List[Tuple[str, str]]] = None,
               order: str = "id") -> List[Dict[str, Any]]:
    """Lê todas as linhas, página por página (sem o corte de 1.000)."""
    rows: List[Dict[str, Any]] = []
    offset = 0
    while True:
        params: List[Tuple[str, str]] = [("select", select), ("order", order),
                                          ("limit", str(PAGE_SIZE)), ("offset", str(offset))]
        params += filters or []
        res = requests.get(f"{SUPABASE_URL}/rest/v1/{table}", headers=sb_headers(),
                           params=params, timeout=60)
        if res.status_code >= 400:
            raise RuntimeError(f"Supabase {table}: {res.status_code} - {res.text[:300]}")
        page = res.json()
        rows.extend(page)
        if len(page) < PAGE_SIZE:
            return rows
        offset += PAGE_SIZE


def sb_count(table: str, filters: Optional[List[Tuple[str, str]]] = None) -> int:
    """Conta as linhas sem baixar nenhuma."""
    params: List[Tuple[str, str]] = [("select", "*")] + (filters or [])
    res = requests.head(f"{SUPABASE_URL}/rest/v1/{table}",
                        headers=sb_headers({"Prefer": "count=exact", "Range": "0-0"}),
                        params=params, timeout=60)
    if res.status_code >= 400:
        raise RuntimeError(f"Supabase contagem {table}: {res.status_code}")
    total = (res.headers.get("content-range") or "*/0").split("/")[-1]
    return int(total) if total.isdigit() else 0


def sb_rpc(fn: str, payload: Dict[str, Any]) -> Any:
    res = requests.post(f"{SUPABASE_URL}/rest/v1/rpc/{fn}", headers=sb_headers(),
                        json=payload, timeout=120)
    if res.status_code >= 400:
        raise RuntimeError(f"Supabase rpc {fn}: {res.status_code} - {res.text[:300]}")
    return res.json() if res.text else None


def sb_insert(table: str, rows: List[Dict[str, Any]]) -> None:
    res = requests.post(f"{SUPABASE_URL}/rest/v1/{table}",
                        headers=sb_headers({"Content-Type": "application/json", "Prefer": "return=minimal"}),
                        json=rows, timeout=60)
    if res.status_code >= 400:
        raise RuntimeError(f"Supabase insert {table}: {res.status_code} - {res.text[:300]}")


# ============================================================================
# Tabelas: colunas e tipos (iguais no Parquet e no BigQuery)
# ============================================================================
TS = pa.timestamp("us", tz="UTC")
S, I, F, B, D = pa.string(), pa.int64(), pa.float64(), pa.bool_(), pa.date32()

SCHEMAS: Dict[str, List[Tuple[str, pa.DataType]]] = {
    "site_events": [
        ("id", S), ("event_type", S), ("page_path", S), ("destination", S), ("origin", S),
        ("partner_name", S), ("category", S), ("search_term", S), ("found_results", B),
        ("url", S), ("country", S), ("region", S), ("city", S), ("user_hash", S),
        ("session_id", S), ("metadata", S), ("created_at", TS),
    ],
    "api_calls": [
        ("id", S), ("provider", S), ("endpoint", S), ("success", B), ("status_code", I),
        ("latency_ms", I), ("blocked_by_quota", B), ("error_message", S), ("destination", S),
        ("call_origin", S), ("user_hash", S), ("metadata", S), ("created_at", TS),
    ],
    "pipeline_runs": [
        ("id", S), ("pipeline_name", S), ("status", S), ("duration_seconds", F),
        ("records_inserted", I), ("error_message", S), ("details", S), ("created_at", TS),
    ],
    "radar_prices": [
        ("id", S), ("route_id", S), ("route_name", S), ("origin_iata", S), ("destination_iata", S),
        ("is_base_route", B), ("flight_date", D), ("price", F), ("airline", S), ("stops", I),
        ("recorded_at", TS),
    ],
    "exchange_rates": [
        ("id", S), ("currency_pair", S), ("rate", F), ("recorded_at", TS),
    ],
    "api_quota_usage": [
        ("provider", S), ("period", S), ("period_start", TS), ("request_count", I),
        ("blocked_count", I), ("quota_limit", I), ("block_at", I), ("used_pct", F), ("updated_at", TS),
    ],
    "api_quota_monthly": [
        ("provider", S), ("period_start", TS), ("request_count", I), ("blocked_count", I),
        ("quota_limit", I), ("block_at", I), ("used_pct", F), ("updated_at", TS),
    ],
    "api_quota_limits": [
        ("provider", S), ("period", S), ("quota_limit", I), ("block_pct", I), ("block_at", I),
        ("notes", S), ("updated_at", TS),
    ],
    "finops_metrics": [
        ("snapshot_date", D), ("snapshot_at", TS),
        ("profiles_count", I), ("profiles_limit", I), ("profiles_usage_pct", F),
        ("new_profiles_today", I), ("trips_count", I), ("new_trips_today", I),
        ("active_alerts_count", I), ("active_routes_count", I), ("prices_recorded_count", I),
        ("db_size_mb", F), ("db_size_limit_mb", F), ("db_usage_pct", F),
        ("github_actions_minutes_used", F), ("github_actions_minutes_limit", I),
        ("github_actions_usage_pct", F),
        ("api_quota_max_used_pct", F), ("api_quota_blocked_today", I),
    ],
    "users": [
        ("user_hash", S), ("created_at", TS), ("last_sign_in_at", TS), ("max_trips", I),
        ("max_active_alerts", I), ("first_seen_at", TS), ("last_seen_at", TS),
        ("removed_detected_at", TS),
    ],
    "trips": [
        ("trip_id", S), ("user_hash", S), ("origin_city", S), ("origin_iata", S),
        ("destination_city", S), ("destination_iata", S), ("destination_id", S),
        ("start_date", D), ("end_date", D), ("trip_days", I), ("is_flexible_dates", B),
        ("travelers_count", I), ("budget_limit", F), ("status", S),
        ("created_at", TS), ("updated_at", TS), ("first_seen_at", TS), ("last_seen_at", TS),
        ("removed_detected_at", TS),
    ],
}

# Campo de data que divide a tabela por dia no BigQuery (None = sem divisão)
PARTITION_FIELD = {
    "site_events": "created_at", "api_calls": "created_at", "pipeline_runs": "created_at",
    "radar_prices": "recorded_at", "exchange_rates": "recorded_at",
    "api_quota_usage": "period_start", "finops_metrics": "snapshot_date",
}
CLUSTER_FIELDS = {
    "site_events": ["event_type", "partner_name"], "api_calls": ["provider", "success"],
    "radar_prices": ["origin_iata", "destination_iata"], "api_quota_usage": ["provider", "period"],
}

CONVERT = {TS: to_ts, D: to_date, F: to_float, I: to_int, S: to_str, B: lambda v: None if v is None else bool(v)}


def arrow_table(name: str, rows: List[Dict[str, Any]]) -> pa.Table:
    cols = SCHEMAS[name]
    data = {c: [CONVERT[t](r.get(c)) for r in rows] for c, t in cols}
    return pa.table({c: pa.array(data[c], type=t) for c, t in cols})


def write_parquet(con: duckdb.DuckDBPyConnection, name: str, table: pa.Table, suffix: str = "") -> Path:
    """DuckDB tira linhas repetidas (mesma chave) e grava o Parquet."""
    key = {"api_quota_usage": "provider, period, period_start", "api_quota_monthly": "provider, period_start",
           "api_quota_limits": "provider, period", "finops_metrics": "snapshot_date",
           "users": "user_hash", "trips": "trip_id"}.get(name, "id")
    con.register("entrada", table)
    path = PARQUET_DIR / f"{name}{suffix}.parquet"
    con.execute(f"""
        COPY (SELECT * FROM entrada QUALIFY row_number() OVER (PARTITION BY {key}) = 1)
        TO '{path.as_posix()}' (FORMAT PARQUET)
    """)
    con.unregister("entrada")
    return path


# ============================================================================
# BigQuery
# ============================================================================
class BQ:
    def __init__(self):
        from google.cloud import bigquery
        from google.oauth2 import service_account
        self.bigquery = bigquery
        if not GCP_SA_KEY:
            raise ValueError("GCP_SA_KEY não configurado nos Secrets do GitHub!")
        info = json.loads(GCP_SA_KEY)
        creds = service_account.Credentials.from_service_account_info(info)
        self.client = bigquery.Client(credentials=creds, project=GCP_PROJECT_ID or info.get("project_id"))
        self.dataset = f"{self.client.project}.{DATASET_ID}"
        try:
            ds = self.client.get_dataset(self.dataset)
        except Exception:
            ds = self.client.create_dataset(bigquery.Dataset(self.dataset), exists_ok=True)
            print(f"[BIGQUERY]: dataset {self.dataset} criado.")
        if ds.default_table_expiration_ms or ds.default_partition_expiration_ms:
            print("[ATENÇÃO]: o dataset tem prazo de validade (modo sandbox do BigQuery). "
                  "Os dados antigos serão apagados pelo Google. Para guardar o histórico, "
                  "ative o faturamento no Google Cloud (o uso continua dentro do gratuito).")

    def bq_schema(self, name: str):
        tipo = {TS: "TIMESTAMP", D: "DATE", F: "FLOAT", I: "INTEGER", S: "STRING", B: "BOOLEAN"}
        return [self.bigquery.SchemaField(c, tipo[t]) for c, t in SCHEMAS[name]]

    def ref(self, name: str) -> str:
        return f"{self.dataset}.{name}"

    def is_current(self, name: str) -> bool:
        """A tabela já está no formato da R3? Se não (ou não existe), precisa ser recriada."""
        try:
            t = self.client.get_table(self.ref(name))
        except Exception:
            return False
        same_cols = [f.name for f in t.schema] == [c for c, _ in SCHEMAS[name]]
        want = PARTITION_FIELD.get(name)
        got = t.time_partitioning.field if t.time_partitioning else None
        return same_cols and want == got and (t.description or "").startswith(SCHEMA_TAG)

    def recreate(self, name: str) -> None:
        bigquery = self.bigquery
        self.client.delete_table(self.ref(name), not_found_ok=True)
        t = bigquery.Table(self.ref(name), schema=self.bq_schema(name))
        t.description = f"{SCHEMA_TAG} - criada por data-pipeline/sync_to_bigquery.py"
        if PARTITION_FIELD.get(name):
            t.time_partitioning = bigquery.TimePartitioning(type_=bigquery.TimePartitioningType.DAY,
                                                            field=PARTITION_FIELD[name])
        if CLUSTER_FIELDS.get(name):
            t.clustering_fields = CLUSTER_FIELDS[name]
        self.client.create_table(t)
        print(f"[BIGQUERY]: {name} recriada no formato R3.")

    def load(self, name: str, path: Path, day: Optional[dt.date] = None) -> None:
        """Troca a tabela inteira (day=None) ou só a partição daquele dia."""
        bigquery = self.bigquery
        target = self.ref(name) + (f"${day.strftime('%Y%m%d')}" if day else "")
        cfg = bigquery.LoadJobConfig(source_format=bigquery.SourceFormat.PARQUET,
                                     write_disposition=bigquery.WriteDisposition.WRITE_TRUNCATE,
                                     schema=self.bq_schema(name))
        with open(path, "rb") as f:
            self.client.load_table_from_file(f, target, job_config=cfg).result()

    def last_day(self, name: str) -> Optional[dt.date]:
        field = PARTITION_FIELD[name]
        expr = field if SCHEMAS_TYPE(name, field) == D else f"DATE({field})"
        rows = list(self.client.query(f"SELECT MAX({expr}) AS d FROM `{self.ref(name)}`").result())
        return rows[0].d if rows else None

    def read_all(self, name: str) -> List[Dict[str, Any]]:
        return [dict(r.items()) for r in self.client.query(f"SELECT * FROM `{self.ref(name)}`").result()]


def SCHEMAS_TYPE(name: str, col: str) -> pa.DataType:
    return dict(SCHEMAS[name])[col]


class LocalBQ:
    """--local: não manda nada ao BigQuery, só deixa os Parquet em data-pipeline/_saida/."""
    def is_current(self, name): return False
    def recreate(self, name): pass
    def load(self, name, path, day=None): print(f"[LOCAL]: {path.name} pronto")
    def last_day(self, name): return None
    def read_all(self, name): return []


# ============================================================================
# Carga por dia (tabelas de eventos)
# ============================================================================
def day_of(name: str, row: Dict[str, Any]) -> Optional[dt.date]:
    v = row.get(PARTITION_FIELD[name])
    return v if isinstance(v, dt.date) and not isinstance(v, dt.datetime) else (v.date() if v else None)


def load_by_day(con, bq, name: str, fetch, shape) -> int:
    """
    Primeira vez (ou tabela antiga): recria e carrega tudo o que existe no Supabase.
    Depois: recarrega só os dias recentes, um dia por vez (sem duplicar e sem apagar o resto).
    fetch(since: date|None) -> linhas do Supabase; shape(linha) -> linha no formato da tabela.
    """
    full = not bq.is_current(name)
    if full:
        bq.recreate(name)
        since = None
    else:
        last = bq.last_day(name) or TODAY
        since = max(min(last, TODAY - dt.timedelta(days=RELOAD_MIN_DAYS - 1)),
                    TODAY - dt.timedelta(days=RELOAD_MAX_DAYS))
    rows = [shape(r) for r in fetch(since)]
    table = arrow_table(name, rows)
    by_day: Dict[dt.date, List[int]] = {}
    for i, d in enumerate(table.column(PARTITION_FIELD[name]).to_pylist()):
        d = d if (d is None or (isinstance(d, dt.date) and not isinstance(d, dt.datetime))) else d.date()
        if d is not None and (since is None or d >= since):
            by_day.setdefault(d, []).append(i)
    for d, idx in sorted(by_day.items()):
        path = write_parquet(con, name, table.take(pa.array(idx)), f"_{d.isoformat()}")
        bq.load(name, path, d)
    modo = "carga completa" if full else f"desde {since.isoformat()}"
    print(f"[BIGQUERY]: {name}: {len(rows)} linhas em {len(by_day)} dia(s) ({modo}).")
    return len(rows)


def since_filter(field: str, since: Optional[dt.date]) -> List[Tuple[str, str]]:
    return [(field, f"gte.{since.isoformat()}T00:00:00Z")] if since else []


def sync_site_events(con, bq) -> int:
    return load_by_day(
        con, bq, "site_events",
        lambda since: sb_get_all("site_events", "*", since_filter("created_at", since), "created_at,id"),
        lambda r: {**r, "user_hash": user_hash(r.get("user_id")), "metadata": to_json(r.get("metadata"))},
    )


def sync_api_calls(con, bq) -> int:
    def shape(r):
        meta = r.get("metadata") or {}
        origem = meta.get("origem") if isinstance(meta, dict) else None
        return {**r, "call_origin": origem, "user_hash": user_hash(r.get("user_id")), "metadata": to_json(meta)}
    return load_by_day(
        con, bq, "api_calls",
        lambda since: sb_get_all("api_calls", "*", since_filter("created_at", since), "created_at,id"),
        shape,
    )


def sync_pipeline_runs(con, bq) -> int:
    return load_by_day(
        con, bq, "pipeline_runs",
        lambda since: sb_get_all("pipeline_runs", "*", since_filter("created_at", since), "created_at,id"),
        lambda r: {**r, "details": to_json(r.get("details"))},
    )


def sync_radar_prices(con, bq) -> int:
    routes = {r["id"]: r for r in sb_get_all("monitored_routes", "id,route_name,origin_iata,destination_iata,is_base_route")}

    def shape(p):
        rt = routes.get(p.get("route_id"), {})
        return {**p, "route_name": rt.get("route_name") or "Desconhecida", "origin_iata": rt.get("origin_iata"),
                "destination_iata": rt.get("destination_iata"), "is_base_route": rt.get("is_base_route")}
    return load_by_day(
        con, bq, "radar_prices",
        lambda since: sb_get_all("price_history", "id,route_id,flight_date,price,airline,stops,recorded_at",
                                 since_filter("recorded_at", since), "recorded_at,id"),
        shape,
    )


def sync_exchange_rates(con, bq) -> int:
    return load_by_day(
        con, bq, "exchange_rates",
        lambda since: sb_get_all("exchange_rates", "*", since_filter("recorded_at", since), "recorded_at,id"),
        lambda r: r,
    )


# ============================================================================
# Cotas das APIs (prioridade)
# ============================================================================
def quota_limits() -> Dict[Tuple[str, str], Dict[str, Any]]:
    out = {}
    for l in sb_get_all("api_quota_limits", "*", order="provider,period"):
        lim = int(l["quota_limit"])
        out[(l["provider"], l["period"])] = {**l, "block_at": int(lim * int(l.get("block_pct") or 90) / 100)}
    return out


def with_pct(row: Dict[str, Any], lim: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    q = lim["quota_limit"] if lim else None
    return {**row, "quota_limit": q, "block_at": lim["block_at"] if lim else None,
            "used_pct": round(100.0 * (row.get("request_count") or 0) / q, 2) if q else None}


def sync_quotas(con, bq, limits) -> int:
    # 1. Limites cadastrados (retrato completo, tabela pequena)
    if not bq.is_current("api_quota_limits"):
        bq.recreate("api_quota_limits")
    bq.load("api_quota_limits", write_parquet(con, "api_quota_limits", arrow_table("api_quota_limits", list(limits.values()))))

    # 2. Meses (o Supabase guarda todos os meses; retrato completo)
    months = [with_pct(r, limits.get((r["provider"], "month")))
              for r in sb_get_all("api_quota_usage", "*", [("period", "eq.month")], "provider,period_start")]
    if not bq.is_current("api_quota_monthly"):
        bq.recreate("api_quota_monthly")
    bq.load("api_quota_monthly", write_parquet(con, "api_quota_monthly", arrow_table("api_quota_monthly", months)))
    print(f"[BIGQUERY]: api_quota_limits ({len(limits)}) e api_quota_monthly ({len(months)}) atualizadas.")

    # 3. Horas e dias, divididos por dia (os minutos não vão: a hora já mostra o pico)
    n = load_by_day(
        con, bq, "api_quota_usage",
        lambda since: sb_get_all("api_quota_usage", "*",
                                 [("period", "in.(hour,day)")] + since_filter("period_start", since),
                                 "period_start,provider,period"),
        lambda r: with_pct(r, limits.get((r["provider"], r["period"]))),
    )
    return n + len(months)


# ============================================================================
# Usuários e viagens (com histórico: quem some do Supabase fica marcado)
# ============================================================================
def keep_history(bq, name: str, key: str, current: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    now = dt.datetime.now(dt.timezone.utc)
    old = {r[key]: r for r in bq.read_all(name)} if bq.is_current(name) else {}
    out = []
    for r in current:
        prev = old.pop(r[key], None)
        out.append({**r, "first_seen_at": (prev or {}).get("first_seen_at") or now,
                    "last_seen_at": now, "removed_detected_at": None})
    for prev in old.values():  # saiu do Supabase (conta excluída ou viagem apagada)
        out.append({**prev, "removed_detected_at": prev.get("removed_detected_at") or now})
    return out


def sync_users_trips(con, bq) -> Tuple[int, int]:
    users = [{"user_hash": user_hash(p["id"]), "created_at": p.get("created_at"),
              "last_sign_in_at": p.get("last_sign_in_at"), "max_trips": p.get("max_trips"),
              "max_active_alerts": p.get("max_active_alerts")}
             for p in sb_get_all("profiles", "id,created_at,last_sign_in_at,max_trips,max_active_alerts")]
    rows_u = keep_history(bq, "users", "user_hash", users)

    trips = []
    for t in sb_get_all("trips", "id,user_id,origin_city,origin_iata,destination_city,destination_iata,"
                                 "destination_id,start_date,end_date,is_flexible_dates,travelers_count,"
                                 "budget_limit,status,created_at,updated_at"):
        sd, ed = to_date(t.get("start_date")), to_date(t.get("end_date"))
        trips.append({**{k: v for k, v in t.items() if k not in ("id", "user_id")},
                      "trip_id": t["id"], "user_hash": user_hash(t.get("user_id")),
                      "trip_days": (ed - sd).days + 1 if sd and ed else None})
    rows_t = keep_history(bq, "trips", "trip_id", trips)

    for name, rows in (("users", rows_u), ("trips", rows_t)):
        if not bq.is_current(name):
            bq.recreate(name)
        bq.load(name, write_parquet(con, name, arrow_table(name, rows)))
    print(f"[BIGQUERY]: users ({len(users)} no Supabase) e trips ({len(trips)} no Supabase) atualizadas.")
    return len(rows_u), len(rows_t)


# ============================================================================
# FinOps: uma linha por dia
# ============================================================================
def sync_finops(con, bq, limits) -> None:
    day_start = f"{TODAY.isoformat()}T00:00:00Z"
    month_start = f"{TODAY.replace(day=1).isoformat()}T00:00:00Z"
    runs = sb_get_all("pipeline_runs", "id,duration_seconds", [("created_at", f"gte.{month_start}")])
    minutes = round(sum(float(r.get("duration_seconds") or 0) for r in runs) / 60.0, 2)

    db_mb = None
    for m in sb_get_all("view_looker_finops_overview", "*", order="metric_name"):
        if str(m.get("metric_name", "")).startswith("Tamanho do Banco"):
            db_mb = to_float(m.get("current_value"))

    now_q = sb_get_all("view_api_quota_now", "*", order="provider,period")
    max_pct = max([to_float(q.get("used_pct")) or 0.0 for q in now_q], default=0.0)
    blocked = sum(int(r.get("blocked_count") or 0) for r in
                  sb_get_all("api_quota_usage", "provider,period,period_start,blocked_count",
                             [("period", "eq.day"), ("period_start", f"gte.{day_start}")], "provider"))

    profiles = sb_count("profiles")
    row = {
        "snapshot_date": TODAY, "snapshot_at": dt.datetime.now(dt.timezone.utc),
        "profiles_count": profiles, "profiles_limit": 1000,
        "profiles_usage_pct": round(profiles / 10.0, 2),
        "new_profiles_today": sb_count("profiles", [("created_at", f"gte.{day_start}")]),
        "trips_count": sb_count("trips"),
        "new_trips_today": sb_count("trips", [("created_at", f"gte.{day_start}")]),
        "active_alerts_count": sb_count("user_route_alerts", [("is_active", "eq.true")]),
        "active_routes_count": sb_count("monitored_routes", [("is_active", "eq.true")]),
        "prices_recorded_count": sb_count("price_history"),
        "db_size_mb": db_mb, "db_size_limit_mb": 500.0,
        "db_usage_pct": round(db_mb / 5.0, 2) if db_mb is not None else None,
        "github_actions_minutes_used": minutes, "github_actions_minutes_limit": 2000,
        "github_actions_usage_pct": round(minutes / 20.0, 2),
        "api_quota_max_used_pct": max_pct, "api_quota_blocked_today": blocked,
    }
    if not bq.is_current("finops_metrics"):
        bq.recreate("finops_metrics")
    bq.load("finops_metrics", write_parquet(con, "finops_metrics", arrow_table("finops_metrics", [row])), TODAY)
    print(f"[BIGQUERY]: finops_metrics: linha de {TODAY.isoformat()} gravada "
          f"(banco {db_mb} MB, maior cota em uso {max_pct}%).")


# ============================================================================
# Principal
# ============================================================================
def main() -> int:
    start = time.time()
    print(f"[{dt.datetime.now()}] Sincronização Supabase -> BigQuery (R3){' em modo --local' if LOCAL else ''}...")
    if not SUPABASE_URL or not SUPABASE_KEY:
        print("[ERRO]: Credenciais do Supabase ausentes.")
        return 1
    if not USER_HASH_SALT:
        print("[ERRO]: USER_HASH_SALT ausente. Sem ele o código dos usuários não pode ser embaralhado.")
        return 1

    con = duckdb.connect(database=":memory:")
    bq = LocalBQ() if LOCAL else BQ()
    status, err, total = "success", None, 0
    etapas = []
    try:
        limits = quota_limits()
        total += sync_quotas(con, bq, limits)          # cotas primeiro: é o mais importante
        total += sync_api_calls(con, bq)
        total += sync_site_events(con, bq)
        total += sync_pipeline_runs(con, bq)
        total += sync_radar_prices(con, bq)
        total += sync_exchange_rates(con, bq)
        total += sum(sync_users_trips(con, bq))
        sync_finops(con, bq, limits)
        etapas.append("bigquery_ok")

        # Só apaga do Supabase depois que tudo chegou ao BigQuery
        if LOCAL:
            print("[LOCAL]: nada foi apagado do Supabase.")
        else:
            purged = sb_rpc("purge_observability", {"p_days": RETENTION_DAYS})
            print(f"[RETENÇÃO]: removido do Supabase (mais de {RETENTION_DAYS} dias): {purged}")
            etapas.append("purge_ok")
    except Exception as exc:
        status, err = "failed", str(exc)[:1000]
        print(f"[ERRO NA SINCRONIZAÇÃO]: {exc}")
    finally:
        con.close()

    duration = round(time.time() - start, 2)
    if not LOCAL:
        try:
            sb_insert("pipeline_runs", [{"pipeline_name": "bigquery_sync", "status": status,
                                         "duration_seconds": int(round(duration)), "records_inserted": total,
                                         "error_message": err, "details": {"etapas": etapas}}])
        except Exception as log_err:
            print(f"[AVISO]: não foi possível registrar em pipeline_runs: {log_err}")
    print(f"[{dt.datetime.now()}] Sincronização terminou: {status} ({duration}s, {total} linhas).")
    return 0 if status == "success" else 1


if __name__ == "__main__":
    sys.exit(main())
