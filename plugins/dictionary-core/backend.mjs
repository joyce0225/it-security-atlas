/**
 * Backend for `dictionary-core` plugin (`atlasApi: 1`).
 */

import { searchTerms } from '../../kernel/search.mjs';
import { buildKnowledgeGraph } from '../../kernel/graph.mjs';

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');
      const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));

      if (method === 'search') {
        const matches = searchTerms(ds.terms, args, rankMap);
        return matches.map(t => ({
          id: t.id,
          name: t.name,
          layer: t.layer,
          difficulty: t.difficulty,
          glossary: t.glossary,
          rank: rankMap.get(t.id) || null,
        }));
      }

      if (method === 'getTerm') {
        const term = ds.terms.find(t => t.id === args.id);
        if (!term) return null;
        const graph = buildKnowledgeGraph(ds.terms);
        return {
          ...term,
          rank: rankMap.get(term.id) || null,
          trend: ds.trends[term.id] || null,
          buzz: ds.buzz[term.id] || null,
          learningPath: graph.getLearningPath(term.id).map(n => ({ id: n.id, name: n.name, layer: n.layer })),
          unlocks: graph.getUnlockedTerms(term.id).map(n => ({ id: n.id, name: n.name, layer: n.layer })),
        };
      }

      if (method === 'glossaryIndex') {
        return [...ds.terms]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(t => ({
            id: t.id,
            name: t.name,
            aliases: t.aliases || [],
            layer: t.layer,
            glossary: t.glossary,
            heatRank: rankMap.get(t.id)?.rank ?? null,
            tier: rankMap.get(t.id)?.tier ?? null,
          }));
      }

      if (method === 'stats') {
        return {
          totalTerms: ds.terms.length,
          layers: ds.layers.length,
          totalRepos: ds.terms.reduce((s, t) => s + (t.repos?.length || 0), 0),
          totalArticles: ds.terms.reduce((s, t) => s + (t.articles?.length || 0), 0),
        };
      }

      throw new Error(`Unknown method on dictionary-core: ${method}`);
    },
    dispose() {},
  };
}
