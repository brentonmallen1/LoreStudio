# LoreStudio — Task Runner
# Requires: just (https://github.com/casey/just)

# Load PORT/FRONTEND_PORT/etc. from .env so `just dev` matches docker-compose.yml's ports.
set dotenv-load := true

# Default: list all recipes
default:
    @just --list

# ── Setup ──────────────────────────────────────
# Install all dependencies
setup: setup-backend setup-frontend

setup-backend:
    cd backend && uv sync --all-groups

setup-frontend:
    cd frontend && npm install

# ── Development ────────────────────────────────
# Start both backend and frontend concurrently
dev:
    #!/bin/bash
    trap 'kill 0' EXIT
    just backend &
    just frontend &
    wait

backend:
    # `python -m uvicorn` rather than `uv run uvicorn`: robust to a moved venv (see justfile test recipes).
    cd backend && DYLD_LIBRARY_PATH=/opt/homebrew/lib uv run python -m uvicorn app.main:app --reload --reload-exclude '.venv' --host 0.0.0.0 --port "${PORT:-8000}"

frontend:
    cd frontend && npm run dev

# Force-free the dev ports if `just dev` left something running (`down` only stops Docker)
dev-stop:
    #!/usr/bin/env bash
    set -euo pipefail
    for port in "${PORT:-8000}" "${FRONTEND_PORT:-5173}"; do
      pids="$(lsof -ti tcp:"$port" 2>/dev/null || true)"
      if [ -z "$pids" ]; then
        echo "port $port: already free"
        continue
      fi
      for pid in $pids; do
        owner="$(ps -o comm= -p "$pid" 2>/dev/null || echo unknown)"
        if [[ "$owner" == *docker* ]]; then
          echo "port $port: held by Docker ($owner, pid $pid) — probably a different project's container; run 'docker ps' to find it, then 'docker stop <name>'"
        else
          echo "port $port: killing $owner (pid $pid)"
          kill -9 "$pid"
        fi
      done
    done

# ── Database ───────────────────────────────────
# Run all pending migrations
db-migrate:
    cd backend && uv run python -m alembic upgrade head

# Create a new migration (usage: just db-revision "add thing")
db-revision name:
    cd backend && uv run python -m alembic revision --autogenerate -m "{{name}}"

# Check that models and migrations agree (what CI runs)
db-check:
    cd backend && uv run python -m alembic check

# Reset database (destructive!). Migrations run on next backend start.
db-reset:
    rm -f backend/data/lorestudio.db backend/data/lorestudio.db-wal backend/data/lorestudio.db-shm

# ── Docker ─────────────────────────────────────
# Two containers (docker-compose.yml): build the API and web images
build:
    docker compose build

up:
    docker compose up -d

down:
    docker compose down

logs:
    docker compose logs -f

restart:
    docker compose restart

# One container (Dockerfile.aio): build it as ghcr.io/brentonmallen1/lorestudio:dev
aio-build:
    docker build -f Dockerfile.aio --build-arg APP_VERSION=dev -t ghcr.io/brentonmallen1/lorestudio:dev .

# Run the all-in-one on WEB_PORT (8080) with ./data as /data (ADMIN_PASSWORD from .env)
aio-run: aio-build
    LORESTUDIO_TAG=dev docker compose -f docker-compose.aio.yml up -d --no-build

# ── Quality gates ──────────────────────────────
# Exactly what GitHub CI runs (.github/workflows/ci.yml), locally. Run before pushing.
ci:
    #!/usr/bin/env bash
    set -euo pipefail
    echo "── personal data ──"         && python3 scripts/check-pii.py
    echo "── file-length budget ──"     && python3 scripts/check-size.py
    echo "── design tokens ──"         && python3 scripts/check-tokens.py
    echo "── tracked documents ──"     && python3 scripts/check-docs.py
    echo "── American spelling ──"     && (cd backend && uv run python ../scripts/check-spelling.py)
    echo "── website ──"               && python3 scripts/website.py
    echo "── generated files ──"        && (cd backend && uv run python scripts/gen_ai_features.py --check)
    echo "── backend: ruff ──"          && (cd backend && uv run ruff check app/ tests/ scripts/ && uv run ruff format --check app/ tests/ scripts/)
    echo "── backend: ty ──"            && (cd backend && uv run ty check app/)
    echo "── backend: pytest ──"        && (cd backend && uv run python -m pytest -q --cov)
    echo "── backend: migrations ──"    && (cd backend && uv run python -m pytest -q tests/test_migrations.py)
    echo "── frontend: prettier ──"     && (cd frontend && npm run format:check)
    echo "── frontend: tsc ──"          && (cd frontend && npm run typecheck)
    echo "── frontend: eslint ──"       && (cd frontend && npm run lint)
    echo "── frontend: vitest ──"       && (cd frontend && npm run test:coverage)
    echo "── frontend: build ──"        && (cd frontend && npm run build)
    echo "── browser ──"                && just test-browser
    echo "✓ ci green"

# Regenerate files derived from backend tables (AI feature table -> TypeScript)
gen:
    cd backend && uv run python scripts/gen_ai_features.py

# Lint everything (no tests)
lint:
    cd backend && uv run ruff check app/ tests/ scripts/ && uv run ruff format --check app/ tests/ scripts/
    cd frontend && npm run lint && npm run format:check

# Auto-fix what can be fixed, then format
fix:
    cd backend && uv run ruff check --fix app/ tests/ scripts/ && uv run ruff format app/ tests/ scripts/
    cd frontend && npx eslint . --fix; npm run format

