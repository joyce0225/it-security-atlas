import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTerm, validateTrendRecord } from '../kernel/schema.mjs';
import { computeVelocityFromTimeline, detrendTrendsAgainstBenchmark, normalizeSearchHeat, scoreTerm, rankTerms } from '../kernel/ranking.mjs';
import { buildKnowledgeGraph } from '../kernel/graph.mjs';
import { searchTerms } from '../kernel/search.mjs';
import { loadModel } from '../kernel/model-loader.mjs';

test('detrendTrendsAgainstBenchmark cancels global Google Trends denominator step-downs', () => {
  // 10 baseline terms all drop 50% together in recent 12 weeks; 1 breakout term stays flat (2x relative growth!)
  const trends = {};
  for (let t = 0; t < 10; t++) {
    const timeline = [];
    for (let w = 0; w < 40; w++) timeline.push({ date: `2026-01-${w}`, value: 80 });
    for (let w = 0; w < 13; w++) timeline.push({ date: `2026-10-${w}`, value: 40 });
    trends[`base-${t}`] = { keyword: `base-${t}`, relativeVolume: 50, velocityPct: -50, timeline };
  }
  const breakoutTl = [];
  for (let w = 0; w < 40; w++) breakoutTl.push({ date: `2026-01-${w}`, value: 40 });
  for (let w = 0; w < 13; w++) breakoutTl.push({ date: `2026-10-${w}`, value: 40 });
  trends.breakout = { keyword: 'breakout', relativeVolume: 50, velocityPct: 0, timeline: breakoutTl };

  const detrended = detrendTrendsAgainstBenchmark(trends);
  assert.equal(detrended['base-0'].velocityPct, 0);
  assert.equal(detrended.breakout.velocityPct, 100);
});

test('computeVelocityFromTimeline drops partial trailing week and calculates positive breakout velocity', () => {
  // 40 baseline weeks at ~20, 12 recent complete weeks at ~60, plus 1 partial trailing week at 2
  const timeline = [];
  for (let i = 0; i < 40; i++) timeline.push({ date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, value: 20 });
  for (let i = 0; i < 12; i++) timeline.push({ date: `2026-10-${String(i + 1).padStart(2, '0')}`, value: 60 });
  timeline.push({ date: '2026-12-13', value: 2 }); // incomplete partial week!

  const res = computeVelocityFromTimeline(timeline);
  assert.equal(res.recentAvg, 60);
  assert.equal(res.baselineAvg, 20);
  assert.equal(res.velocityPct, 200);
  assert.equal(res.currentValue, 60);
});

test('normalizeSearchHeat preserves differentiation for niche terms without flattening to zero', () => {
  const k8s = normalizeSearchHeat(100);
  const zt = normalizeSearchHeat(22);
  const ebpf = normalizeSearchHeat(3);
  assert.ok(k8s > zt && zt > ebpf && ebpf >= 15, `Expected monotonic log scores, got ${k8s}, ${zt}, ${ebpf}`);
});

test('rankTerms orders deterministically by composite score and classifies BREAKOUT tier', () => {
  const terms = [
    { id: 'alpha', name: 'Alpha', layer: 'ai-agents', bridgeUrgency: 95 },
    { id: 'beta', name: 'Beta', layer: 'compute-execution', bridgeUrgency: 50 },
  ];
  const trends = {
    alpha: { relativeVolume: 65, velocityPct: 85 },
    beta: { relativeVolume: 12, velocityPct: -10 },
  };
  const buzz = {
    alpha: { hnHits30d: 80, hnPoints30d: 2500, newsMentions: 4, topRepoStars: 50000 },
    beta: { hnHits30d: 2, hnPoints30d: 10, newsMentions: 0, topRepoStars: 1000 },
  };
  const ranked = rankTerms(terms, trends, buzz);
  assert.equal(ranked[0].termId, 'alpha');
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[0].tier, 'BREAKOUT');
  assert.ok(ranked[0].composite > ranked[1].composite);
  assert.ok(scoreTerm(terms[0], trends.alpha, buzz.alpha).breakdown.bridgeUrgency === 95);
});

