/**
 * Backend for `knowledge-graph` plugin (`atlasApi: 1`).
 */

import { buildKnowledgeGraph } from '../../kernel/graph.mjs';

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');
      const graph = buildKnowledgeGraph(ds.terms);

      if (method === 'stats') return graph.getStats();

      if (method === 'learningPath') {
        const path = graph.getLearningPath(args.termId);
        const unlocks = graph.getUnlockedTerms(args.termId);
        return {
          targetId: args.termId,
          path: path.map(n => ({ id: n.id, name: n.name, layer: n.layer, difficulty: n.difficulty, glossary: n.glossary })),
          unlocks: unlocks.map(n => ({ id: n.id, name: n.name, layer: n.layer })),
        };
      }

      if (method === 'layers') {
        return ds.layers.map(l => ({
          ...l,
          terms: ds.terms.filter(t => t.layer === l.id).map(t => ({ id: t.id, name: t.name, difficulty: t.difficulty })),
        }));
      }

      throw new Error(`Unknown method on knowledge-graph: ${method}`);
    },
    dispose() {},
  };
}
