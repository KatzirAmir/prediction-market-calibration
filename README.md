# The Calibration Lab

An empirical audit of resolved [Polymarket](https://polymarket.com) contracts. The question is simple: when the market said 8%, how often did Yes actually happen?

The site is a static editorial page. A scheduled GitHub Action pulls the public APIs, tests the tables with dbt, and publishes Parquet that [DuckDB-WASM](https://duckdb.org/docs/api/wasm/overview.html) queries in the browser. There is no application server, no API key, and no wallet.

**Live site:** https://katziramir.github.io/prediction-market-calibration/

## Architecture

```mermaid
flowchart LR
  subgraph ingest [Ingestion]
    Gamma["Gamma /markets"]
    Prices["Data API v2 prices-history"]
    Gamma --> Py["ingest_polymarket.py"]
    Prices --> Py
    Py --> Raw["data/raw Parquet"]
  end
  subgraph transform [dbt + DuckDB]
    Raw --> Stg["staging"]
    Seed["category_mapping"] --> Stg
    Stg --> Int["horizon snapshots, ASOF join"]
    Int --> Marts["frontend/public/data"]
    Int --> Docs["static dbt docs"]
  end
  subgraph site [GitHub Pages]
    Marts --> Wasm["DuckDB-WASM, EH bundle"]
    Docs --> Wasm
    Wasm --> Page["Calibration Lab"]
  end
```

Gamma pages closed markets by volume. The script keeps binary Yes/No contracts with at least $10,000 traded whose final Yes price is at least 0.99 or at most 0.01, which drops voided books that expire near 50 cents. Price history is the Yes token. The legacy CLOB route `clob.polymarket.com/prices-history` now returns HTTP 410 and names `data-api.polymarket.com/v2/prices-history` as its replacement, so that is what the pipeline reads. Each market gets a full-life series (`interval=max`, about 12-hour buckets) and a second pull over the final 14 days. Hourly bars are not retained for older markets; when that request is empty the pipeline asks for 3-hour bars, which the API keeps. Points at or after close are discarded.

dbt models the extract in three layers. Staging dedupes markets, maps Polymarket tags through a seed into six desks, and clamps prices to `[0, 1]`. The intermediate model cross-joins the horizons 1, 3, 7, 14, and 30 days and uses DuckDB's `ASOF JOIN` for the last Yes price at or before each cutoff, plus the Brier score and log loss. Marts are external Parquet files written straight into `frontend/public/data/`:

| Mart | Grain |
| --- | --- |
| `mart_calibration_bins` | Horizon, category (including All Categories), probability bin |
| `mart_category_scorecard` | Horizon, category |
| `mart_longshot_roi` | Horizon, probability bin |
| `mart_biggest_upsets` | Top 60 upsets, with a downsampled price path |
| `mart_market_explorer` | One row per contract |

Schema tests and three singular tests gate the build. Probabilities and Brier scores have to sit in `[0, 1]`, outcomes have to be 0 or 1, and every horizon has to show up in the calibration mart. `dbt docs generate --static` is copied to `frontend/public/dbt-docs/index.html` and linked from the masthead.

The page is React, Vite, and TypeScript. DuckDB-WASM is loaded from the single-threaded EH bundle, with the MVP bundle as the fallback. The COI build is not shipped: GitHub Pages does not send COOP/COEP, so `SharedArrayBuffer` is unavailable. Asset paths use Vite's `base` (`/prediction-market-calibration/` in production) and `import.meta.env.BASE_URL`, so the same build works locally and on Pages. Chart titles are computed from the query result. They are not written in advance.

## Design

The page is set like a newspaper feature, not a monitoring console. Newsreader for the argument, Inter for the controls, IBM Plex Mono for the figures, on a warm paper background. The calibration curve draws the 45-degree line, a Wilson 95% band, and bubbles sized by dollars. Wilson intervals are there so a bin with twenty contracts cannot masquerade as a precise law. The category grid is ranked by Brier score. The longshot chart is the profit on a blind $100 Yes stake, payout `100 / price` if Yes wins and zero otherwise. A separate stake is computed for No. Upsets are contracts whose winning side traded below 15% before resolution.

A few modeling choices are easy to miss:

- Each contract is one row. A fifteen-candidate field contributes fifteen markets, and most of the longshots lose. That is the contract a trader could buy. It is not an independent sample of events. The masthead reports both counts.
- Skill is `1 - mean(Brier) / 0.25`, against a coin-flip baseline.
- Quotes of exactly 0 or 1 are left out of the ROI simulation because there is no fill. They remain in the calibration curve.
- Gamma's offset pagination stops near 2,100 scanned markets. The ingester follows the documented offset parameters until that cap, then continues with `/markets/keyset` so the audit can still reach 2,000 qualifying contracts.

## Setup

Python 3.11+ and Node 20+.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r ingestion/requirements.txt
npm ci --prefix frontend
```

```bash
make sample          # 75 markets, writes data/raw
make dbt             # seed, build, test, static docs, copy marts
make dev             # http://localhost:5173/prediction-market-calibration/
make build           # production bundle in frontend/dist
```

`make dbt` expects `DBT_PROFILES_DIR` to point at `dbt_project/`. The Makefile sets that. The full audit, the one the Action runs, is:

```bash
python ingestion/ingest_polymarket.py --max-markets 2000 --min-volume 10000 --incremental
make dbt
make build
```

`data/raw/` is gitignored. The exported marts and the static docs are committed so the repository is readable before the Action finishes.

The files GitHub Pages serves (`index.html`, `assets/`, `data/`, `dbt-docs/`) are the production build, committed at the repository root because this repo's Pages source is the `main` branch. `.nojekyll` keeps Jekyll from rewriting those files.

## Automation

`.github/workflows/pipeline_and_deploy.yml` runs on every push to `main`, every day at 08:00 UTC, and on demand. It restores a cache of the raw Parquet so the daily run is incremental, rebuilds the dbt project, and fails the job if a test fails. Pages is deployed from the Vite build with `actions/deploy-pages`.

Raw extracts stay on the runner. The site only receives tested marts.
