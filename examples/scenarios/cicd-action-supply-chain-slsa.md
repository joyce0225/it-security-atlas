# Worked Cross-Layer Scenario: CI/CD Supply Chain Compromise via BuildKit Cache Poisoning -> SLSA L3 Defense

> **Layers Traversed:** Layer 05 (Cloud & Supply Chain) ↔ Layer 01 (Compute & Execution) ↔ Layer 04 (Data & Storage)

## 1. Incident Narrative
A security engineer notices that the production release container image `ghcr.io/org/payments-api:v4.8.2`—which passed code review, had a valid **Sigstore Cosign** signature, and was built from a protected `main` tag—initiated unexpected outbound DNS queries to an external C2 domain. Git history shows zero suspicious commits on `main`.

## 2. First-Principles Root Mechanism
1. **Broken Build Hermeticity:** The CI workflow ran `docker/build-push-action` on both untrusted `pull_request` events and trusted `main` releases while pointing both to the **same mutable registry cache tag** (`cache-to: type=registry,ref=ghcr.io/org/payments-api:buildcache`).
2. **Cross-Boundary Cache Poisoning:** An external contributor opened a benign-looking typo PR that executed a modified `Makefile` step during `pull_request` CI, writing a poisoned compiled artifact into `:buildcache`.
3. **Signing Poisoned Inputs:** When `main` built the next release, BuildKit restored the poisoned cache layer verbatim and Cosign cryptographically signed the resulting compromised OCI digest.

## 3. Dual-Lens Playbook

### For Security Analysts (Detection & Forensics)
- **What to Verify:** Compare the **SLSA Provenance** attestation (`materials[]` digests + builder workflow ref) against a clean hermetic rebuild (`--no-cache`). Inspect OCI registry audit logs for `PUT /manifests/buildcache` originating from non-protected branch tokens.
- **Runtime Signal:** eBPF/Falco alert firing on unexpected outbound DNS/socket syscalls from the `payments-api` container process tree.
- **Questions for DevOps / Platform Engineers:**
  1. Are untrusted PR runners isolated with read-only cache credentials and zero access to production secrets or signing identities?
  2. Are all GitHub Actions pinned to full 40-character commit SHAs rather than mutable tags (`@v4`)?

### For IT & Software Engineers (Structural Elimination)
1. **Strict Cache Trust Isolation:** Never grant `cache-to` write permissions on shared production caches from `pull_request` workflows (use `cache-from` read-only on PRs; run release builds with `--no-cache` or branch-isolated caches).
2. **Hermetic SLSA Level 3 Builds + Reproducible Digests:** Build releases on ephemeral, isolated runners with pinned dependencies (`npm ci` / Go `go.sum`), emit signed SLSA provenance + CycloneDX SBOM via Sigstore keyless OIDC, and verify attestations at Kubernetes admission time with Kyverno/OPA.

## 4. Atlas Cross-Links
- [`buildkit-layer-caching`](../../layers/cloud-supply-chain/README.md)
- [`slsa`](../../layers/cloud-supply-chain/README.md)
- [`reproducible-builds`](../../layers/cloud-supply-chain/README.md)
- [`sigstore`](../../layers/cloud-supply-chain/README.md)
- [`ebpf`](../../layers/compute-execution/README.md)
