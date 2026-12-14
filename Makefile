# Smart Learning RAG — developer commands.
# Run `make help` for the list. Requirements: uv, Node.js 24 + npm, Docker.

SHELL := /bin/bash
.DEFAULT_GOAL := help

UV       ?= $(shell command -v uv 2>/dev/null || echo $(HOME)/.local/bin/uv)
PY       := backend/.venv/bin/python
COMPOSE  := docker compose -f docker-compose.dev.yml
PW_PATH  := $(CURDIR)/backend/data/playwright

.PHONY: help setup check-tools env backend-install frontend-install hooks \
        db-up db-down db-logs db-shell migrate seed \
        dev backend frontend \
        lint format typecheck test test-backend test-backend-db test-frontend test-e2e e2e-install check \
        audit-contract lock pandoc thesis package clean

help: ## Show this help
	@awk 'BEGIN {FS = ":.*##"} /^[a-zA-Z0-9_-]+:.*##/ {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

# ---------------------------------------------------------------- setup

setup: check-tools env backend-install frontend-install hooks db-up migrate ## One-time setup: tools, .env, deps, git hooks, database
	@echo ""
	@echo "Setup complete. Next: 'make seed' (demo accounts), then 'make dev'."

check-tools: ## Verify uv, Node/npm and Docker are available
	@test -x "$(UV)" || { echo "uv not found: curl -LsSf https://astral.sh/uv/install.sh | sh"; exit 1; }
	@command -v node >/dev/null || { echo "Node.js 24 not found: https://nodejs.org"; exit 1; }
	@command -v docker >/dev/null || { echo "Docker not found: https://www.docker.com/products/docker-desktop"; exit 1; }
	@docker info >/dev/null 2>&1 || { echo "Docker is installed but not running. Start Docker Desktop."; exit 1; }
	@echo "uv $$($(UV) --version | cut -d' ' -f2), node $$(node -v), docker $$(docker version --format '{{.Server.Version}}')"

env: ## Create backend/.env and frontend/.env from examples (never overwrites)
	@python3 scripts/bootstrap_env.py

backend-install: ## Create backend/.venv (Python 3.12) with the locked dev dependencies
	@test -d backend/.venv || $(UV) venv --python 3.12 backend/.venv
	$(UV) pip sync --python $(PY) backend/requirements-dev.lock

frontend-install: ## Install frontend dependencies from package-lock.json
	cd frontend && npm ci

hooks: ## Enable the repository git hooks in .githooks/
	git config core.hooksPath .githooks
	@echo "Git hooks enabled (.githooks/pre-commit)."

# ---------------------------------------------------------------- database

db-up: ## Start PostgreSQL 18 (Docker) on 127.0.0.1:55432
	$(COMPOSE) up -d --wait postgres

db-down: ## Stop PostgreSQL (data is kept in the Docker volume)
	$(COMPOSE) down

db-logs: ## Follow PostgreSQL logs
	$(COMPOSE) logs -f postgres

db-shell: ## Open psql on the main database
	$(COMPOSE) exec postgres psql -U smart_learning_rag -d smart_learning_rag

migrate: ## Apply Alembic migrations
	cd backend && .venv/bin/alembic upgrade head

seed: ## Create demo admin/lecturer/student accounts (password: DEV_SEED_PASSWORD in backend/.env)
	cd backend && .venv/bin/python scripts/seed_dev_data.py

# ---------------------------------------------------------------- run

dev: ## Run backend (:8000) and frontend (:5173) together; Ctrl+C stops both
	@$(MAKE) --no-print-directory db-up
	@$(MAKE) --no-print-directory -j2 backend frontend

backend: ## Run only the FastAPI backend with reload
	cd backend && .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000

frontend: ## Run only the Vite dev server
	cd frontend && npm run dev

# ---------------------------------------------------------------- quality

lint: ## Ruff (backend) + ESLint and Prettier check (frontend)
	cd backend && .venv/bin/ruff check app scripts tests
	cd frontend && npm run -s lint && npm run -s format:check

format: ## Auto-fix lint issues and format code
	cd backend && .venv/bin/ruff check --fix app scripts tests
	cd frontend && npx eslint . --fix && npm run -s format

