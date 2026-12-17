# Strategy 05: Enforce Secure-by-Default Guardrails

> **Core Question:** How do we make the safe pattern the path of least resistance via paved roads, policy-as-code, and typed APIs?

## Why Checklists Fail and Paved Roads Win
Security teams are outnumbered ~100:1 by builders. Telling engineers "please remember these 47 rules" guarantees human error under sprint pressure. Instead:
- **Safe Libraries:** Parameterized ORMs, React JSX auto-escaping, Google Tink AEAD, Zod schemas, `SimpleWebAuthn`.
- **Golden Path Templates:** Pre-wire non-root distroless containers, OIDC auth, OTel scrubbing, SBOM + Cosign signing, and `PodSecurity: restricted` inside reusable CI & Terraform modules.
- **Fast Deterministic Gates:** Run `lint + typecheck + tests + SAST + Policy-as-Code` in < 2 minutes on every PR—blocking ONLY high-confidence true positives with copy-paste fixes.
- **Encode Invariants for AI Coding Agents:** Put non-negotiable security rules directly inside `AGENTS.md` so Claude Code, Codex, Cursor, and Antigravity obey them automatically!
