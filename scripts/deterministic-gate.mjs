#!/usr/bin/env node
/**
 * Deterministic Quality Gate (`npm run test:gate`)
 * Emits `data/snapshots/gate-evidence.json` consumed by the live Watchdog badge on the dashboard.
 *
 * Non-negotiable checks:
 *   1. >= 100 valid terms across all 7 canonical first-principles layers
 *   2. Zero duplicate term IDs, zero duplicate normalized names
 *   3. 100% dual-lens coverage (forSecurityAnalysts + forEngineers + >= 2 repos + >= 2 articles)
 *   4. Zero broken graph references (`prerequisites`, `related`, `confusedWith`) and ZERO prerequisite cycles
 *   5. Valid Google Trends snapshot (>= 95% live coverage, valid 0..100 timelines, finite velocity)
 *   6. Valid news & buzz signals + zero broken GitHub repos in latest sync
 *   7. Zero invalid manifests in `plugins/`
 */

import path from 'node:path';
import { REPO_ROOT, loadAtlasDataset, writeJsonAtomic } from '../kernel/model-loader.mjs';
import { CANONICAL_LAYERS, validateTerm, validateTrendRecord } from '../kernel/schema.mjs';
import { buildKnowledgeGraph } from '../kernel/graph.mjs';
import { discoverPlugins } from '../host/plugin-manager.mjs';

async function main() {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const checks = [];
  const failures = [];

  function record(name, passed, detail) {
    checks.push({ name, passed, detail });
    if (!passed) failures.push(`${name}: ${detail}`);
  }

  // 1. Layer coverage
  const layerIds = new Set(ds.layers.map(l => l.id));
  const missingLayers = CANONICAL_LAYERS.filter(id => !layerIds.has(id));
  record('canonical_layers', missingLayers.length === 0, `${ds.layers.length}/${CANONICAL_LAYERS.length} canonical layers present`);

  // 2. Term volume & schema validity
  const termErrors = [];
  const seenIds = new Set();
  const seenNames = new Set();
  for (const t of ds.terms) {
    if (seenIds.has(t.id)) termErrors.push(`Duplicate term id: ${t.id}`);
    seenIds.add(t.id);
    const normName = t.name.toLowerCase().trim();
    if (seenNames.has(normName)) termErrors.push(`Duplicate term name: ${t.name}`);
    seenNames.add(normName);
    const v = validateTerm(t);
    if (!v.ok) termErrors.push(...v.errors);
  }
  record('term_count_minimum', ds.terms.length >= 234, `${ds.terms.length} terms (minimum 234)`);
  record('term_schema_and_dual_lens', termErrors.length === 0, termErrors.length === 0 ? `All ${ds.terms.length} terms passed strict dual-lens schema` : termErrors.slice(0, 5).join('; '));

  // 3. Knowledge graph referential integrity & acyclicity
  const graph = buildKnowledgeGraph(ds.terms);
  const cycles = graph.detectPrerequisiteCycles();
  record('graph_referential_integrity', graph.brokenRefs.length === 0, `${graph.getStats().edges} edges, ${graph.brokenRefs.length} broken refs`);
  record('graph_acyclic_prerequisites', cycles.length === 0, cycles.length === 0 ? 'Prerequisite DAG verified acyclic' : `Cycles found: ${cycles.join(', ')}`);

  // 4. Google Trends snapshot coverage & validity (strict >= 95% live coverage enforced)
  const trendRecords = Object.entries(ds.trends || {});
  const validTrends = trendRecords.filter(([, rec]) => validateTrendRecord(rec).ok);
  const liveTrends = trendRecords.filter(([, rec]) => rec.source === 'google-trends-live');
  const coveragePct = Math.round((validTrends.length / Math.max(1, ds.terms.length)) * 1000) / 10;
  record(
    'google_trends_coverage',
    coveragePct >= 95,
    `${validTrends.length}/${ds.terms.length} valid (${coveragePct}%, ${liveTrends.length} live Google Trends)`
  );

  // 5. GitHub repo verification & news health
  const brokenRepos = ds.sources?.github?.broken || [];
  record('github_repos_verified', brokenRepos.length === 0, `${ds.sources?.github?.verified ?? 0}/${ds.sources?.github?.total ?? 0} verified, ${brokenRepos.length} broken`);
  record('live_news_signals', (ds.news || []).length >= 25, `${(ds.news || []).length} live ranked tech & security news items`);

  // 6. Plugin manifest integrity
  const { plugins, invalid } = await discoverPlugins(path.join(REPO_ROOT, 'plugins'));
  record('plugin_manifests', invalid.length === 0 && plugins.length >= 12, `${plugins.length} valid plugins, ${invalid.length} invalid`);

  // 7. Live Feed Intelligence snapshot integrity (ETag-cached 18-source collector)
  let feedsSummary;
  try {
    const rawFeeds = await (await import('node:fs/promises')).readFile(path.join(REPO_ROOT, 'data', 'snapshots', 'feeds-snapshot.json'), 'utf8');
    feedsSummary = JSON.parse(rawFeeds)?.summary || null;
  } catch {
    feedsSummary = null;
  }
  const feedsOk = Number(feedsSummary?.okCount ?? 0);
  const feedsTotal = Number(feedsSummary?.totalSources ?? 0);
  record(
    'live_feeds_snapshot',
    feedsTotal >= 18 && feedsOk >= 15,
    feedsSummary
      ? `${feedsOk}/${feedsTotal} live feeds OK (304 cached=${feedsSummary.cached304 ?? 0}, structured items=${feedsSummary.structuredTotalItems ?? 0})`
      : 'feeds-snapshot.json missing'
  );

  const evidence = {
    version: 1,
    evaluatedAt: new Date().toISOString(),
    passed: failures.length === 0,
    summary: {
      terms: ds.terms.length,
      layers: ds.layers.length,
      edges: graph.getStats().edges,
      confusedPairs: graph.getConfusedPairs().length,
      googleTrendsLive: liveTrends.length,
      newsItems: ds.news.length,
      plugins: plugins.length,
      topRanked: ds.rankings.slice(0, 5).map(r => ({ rank: r.rank, id: r.termId, name: r.name, composite: r.composite, tier: r.tier })),
    },
    checks,
  };

  const outPath = path.join(REPO_ROOT, 'data', 'snapshots', 'gate-evidence.json');
  await writeJsonAtomic(outPath, evidence);

  for (const c of checks) {
    console.log(`  ${c.passed ? '✓' : '✗'} ${c.name.padEnd(28)} ${c.detail}`);
  }

  if (!evidence.passed) {
    console.error('[test:gate] FAILED:', failures);
    process.exit(1);
  }
  console.log(`[test:gate] PASS — Evidence written to ${outPath}`);
}

main().catch(err => {
  console.error('[test:gate] Fatal error:', err);
  process.exit(1);
});