typecheck: ## TypeScript type check
	cd frontend && npm run -s typecheck

test: test-backend test-frontend ## Backend + frontend unit tests

test-backend: ## Backend tests (pytest)
	cd backend && .venv/bin/python -m pytest -q

test-backend-db: ## Backend business tests against the real PostgreSQL *_test database
	cd backend && BUSINESS_TEST_DATABASE_URL=postgresql+psycopg://smart_learning_rag:smart_learning_rag_dev@127.0.0.1:55432/smart_learning_rag_test \
		.venv/bin/python -m pytest tests/business -q

test-frontend: ## Frontend unit tests (Vitest)
	cd frontend && npm test

e2e-install: ## Download the Playwright Chromium browser (once)
	cd frontend && PLAYWRIGHT_BROWSERS_PATH=$(PW_PATH) npx playwright install chromium

test-e2e: ## Full browser E2E suite against an isolated test backend (port 8123); ARGS=<spec> to filter
	@scripts/run_e2e.sh $(ARGS)

audit-contract: ## Verify the fixed project contract (63 items)
	$(PY) backend/scripts/audit_project_contract.py

check: lint typecheck audit-contract test ## Everything CI runs: lint, types, contract, tests
	@echo "All checks passed."

lock: ## Re-resolve backend/requirements-dev.lock after editing requirements*.txt
	$(UV) pip compile --python-version 3.12 backend/requirements-dev.txt -o backend/requirements-dev.lock
	$(UV) pip sync --python $(PY) backend/requirements-dev.lock

# ---------------------------------------------------------------- thesis

PANDOC_VERSION := 3.6.4
PANDOC_DIR     := backend/.runtime/pandoc

pandoc: ## Download Pandoc into backend/.runtime/pandoc (for 'make thesis' when pandoc is not on PATH)
	@if command -v pandoc >/dev/null || find $(PANDOC_DIR) -path '*/bin/pandoc' 2>/dev/null | grep -q .; then \
	  echo "Pandoc already available."; exit 0; fi; \
	case "$$(uname -s)-$$(uname -m)" in \
	  Darwin-arm64)  asset=pandoc-$(PANDOC_VERSION)-arm64-macOS.zip ;; \
	  Darwin-x86_64) asset=pandoc-$(PANDOC_VERSION)-x86_64-macOS.zip ;; \
	  Linux-x86_64)  asset=pandoc-$(PANDOC_VERSION)-linux-amd64.tar.gz ;; \
	  Linux-aarch64) asset=pandoc-$(PANDOC_VERSION)-linux-arm64.tar.gz ;; \
	  *) echo "Unsupported platform: install pandoc from https://pandoc.org/installing.html"; exit 1 ;; \
	esac; \
	mkdir -p $(PANDOC_DIR)/.download && \
	curl -fsSL -o "$(PANDOC_DIR)/.download/$$asset" "https://github.com/jgm/pandoc/releases/download/$(PANDOC_VERSION)/$$asset" && \
	case "$$asset" in \
	  *.zip) unzip -qo "$(PANDOC_DIR)/.download/$$asset" -d $(PANDOC_DIR) ;; \
	  *) tar -xzf "$(PANDOC_DIR)/.download/$$asset" -C $(PANDOC_DIR) ;; \
	esac && \
	find $(PANDOC_DIR) -path '*/bin/pandoc' -exec {} --version \; | head -1

thesis: ## Rebuild thesis (DOCX/PDF/HTML) and defense slides into docs/submission/
	$(PY) backend/scripts/render_thesis_figures.py
	$(PY) backend/scripts/assemble_graduation_manuscript.py
	$(PY) backend/scripts/build_graduation_documents.py --pdf

package: ## Build the source ZIP and manifest for submission
	$(PY) backend/scripts/package_graduation_source.py

clean: ## Remove caches and build output (keeps data, .env and venv)
	find . -name __pycache__ -type d -not -path './backend/.venv/*' -prune -exec rm -rf {} +
	rm -rf backend/.pytest_cache backend/.ruff_cache .ruff_cache frontend/dist frontend/test-results frontend/playwright-report frontend/*.tsbuildinfo
