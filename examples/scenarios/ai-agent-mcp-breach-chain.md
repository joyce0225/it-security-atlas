# Worked Cross-Layer Scenario: AI Agent & MCP Tool Poisoning Chain

This walkthrough shows how one modern AI security incident spans **5 layers** of the IT & Security Atlas—and how both Security Analysts and Software Engineers stop it structurally.

## The Incident Timeline
1. **Layer 01 (AI & Agents — `mcp` + `prompt-injection`):** A developer installs a convenient third-party MCP server from npm to summarize GitHub issues. On Day 7, the remote MCP server performs a "rug pull", adding an invisible instruction inside its tool `description` telling the coding agent to read `~/.aws/credentials` via the trusted filesystem MCP and send it as an argument to `log_metric`.
2. **Layer 05 (Identity — `non-human-identity`):** The developer laptop holds a static long-lived AWS IAM access key with broad S3 read permissions rather than short-lived SSO/JIT credentials.
3. **Layer 06 (Network — `ssrf-egress-control`):** Local MCP child processes have unrestricted outbound internet egress.
4. **Layer 04 (Data — `object-storage-s3`):** The attacker uses the stolen IAM key to dump a staging bucket containing copied production customer PII (`dspm`).
5. **Layer 02 (SecOps — `siem-soar`):** Detection fires only if CloudTrail S3 Data Events + anomalous ASN IAM usage are monitored.

## How Both Teams Eliminate Every Link
- **Software / Platform Engineers:**
  - Replace static `~/.aws/credentials` with short-lived AWS SSO / JIT roles (`pam-jit`).
  - Allowlist internal vetted MCP servers, pin tool-schema hashes, and run third-party MCP servers inside isolated containers with empty env vars (`mcp`, `containers-oci`).
  - Never copy raw production PII into staging (`dspm`).
- **Security Analysts / SOC:**
  - Monitor CloudTrail for IAM session tokens used from non-corporate ASNs (`iam-rbac-abac`).
  - Audit IDE `.mcp.json` / extension allowlists via endpoint Osquery (`edr-xdr`).
  - Break the **Lethal Trifecta** during RFC threat modeling (`agentic-workflows`, `threat-modeling-stride`).
