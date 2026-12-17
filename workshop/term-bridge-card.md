# 60-Second Security ↔ IT Bridge Card Template

Use this card to translate an unfamiliar IT technology or security finding into shared first-principles action.

```markdown
## Mechanism / Technology: <Name>
- **Atlas Layer:** <compute-execution | network-transport | identity-crypto | data-storage | cloud-supply-chain | ai-agents | app-observability-secops>
- **Owner Team:** <Team & Slack Channel>

### 1. Brief Glossary (1–2 Sentences)
<Plain-English explanation anyone on either team can grasp in 10 seconds.>

### 2. Mental Model & Exact Trust Boundary
<Input> -> <Processing / Auth> -> <State / Side Effect>
**Trust Boundary:** <Exact assumption that, if broken, causes an incident.>

### 3. Security Analyst Checklist
- **Top 2 Abuse Modes:** ...
- **Required Telemetry / Logs:** ...
- **Detection Rule Link (Git):** ...

### 4. Software / Platform Engineer Checklist
- **Anti-Pattern to Remove:** ...
- **Secure-by-Default Fix / Paved Road:** ...
- **Verification Gate / Test:** ...
```
