import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVelocityFromTimeline,
  normalizeSearchHeat,
  normalizeMomentumScore,
  rankTerms,
} from '../kernel/ranking.mjs';
import { searchTerms } from '../kernel/search.mjs';
import { buildKnowledgeGraph } from '../kernel/graph.mjs';
import { validateTerm, validateTrendRecord } from '../kernel/schema.mjs';
import { classifyLayerFromSignals, buildTermFromCandidate } from '../kernel/ingest.mjs';
import { renderSparkline } from '../cli/tui/sparkline.mjs';
import {
  createDefaultProgress,
  recordDailyQuestCompletion,
  recordSrsReview,
  computeLevelInfo,
} from '../plugins/daily-quest/backend.mjs';
import { activate as activateExportStudio } from '../plugins/export-studio/backend.mjs';
import { syncAllGoogleTrends } from '../plugins/google-trends-radar/fetcher.mjs';

test('Edge Cases: ranking math handles empty, NaN, Infinity, negative, and zero-baseline timelines safely', () => {
  assert.equal(computeVelocityFromTimeline(null).velocityPct, 0);
  assert.equal(computeVelocityFromTimeline([]).velocityPct, 0);
  assert.equal(computeVelocityFromTimeline(Array.from({ length: 20 }, () => ({ value: 0 }))).velocityPct, 0);
  const spikeFromZero = computeVelocityFromTimeline([
    ...Array.from({ length: 20 }, () => ({ value: 0 })),
    ...Array.from({ length: 13 }, () => ({ value: 50 })),
  ]);
  assert.ok(Number.isFinite(spikeFromZero.velocityPct) && spikeFromZero.velocityPct > 0);

  assert.ok(Number.isFinite(normalizeSearchHeat(NaN)));
  assert.ok(Number.isFinite(normalizeSearchHeat(-50)));
  assert.ok(Number.isFinite(normalizeSearchHeat(Infinity)));
  assert.ok(Number.isFinite(normalizeMomentumScore(NaN)));
  assert.ok(Number.isFinite(normalizeMomentumScore(-9999)));
  assert.ok(Number.isFinite(normalizeMomentumScore(9999)));

  const ranked = rankTerms(
    [{ id: 'edge-term', name: 'Edge Term', layer: 'ai-agents', bridgeUrgency: NaN, repos: [] }],
    {
      trends: { 'edge-term': { relativeVolume: Infinity, velocityPct: NaN, timeline: [] } },
      news: [],
      hnStats: { 'edge-term': { count: -5, points: NaN } },
      repoStars: {},
    }
  );
  assert.equal(ranked.length, 1);
  assert.ok(Number.isFinite(ranked[0].composite) && ranked[0].composite >= 0 && ranked[0].composite <= 100);
  assert.deepEqual(rankTerms([], { trends: {}, news: [], hnStats: {}, repoStars: {} }), []);
});

test('Edge Cases: search, schema, graph & sparkline handle Unicode, CJK, emoji, malformed inputs & self-loops', () => {
  const sampleTerms = [
    {
      id: 'unicode-term',
      name: 'Zero-Trust 零信任 🔐',
      aliases: ['ZTNA'],
      layer: 'network-transport',
      difficulty: 'intermediate',
      glossary: 'Zero-Trust enforces continuous cryptographic verification per request.',
      tags: ['ztna', '🔐'],
      prerequisites: ['unicode-term'], // self-loop!
      related: ['missing-ref-id'],
      confusedWith: [],
      firstPrinciples: { whyItExists: 'Perimeter fails', howItWorks: 'Verify every request' },
      forSecurityAnalysts: { abuseModes: ['Lateral movement'] },
      forEngineers: { hardeningRules: ['Use mTLS'] },
    },
  ];
  assert.equal(searchTerms(sampleTerms, { query: '零信任' }).length, 1);
  assert.equal(searchTerms(sampleTerms, { query: '   ' }).length, 1);
  assert.equal(searchTerms(sampleTerms, { query: 'nonexistent-xyz-999' }).length, 0);

  const graph = buildKnowledgeGraph(sampleTerms);
  assert.ok(graph.brokenRefs.length >= 1, 'Missing related ref must be flagged');
  assert.ok(graph.detectPrerequisiteCycles().length >= 1, 'Self-loop prerequisite cycle must be detected');

  assert.equal(validateTerm(null).ok, false);
  assert.equal(validateTerm({}).ok, false);
  assert.equal(validateTrendRecord(null).ok, false);
  assert.equal(validateTrendRecord({ keyword: 'x', timeline: [{ value: 150 }] }).ok, false);

  // Sparkline drops trailing partial week (3 pts -> 2 chars) & caps at maxChars
  assert.equal(renderSparkline([{ value: 5 }, { value: 5 }, { value: 5 }], 12).length, 2);
  assert.equal(renderSparkline(Array.from({ length: 100 }, (_, i) => ({ value: i })), 15).length, 15);
});