test('knowledge graph detects cycles and computes ordered learning paths', () => {
  const cyclic = [
    { id: 'a', name: 'A', layer: 'compute-execution', prerequisites: ['b'] },
    { id: 'b', name: 'B', layer: 'compute-execution', prerequisites: ['a'] },
  ];
  const gCycle = buildKnowledgeGraph(cyclic);
  assert.equal(gCycle.detectPrerequisiteCycles().length, 2);

  const dag = [
    { id: 'root', name: 'Root', layer: 'compute-execution', prerequisites: [] },
    { id: 'mid', name: 'Mid', layer: 'network-transport', prerequisites: ['root'] },
    { id: 'top', name: 'Top', layer: 'ai-agents', prerequisites: ['mid'] },
  ];
  const gDag = buildKnowledgeGraph(dag);
  assert.equal(gDag.detectPrerequisiteCycles().length, 0);
  assert.deepEqual(gDag.getLearningPath('top').map(n => n.id), ['root', 'mid', 'top']);
});

test('loaded model passes validateTerm, graph integrity, and dual-lens search', async () => {
  const model = await loadModel();
  assert.ok(model.terms.length >= 100);
  for (const term of model.terms) {
    const res = validateTerm(term);
    assert.ok(res.ok, `Term ${term.id} failed validation: ${res.errors.join('; ')}`);
  }
  const graph = buildKnowledgeGraph(model.terms);
  assert.equal(graph.brokenRefs.length, 0);
  assert.equal(graph.detectPrerequisiteCycles().length, 0);

  const hits = searchTerms(model.terms, { query: 'tool poisoning', lens: 'security' });
  assert.ok(hits.some(t => t.id === 'mcp'), 'Expected security search for "tool poisoning" to find MCP');

  const validRec = validateTrendRecord({
    keyword: 'Kubernetes',
    relativeVolume: 100,
    velocityPct: 5,
    timeline: Array.from({ length: 12 }, (_, i) => ({ date: `2026-01-${i + 1}`, value: 50 })),
  });
  assert.ok(validRec.ok);
});

test('validateTerm and validateTrendRecord catch malformed records and missing required sections', () => {
  const badTerm = validateTerm({
    id: 'BAD ID!',
    name: '',
    layer: 'nonexistent-layer',
    difficulty: 'invalid',
    glossary: 'short',
    trendKeyword: '',
    firstPrinciples: {},
    forSecurityAnalysts: { abuseModes: [], telemetry: [], questionsForEngineers: [] },
    forEngineers: { hardeningRules: [] },
    repos: [{ name: 'bad', url: 'http://not-github.example' }],
    articles: [{ title: 'bad', url: 'ftp://bad' }],
  });
  assert.equal(badTerm.ok, false);
  assert.ok(badTerm.errors.length >= 6);

  const badTrend = validateTrendRecord({
    keyword: '',
    relativeVolume: -5,
    velocityPct: Number.NaN,
    timeline: [{ date: '2026-01-01', value: 150 }],
  });
  assert.equal(badTrend.ok, false);
  assert.ok(badTrend.errors.length >= 3);
});

test('searchTerms filters by layer, difficulty, lens, and sorts cleanly without query', async () => {
  const model = await loadModel();
  const byLayer = searchTerms(model.terms, { layer: 'ai-agents', difficulty: 'advanced' });
  assert.ok(byLayer.length >= 1);
  assert.ok(byLayer.every(t => t.layer === 'ai-agents' && t.difficulty === 'advanced'));

  const engHits = searchTerms(model.terms, { query: 'pin', lens: 'engineer' });
  assert.ok(engHits.length >= 1);

  const emptyHits = searchTerms(model.terms, { query: 'zzzz-unmatched-token-999' });
  assert.equal(emptyHits.length, 0);

  const graph = buildKnowledgeGraph(model.terms);
  assert.ok(graph.getUnlockedTerms('linux-kernel').length >= 1);
  assert.ok(graph.getConfusedPairs().length >= 30);
  assert.ok(graph.getStats().nodes >= 140);
});

