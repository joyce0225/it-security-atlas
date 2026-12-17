/**
 * Fast Dual-Lens Search & Facet Filter Engine.
 * Zero external dependencies. Runs identically in CLI, Hub, and Browser.
 */

function norm(s) {
  return String(s || '').toLowerCase().trim();
}

export function searchTerms(terms, options = {}, rankMap = new Map()) {
  const {
    query = '',
    layer = 'all',
    tier = 'all',
    difficulty = 'all',
    lens = 'both', // 'both' | 'security' | 'engineer'
    sortBy = 'heat', // 'heat' | 'velocity' | 'volume' | 'alpha'
  } = options;

  const q = norm(query);
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

  const matched = [];
  for (const term of terms) {
    if (layer && layer !== 'all' && term.layer !== layer) continue;
    if (difficulty && difficulty !== 'all' && term.difficulty !== difficulty) continue;

    const rankInfo = rankMap.get(term.id);
    if (tier && tier !== 'all' && rankInfo?.tier !== tier) continue;

    let relevance = 0;
    if (tokens.length > 0) {
      const nameL = norm(term.name);
      const idL = norm(term.id);
      const aliasL = (term.aliases || []).map(norm).join(' ');
      const tagL = (term.tags || []).map(norm).join(' ');
      const glossaryL = norm(term.glossary);
      const fpL = norm([
        term.firstPrinciples?.whyItExists,
        term.firstPrinciples?.howItWorks,
        term.firstPrinciples?.trustBoundary,
      ].join(' '));
      const secL = norm([
        term.forSecurityAnalysts?.attackSurface,
        ...(term.forSecurityAnalysts?.abuseModes || []),
        ...(term.forSecurityAnalysts?.telemetry || []),
        ...(term.forSecurityAnalysts?.frameworks || []),
      ].join(' '));
      const engL = norm([
        ...(term.forEngineers?.hardeningRules || []),
        term.forEngineers?.antiPattern,
        term.forEngineers?.securePattern,
      ].join(' '));

      let allHit = true;
      for (const tok of tokens) {
        let tokenScore = 0;
        if (nameL === tok || idL === tok) tokenScore += 100;
        else if (nameL.startsWith(tok) || idL.startsWith(tok)) tokenScore += 60;
        else if (nameL.includes(tok)) tokenScore += 45;

        if (aliasL.includes(tok)) tokenScore += 40;
        if (tagL.includes(tok)) tokenScore += 25;
        if (glossaryL.includes(tok)) tokenScore += 20;
        if (fpL.includes(tok)) tokenScore += 12;

        if (lens === 'security' && secL.includes(tok)) tokenScore += 22;
        else if (secL.includes(tok)) tokenScore += 10;

        if (lens === 'engineer' && engL.includes(tok)) tokenScore += 22;
        else if (engL.includes(tok)) tokenScore += 10;

        if (tokenScore === 0) {
          allHit = false;
          break;
        }
        relevance += tokenScore;
      }
      if (!allHit) continue;
    }

    matched.push({ term, rankInfo, relevance });
  }

  matched.sort((a, b) => {
    if (tokens.length > 0 && b.relevance !== a.relevance) {
      return b.relevance - a.relevance;
    }
    if (sortBy === 'alpha') return a.term.name.localeCompare(b.term.name);
    if (sortBy === 'velocity') return (b.rankInfo?.velocityPct ?? 0) - (a.rankInfo?.velocityPct ?? 0);
    if (sortBy === 'volume') return (b.rankInfo?.relativeVolume ?? 0) - (a.rankInfo?.relativeVolume ?? 0);
    return (b.rankInfo?.composite ?? 0) - (a.rankInfo?.composite ?? 0);
  });

  return matched.map(m => m.term);
}