test('Edge Cases: Daily Quest year-boundary streak rollover, Streak Freeze save, and broken streak reset', () => {
  let p = createDefaultProgress();
  // Complete Dec 31, 2026
  p = recordDailyQuestCompletion(p, { dateKey: '2026-12-31', results: [true, true, true, true, true] });
  assert.equal(p.streak, 1);

  // Next day across year boundary: Jan 1, 2027 -> streak increments to 2!
  p = recordDailyQuestCompletion(p, { dateKey: '2027-01-01', results: [true, true, true, true, false] });
  assert.equal(p.streak, 2);

  // Skip Jan 2 (gap of 2 days), complete Jan 3 with 1 Streak Freeze available -> streak saved (3) & earns 3-day bonus freeze (1)!
  assert.equal(p.streakFreezes, 1);
  p = recordDailyQuestCompletion(p, { dateKey: '2027-01-03', results: [true, true, false, false, false] });
  assert.equal(p.streak, 3);
  assert.equal(p.streakFreezes, 1);

  // Skip 2 full days (Jan 4 & Jan 5), complete Jan 6 -> gap > 2 resets streak cleanly to 1, bestStreak remains 3!
  p = recordDailyQuestCompletion(p, { dateKey: '2027-01-06', results: [true, false, false, false, false] });
  assert.equal(p.streak, 1);
  assert.equal(p.bestStreak, 3);

  // SRS invalid rating falls back cleanly and XP rank ladder handles extreme XP (6-level ladder)
  const srsRes = recordSrsReview(p, { termId: 'ebpf', rating: 'again', dateKey: '2027-01-06' });
  assert.equal(srsRes.srs.ebpf.intervalDays, 1);
  assert.equal(computeLevelInfo(-10).level, 1);
  assert.equal(computeLevelInfo(999999).level, 6);
});

test('Edge Cases: export-studio escapes tabs, newlines, and Markdown pipes in TSV/Markdown/Anki exports', async () => {
  const dataset = {
    generatedAt: '2026-12-18T00:00:00Z',
    layers: [{ id: 'ai-agents', order: 6, shortName: 'AI Agents', name: 'AI & Agents' }],
    terms: [
      {
        id: 'pipe-term',
        name: 'Pipe | Term\tTabbed',
        aliases: ['A|B'],
        layer: 'ai-agents',
        difficulty: 'intermediate',
        glossary: 'Glossary with | pipe\nand newline\tand tab',
        firstPrinciples: {
          whyItExists: 'Why | line1\nline2',
          howItWorks: 'How\tworks',
          mentalModel: '[A] -> [B]',
          trustBoundary: 'Boundary | check',
        },
        forSecurityAnalysts: {
          attackSurface: 'Surface',
          abuseModes: ['Abuse\nOne', 'Abuse\tTwo'],
          telemetry: ['Log 1', 'Log 2'],
          questionsForEngineers: ['Q1?', 'Q2?'],
        },
        forEngineers: {
          antiPattern: 'Bad\nPattern',
          securePattern: 'Good\tPattern',
          hardeningRules: ['Rule 1', 'Rule 2'],
          snippet: 'echo hi',
        },
        repos: [{ name: 'org/repo', url: 'https://github.com/org/repo', why: 'Ref' }],
        articles: [{ title: 'Doc', url: 'https://example.com' }],
      },
    ],
    rankings: [{ termId: 'pipe-term', rank: 1, composite: 90, tier: 'HOT', velocityPct: 12 }],
  };
  const mod = await activateExportStudio({ host: { getDataset: async () => dataset } });
  const anki = await mod.call('generate', { format: 'anki-tsv' });
  const cardLines = anki.content.trim().split('\n').filter(l => !l.startsWith('#'));
  assert.equal(cardLines.length, 1, 'Anki TSV must keep each card on a single line (newlines escaped)');
  assert.equal(cardLines[0].split('\t').length, 3, 'Anki TSV must have exact 3 tab-separated columns');

  const md = await mod.call('generate', { format: 'glossary-md' });
  assert.match(md.content, /Pipe \\\| Term Tabbed/);

  const jsonExport = await mod.call('generate', { format: 'json' });
  const parsed = JSON.parse(jsonExport.content);
  assert.equal(parsed.terms[0].id, 'pipe-term');
});

