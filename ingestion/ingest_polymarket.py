#!/usr/bin/env python3
"""Ingest resolved Polymarket markets and the YES token's price history.

Gamma (market list), as specified:
  GET https://gamma-api.polymarket.com/markets
      ?closed=true&limit=100&offset=N&order=volumeNum&ascending=false

`outcomes`, `outcomePrices`, and `clobTokenIds` are often JSON-encoded
strings. Only binary Yes/No markets with a final YES price >= 0.99 or
<= 0.01 are kept. Voided 0.50/0.50 books are dropped.

Price history: https://clob.polymarket.com/prices-history now returns
HTTP 410 with a migration pointer. This script probes that legacy route
once, then reads https://data-api.polymarket.com/v2/prices-history, which
is the URL the 410 names. The two pulls match the spec:

  * interval=max for the full lifecycle (default ~12h buckets)
  * an explicit start/end window of the final 14 days before close
    (end is exclusive, span is 14 days, under the 15-day cap) with
    bucket_seconds=3600, the v2 name for fidelity=60 (hourly)

Hourly history is not retained for older markets. When that window comes
back empty, a second request uses bucket_seconds=10800 (3h), which the
API keeps permanently, so 1d/3d snapshots still have a price. Points at
or after closed_at are discarded. (market_id, ts) duplicates keep the
finer bucket.

Outputs (Snappy Parquet):
  data/raw/raw_markets.parquet
  data/raw/raw_price_history.parquet
  data/raw/pipeline_metadata.json
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import pyarrow as pa
import pyarrow.parquet as pq

GAMMA_URL = "https://gamma-api.polymarket.com/markets"
GAMMA_KEYSET_URL = "https://gamma-api.polymarket.com/markets/keyset"
EVENTS_URL = "https://gamma-api.polymarket.com/events"
LEGACY_CLOB_URL = "https://clob.polymarket.com/prices-history"
PRICES_URL = "https://data-api.polymarket.com/v2/prices-history"

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
MARKETS_PATH = RAW_DIR / "raw_markets.parquet"
PRICES_PATH = RAW_DIR / "raw_price_history.parquet"
METADATA_PATH = RAW_DIR / "pipeline_metadata.json"
PUBLIC_METADATA_PATH = ROOT / "frontend" / "public" / "data" / "pipeline_metadata.json"
EMPTY_IDS_PATH = RAW_DIR / "empty_history_ids.json"

USER_AGENT = "calibration-lab/1.0 (github.com/KatzirAmir/prediction-market-calibration)"
PAGE_LIMIT = 100
PRICE_PAGE_LIMIT = 1000
MAX_PRICE_PAGES = 25
MAX_GAMMA_PAGES = 400
WINDOW_SECONDS = 14 * 86400
SKIP_TAG_SLUGS = {"all", "hide-from-new", "parent-for-derivative"}

MARKETS_SCHEMA = pa.schema(
    [
        ("market_id", pa.string()),
        ("question", pa.string()),
        ("slug", pa.string()),
        ("event_slug", pa.string()),
        ("category", pa.string()),
        ("tags_text", pa.string()),
        ("volume_usd", pa.float64()),
        ("created_at", pa.timestamp("us", tz="UTC")),
        ("closed_at", pa.timestamp("us", tz="UTC")),
        ("resolved_outcome", pa.int32()),
        ("yes_token_id", pa.string()),
        ("polymarket_url", pa.string()),
    ]
)

PRICES_SCHEMA = pa.schema(
    [
        ("market_id", pa.string()),
        ("price_ts", pa.timestamp("us", tz="UTC")),
        ("implied_prob", pa.float64()),
    ]
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max-markets", type=int, default=2000)
    parser.add_argument("--min-volume", type=float, default=10000)
    parser.add_argument(
        "--sample",
        action="store_true",
        help="Quick local run capped at 75 markets.",
    )
    parser.add_argument(
        "--incremental",
        action="store_true",
        help="Skip market ids that already have price history on disk.",
    )
    args = parser.parse_args()
    if args.sample:
        args.max_markets = 75
    if args.max_markets < 1:
        parser.error("--max-markets must be positive")
    if args.min_volume < 0:
        parser.error("--min-volume must be >= 0")
    return args


def parse_json_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, (int, float)):
        return [value]
    if not isinstance(value, str):
        return []
    text = value.strip()
    if not text:
        return []
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        return []
    if isinstance(parsed, str):
        try:
            parsed = json.loads(parsed)
        except json.JSONDecodeError:
            return []
    return parsed if isinstance(parsed, list) else []


def parse_ts(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        seconds = float(value)
        if seconds > 10_000_000_000:
            seconds /= 1000.0
        return datetime.fromtimestamp(seconds, tz=timezone.utc)
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text:
        return None
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    if text.endswith("+00"):
        text = text + ":00"
    if text.endswith("-00"):
        text = text[:-3] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def as_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number != number or number in (float("inf"), float("-inf")):
        return None
    return number


def clean_text(value: Any) -> str:
    if value is None:
        return ""
    return " ".join(str(value).split())


def tags_from_event(event: dict[str, Any]) -> tuple[str, str]:
    tags = event.get("tags") or []
    if not isinstance(tags, list):
        return "uncategorized", ""
    tokens: list[str] = []
    seen: set[str] = set()

    def add(raw: str) -> None:
        token = raw.strip().lower().replace("_", "-")
        token = "-".join(token.split())
        if not token or token in seen:
            return
        if token in SKIP_TAG_SLUGS or "banner" in token:
            return
        seen.add(token)
        tokens.append(token)

    for tag in tags:
        if not isinstance(tag, dict):
            continue
        add(str(tag.get("slug") or ""))
        add(str(tag.get("label") or ""))
    if not tokens:
        return "uncategorized", ""
    return tokens[0], " ".join(tokens)


def classify_market(market: dict[str, Any], min_volume: float) -> dict[str, Any] | None:
    outcomes_raw = parse_json_list(market.get("outcomes"))
    prices_raw = parse_json_list(market.get("outcomePrices"))
    tokens_raw = parse_json_list(market.get("clobTokenIds"))
    outcomes = [clean_text(item).lower() for item in outcomes_raw]
    if len(outcomes) != 2 or set(outcomes) != {"yes", "no"}:
        return None
    if len(prices_raw) != 2 or len(tokens_raw) != 2:
        return None
    yes_index = outcomes.index("yes")
    yes_price = as_float(prices_raw[yes_index])
    yes_token = clean_text(tokens_raw[yes_index])
    if yes_price is None or not yes_token:
        return None
    if yes_price >= 0.99:
        resolved = 1
    elif yes_price <= 0.01:
        resolved = 0
    else:
        return None
    volume = as_float(market.get("volumeNum"))
    if volume is None:
        volume = as_float(market.get("volume"))
    if volume is None or volume < min_volume:
        return None
    closed_at = parse_ts(market.get("closedTime")) or parse_ts(market.get("endDate"))
    created_at = (
        parse_ts(market.get("createdAt"))
        or parse_ts(market.get("startDate"))
        or parse_ts(market.get("startDateIso"))
    )
    if closed_at is None or created_at is None:
        return None
    if created_at > closed_at:
        created_at = closed_at
    events = market.get("events") or []
    event = events[0] if isinstance(events, list) and events and isinstance(events[0], dict) else {}
    event_slug = clean_text(event.get("slug"))
    slug = clean_text(market.get("slug"))
    if event_slug:
        url = f"https://polymarket.com/event/{event_slug}"
    elif slug:
        url = f"https://polymarket.com/market/{slug}"
    else:
        return None
    market_id = clean_text(market.get("id"))
    question = clean_text(market.get("question"))
    if not market_id or not question:
        return None
    return {
        "market_id": market_id,
        "question": question,
        "slug": slug,
        "event_slug": event_slug,
        "category": "",
        "tags_text": "",
        "volume_usd": float(volume),
        "created_at": created_at,
        "closed_at": closed_at,
        "resolved_outcome": int(resolved),
        "yes_token_id": yes_token,
        "polymarket_url": url,
    }


class Pacer:
    def __init__(self, interval: float) -> None:
        self.interval = interval
        self._lock = asyncio.Lock()
        self._next = 0.0

    async def wait(self) -> None:
        async with self._lock:
            now = time.monotonic()
            if now < self._next:
                await asyncio.sleep(self._next - now)
            self._next = time.monotonic() + self.interval


class ApiStats:
    def __init__(self) -> None:
        self.requests = 0
        self.retries = 0
        self.errors = 0
        self.legacy_clob_status = "not_probed"


async def request_json(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    pacer: Pacer,
    stats: ApiStats,
    url: str,
    params: dict[str, Any] | None = None,
    *,
    allow_status: set[int] | None = None,
) -> tuple[int, Any]:
    delay = 0.75
    last_error = "request failed"
    for _attempt in range(6):
        await pacer.wait()
        try:
            async with sem:
                stats.requests += 1
                response = await client.get(url, params=params)
        except httpx.HTTPError as exc:
            stats.retries += 1
            last_error = str(exc)
            await asyncio.sleep(delay)
            delay = min(delay * 2, 30)
            continue
        status = response.status_code
        if status == 200:
            try:
                return status, response.json()
            except json.JSONDecodeError:
                stats.errors += 1
                return status, None
        if allow_status and status in allow_status:
            try:
                body = response.json()
            except json.JSONDecodeError:
                body = response.text[:300]
            return status, body
        if status in {429, 500, 502, 503, 504}:
            stats.retries += 1
            retry_after = response.headers.get("retry-after")
            sleep_for = delay
            if retry_after:
                try:
                    sleep_for = max(delay, float(retry_after))
                except ValueError:
                    sleep_for = delay
            await asyncio.sleep(sleep_for)
            delay = min(delay * 2, 30)
            last_error = f"HTTP {status}"
            continue
        stats.errors += 1
        try:
            detail = response.text[:240]
        except Exception:
            detail = ""
        return status, {"error": detail or f"HTTP {status}"}
    stats.errors += 1
    return 0, {"error": last_error}


def write_parquet(table: pa.Table, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    pq.write_table(table, tmp, compression="snappy")
    os.replace(tmp, path)


def markets_table(rows: list[dict[str, Any]]) -> pa.Table:
    ordered = sorted(rows, key=lambda row: (-row["volume_usd"], row["market_id"]))
    if not ordered:
        return pa.Table.from_pylist([], schema=MARKETS_SCHEMA)
    return pa.Table.from_pylist(ordered, schema=MARKETS_SCHEMA)


def prices_table(rows: list[dict[str, Any]]) -> pa.Table:
    if not rows:
        return pa.Table.from_pylist([], schema=PRICES_SCHEMA)
    return pa.Table.from_pylist(rows, schema=PRICES_SCHEMA)


def load_existing(incremental: bool) -> tuple[list[dict[str, Any]], list[dict[str, Any]], set[str]]:
    if not incremental:
        return [], [], set()
    markets: list[dict[str, Any]] = []
    prices: list[dict[str, Any]] = []
    if MARKETS_PATH.exists():
        markets = pq.read_table(MARKETS_PATH).to_pylist()
    if PRICES_PATH.exists():
        prices = pq.read_table(PRICES_PATH).to_pylist()
    empty_ids: set[str] = set()
    if EMPTY_IDS_PATH.exists():
        try:
            empty_ids = set(json.loads(EMPTY_IDS_PATH.read_text()))
        except json.JSONDecodeError:
            empty_ids = set()
    have_prices = {row["market_id"] for row in prices}
    # Only skip markets we already resolved, either with prices or a confirmed empty book.
    known = {row["market_id"] for row in markets if row["market_id"] in have_prices or row["market_id"] in empty_ids}
    return markets, prices, known | empty_ids


def assert_snappy(path: Path, schema: pa.Schema) -> int:
    if not path.exists() or path.stat().st_size == 0:
        raise SystemExit(f"{path} was not written")
    parquet = pq.ParquetFile(path)
    if parquet.metadata.num_row_groups < 1:
        raise SystemExit(f"{path} has no row groups")
    compression = parquet.metadata.row_group(0).column(0).compression
    if compression != "SNAPPY":
        raise SystemExit(f"{path} compression is {compression}, expected SNAPPY")
    table = parquet.read()
    if table.schema.names != schema.names:
        raise SystemExit(f"{path} columns {table.schema.names} != {schema.names}")
    return table.num_rows


def points_from_payload(payload: Any) -> tuple[list[dict[str, Any]], str | None]:
    if not isinstance(payload, dict):
        return [], None
    rows = payload.get("data")
    if rows is None and isinstance(payload.get("history"), list):
        rows = payload["history"]
    if not isinstance(rows, list):
        rows = []
    pagination = payload.get("pagination") or {}
    cursor = pagination.get("next_cursor") if pagination.get("has_more") else None
    parsed: list[dict[str, Any]] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        ts = parse_ts(row.get("timestamp") if "timestamp" in row else row.get("t"))
        price = as_float(row.get("price") if "price" in row else row.get("p"))
        if ts is None or price is None:
            continue
        resolution = as_float(row.get("resolution_seconds") if "resolution_seconds" in row else row.get("resolutionSeconds"))
        rank = int(resolution) if resolution is not None else 10**9
        if rank == 0:
            rank = -1  # an exact tick is finer than any bucket
        parsed.append({"price_ts": ts, "implied_prob": min(1.0, max(0.0, price)), "rank": rank})
    return parsed, cursor if isinstance(cursor, str) and cursor else None


async def probe_legacy_clob(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    pacer: Pacer,
    stats: ApiStats,
) -> None:
    status, body = await request_json(
        client,
        sem,
        pacer,
        stats,
        LEGACY_CLOB_URL,
        {"market": "0", "interval": "max"},
        allow_status={400, 404, 410, 422},
    )
    stats.legacy_clob_status = f"http_{status}"
    if isinstance(body, dict) and body.get("migration"):
        stats.legacy_clob_status = f"http_{status}_migrated"


def absorb_gamma_page(
    raw_markets: list[Any],
    selected: list[dict[str, Any]],
    seen: set[str],
    min_volume: float,
    max_markets: int,
) -> int:
    fresh = 0
    for raw in raw_markets:
        if len(selected) >= max_markets:
            break
        if not isinstance(raw, dict):
            continue
        market_id = clean_text(raw.get("id"))
        if not market_id or market_id in seen:
            continue
        seen.add(market_id)
        fresh += 1
        classified = classify_market(raw, min_volume)
        if classified is None:
            continue
        tags = raw.get("tags")
        if isinstance(tags, list) and tags:
            category, tags_text = tags_from_event({"tags": tags})
            classified["category"] = category
            classified["tags_text"] = tags_text
        selected.append(classified)
    return fresh


async def fetch_gamma_markets(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    pacer: Pacer,
    stats: ApiStats,
    max_markets: int,
    min_volume: float,
) -> list[dict[str, Any]]:
    """Page Gamma with the specified offset query, then keyset if offset caps.

    Gamma rejects offset once the window passes about 2,100 markets
    ("offset too large, use /markets/keyset"). The offset loop is what the
    spec asks for. Keyset (`after_cursor`) continues the same closed,
    volume-sorted scan until the target is met.
    """
    selected: list[dict[str, Any]] = []
    seen: set[str] = set()
    offset = 0
    for _page in range(MAX_GAMMA_PAGES):
        if len(selected) >= max_markets:
            break
        status, payload = await request_json(
            client,
            sem,
            pacer,
            stats,
            GAMMA_URL,
            {
                "closed": "true",
                "limit": PAGE_LIMIT,
                "offset": offset,
                "order": "volumeNum",
                "ascending": "false",
                "include_tag": "true",
            },
        )
        if status != 200 or not isinstance(payload, list):
            detail = payload if isinstance(payload, dict) else {"status": status}
            message = json.dumps(detail).lower()
            if offset > 0 and "offset too large" in message:
                print(f"gamma offset cap at offset={offset}; continuing with keyset", flush=True)
                break
            raise RuntimeError(f"Gamma markets request failed at offset {offset}: {detail}")
        if not payload:
            break
        fresh = absorb_gamma_page(payload, selected, seen, min_volume, max_markets)
        print(
            f"gamma offset={offset} page={len(payload)} qualifying={len(selected)}",
            flush=True,
        )
        if fresh == 0:
            break
        offset += PAGE_LIMIT

    cursor: str | None = None
    seen_cursors: set[str] = set()
    for _page in range(MAX_GAMMA_PAGES):
        if len(selected) >= max_markets:
            break
        params: dict[str, Any] = {
            "closed": "true",
            "limit": PAGE_LIMIT,
            "order": "volumeNum",
            "ascending": "false",
            "include_tag": "true",
        }
        if cursor:
            params["after_cursor"] = cursor
        status, payload = await request_json(
            client, sem, pacer, stats, GAMMA_KEYSET_URL, params
        )
        if status != 200 or not isinstance(payload, dict):
            if selected:
                print(f"gamma keyset stopped ({status}) with qualifying={len(selected)}", flush=True)
                break
            raise RuntimeError(f"Gamma keyset request failed: {payload}")
        raw_markets = payload.get("markets")
        if not isinstance(raw_markets, list) or not raw_markets:
            break
        absorb_gamma_page(raw_markets, selected, seen, min_volume, max_markets)
        print(f"gamma keyset qualifying={len(selected)}", flush=True)
        next_cursor = payload.get("next_cursor")
        if not isinstance(next_cursor, str) or not next_cursor or next_cursor in seen_cursors:
            break
        seen_cursors.add(next_cursor)
        cursor = next_cursor
    return selected[:max_markets]


async def attach_tags(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    pacer: Pacer,
    stats: ApiStats,
    markets: list[dict[str, Any]],
) -> None:
    slugs = sorted({row["event_slug"] for row in markets if row["event_slug"]})
    cache: dict[str, tuple[str, str]] = {}

    async def one(slug: str) -> None:
        status, payload = await request_json(
            client,
            sem,
            pacer,
            stats,
            EVENTS_URL,
            {"slug": slug},
        )
        if status != 200 or not isinstance(payload, list) or not payload:
            cache[slug] = ("uncategorized", "")
            return
        event = payload[0] if isinstance(payload[0], dict) else {}
        cache[slug] = tags_from_event(event)

    chunk = 16
    for start in range(0, len(slugs), chunk):
        await asyncio.gather(*(one(slug) for slug in slugs[start : start + chunk]))
        print(f"tags {min(start + chunk, len(slugs))}/{len(slugs)}", flush=True)
    for row in markets:
        category, tags_text = cache.get(row["event_slug"], ("uncategorized", ""))
        row["category"] = category
        row["tags_text"] = tags_text


async def fetch_price_series(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    pacer: Pacer,
    stats: ApiStats,
    token_id: str,
    params: dict[str, Any],
) -> list[dict[str, Any]]:
    points: list[dict[str, Any]] = []
    seen_cursors: set[str] = set()
    cursor: str | None = None
    for _page in range(MAX_PRICE_PAGES):
        query = dict(params)
        query["token_id"] = token_id
        query["limit"] = PRICE_PAGE_LIMIT
        if cursor:
            query["cursor"] = cursor
        status, payload = await request_json(client, sem, pacer, stats, PRICES_URL, query)
        if status != 200:
            return points
        page_points, next_cursor = points_from_payload(payload)
        points.extend(page_points)
        if not next_cursor or next_cursor in seen_cursors:
            break
        seen_cursors.add(next_cursor)
        cursor = next_cursor
    return points


def merge_points(market_id: str, closed_at: datetime, series: list[dict[str, Any]]) -> list[dict[str, Any]]:
    best: dict[datetime, tuple[float, int]] = {}
    for point in series:
        ts = point["price_ts"]
        if ts >= closed_at:
            continue
        current = best.get(ts)
        if current is None or point["rank"] < current[1]:
            best[ts] = (point["implied_prob"], point["rank"])
    return [
        {"market_id": market_id, "price_ts": ts, "implied_prob": price}
        for ts, (price, _rank) in sorted(best.items())
    ]


async def fetch_market_prices(
    client: httpx.AsyncClient,
    sem: asyncio.Semaphore,
    pacer: Pacer,
    stats: ApiStats,
    market: dict[str, Any],
) -> tuple[list[dict[str, Any]], str]:
    token = market["yes_token_id"]
    closed_unix = int(market["closed_at"].timestamp())
    start_unix = closed_unix - WINDOW_SECONDS
    lifecycle = await fetch_price_series(
        client,
        sem,
        pacer,
        stats,
        token,
        {"interval": "max"},
    )
    hourly = await fetch_price_series(
        client,
        sem,
        pacer,
        stats,
        token,
        {"start": start_unix, "end": closed_unix, "bucket_seconds": 3600},
    )
    source = "max+hourly"
    window = hourly
    if not hourly:
        three_hour = await fetch_price_series(
            client,
            sem,
            pacer,
            stats,
            token,
            {"start": start_unix, "end": closed_unix, "bucket_seconds": 10800},
        )
        window = three_hour
        source = "max+3h" if three_hour else "max"
    merged = merge_points(market["market_id"], market["closed_at"], lifecycle + window)
    return merged, source if merged else "empty"


def persist(
    markets: list[dict[str, Any]],
    prices: list[dict[str, Any]],
    metadata: dict[str, Any],
) -> None:
    write_parquet(markets_table(markets), MARKETS_PATH)
    write_parquet(prices_table(prices), PRICES_PATH)
    METADATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    METADATA_PATH.write_text(json.dumps(metadata, indent=2) + "\n")
    if metadata.get("complete"):
        PUBLIC_METADATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        PUBLIC_METADATA_PATH.write_text(json.dumps(metadata, indent=2) + "\n")


async def run(args: argparse.Namespace) -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    existing_markets, existing_prices, skip_ids = load_existing(args.incremental)
    existing_by_id = {row["market_id"]: row for row in existing_markets}
    prices_by_market: dict[str, list[dict[str, Any]]] = {}
    for row in existing_prices:
        prices_by_market.setdefault(row["market_id"], []).append(
            {
                "market_id": row["market_id"],
                "price_ts": row["price_ts"],
                "implied_prob": float(row["implied_prob"]),
            }
        )
    stats = ApiStats()
    sem = asyncio.Semaphore(8)
    pacer = Pacer(0.04)
    timeout = httpx.Timeout(45.0, connect=15.0)
    limits = httpx.Limits(max_connections=16, max_keepalive_connections=8)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    source_counts = {"max+hourly": 0, "max+3h": 0, "max": 0, "empty": 0, "cached": 0}
    async with httpx.AsyncClient(timeout=timeout, limits=limits, headers=headers, follow_redirects=True) as client:
        await probe_legacy_clob(client, sem, pacer, stats)
        print(f"legacy CLOB prices-history: {stats.legacy_clob_status}", flush=True)
        # Ask Gamma for a buffer above the target so contracts with an empty
        # price book do not leave the audit short of --max-markets.
        gamma_target = args.max_markets + max(20, args.max_markets // 10)
        selected = await fetch_gamma_markets(
            client, sem, pacer, stats, gamma_target, args.min_volume
        )
        if not selected:
            raise SystemExit("Gamma returned no qualifying markets")
        need_tags = [
            row
            for row in selected
            if row["market_id"] not in existing_by_id and not row["tags_text"]
        ]
        # Existing rows already carry tags. Refresh tags only for new ids,
        # then copy tags onto the selected records when we reuse a row.
        await attach_tags(client, sem, pacer, stats, need_tags)
        tagged = {row["market_id"]: row for row in need_tags}
        final_markets: list[dict[str, Any]] = []
        for row in selected:
            if row["market_id"] in tagged:
                final_markets.append(tagged[row["market_id"]])
            elif row["market_id"] in existing_by_id:
                kept = dict(existing_by_id[row["market_id"]])
                kept["volume_usd"] = row["volume_usd"]
                kept["resolved_outcome"] = row["resolved_outcome"]
                kept["closed_at"] = row["closed_at"]
                final_markets.append(kept)
            else:
                final_markets.append(row)
        to_fetch = [row for row in final_markets if row["market_id"] not in skip_ids]
        source_counts["cached"] = len(final_markets) - len(to_fetch)
        print(
            f"selected={len(final_markets)} fetch_prices={len(to_fetch)} cached={source_counts['cached']}",
            flush=True,
        )
        empty_ids: list[str] = []
        if EMPTY_IDS_PATH.exists():
            try:
                loaded_empty = json.loads(EMPTY_IDS_PATH.read_text())
                if isinstance(loaded_empty, list):
                    empty_ids = [str(item) for item in loaded_empty]
            except json.JSONDecodeError:
                empty_ids = []
        chunk_size = 12
        done = 0
        for start in range(0, len(to_fetch), chunk_size):
            chunk = to_fetch[start : start + chunk_size]
            results = await asyncio.gather(
                *(fetch_market_prices(client, sem, pacer, stats, market) for market in chunk)
            )
            for market, (points, source) in zip(chunk, results):
                source_counts[source] = source_counts.get(source, 0) + 1
                if points:
                    prices_by_market[market["market_id"]] = points
                else:
                    empty_ids.append(market["market_id"])
            done += len(chunk)
            kept_ids = {row["market_id"] for row in final_markets}
            price_rows = [
                point
                for market_id, series in prices_by_market.items()
                if market_id in kept_ids
                for point in series
            ]
            ready = [row for row in final_markets if row["market_id"] in prices_by_market]
            ready_ids = {row["market_id"] for row in ready}
            ready_prices = [point for point in price_rows if point["market_id"] in ready_ids]
            metadata = build_metadata(args, stats, ready, ready_prices, source_counts, complete=False)
            persist(ready, ready_prices, metadata)
            EMPTY_IDS_PATH.write_text(json.dumps(sorted(set(empty_ids))) + "\n")
            last = chunk[-1]["question"][:72]
            print(
                f"prices {done}/{len(to_fetch)} points={len(ready_prices)} last={last}",
                flush=True,
            )
    kept = [row for row in final_markets if row["market_id"] in prices_by_market]
    kept.sort(key=lambda row: (-float(row["volume_usd"]), row["market_id"]))
    kept = kept[: args.max_markets]
    kept_ids = {row["market_id"] for row in kept}
    price_rows = [
        point
        for market_id, series in prices_by_market.items()
        if market_id in kept_ids
        for point in series
    ]
    # Drop prices for markets that fell out of the top-N set.
    if not kept or not price_rows:
        raise SystemExit("No markets with price history were written")
    metadata = build_metadata(args, stats, kept, price_rows, source_counts, complete=True)
    persist(kept, price_rows, metadata)
    market_rows = assert_snappy(MARKETS_PATH, MARKETS_SCHEMA)
    price_count = assert_snappy(PRICES_PATH, PRICES_SCHEMA)
    print(
        json.dumps(
            {
                "markets": market_rows,
                "price_points": price_count,
                "compression": "SNAPPY",
                "legacy_clob_status": stats.legacy_clob_status,
                "price_sources": source_counts,
                "gamma_status": "ok",
            },
            indent=2,
        ),
        flush=True,
    )


def build_metadata(
    args: argparse.Namespace,
    stats: ApiStats,
    markets: list[dict[str, Any]],
    prices: list[dict[str, Any]],
    source_counts: dict[str, int],
    complete: bool,
) -> dict[str, Any]:
    volumes = [row["volume_usd"] for row in markets]
    return {
        "run_timestamp": datetime.now(timezone.utc).isoformat(),
        "complete": complete,
        "sample": bool(args.sample),
        "incremental": bool(args.incremental),
        "max_markets": args.max_markets,
        "min_volume": args.min_volume,
        "markets_fetched": len(markets),
        "price_points": len(prices),
        "total_volume_usd": float(sum(volumes)) if volumes else 0.0,
        "gamma_endpoint": GAMMA_URL,
        "gamma_status": "ok",
        "legacy_clob_endpoint": LEGACY_CLOB_URL,
        "legacy_clob_status": stats.legacy_clob_status,
        "price_history_endpoint": PRICES_URL,
        "price_history_status": "ok" if prices else "empty",
        "price_sources": source_counts,
        "http_requests": stats.requests,
        "http_retries": stats.retries,
        "http_errors": stats.errors,
    }


def main() -> None:
    args = parse_args()
    try:
        asyncio.run(run(args))
    except KeyboardInterrupt:
        raise SystemExit(130)


if __name__ == "__main__":
    main()
