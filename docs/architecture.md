# Architecture & Protocol Specification

![Architecture Diagram](./architecture.svg)

## Design Synthesis (First Principles)

IT & Security Atlas synthesizes three proven open-source patterns:
1. **Local-First Runtime & Manifest Plugin Platform (`Javis603/token-monitor`)**:
   - Node.js >= 22.22 native (`node:sqlite` `DatabaseSync`, `node:test`, `node:http`, ESM).
   - Declarative `manifest.json` + isolated browser `ui.mjs`/`panel.css` + Node `backend.mjs`.
   - React 19 + esbuild + vanilla CSS design tokens (`tokens.css` / `chrome.css`).
   - Ink 8 + `@clack/prompts` interactive terminal dashboard & plugin scaffolder.
   - Scheduled intelligence GitHub Actions workflow (`trends-intelligence.yml`).
2. **Layered First-Principles Model & Generated Artifacts (`Nextron-Labs/LASR`)**:
   - Single-source-of-truth `model/atlas.json` + `model/terms/<layer>.json` (7 layers × 15 terms = 105 mechanisms).
   - Deterministic build (`npm run build:model`) generates `layers/*/README.md`, 14 dark/light SVG banners, dark/light SVG posters (`poster/`), and `GLOSSARY.md`.
   - Cross-cutting `strategies/`, `workshop/` kit, and worked cross-layer `examples/scenarios/`.
3. **Zero-Dependency Kernel & Pluggable Harness (`KKKKhazix/agent-autoloop`)**:
   - Zero-dependency `kernel/` and `protocol/` layers (Node built-ins only).
   - Thin `host/` server & runtime orchestrator with timeouts and error isolation.
   - Modular `bin/` + `cli/` subcommands, `examples/plugins/`, `examples/recipes/`, and `skills/it-security-atlas/SKILL.md`.

## Composite Heat & Momentum Formula (`kernel/ranking.mjs`)

Every technology is ranked `0..100` transparently across 4 weighted components:

- **35% Google Trends Search Heat (`searchHeat`)**: 3-tier anchor-bridged relative volume (`Kubernetes` → `Zero Trust` → `eBPF`), log-compressed so foundational mainstream tech AND vital niche security tech (eBPF, SPIFFE, Safetensors) retain smooth resolution.
- **25% Google Trends 90-Day Velocity (`momentumScore`)**: Compares the last 12 complete weeks against the prior 36-week baseline (explicitly dropping the trailing partial week to avoid false dips).
- **25% Community & News Buzz (`communityBuzz`)**: Combines live 30-day Hacker News mentions & upvotes, linked Security/Engineering RSS story count, and verified GitHub repository star counts.
- **15% Security ↔ IT Bridge Urgency (`bridgeUrgency`)**: Measures active cross-team engineering/security collision pressure.

## Heat Tiers
- `BREAKOUT`: 90d velocity >= +28% OR (composite >= 82 and velocity >= +8%)
- `SURGING`: 90d velocity >= +10% OR composite >= 72
- `HOT`: composite >= 58
- `STEADY`: composite >= 42
- `EMERGING`: composite < 42
