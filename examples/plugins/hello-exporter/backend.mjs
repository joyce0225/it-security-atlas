/**
 * Example Exporter Plugin (atlasApi: 1) — converts top-ranked Atlas terms into Slack Block Kit JSON.
 */
export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      if (method === 'slackDigest') {
        const ds = await host.getDataset();
        const limit = Number(args.limit || 5);
        const top = (ds?.rankings || []).slice(0, limit);
        return {
          blocks: [
            { type: 'header', text: { type: 'plain_text', text: 'Weekly IT & Security Atlas Heat Leaders' } },
            ...top.map(r => ({
              type: 'section',
              text: { type: 'mrkdwn', text: `*#${r.rank} ${r.name}* — \`${r.tier}\` (${r.composite}/100, 90d vel ${r.velocityPct >= 0 ? '+' : ''}${r.velocityPct}%)` },
            })),
          ],
        };
      }
      throw new Error(`Unknown method: ${method}`);
    },
    dispose() {},
  };
}
