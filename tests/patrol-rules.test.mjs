import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLessonsMarkdown,
  compactLessons,
  formatLessonsTable,
  evaluatePatrolRules,
} from '../kernel/patrol-rules.mjs';

test('parseLessonsMarkdown & compactLessons deduplicate preserving newest verdict', () => {
  const md = `
| ID | Status | Rule | Scope | Pattern / Evidence | Verdict | Date |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| L-001 | active | \`FEED_STALE_48H\` | \`feodo-tracker\` | Quiet botnet window | known_benign | 2026-12-01 |
| L-002 | active | \`FEED_STALE_48H\` | \`feodo-tracker\` | Quiet botnet window | suppress_noise | 2026-12-21 |
| L-003 | active | \`UNLINKED_CVE_NEWS\` | \`rss-bis\` | Macro FX papers | suppress_noise | 2026-12-21 |
`;
  const parsed = parseLessonsMarkdown(md);
  assert.equal(parsed.length, 3);
  const { compacted, duplicatesRemoved } = compactLessons(parsed);
  assert.equal(duplicatesRemoved, 1);
  assert.equal(compacted.length, 2);
  assert.equal(compacted[0].verdict, 'suppress_noise');
  assert.equal(compacted[0].date, '2026-12-21');
  const table = formatLessonsTable(compacted);
  assert.match(table, /L-001/);
  assert.match(table, /L-003/);
});

test('evaluatePatrolRules reads lessons first, suppresses benign noise, escalates deltas & re-verifies fresh', () => {
  const lessons = [
    {
      id: 'L-001',
      status: 'active',
      rule: 'FEED_STALE_48H',
      scope: 'feodo-tracker',
      pattern: 'Quiet botnet window',
      verdict: 'known_benign',
      date: '2026-12-21',
    },
  ];
  const dataset = {
    terms: Array.from({ length: 20 }, (_, i) => ({ id: `t${i}` })),
    trends: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`t${i}`, { source: 'google-trends-live' }])),
    news: [
      { title: 'CVE-2026-12345 critical bug', summary: '', linkedTerms: [] },
      { title: 'CVE-2026-12346 critical bug', summary: '', linkedTerms: [] },
      { title: 'CVE-2026-12347 critical bug', summary: '', linkedTerms: [] },
    ],
  };
  const feedIntel = {
    summary: { okCount: 2, totalSources: 2 },
    sources: [
      {
        id: 'feodo-tracker',
        name: 'Feodo',
        kind: 'structured',
        status: 'ok',
        httpStatus: 304,
        lastGood: { publishedAt: '2026-01-01T00:00:00.000Z', itemCount: 1, summary: { activeC2Ips: 3 } },
      },
      {
        id: 'cisa-kev',
        name: 'CISA KEV',
        kind: 'structured',
        status: 'ok',
        httpStatus: 200,
        lastGood: { publishedAt: '2026-12-21T00:00:00.000Z', itemCount: 1861, summary: { totalKev: 1861, ransomwareKev: 366 } },
      },
    ],
  };
  // Even if priorPatrol claimed STEADY_CLEAN, fresh evaluation still escalates KEV ransomware delta & unlinked CVEs!
  const priorPatrol = {
    status: 'STEADY_CLEAN',
    incrementalFacts: { cisaKevTotal: 1859, cisaRansomwareTotal: 364, feodoActiveC2: 1 },
  };
  const report = evaluatePatrolRules({
    dataset,
    feedIntel,
    lessons,
    priorPatrol,
    nowIso: '2026-12-21T12:00:00.000Z',
  });
  assert.equal(report.status, 'ESCALATE');
  assert.equal(report.suppressedCount, 1);
  assert.equal(report.suppressed[0].suppressedByLesson, 'L-001');
  const rules = report.escalated.map(e => e.rule);
  assert.ok(rules.includes('KEV_DELTA'));
  assert.ok(rules.includes('KEV_RANSOMWARE_SPIKE'));
  assert.ok(rules.includes('FEODO_ACTIVE_C2'));
  assert.ok(rules.includes('UNLINKED_CVE_NEWS'));
});
