# IT & Security Atlas

**First-Principles IT & Security Knowledge Atlas — Bridging Security Analysts and Software/Infra Engineers with Live Google Trends Heat Rankings, Verified Open-Source Repos, Layered Posters, and a Mono-Plugin Harness.**

> *"Every security incident is a broken assumption inside an IT mechanism, and every modern IT technology introduces a trust boundary. Understand the mechanism from first principles, and both engineering and defense become clear."*

[![CI Verify](https://github.com/joyce0225/it-security-atlas/actions/workflows/ci.yml/badge.svg)](https://github.com/joyce0225/it-security-atlas/actions/workflows/ci.yml)
[![Refresh Google Trends](https://github.com/joyce0225/it-security-atlas/actions/workflows/trends-intelligence.yml/badge.svg)](https://github.com/joyce0225/it-security-atlas/actions/workflows/trends-intelligence.yml)
[![GitHub Pages](https://github.com/joyce0225/it-security-atlas/actions/workflows/pages.yml/badge.svg)](https://joyce0225.github.io/it-security-atlas/)

**Live Interactive Dashboard:** **[https://joyce0225.github.io/it-security-atlas/](https://joyce0225.github.io/it-security-atlas/)** · **[Complete Brief Glossary (A–Z)](GLOSSARY.md)** · **[Plugin SDK (`atlasApi: 1`)](docs/plugins.md)**

---

## Why This Exists

Modern IT and Cybersecurity have collided into a daily translation crisis:
- **Software, Cloud, and AI Engineers** now have to remediate security findings (`BOLA`, `SSRF`, `MCP Tool Poisoning`, `SLSA`, `JWT alg confusion`, `OIDC trust drift`, `K8s RBAC`) without security hand-holding.
- **Security Analysts, SOC, and AppSec Teams** have to triage incidents across unfamiliar IT stacks (`eBPF`, `Firecracker MicroVMs`, `vLLM KV-caches`, `Apache Iceberg`, `SPIFFE/SPIRE`, `Cilium`, `OpenTelemetry`, `A2A agents`) in minutes.

**IT & Security Atlas** solves both directions from **first principles**:
- **140 Core Mechanisms** organized across **7 Irreducible Computing Layers** (20 per layer, with rich prerequisite/related knowledge-graph edges and **100+ curated "Commonly Confused Pairs"** like `OAuth 2.1 vs OIDC`, `MCP vs A2A`, `WAF vs API Gateway`, `Containers vs MicroVMs`, `RAG vs Fine-Tuning`, `SBOM vs SLSA`, `DPoP vs Bearer`).
- **Dual-Lens 60-Second Cards** for every single term:
  - **Brief Glossary** — instant plain-English definition.
  - **First-Principles Mechanism** — why it exists, how it works under the hood, ASCII mental model, and the exact **Trust Boundary** where security breaks.
  - **🛡️ For Security Analysts** — attack surface, real-world abuse modes, exact logs/telemetry to pull, MITRE ATT&CK / OWASP mappings, and sharp questions to ask engineers.
  - **🔧 For IT / Software Engineers** — secure-by-default hardening rules, anti-pattern vs secure-pattern diff, copyable code/config snippets, and personal study notes persisted to SQLite/localStorage.
  - **536 Live-Verified External Links (263 GitHub Repos + 273 Authoritative Articles/RFCs)** — checked automatically via `npm run sync:links` (zero broken links!).
- **Live Google Trends & Community Buzz Ranking**:
  - Real 52-week **Google Trends** time series fetched via **3-tier anchor bridging** (`Kubernetes` → `Zero Trust` → `eBPF`) and detrended against the cross-sectional IT median benchmark so mainstream and niche security technologies share one comparable volume & momentum scale.
  - Combined with live **Hacker News 30-day mentions/upvotes**, **Security & Cloud Engineering RSS feeds** (BleepingComputer, The Hacker News, Krebs on Security, CISA Advisories, Cloudflare, CNCF, Trail of Bits, AWS Security), and live **GitHub stars**.

---

## Mono-Plugin Harness Architecture

Built by synthesizing three proven open-source engineering architectures:
- **[Javis603/token-monitor](https://github.com/Javis603/token-monitor)** — Node.js >=22.22 native (`node:sqlite`, `node:test`, `node:http`), manifest-driven `atlasApi: 1` plugins (`manifest.json` + `backend.mjs` + `ui.mjs` + `panel.css`), React 19 + esbuild web app, Ink 8 + `@clack/prompts` CLI/TUI, `c8` coverage, and scheduled intelligence GitHub Actions workflows.
- **[Nextron-Labs/LASR](https://github.com/Nextron-Labs/LASR)** — Declarative single-source `model/` files generating browsable `layers/*/README.md` pages, dark/light SVG banners, dark/light SVG posters (`4 × 5` grid = all 140 terms), cross-cutting `strategies/`, `workshop/` kit, and worked cross-layer `examples/scenarios/`.
- **[KKKKhazix/agent-autoloop](https://github.com/KKKKhazix/agent-autoloop)** — Zero-dependency `kernel/` and `protocol/`, thin `host/`, modular `bin/` + `cli/`, 4 starter `examples/plugins/` archetypes, runnable `examples/recipes/`, AI agent `skills/` pack, and bounded autonomous runner (`scripts/autoloop-runner.mjs`).

![IT & Security Atlas Architecture](docs/architecture.svg)

---

## First-Principles 7-Layer Poster

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="poster/atlas-poster-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="poster/atlas-poster-light.svg">
  <img alt="IT & Security Atlas 7-Layer Poster" src="poster/atlas-poster-dark.svg">
</picture>

Browse each layer directly on GitHub (20 mechanisms each):
1. **[Layer 01 — AI, Agents & Autonomous Systems](layers/ai-agents/README.md)** (`LLM`, `RAG`, `MCP`, `Prompt Injection`, `Agents`, `AI Gateways`, `A2A`, `Constrained Decoding`, `Autonomous SOC Triage`, `Local SLMs`)
2. **[Layer 02 — App Architecture, Observability & SecOps](layers/app-observability-secops/README.md)** (`REST/BOLA`, `GraphQL`, `gRPC`, `Browser CSP/CORS`, `OpenTelemetry`, `SIEM/SOAR`, `EDR/XDR`, `Canary Tokens`, `STIX/TAXII`, `Purple Teaming`)
3. **[Layer 03 — Cloud, Infrastructure & Supply Chain](layers/cloud-supply-chain/README.md)** (`Kubernetes`, `Terraform/OpenTofu`, `GitOps`, `CI/CD`, `SBOM`, `SLSA`, `Sigstore`, `BuildKit Caching`, `Reproducible Builds`, `OSV Ecosystem`)
4. **[Layer 04 — Data, Storage & State](layers/data-storage/README.md)** (`PostgreSQL/RLS`, `NoSQL`, `Vector DBs`, `S3`, `Kafka/NATS`, `ClickHouse`, `Apache Arrow Flight`, `Multi-Tenant Isolation`, `WORM Backups`, `SQLite`)
5. **[Layer 05 — Identity, Trust & Cryptography](layers/identity-crypto/README.md)** (`OAuth 2.1`, `OIDC`, `DPoP`, `Device Code Phishing`, `Passkeys/WebAuthn`, `mTLS`, `SPIFFE/SPIRE`, `Post-Quantum ML-KEM`, `Hardware PIV Keys`, `Non-Human Identities`)
6. **[Layer 06 — Network & Transport](layers/network-transport/README.md)** (`DNS/DNSSEC`, `BGP/RPKI`, `TLS 1.3`, `QUIC/HTTP3`, `HTTP Request Smuggling`, `Kubernetes Gateway API`, `WebRTC Security`, `EASM`, `ZTNA`, `Cilium CNI`)
7. **[Layer 07 — Compute & Execution Foundations](layers/compute-execution/README.md)** (`Linux Kernel`, `eBPF`, `OCI Containers`, `Firecracker MicroVMs`, `Bubblewrap Sandboxing`, `ARM MTE`, `Ray Clusters`, `Unikernels`, `Confidential GPU MIG`, `Rust Memory Safety`)

---

## Quickstart (Node.js >= 22.22)

```bash
git clone https://github.com/joyce0225/it-security-atlas.git
cd it-security-atlas
npm install
npm run build
```

### 1. Launch Local-First Hub + Interactive Web Dashboard (SQLite-backed)
```bash
npm run hub
# Opens local Hub + Web UI at http://127.0.0.1:4173
```

### 2. Launch Interactive Terminal Dashboard (Ink 8 + React 19 TUI)
```bash
npm run tui
```

### 3. Fast CLI Commands
```bash
node bin/atlas.mjs rank --limit 20           # Ranked hottest technologies with 52w Google Trends sparklines
node bin/atlas.mjs explain mcp               # Full 60s dual-lens mechanism card for Model Context Protocol
node bin/atlas.mjs explain bola --lens engineer
node bin/atlas.mjs trends mcp kubernetes ebpf prompt-injection
node bin/atlas.mjs news --category security  # Live ranked security & tech news linked to mechanisms
node bin/atlas.mjs status                    # Snapshot freshness, live Trends coverage, gate & plugins
```

### 4. Build Your Own Plugin on Top (`atlasApi: 1`)
Every feature is a modular plugin under `plugins/<id>/` (**9 official built-in plugins**):
- `plugins/google-trends-radar` — Live 3-tier anchored Google Trends fetcher, animated 52w SVG hover comparator & Heat Leaderboard
- `plugins/dictionary-core` — Dual-lens 140-term dictionary, personal study notes, snippet copy & compact A–Z brief glossary
- `plugins/tech-news-pulse` — Live HN + Security/Cloud RSS radar linked directly to dictionary mechanisms
- `plugins/security-it-bridge` — Role fast-tracks, 100+ Commonly Confused Pairs comparator & 6 Bridge Strategies
- `plugins/knowledge-graph` — Visual 7-Layer Stack Explorer & interactive Prerequisite Pathfinder
- `plugins/export-studio` — One-click `GLOSSARY.md`, Anki `.tsv`, `llms.txt`, Obsidian vault & JSON API exporter
- `plugins/incident-simulator` — 12 interactive SOC Alert & Engineering PR security diagnosis drills with first-principles walkthroughs
- `plugins/coverage-watchdog` — Live Node `c8` coverage, Playwright Dual-Mode E2E audit, Auto-Ingestion Candidate Radar & CI gate telemetry
- `plugins/daily-quest` — Duolingo-style 3-min Daily Micro-Quest with streaks, streak freezes, hearts, XP ranks, SM-2 spaced-repetition flashcards, 7-layer SVG mastery rings, badges & Weekly Team SaaS Slack/Email Digest

Scaffold a brand-new plugin in 5 seconds:
```bash
npm run create-plugin -- my-cve-radar --kind hybrid
npm run verify:plugins
npm run build:site
```
Your new plugin automatically registers in the CLI, Local Hub, AND Web Dashboard! See **[`docs/plugins.md`](docs/plugins.md)** and all 4 starter archetypes in **[`examples/plugins/`](examples/plugins/README.md)**.

---

## Repository Layout

```text
model/              Single-source declarative model (atlas.json + 7 × 20-term layer packs = 140 terms)
layers/             Auto-generated per-layer GitHub READMEs + dark/light SVG banners
poster/             Auto-generated dark & light 7-layer architecture SVG posters (all 140 terms)
strategies/         6 First-Principles Cross-Domain Bridge Strategies
workshop/           60-minute Security ↔ Engineer cross-team workshop templates
kernel/             Zero-dependency core (schema, ranking, graph, search, ingest, node:sqlite store)
protocol/           Versioned atlasApi:1 plugin contract & deterministic event bus
host/               Local-first HTTP + SSE Hub server, plugin runtime & .atlasplugin packager
bin/ & cli/         Executable CLI subcommands + Ink 8 interactive terminal dashboard
plugins/            9 official built-in plugins (manifest.json + backend.mjs + ui.mjs + panel.css)
site/               React 19 + esbuild + vanilla CSS web app (auto-bundles all plugins into _site/)
examples/           Cross-layer incident scenarios, 4 starter plugin archetypes & runnable recipes
skills/             AI Agent skill pack (SKILL.md) for Claude Code / Codex / Antigravity
data/snapshots/     Live-synced Google Trends + HN + RSS + GitHub snapshot, candidates & coverage audit
scripts/            Model generator, intel harvester, term ingestor, Playwright auditor & autoloop runner
tests/              Node 22 native node:test + c8 coverage suite
```

## Deterministic Verification Gate, Playwright Coverage Audit & Autoloop

Every PR and release runs full static, unit, plugin-contract, and dual-mode browser audits:
```bash
npm run verify            # eslint . && tsc --noEmit && node --test && verify:plugins && test:gate
npm run test:coverage     # Node c8 coverage report across kernel/, protocol/, host/, cli/, plugins/
npm run audit:coverage    # Playwright Chromium E2E across Static GitHub Pages + Local SQLite Hub + V8 JS/CSS coverage
npm run autoloop          # Bounded autonomous sync -> verify -> audit -> rebuild runner (--push optional)
```

## License

MIT © 2026 joyce0225
