.PHONY: sample dbt dev build

PYTHON ?= python3
ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
export DBT_PROFILES_DIR := $(ROOT)/dbt_project

sample:
	$(PYTHON) ingestion/ingest_polymarket.py --sample

dbt:
	cd dbt_project && dbt seed && dbt build && dbt docs generate --static
	mkdir -p frontend/public/dbt-docs frontend/public/data
	cp dbt_project/target/static_index.html frontend/public/dbt-docs/index.html
	if [ -f data/raw/pipeline_metadata.json ]; then cp data/raw/pipeline_metadata.json frontend/public/data/pipeline_metadata.json; fi

dev:
	cd frontend && npm run dev

build:
	cd frontend && npm run build
