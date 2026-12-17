# IT ↔ Security Cross-Team Bridge Workshop Kit

Use this lightweight 60-minute workshop template (inspired by `Nextron-Labs/LASR`) whenever Security Analysts and Software/Platform Engineers need to align on a new architecture, incident post-mortem, or AI deployment.

## 60-Minute Agenda
1. **Pick One System or Incident (5 min):** Choose one real service (e.g., *Customer Support RAG + MCP Agent*, *Payments K8s Cluster*, or *GitHub Actions Release Pipeline*).
2. **Walk the 7 Layers (20 min):** Using `attack-mechanism-matrix.md`, mark which of the 105 Atlas mechanisms your system touches at each layer (AI, App/SecOps, Cloud/CI, Data, Identity, Network, Compute).
3. **Apply the 6 Bridge Strategies (20 min):** For the top 3 trust boundaries, ask:
   - What can we **Eliminate** entirely?
   - What **Telemetry** proves whether it's being abused right now?
   - What **Secure-by-Default** paved road fixes this class of issue permanently?
4. **Emit Concrete Action Cards (15 min):** Fill out 2–3 `term-bridge-card.md` cards and link them directly to engineering sprint tickets and SOC detection rules.
