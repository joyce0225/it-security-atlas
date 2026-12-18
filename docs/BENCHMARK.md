# Competitive Benchmark & Honest Engineering Self-Audit

This document compares **`joyce0225/it-security-atlas`** honestly against the three architectural inspirations requested (`Javis603/token-monitor`, `Nextron-Labs/LASR`, `KKKKhazix/agent-autoloop`) and two industry-standard open-source learning references (`kamranahmedse/developer-roadmap`, `OWASP/CheatSheetSeries`), plus Duolingo/TryHackMe retention mechanics.

Live GitHub metrics below were retrieved via GitHub API on **2026-12-18**. Programmatic self-audit scores are regenerated on every run of `npm run audit:self` (`data/snapshots/benchmark-scorecard.json`) and surfaced live inside the **Health & Audit** plugin.

---

## 1. Side-by-Side Comparison Matrix

| Capability | **IT & Security Atlas** (this repo) | `Javis603/token-monitor` | `Nextron-Labs/LASR` | `KKKKhazix/agent-autoloop` | `developer-roadmap` | `OWASP/CheatSheetSeries` |
| --- | --- | --- | --- | --- | --- | --- |
| **GitHub Community** | New (v3.0) | 4,631★ · 442 forks | 75★ · 8 forks | 7,508★ · 1,365 forks | 374,058★ · 45,513 forks | 34,523★ · 4,848 forks |
| **CI Automation** | 5 workflows (CI, 6h rolling Trends, weekly auto-ingest, Pages + `workflow_run` auto-deploy, plugin package) | 23 workflows | 2 workflows | 4 workflows | 12 workflows | 15 workflows |
| **Core Purpose** | Dual-lens Security↔Engineer first-principles Atlas + live Trends + interactive Sec Lab + Daily Quest | Multi-provider LLM token & cost monitor | Layered Application Security Reference | Bounded autonomous coding agent harness | Visual career roadmaps & tracks | Deep authoritative AppSec cheat sheets |
| **Zero-Dep Core Kernel** | ✅ `kernel/` + `protocol/` (Node 22 built-ins + native `node:sqlite`) | ✅ Node 22 native SQLite | Python generator | ✅ Thin zero-dep kernel | ❌ Heavy Next.js/SaaS stack | Static MkDocs |
| **Mono-Plugin Extensibility** | ✅ `atlasApi: 1` (10 built-in + 4 starter SDK plugins + scaffold CLI + SHA-256 packager) | ✅ Mature plugin system | ❌ Monolithic YAML | ✅ Modular skills/loops | ❌ Monolithic app | ❌ Markdown repo |
| **Live Market Heat Signals** | ✅ 210 mechanisms with 3-tier anchored 52w Google Trends + HN + CISA/Bleeping RSS + 6h rolling budget queue | ✅ Live API usage telemetry | ❌ Static | ❌ Static | ❌ Static | ❌ Static |
| **Dual-Lens Security ↔ IT Bridge** | ✅ Every term has Security Analyst Lens (abuse modes, telemetry, sharp questions) + Engineer Lens (anti-pattern, hardening rules, copyable snippet) | N/A | Security-only focus | N/A | Role-siloed tracks | AppSec-engineer focused |
| **Interactive Hands-On Labs** | ✅ **Incident Simulator** (SOC/PR triage) + **Sec Lab** (JWT `alg:none`/`kid`, SSRF IP obfuscation, CSP/CORS grader, MCP tool-poisoning scanner) | Live dashboard | ❌ Static docs | CLI harness | Paid interactive projects | ❌ Static docs |
| **Daily Habit & Retention** | ✅ **Daily Quest** (5-Q deterministic daily drill, streaks + auto Streak Freeze, 3 hearts, XP ranks, SM-2 flashcards, 7-layer rings, badges, Slack Digest) | ❌ Utility dashboard | ❌ | ❌ | ✅ Accounts + progress + streaks | ❌ |
| **Security & Edge-Case Testing** | ✅ 40+ Node tests (`security-audit`, `edge-cases`, `kernel`, `ingest`, `daily-quest`, `cli`) + `c8` coverage + Playwright 4-viewport & overlap audit | ✅ High test discipline | Schema check | Harness checks | Full SaaS test suite | Link/markdown lint |

---

## 2. Where `it-security-atlas` Genuinely Excels

1. **Bridging the Security ↔ Engineering Translation Gap**: Neither `developer-roadmap` nor `OWASP CheatSheetSeries` explains *both* "how the underlying IT mechanism works from first principles (for a Security Analyst)" AND "exact copyable hardening code + anti-pattern diffs (for an Engineer)" in a single atomic record for 210 technologies across all 7 computing layers.
2. **Real Live Demand Ranking (Zero Guesswork)**: Combines 3-tier anchor-bridged Google Trends 52-week curves, 90-day velocity, Hacker News Algolia discussions, and live security RSS feeds — now architected with a **6-hour rolling staleness queue + 48h GitHub TTL + 12h HN TTL + `workflow_run` auto-deploy** so it scales cleanly to 500–1,000+ terms without hitting Google Trends 429 burst limits.
3. **True End-to-End Mono-Plugin Architecture**: You can swap, disable, scaffold (`npm run create-plugin`), verify (`npm run verify:plugins`), and package (`npm run package:plugin`) plugins cleanly across Static GitHub Pages, Local `node:sqlite` Hub, CLI, and Ink 8 TUI.
4. **Zero-Telemetry Client-Side Security Lab**: Engineers and analysts can paste real JWTs, obfuscated SSRF URLs (`2130706433`, `[::ffff:169.254.169.254]`), CSP/CORS headers, or suspicious MCP tool descriptions and inspect exact attack vectors locally with zero data leaving the browser.

---

## 3. Honest Gaps (Where Established Platforms Still Beat Us)

Being candid about limitations is how autonomous engineering loops stay grounded:

1. **No Hosted Multi-Tenant Team SaaS Backend Yet**: Progress, Streaks, XP, Bookmarks, and Notes work seamlessly in `localStorage` (GitHub Pages) and local `node:sqlite` (`npm run hub`), with portable JSON Export/Import Sync Codes. However, unlike `roadmap.sh` or TryHackMe, there is **no hosted OAuth/SSO login, cloud team leaderboard, SCIM provisioning, or Stripe seat billing** yet.
2. **Corpus Depth vs. Multi-Year Community Wikis**: 210 deeply verified mechanisms (30/layer, 716 verified URLs) is strong for a v3.0 foundation — and our new **Open-World Auto-Ingestion** (`kernel/ingest.mjs` + weekly `discover-terms.yml`) removes any hardcoded seed cap — yet mature wikis like OWASP CheatSheetSeries have years of community peer-review depth per topic.
3. **Static Sandbox vs. Live Containerized Attack Ranges**: Our Incident Simulator and Sec Lab run 100% safely in the browser/Node with zero cloud cost, which is great for zero-friction accessibility, whereas TryHackMe / Hack The Box spin up real vulnerable Linux/cloud VMs per learner.
4. **Community Proof & Distribution**: As a brand-new repository, it has not yet accumulated external contributors, real-world issue reports, or third-party community plugins.

---

## 4. Automated Continuous-Improvement Loop

Run anytime locally or in CI:

```bash
npm run audit:self        # Regenerates data/snapshots/benchmark-scorecard.json (0-100 across 7 dimensions)
npm run audit:coverage    # Node c8 + Playwright 4-viewport E2E + A11y + Overlap + V8 Browser coverage
npm run autoloop -- --cycles 1 --missing-only   # Bounded autonomous sync -> verify -> audit harness
```
