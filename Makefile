.DEFAULT_GOAL := help
.PHONY: help setup check rust-check web-check deploy-check test-db smoke benchmark android-check layout test-expense container-check benchmark-release

help:
	@echo 'make format         Format Rust, Web, Android, Python and test scripts'
	@echo 'make format-check   Verify source formatting without rewriting files'
	@echo 'make setup          Install web dependencies, API test dependencies and Python tools'
	@echo 'make check          Rust, web, deployment configuration and test guards'
	@echo 'make test-db        SQLite transaction tests'
	@echo 'make smoke          Parser, HTTP and retry tests on synthetic data'
	@echo 'make benchmark      Local development benchmark on 20,000 entries'
	@echo 'make container-check    Start, reset password and restart a disposable Compose project'
	@echo 'make benchmark-release  Run the release images with local HTTPS and resource limits'
	@echo 'make android-check  Lint, unit tests and debug APKs'
	@echo 'make test-expense   Chromium and the Rust API with temporary SQLite'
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
	bash -n catyq.sh
	$(PYTHON) deploy/package.py version
	bash -c 'OWNER_HASH=dummy docker compose --profile https --env-file /dev/null -f compose.yaml config --quiet'
	$(PYTHON) tests/lan.py
	node --test tests/contract.test.mjs tests/config.test.mjs tests/docs.test.mjs

test-db:
	cd backend && cargo test --locked -p catyq-app reactions::tests

smoke:
	$(PYTHON) tests/run.py smoke

test-expense:
	$(PYTHON) tests/run.py expense

benchmark:
	$(PYTHON) tests/run.py benchmark

android-check:
	cd android && sh gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleDebugAndroidTest

layout:
	npx --no-install --prefix frontend playwright test -c frontend/playwright.config.mjs

.PHONY: images
images:
	docker build -t catyq-backend:check backend
	docker build -t catyq-frontend:check frontend

container-check: images
	$(PYTHON) tests/compose.py check

benchmark-release: images
	$(PYTHON) tests/performance.py check


.PHONY: format format-check
KTFMT_JAR ?= output/ktfmt.jar
RUFF ?= $(if $(wildcard output/venv/bin/ruff),output/venv/bin/ruff,ruff)
KOTLIN_SOURCES := android/app/src android/app/build.gradle.kts android/settings.gradle.kts
SCRIPT_SOURCES := "tests/**/*.mjs" backend/crates/app/src/reader.cjs

format:
	cd backend && cargo fmt --all
	npm --prefix frontend run format
	frontend/node_modules/.bin/prettier --write $(SCRIPT_SOURCES)
	$(RUFF) format --line-length 100 tests deploy
	java -jar "$(KTFMT_JAR)" --kotlinlang-style $(KOTLIN_SOURCES)

format-check:
	cd backend && cargo fmt --all --check
	npm --prefix frontend run format:check
	frontend/node_modules/.bin/prettier --check $(SCRIPT_SOURCES)
	$(RUFF) format --check --line-length 100 tests deploy
	java -jar "$(KTFMT_JAR)" --kotlinlang-style --dry-run --set-exit-if-changed $(KOTLIN_SOURCES)
