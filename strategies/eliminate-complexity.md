# Strategy 06: Eliminate Unnecessary Attack Surface (Defensive Minimalism)

> **Core Question:** Which exposed ports, long-lived secrets, permissive roles, or unused features can we delete completely?

Inspired directly by `Nextron-Labs/LASR` (Layered Attack Surface Reduction): **the most reliable security control is deleting the capability attackers abuse.**

- **Eliminate Standing Privileges:** Zero permanent prod admin roles — use 1–2h JIT elevation (`pam-jit`).
- **Eliminate Static Secrets:** Replace `.env` AWS keys, classic PATs, and JSON keyfiles with ephemeral OIDC/SPIFFE federation (`non-human-identity`, `spiffe-spire`).
- **Eliminate Mutable Servers & SSH:** Run read-only SSH-free OSes (Talos/Bottlerocket) and distroless containers (`immutable-infrastructure`).
- **Eliminate Legacy Protocols:** Disable IMDSv1, TLS 1.0/1.1, OAuth Implicit Flow, Pickle ML models, and GraphQL prod introspection.
- **Eliminate the AI Lethal Trifecta:** Never let one agent session simultaneously read untrusted external input, hold private data, and invoke outbound write/egress tools.
