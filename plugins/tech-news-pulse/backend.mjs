/**
 * Backend for `tech-news-pulse` plugin (`atlasApi: 1`).
 */

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');

      if (method === 'feed') {
        const { category = 'all', termId = null, limit = 50 } = args;
        let items = ds.news || [];
        if (category !== 'all') items = items.filter(n => n.category === category);
        if (termId) items = items.filter(n => (n.linkedTerms || []).includes(termId));
        return items.slice(0, limit);
      }

      if (method === 'topDiscussedTerms') {
        const counts = new Map();
        for (const item of ds.news || []) {
          for (const tid of item.linkedTerms || []) {
            counts.set(tid, (counts.get(tid) || 0) + 1);
          }
        }
        return [...counts.entries()]
          .map(([termId, mentions]) => {
            const term = ds.terms.find(t => t.id === termId);
            const buzz = ds.buzz?.[termId] || {};
            return {
              termId,
              name: term?.name || termId,
              layer: term?.layer || '',
              mentions,
              hnHits30d: buzz.hnHits30d || 0,
              hnPoints30d: buzz.hnPoints30d || 0,
            };
          })
          .sort((a, b) => b.mentions - a.mentions || b.hnPoints30d - a.hnPoints30d)
          .slice(0, 15);
      }

      if (method === 'sourceHealth') {
        return ds.sources || {};
      }

      throw new Error(`Unknown method on tech-news-pulse: ${method}`);
    },
    dispose() {},
  };
}
