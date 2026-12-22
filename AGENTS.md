# IT & Security Atlas — Agent & Engineering Constitution

This repository combines three proven open-source patterns into one cohesive, local-first mono-plugin harness:
- **Runtime & Plugin Architecture** (`Javis603/token-monitor`): Node.js >=22.22 native (`node:sqlite`, `node:test`, `node:http`), manifest-driven `atlasApi: 1` plugins (`manifest.json` + `backend.mjs` + `ui.mjs` + `panel.css`), React 19 + esbuild web app (`site/` -> `_site/`), Ink 8 + `@clack/prompts` CLI/TUI, and scheduled intelligence refresh workflows.
- **Layered First-Principles Model & Generated Artifacts** (`Nextron-Labs/LASR`): Single-source-of-truth declarative `model/` files generating browsable `layers/*/README.md` pages, dark/light SVG banners, dark/light posters (`poster/`), cross-cutting `strategies/`, `workshop/` templates, and worked `examples/scenarios/`.
- **Minimal Kernel & Pluggable Harness** (`KKKKhazix/agent-autoloop`): Zero-dependency `kernel/`, versioned `protocol/`, thin `host/`, modular `bin/` + `cli/` subcommands, `examples/plugins/` across all extensibility axes, runnable `examples/recipes/`, and an AI agent `skills/` pack.

## Verification Commands

- `npm run verify` — runs ESLint, TypeScript checks, 44+ unit/security/edge-case/Socratic tests, plugin contract verification, and the deterministic data quality gate.
- `npm run test:coverage` — runs Node `c8` coverage across `kernel/`, `protocol/`, `host/`, `cli/`, and all plugin backends/fetchers.
- `npm run audit:coverage` — launches Playwright Chromium against BOTH Static GitHub Pages mode and Local SQLite Hub mode across 4 viewports (1440px, 1280px, 768px, 390px) with A11y & Daily Quest overlap guards, and writes `data/snapshots/coverage-audit.json` with Node `c8` + Browser V8 JS/CSS coverage.
- `npm run audit:self` — evaluates 7 engineering dimensions against real measured artifacts + competitive peers and writes `data/snapshots/benchmark-scorecard.json` (see `docs/BENCHMARK.md`).
- `npm run build` — regenerates all `model/` derived artifacts (`layers/`, `poster/`, `docs/architecture.svg`, `GLOSSARY.md`) and builds the static web app into `_site/`.
- `npm run verify:plugins` — discovers, validates, activates, calls, and disposes all 12 built-in plugins in `plugins/` + all 4 starter archetypes in `examples/plugins/`.
- `npm run test:gate` — enforces schema, dual-lens completeness, graph integrity, Google Trends snapshot integrity, and emits `data/snapshots/gate-evidence.json`.
- `npm run sync:links` — verifies HTTP 200 reachability of every GitHub repo and authoritative article URL across all 227+ terms.
- `npm run sync:intel` / `npm run sync:missing` — fetches live Google Trends via 6-hour rolling staleness budget (`--budget=80 --stale-hours=24`), 48h GitHub TTL cache, 12h HN TTL cache, and security/tech RSS feeds into `data/snapshots/v1.json`.
- `npm run autoloop` — bounded continuous-improvement runner with No-Progress Circuit Breaker (`--cycles`, `--missing-only`, `--skip-trends`, `--push`).

## Invariants & Tripwires

1. **Single Source of Truth (`model/`)**:
   - Edit `model/atlas.json` and `model/terms/<layer>.json`, then run `npm run build:model` to regenerate `layers/*/README.md`, banners, and posters. Never hand-edit generated banners or posters out of sync with `model/`.
2. **Zero-Dependency Kernel (`kernel/` & `protocol/`)**:
   - Modules under `kernel/` and `protocol/` MUST ONLY import Node built-ins (`node:*`) and sibling modules — never third-party packages, so the core remains portable and auditable.
3. **Plugin Contract Boundary (`atlasApi: 1`)**:
   - Every plugin lives under `plugins/<id>/` with a strict `manifest.json` declaring `atlasApi: 1`, `id`, `name`, `version`, `kind`, `files`, and permissions.
   - `ui.mjs` MUST run in browsers without Node built-ins and export `activate(ctx)` returning `{ mount(container, context) -> { update?, dispose? }, dispose? }`.
   - `backend.mjs` runs exclusively in Node (`host/` / `cli/` / CI) and exports `activate({ dataDirectory, publish, host, log })` returning `{ call(method, args), update?(context), dispose?() }`.
4. **Atomic Writes & Network Timeouts**:
   - All snapshot/cache writes go through `<file>.tmp` + `rename()`. Every outbound fetch MUST pass `AbortSignal.timeout(...)` and gracefully fall back to the last-known-good snapshot.
5. **Dual-Lens First-Principles Completeness**:
   - Every term MUST belong to one of the 7 canonical layers and provide: concise `glossary`, `firstPrinciples` (`whyItExists`, `howItWorks`, `mentalModel`, `trustBoundary`), `forSecurityAnalysts`, `forEngineers`, >= 2 verified GitHub repos, and >= 2 authoritative articles.
6. **Anchored Google Trends Normalization**:
   - Always normalize cross-term volume via the 3-tier anchor bridge (`Kubernetes` -> `Zero Trust` -> `eBPF`) while preserving each term's full-precision 52-week shape for velocity calculations (excluding the partial current week).
7. **AI For Security Compounding Loop (Externalized State, No-RAG Memory & Fresh Re-Verification)**:
   - Durable run history lives outside chat in `data/state/RUN-LEDGER.jsonl`; verified false positives and root causes live in compact Markdown `memory/LESSONS.md` (deduplicated via `npm run memory:compact`).
   - Proactive patrols (`npm run patrol`, rules in `kernel/patrol-rules.mjs`) read `LESSONS.md` first to suppress known noise, carry forward **only incremental facts**, and **re-verify prior conclusions fresh** on every cycle — subtracting heavy orchestration in favor of deterministic replay-tested rules.