test('Edge Cases: Open-world ingestion layer classifier & short-description candidate schema synthesis', () => {
  assert.equal(classifyLayerFromSignals('LLM prompt injection scanner', ['ai-security']), 'ai-agents');
  assert.equal(classifyLayerFromSignals('eBPF Linux kernel syscall sandbox', ['ebpf']), 'compute-execution');
  assert.equal(classifyLayerFromSignals('OAuth2 OIDC SPIFFE identity proxy', ['zero-trust']), 'identity-crypto');
  assert.equal(classifyLayerFromSignals('WireGuard Envoy L7 service mesh', ['networking']), 'network-transport');
  assert.equal(classifyLayerFromSignals('DuckDB Parquet columnar SQL engine', ['database']), 'data-storage');
  assert.equal(classifyLayerFromSignals('Wazuh SIEM Sigma detection telemetry', ['soc']), 'app-observability-secops');
  assert.equal(classifyLayerFromSignals('Kubernetes GitOps admission policy', ['cloud-native']), 'cloud-supply-chain');

  const { validation } = buildTermFromCandidate({
    id: 'short-desc-tool',
    name: 'ShortTool (Fast Scanner)',
    layer: 'cloud-supply-chain',
    difficulty: 'intermediate',
    wikiSummary: 'Short 18 char desc',
    repos: [
      { name: 'org/a', url: 'https://github.com/org/a', why: 'Primary' },
      { name: 'org/b', url: 'https://github.com/org/b', why: 'Companion' },
    ],
    articles: [
      { title: 'Doc 1', url: 'https://example.com/1' },
      { title: 'Doc 2', url: 'https://example.com/2' },
    ],
  }, []);
  assert.equal(validation.ok, true, `Expected schema-valid term even with short wikiSummary: ${validation.errors.join('; ')}`);
});

test('Edge Cases: Google Trends rolling staleness budget reuses fresh cache and prioritizes missing/oldest terms', async () => {
  const freshIso = new Date().toISOString();
  const staleIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const validTimeline = Array.from({ length: 26 }, (_, i) => ({ date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, value: 50 }));
  const terms = [
    { id: 't-fresh', trendKeyword: 'Docker', trendTier: 'high' },
    { id: 't-stale', trendKeyword: 'Kubernetes', trendTier: 'high' },
    { id: 't-missing', trendKeyword: 'eBPF', trendTier: 'mid' },
  ];
  const existingTrends = {
    't-fresh': { keyword: 'Docker', tier: 'high', source: 'google-trends-live', fetchedAt: freshIso, timeline: validTimeline },
    't-stale': { keyword: 'Kubernetes', tier: 'high', source: 'google-trends-live', fetchedAt: staleIso, timeline: validTimeline },
  };
  // Budget = 1 with staleHours = 24: reuses both cached records (2), queues t-missing first, leaves t-stale deferred (staleRemaining=1)
  const fakeReq = async () => ({ status: 500, ok: false, headers: { getSetCookie: () => [] }, text: async () => '' });
  const { trends, stats } = await syncAllGoogleTrends(terms, {
    existingTrends,
    existingCalibration: { midToHighRatio: 0.25, nicheToMidRatio: 0.2 },
    staleHours: 24,
    maxTermsPerRun: 1,
    delayMs: 1,
    retryBaseMs: 5,
    request: fakeReq,
  });
  assert.equal(stats.cacheReused, 2, 'Both fresh and deferred cached records must be preserved');
  assert.equal(stats.staleRemaining, 1, 'Oldest stale term deferred cleanly when budget=1 consumed by missing term');
  assert.equal(trends['t-fresh'].fetchedAt, freshIso, 'Fresh cached record preserved');
  assert.equal(trends['t-stale'].fetchedAt, staleIso, 'Deferred stale record preserved');
});
