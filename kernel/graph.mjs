/**
 * First-Principles Knowledge Graph Engine.
 * Builds prerequisite DAG, cross-layer relationships, shortest learning paths,
 * confused-pair comparisons, and cycle detection for the deterministic CI gate.
 *
 * Zero external dependencies.
 */

export function buildKnowledgeGraph(terms) {
  const byId = new Map();
  const children = new Map(); // prereq -> terms unlocked by it
  const undirected = new Map();

  for (const term of terms) {
    byId.set(term.id, term);
    children.set(term.id, new Set());
    undirected.set(term.id, new Set());
  }

  const brokenRefs = [];

  for (const term of terms) {
    for (const req of term.prerequisites || []) {
      if (!byId.has(req)) {
        brokenRefs.push({ termId: term.id, field: 'prerequisites', target: req });
        continue;
      }
      children.get(req).add(term.id);
      undirected.get(term.id).add(req);
      undirected.get(req).add(term.id);
    }
    for (const rel of term.related || []) {
      if (!byId.has(rel)) {
        brokenRefs.push({ termId: term.id, field: 'related', target: rel });
        continue;
      }
      undirected.get(term.id).add(rel);
      undirected.get(rel).add(term.id);
    }
    for (const cw of term.confusedWith || []) {
      const targetId = typeof cw === 'string' ? cw : cw?.termId;
      if (targetId && !byId.has(targetId)) {
        brokenRefs.push({ termId: term.id, field: 'confusedWith', target: targetId });
      }
    }
  }

  /**
   * Detect cycles in prerequisite DAG using Kahn's topological sort.
   */
  function detectPrerequisiteCycles() {
    const inDegree = new Map();
    for (const term of terms) inDegree.set(term.id, 0);
    for (const term of terms) {
      for (const req of term.prerequisites || []) {
        if (byId.has(req)) {
          inDegree.set(term.id, (inDegree.get(term.id) || 0) + 1);
        }
      }
    }
    const queue = [];
    for (const [id, deg] of inDegree) {
      if (deg === 0) queue.push(id);
    }
    let visited = 0;
    while (queue.length > 0) {
      const cur = queue.shift();
      visited += 1;
      for (const next of children.get(cur) || []) {
        const nextDeg = (inDegree.get(next) || 0) - 1;
        inDegree.set(next, nextDeg);
        if (nextDeg === 0) queue.push(next);
      }
    }
    if (visited === terms.length) return [];
    return [...inDegree.entries()].filter(([, d]) => d > 0).map(([id]) => id);
  }

  /**
   * Return an ordered learning path from root foundations up to targetTermId.
   */
  function getLearningPath(targetTermId) {
    if (!byId.has(targetTermId)) return [];
    const visited = new Set();
    const order = [];

    function dfs(id) {
      if (visited.has(id)) return;
      visited.add(id);
      const node = byId.get(id);
      for (const req of node?.prerequisites || []) {
        if (byId.has(req)) dfs(req);
      }
      order.push(id);
    }
    dfs(targetTermId);
    return order.map(id => byId.get(id));
  }

  /**
   * Return unlocked next concepts that depend on termId.
   */
  function getUnlockedTerms(termId) {
    return [...(children.get(termId) || [])].map(id => byId.get(id)).filter(Boolean);
  }

  /**
   * Collect deduplicated confused pairs with explanation contrast.
   */
  function getConfusedPairs() {
    const seen = new Set();
    const pairs = [];
    for (const term of terms) {
      for (const entry of term.confusedWith || []) {
        if (!entry || typeof entry !== 'object') continue;
        const other = byId.get(entry.termId);
        if (!other) continue;
        const key = [term.id, other.id].sort().join('::');
        if (seen.has(key)) continue;
        seen.add(key);
        pairs.push({
          key,
          left: { id: term.id, name: term.name, layer: term.layer, glossary: term.glossary },
          right: { id: other.id, name: other.name, layer: other.layer, glossary: other.glossary },
          distinction: entry.distinction,
        });
      }
    }
    return pairs;
  }

  /**
   * Compute node centrality (number of inbound + outbound connections).
   */
  function getStats() {
    let edges = 0;
    const hubs = [];
    for (const term of terms) {
      const deg = (undirected.get(term.id)?.size ?? 0) + (children.get(term.id)?.size ?? 0);
      edges += (term.prerequisites?.length ?? 0) + (term.related?.length ?? 0);
      hubs.push({ id: term.id, name: term.name, layer: term.layer, degree: deg });
    }
    hubs.sort((a, b) => b.degree - a.degree);
    return {
      nodes: terms.length,
      edges,
      topHubs: hubs.slice(0, 12),
    };
  }

  return {
    byId,
    brokenRefs,
    detectPrerequisiteCycles,
    getLearningPath,
    getUnlockedTerms,
    getConfusedPairs,
    getStats,
  };
}
