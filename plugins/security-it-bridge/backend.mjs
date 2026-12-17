/**
 * Backend for `security-it-bridge` plugin (`atlasApi: 1`).
 */

import { buildKnowledgeGraph } from '../../kernel/graph.mjs';

export const GUIDED_TRACKS = [
  {
    id: 'sec-analyst-to-infra',
    audience: 'For Security Analysts Learning Modern IT',
    title: 'Understand Cloud, Containers & Modern Infra in 10 Mechanisms',
    summary: 'Stop getting lost in cloud architecture diagrams during SOC triage—master the exact 10 IT primitives behind 90% of modern incidents.',
    termIds: [
      'linux-kernel', 'containers-oci', 'kubernetes', 'reverse-proxy-load-balancer',
      'oauth2', 'oidc', 'iam-rbac-abac', 'object-storage-s3', 'cicd-pipelines', 'opentelemetry',
    ],
  },
  {
    id: 'engineer-to-security',
    audience: 'For Software & DevOps Engineers Fixing Security',
    title: 'Fix Root-Cause Vulnerabilities with 10 Architectural Guardrails',
    summary: 'Eliminate entire classes of security tickets permanently by mastering trust boundaries, object authz, egress control, and paved roads.',
    termIds: [
      'rest-openapi', 'browser-security-model', 'relational-sql', 'jwt', 'ssrf-egress-control',
      'kms-secrets-vault', 'policy-as-code-opa', 'sast-dast-sca', 'sbom-vex-vuln-mgmt', 'devsecops-paved-roads',
    ],
  },
  {
    id: 'securing-ai-mcp',
    audience: 'For Both Teams: 2026 Frontier',
    title: 'Securing LLMs, RAG, MCP Servers & Autonomous Agents',
    summary: 'Understand why LLMs collapse code/data boundaries and how to contain Prompt Injection, Tool Poisoning, and the Lethal Trifecta.',
    termIds: [
      'llm-transformer', 'prompt-injection', 'rag', 'vector-database',
      'mcp', 'agentic-workflows', 'ai-gateway-guardrails', 'model-supply-chain', 'ai-red-teaming', 'a2a-multi-agent',
    ],
  },
  {
    id: 'zero-trust-supply-chain',
    audience: 'For Architects & Platform Teams',
    title: 'Zero Trust Identity, eBPF & Verifiable Supply Chains',
    summary: 'Move beyond static passwords and VPNs to cryptographic workload identity, kernel microsegmentation, and SLSA Level 3 provenance.',
    termIds: [
      'passkeys-webauthn', 'ztna', 'mtls', 'spiffe-spire', 'non-human-identity',
      'ebpf', 'cni-cilium', 'sbom', 'slsa', 'sigstore',
    ],
  },
];

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');
      const graph = buildKnowledgeGraph(ds.terms);

      if (method === 'tracks') return GUIDED_TRACKS;

      if (method === 'confusedPairs') {
        const q = String(args.query || '').toLowerCase().trim();
        const pairs = graph.getConfusedPairs();
        if (!q) return pairs;
        return pairs.filter(p =>
          `${p.left.name} ${p.right.name} ${p.distinction}`.toLowerCase().includes(q)
        );
      }

      if (method === 'strategies') return ds.strategies || [];

      throw new Error(`Unknown method on security-it-bridge: ${method}`);
    },
    dispose() {},
  };
}