typecheck:
    cd backend && uv run ty check app/
    cd frontend && npm run typecheck

# File-length budget (`just check-size --update` reprints the debt list)
check-size *ARGS:
    python3 scripts/check-size.py {{ARGS}}

# Design-token budget (`just check-tokens --update` reprints the debt blocks)
check-tokens *ARGS:
    python3 scripts/check-tokens.py {{ARGS}}

# Install the git pre-commit hook (scripts/pre-commit)
hooks:
    #!/usr/bin/env bash
    set -euo pipefail
    hook="$(git rev-parse --git-path hooks/pre-commit)"
    ln -sf "$(git rev-parse --show-toplevel)/scripts/pre-commit" "$hook"
    echo "installed $hook -> scripts/pre-commit (bypass once with git commit --no-verify)"

# ── Testing ────────────────────────────────────
# `python -m pytest` rather than `uv run pytest`: robust to a moved venv.
test:
    cd backend && uv run python -m pytest -v

test-watch:
    cd backend && uv run python -m pytest -v --tb=short -f

test-frontend:
    cd frontend && npm test

# Writing journeys in a real browser: the built app on its own API, ports and throwaway database
test-browser:
    cd frontend && npm run test:browser

# Retake the README's screenshots from the demo stories (own servers, throwaway database)
screenshots:
    uv run --no-project --with playwright python scripts/screenshots.py

# Build the website (website/) and open it at http://localhost:8321/
website:
    python3 scripts/website.py
    python3 -m http.server 8321 --bind 127.0.0.1 --directory website/dist

# Retake the website's pictures of the app, in light and dark (own servers, throwaway database)
website-shots:
    uv run --no-project --with playwright python scripts/website_shots.py

# Make every logo and icon file (favicons, app icons, README, Unraid) from docs/images/lorestudio-logo.svg
icons:
    uv run --no-project --with pillow python scripts/icons.py

# Refetch the interface and editor fonts into frontend/src/fonts/ (families in scripts/fonts.py)
fonts:
    uv run --no-project python scripts/fonts.py

# ── Release ────────────────────────────────────
# Cut a release: `just release 2026.10.1 notes.md`. Creates the GitHub release and its tag;
# release-images.yml then publishes the images. Notes are written, never generated: feature
# sections, then Fixes, then Smaller things.
release VERSION NOTES:
    #!/usr/bin/env bash
    set -euo pipefail
    version="{{VERSION}}"
    [[ "$version" == v* ]] || version="v$version"
    if ! [[ "$version" =~ ^v[0-9]{4}\.[0-9]{2}\.[0-9]+$ ]]; then
        echo "Error: the version is CalVer, YYYY.MM.N (2026.10.1)"; exit 1
    fi
    if [ ! -f "{{NOTES}}" ]; then
        echo "Error: notes file not found: {{NOTES}}. Write the release notes first."; exit 1
    fi
    if ! git diff --quiet HEAD; then
        echo "Error: uncommitted changes. Commit or stash first."; exit 1
    fi
    command -v gh >/dev/null || { echo "Error: gh CLI not found (https://cli.github.com)"; exit 1; }
    git fetch --quiet origin main
    if [ "$(git rev-parse main)" != "$(git rev-parse origin/main)" ]; then
        echo "Error: local main and origin/main differ. Push or pull first."; exit 1
    fi
    gh release create "$version" --target main --notes-file "{{NOTES}}" --latest
    echo "✓ Released $version: the images build in Actions › Release images"

# ── Desktop app ─────────────────────────────────
# LoreStudio as a desktop app for the platform you are on: the web app, the backend frozen by
# PyInstaller (WeasyPrint's libraries, spaCy and pandoc inside) and a Tauri window. Needs Rust,
# and on macOS `brew install pango`. Installers land in build/desktop/out/. See desktop/README.md.
desktop *ARGS:
    python3 desktop/build.py {{ARGS}}

# Only the frozen backend (build/desktop/dist/lorestudio-backend/)
desktop-backend:
    python3 desktop/build.py --backend-only

# Run the frozen backend with no window, as the shell does: exports, spaCy, a clean quit
desktop-smoke:
    python3 desktop/smoke.py

# The Linux app from any machine with Docker, on a copy of the tree (your node_modules and .venv
# stay as they are). Installers land in build/desktop/out/.
desktop-linux *ARGS:
    #!/usr/bin/env bash
    set -euo pipefail
    docker build --load -q -t lorestudio-desktop-linux -f desktop/linux.Dockerfile desktop >/dev/null
    src=build/desktop/linux-src
    mkdir -p "$src" build/desktop/out
    rsync -a --delete --exclude node_modules --exclude .venv --exclude target --exclude /build \
        --exclude frontend/dist --exclude .git --exclude .claude --exclude backend/data --exclude /notes ./ "$src/"
    docker run --rm -v "$PWD/$src:/src" -v lorestudio-cargo:/root/.cargo/registry -w /src lorestudio-desktop-linux \
        bash -c 'set -e; (cd frontend && npm ci --no-audit --no-fund --loglevel=error); python3 desktop/build.py {{ARGS}}'
    cp "$src"/build/desktop/out/* build/desktop/out/
    ls -lh build/desktop/out/

# ── Utilities ──────────────────────────────────
# Copy .env.example to .env if it doesn't exist
init-env:
    cp -n .env.example .env && echo ".env created" || echo ".env already exists"

# Show running services
status:
    docker compose ps
