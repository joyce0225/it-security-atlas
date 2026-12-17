# Worked Cross-Layer Scenario: Kubernetes SSRF → IMDSv1 → Cloud IAM Escalation

## The Attack Chain Across 5 Atlas Layers
1. **Layer 02 (App — `rest-openapi`):** A microservice exposes `/api/preview?url=...` fetching user-supplied URLs to generate link previews with zero private-IP validation.
2. **Layer 06 (Network — `ssrf-egress-control`, `cni-cilium`):** The pod runs in a Kubernetes namespace with zero egress `NetworkPolicy`, allowing outbound calls straight to `http://169.254.169.254/latest/meta-data/iam/security-credentials/`.
3. **Layer 03 (Cloud — `kubernetes`):** The EKS worker node runs IMDSv1 (or IMDSv2 with `hop-limit=2`), allowing pods to steal the node's IAM instance role credentials.
4. **Layer 05 (Identity — `iam-rbac-abac`):** The node role holds overly broad `s3:*` and `secretsmanager:GetSecretValue` permissions shared by all pods on the node.
5. **Layer 07 (Compute — `containers-oci`):** Even without a container escape, the attacker pivots straight out of the cluster into the AWS account!

## Structural Fixes (LASR Eliminate + Isolate)
- **Eliminate:** Require `IMDSv2` with `http_put_response_hop_limit = 1` via Organization SCP (`multi-cloud-landing-zone`).
- **Isolate:** Route URL previews through an isolated egress proxy like `stripe/smokescreen` blocking RFC1918 & `169.254.0.0/16` (`ssrf-egress-control`).
- **Restrict:** Replace shared node IAM roles with per-pod Workload Identity (IRSA / Pod Identity / SPIFFE) scoped to exact ARNs (`spiffe-spire`).
- **Choke Point:** Apply default-deny egress `CiliumNetworkPolicy` (`cni-cilium`).
