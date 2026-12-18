---
name: it-security-atlas
description: Query, explain, rank, tutor, and extend the first-principles IT & Security Knowledge Atlas (210+ terms, live Google Trends, dual Security↔Engineer lenses, Socratic Dojo, and 11 atlasApi:1 plugins).
---

# IT & Security Atlas — Agent Skill

Use this skill whenever an AI coding agent (Claude Code, Codex, Antigravity, Cursor) needs to:
1. Explain an unfamiliar IT or Security mechanism from first principles (`node bin/atlas.mjs explain <term> --lens both|security|engineer`).
2. Rank the hottest / fastest-rising IT & Security technologies (`node bin/atlas.mjs rank --limit 20`).
3. Inspect live security & tech news mapped to underlying mechanisms (`node bin/atlas.mjs news`).
4. Drill a learner to independent mastery using Jane Street's Socratic Tutor method — see **[`skills/socratic-tutor/SKILL.md`](../socratic-tutor/SKILL.md)** or the interactive **Socratic Dojo** plugin (`plugins/socratic-tutor/`).
5. Add a new domain term to `model/terms/<layer>.json` or scaffold a new `atlasApi: 1` plugin (`npm run create-plugin -- <id>`).

## Standard Verification Flow
After modifying `model/` or `plugins/`, always run:
```bash
npm run build:model
npm run verify
npm run build:site
```
