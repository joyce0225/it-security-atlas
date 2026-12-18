/**
 * Example Enricher Plugin (atlasApi: 1) — attaches internal org metadata (owner team, Slack channel, runbook)
 * to any matching Atlas term without modifying core `model/terms/*.json` files.
 */
const ORG_MAP = {
  kubernetes: { owner: 'platform-infra', slack: '#infra-k8s', runbook: 'https://internal.example.com/runbooks/k8s' },
  mcp: { owner: 'ai-security', slack: '#ai-platform-sec', runbook: 'https://internal.example.com/runbooks/mcp-review' },
};

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      if (method === 'enrich') {
        const ds = await host.getDataset();
        const term = ds?.terms?.find(t => t.id === args.termId);
        if (!term) return null;
        return { termId: term.id, orgMeta: ORG_MAP[term.id] || { owner: 'unassigned', slack: '#security-help' } };
      }
      throw new Error(`Unknown method: ${method}`);
    },
    dispose() {},
  };
}
