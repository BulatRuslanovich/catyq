.DEFAULT_GOAL := help
.PHONY: help setup check rust-check web-check deploy-check test-db smoke benchmark android-check layout test-expense

help:
	@echo 'make setup          Install web dependencies, API test dependencies and Python tools'
	@echo 'make check          Rust, web, deployment configuration and test guards'
	@echo 'make test-db        SQLx tests on disposable PostgreSQL 17'
	@echo 'make smoke          Parser, HTTP and recovery tests on synthetic data'
	@echo 'make benchmark      Local development benchmark on 20,000 entries'
	@echo 'make android-check  Lint, unit tests and debug APKs'
	@echo 'make test-expense   Chromium and the Rust API on disposable PostgreSQL'
	@echo 'make layout         Playwright checks after web-check and browser install'

setup:
	npm ci --prefix tests --ignore-scripts --no-audit --no-fund
	npm ci --prefix frontend --no-audit --no-fund
	python3 -m venv output/venv
	output/venv/bin/python -m pip install -r tests/requirements.txt

PYTHON ?= $(if $(wildcard output/venv/bin/python),output/venv/bin/python,python3)

check: rust-check web-check deploy-check

rust-check:
	cd backend && cargo fmt --all --check
	cd backend && cargo clippy --workspace --all-targets --locked -- -D warnings
	cd backend && cargo test --workspace --locked

web-check:
	npm --prefix frontend run lint
	npm --prefix frontend run format:check
	npm --prefix frontend run typecheck
	npm --prefix frontend test
	npm --prefix frontend run build

deploy-check:
	bash -n deploy/init.sh
	DOMAIN=example.invalid DB_PASSWORD=dummy SECRETS_DIR=/tmp/catyq-test-secrets BACKUP_DIR=/tmp/catyq-test-backup docker compose --env-file /dev/null -f compose.yaml config --quiet
	node --test tests/contract.test.mjs tests/config.test.mjs tests/docs.test.mjs

test-db:
	$(PYTHON) tests/run.py db

smoke:
	$(PYTHON) tests/run.py smoke

test-expense:
	$(PYTHON) tests/run.py expense

benchmark:
	$(PYTHON) tests/run.py benchmark

android-check:
	cd android && sh gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest

layout:
	frontend/node_modules/.bin/playwright test -c frontend/playwright.config.mjs
