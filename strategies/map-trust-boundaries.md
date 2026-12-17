# Strategy 02: Map Trust Boundaries

> **Core Question:** Where does untrusted input cross into privileged code, identity assertion, or state mutation?

## First-Principles Rule
Vulnerabilities do not happen randomly; they cluster almost exclusively along **trust boundaries** where data from a lower-trust zone is treated as trusted syntax, identity, or instruction in a higher-trust zone:

| Layer | Classic Trust Boundary Collapse | Structural Fix |
| --- | --- | --- |
| AI & Agents | Untrusted document/tool text enters the LLM prompt token stream (`Prompt Injection` / `MCP Tool Poisoning`) | Privilege separation (Dual-LLM), read-only defaults, HITL approval |
| Apps & APIs | Client supplies `/invoices/105` and server skips ownership check (`BOLA`) | Enforce `WHERE id=$1 AND tenant_id=$2` or PostgreSQL RLS |
| Cloud & CI/CD | Untrusted fork PR runs inside privileged CI runner (`pull_request_target`) | Isolate untrusted PR code from repo secrets; SHA-pin Actions |
| Data & Storage | Untrusted JSON enters SQL/NoSQL filter unparameterized (`SQLi / NoSQLi`) | Prepared statements + strict Zod schema parsing |
| Identity | Untrusted JWT `header.alg` controls signature verification | Pin allowed asymmetric algorithms (`ES256`/`EdDSA`) explicitly |
| Network | App fetches user-supplied URL inside internal VPC (`SSRF -> IMDS`) | IMDSv2 + dedicated egress proxy blocking RFC1918/link-local |
| Compute | Multi-tenant untrusted code shares one Linux host kernel | Hardware-virtualized MicroVMs (Firecracker/Kata) |
