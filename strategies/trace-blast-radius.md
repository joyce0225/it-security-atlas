# Strategy 03: Trace Blast Radius & Identity Chains

> **Core Question:** If this single component or credential is compromised, what identities, networks, and data can it reach?

## Defenders Think in Lists; Attackers Think in Graphs
A single low-severity bug inside a weakly isolated cloud account becomes an existential breach when it chains across identity and network edges:

1. **Identity Hop Check:** Does this workload hold a shared admin key or `iam:PassRole`? Replace with per-workload OIDC/SPIFFE identity scoped to one resource ARN.
2. **Network Hop Check:** Can this pod talk to every other pod or arbitrary internet egress? Apply default-deny `CiliumNetworkPolicy` + egress allowlist.
3. **Account Hop Check:** Do dev, prod, audit logs, and backups share one AWS account or Active Directory domain? Separate them into dedicated Landing Zone accounts with SCPs and Compliance-mode WORM backup locks.
4. **AI Delegation Hop Check:** When Agent A calls Agent B (A2A) or an MCP server, does the token narrow (attenuate) on every hop?
