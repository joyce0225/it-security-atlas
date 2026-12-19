/**
 * Backend for `coverage-watchdog` plugin (`atlasApi: 1`).
 * Summarizes 1) Live Data Freshness & Signal SLOs (computed directly from live dataset)
 * and 2) Build & Test Coverage (Node c8, Playwright dual-mode E2E & V8 coverage, CI gate).
 */

export function buildHealthSummary(ds) {
  const termList = Array.isArray(ds.terms) ? ds.terms : [];
  const totalTerms = termList.length;
  const trendsMap = ds.trends || {};
  const liveTrends = termList.filter(t => {
    const tr = trendsMap[t.id];
    return Array.isArray(tr?.timeline) && tr.timeline.length >= 20;
  }).length;
  const liveTrendsPct = totalTerms ? Math.round((liveTrends / totalTerms) * 1000) / 10 : 0;

  const rssSources = Array.isArray(ds.sources?.rss) ? ds.sources.rss : [];
  const rssHealthy = rssSources.filter(s => s.ok).length;
  const gh = ds.sources?.github || { verified: 0, total: 0, broken: [] };
  const liveReposTotal = gh.total || termList.reduce((acc, t) => acc + (Array.isArray(t.repos) ? t.repos.length : 0), 0);
  const liveNewsCount = Array.isArray(ds.news) ? ds.news.length : (ds.sources?.hn?.stories ?? 0);

  return {
    generatedAt: ds.generatedAt,
    terms: {
      total: totalTerms,
      layers: Array.isArray(ds.layers) ? ds.layers.length : 7,
      liveTrends,
      liveTrendsPct,
    },
    sources: {
      rssHealthy,
      rssTotal: rssSources.length,
      rss: rssSources,
      hnStories: liveNewsCount,
      githubVerified: gh.verified || 0,
      githubTotal: liveReposTotal,
      githubBroken: Array.isArray(gh.broken) ? gh.broken.length : 0,
    },
    gate: ds.gate || null,
    coverage: ds.coverage || null,
    autoloop: ds.autoloop || null,
  };
}

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');

      if (method === 'summary') {
        return buildHealthSummary(ds);
      }

      if (method === 'checks') {
        const mode = args.mode || 'all';
        const checks = ds.coverage?.checks || [];
        if (mode === 'all') return checks;
        return checks.filter(c => c.name.startsWith(`${mode}:`));
      }

      if (method === 'gateEvidence') {
        return ds.gate || { passed: false, checks: [] };
      }

      throw new Error(`Unknown method on coverage-watchdog: ${method}`);
    },
    dispose() {},
  };
}
