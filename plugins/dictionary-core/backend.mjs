/**
 * Backend for `dictionary-core` plugin (`atlasApi: 1`).
 */

import { buildKnowledgeGraph } from '../../kernel/graph.mjs';

function norm(s) {
  return String(s ?? '').toLowerCase().trim();
}

export function matchesFrameworkAnchor(term, anchorId) {
  if (!anchorId || anchorId === 'all') return true;
  const fw = (term.forSecurityAnalysts?.frameworks || []).join(' ');
  const broad = [
    fw,
    ...(term.tags || []),
    term.name,
    term.glossary,
    ...(term.articles || []).map(a => a.title),
  ].join(' ');
  switch (anchorId) {
    case 'hkma-mas':
      return /\b(hkma|c-raf|icast|mas\s*trm|mas\s*feat|monetary authority of singapore|fapi\s*2\.0)\b/i.test(broad)
        || /\bmas\b/i.test(fw);
    case 'dora-tlpt':
      return /\b(eu\s*dora|dora|tlpt|tiber-eu|ict\s+risk|operational\s+resilience|impact\s+tolerances?|cyber\s+resilience\s+act|\bcra\b)\b/i.test(broad);
    case 'hkia-insurance':
      return /\b(hkia|gl\s*20|insurance|insurer|reinsurance|acord|bordereaux|actuarial|underwriting|policy\s+admin|\bpas\b|claims\s+(?:stp|portal|fraud|processing|admin))\b/i.test(broad);
    case 'pci-swift':
      return /\b(pci[-\s]?dss|pci[-\s]?pts|swift|cscf|iso\s*20022|emv|3ds2?|tr-31|fapi|payment\s+hsm|cardholder|fednow|sepa\s+instant|\bfps\b)\b/i.test(broad);
    case 'apra-pra':
      return /\b(apra|cps\s*234|cps\s*230|uk\s+pra|pra\s+ss\d|ss1\/21|ss2\/21|\bfca\b|sheltered\s+harbor)\b/i.test(broad);
    case 'sox-iso-nist':
      return /\b(sox|itgc|segregation\s+of\s+duties|iso\s*\/?\s*iec|iso\s*27001|iso\s*42001|nist|fips|oscal|cnsa|\bcis\b)\b/i.test(broad);
    case 'pdpo-hipaa-gdpr':
      return /\b(pdpo|hipaa|gdpr|ephi|hl7\s*fhir|\bfhir\b|\bpii\b|privacy|de-identification|anonymization|data\s+minimization|personal\s+data)\b/i.test(broad);
    case 'sr11-7-ai':
      return /\b(sr\s*11-7|model\s+risk|\bmrm\b|mas\s*feat|hkma\s*genai|eu\s+ai\s+act|nist\s+ai\s+rmf|iso\/iec\s*42001|owasp\s+llm|owasp\s+agentic|mitre\s+atlas|ai\s+red\s+team)\b/i.test(broad);
    default:
      return true;
  }
}

export function searchDictionaryTerms(terms, options = {}, rankMap = new Map()) {
  const {
    query = '',
    layer = 'all',
    tier = 'all',
    difficulty = 'all',
    framework = 'all',
    lens = 'both',
    sortBy = 'heat',
  } = options;

  const q = norm(query);
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const matched = [];

  for (const term of terms) {
    if (layer && layer !== 'all' && term.layer !== layer) continue;
    if (difficulty && difficulty !== 'all' && term.difficulty !== difficulty) continue;
    if (framework && framework !== 'all' && !matchesFrameworkAnchor(term, framework)) continue;

    const rankInfo = rankMap.get(term.id);
    if (tier && tier !== 'all' && rankInfo?.tier !== tier) continue;

    let relevance = 0;
    if (tokens.length > 0) {
      const nameL = norm(term.name);
      const idL = norm(term.id);
      const aliasL = (term.aliases || []).map(norm).join(' ');
      const tagL = (term.tags || []).map(norm).join(' ');
      const glossaryL = norm(term.glossary);
      const fwL = (term.forSecurityAnalysts?.frameworks || []).map(norm).join(' ');
      const articlesL = (term.articles || []).map(a => `${norm(a.title)} ${norm(a.source)}`).join(' ');
      const fpL = norm([
        term.firstPrinciples?.whyItExists,
        term.firstPrinciples?.howItWorks,
        term.firstPrinciples?.mentalModel,
        term.firstPrinciples?.trustBoundary,
      ].join(' '));
      const secL = norm([
        term.forSecurityAnalysts?.attackSurface,
        ...(term.forSecurityAnalysts?.abuseModes || []),
        ...(term.forSecurityAnalysts?.telemetry || []),
        ...(term.forSecurityAnalysts?.questionsForEngineers || []),
      ].join(' '));
      const engL = norm([
        ...(term.forEngineers?.hardeningRules || []),
        term.forEngineers?.antiPattern,
        term.forEngineers?.securePattern,
        term.forEngineers?.snippet,
      ].join(' '));
      const fullL = `${nameL} ${idL} ${aliasL} ${tagL} ${glossaryL} ${fwL} ${articlesL} ${fpL} ${secL} ${engL}`;
      const fullNoHyphen = fullL.replaceAll('-', ' ');

      let allHit = true;
      for (const tok of tokens) {
        const tokNoHyphen = tok.replaceAll('-', ' ');
        let tokenScore = 0;
        if (nameL === tok || idL === tok) tokenScore += 100;
        else if (nameL.startsWith(tok) || idL.startsWith(tok)) tokenScore += 60;
        else if (nameL.includes(tok)) tokenScore += 45;

        if (aliasL.includes(tok)) tokenScore += 40;
        if (fwL.includes(tok) || fwL.replaceAll('-', ' ').includes(tokNoHyphen)) {
          tokenScore += lens === 'grc' ? 42 : 30;
        }
        if (tagL.includes(tok)) tokenScore += 25;
        if (glossaryL.includes(tok)) tokenScore += 20;
        if (articlesL.includes(tok)) tokenScore += 16;
        if (fpL.includes(tok)) tokenScore += 12;

        if (lens === 'security' && secL.includes(tok)) tokenScore += 22;
        else if (secL.includes(tok)) tokenScore += 10;

        if (lens === 'engineer' && engL.includes(tok)) tokenScore += 22;
        else if (engL.includes(tok)) tokenScore += 10;

        if (tokenScore === 0 && (fullL.includes(tok) || fullNoHyphen.includes(tokNoHyphen))) {
          tokenScore += 8;
        }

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
    if (sortBy === 'urgency' || sortBy === 'criticality') {
      const ub = b.term.bridgeUrgency ?? b.rankInfo?.breakdown?.bridgeUrgency ?? 0;
      const ua = a.term.bridgeUrgency ?? a.rankInfo?.breakdown?.bridgeUrgency ?? 0;
      return ub - ua || (b.rankInfo?.composite ?? 0) - (a.rankInfo?.composite ?? 0);
    }
    return (b.rankInfo?.composite ?? 0) - (a.rankInfo?.composite ?? 0);
  });

  return matched.map(m => m.term);
}

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');
      const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));

      if (method === 'search') {
        const matches = searchDictionaryTerms(ds.terms, args, rankMap);
        return matches.map(t => ({
          id: t.id,
          name: t.name,
          layer: t.layer,
          difficulty: t.difficulty,
          glossary: t.glossary,
          bridgeUrgency: t.bridgeUrgency ?? null,
          frameworks: t.forSecurityAnalysts?.frameworks || [],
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
