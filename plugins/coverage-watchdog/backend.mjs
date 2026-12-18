/**
 * Backend for `coverage-watchdog` plugin (`atlasApi: 1`).
 * Summarizes Deterministic Gate evidence, Playwright dual-mode E2E & V8 coverage,
 * Node c8 coverage, live data source health, and autonomous runner history.
 */

export function buildHealthSummary(ds) {
  const totalTerms = ds.terms?.length || 0;
  const liveTrends = Object.values(ds.trends || {}).filter(t => Array.isArray(t?.timeline) && t.timeline.length >= 20).length;
  const rssSources = Array.isArray(ds.sources?.rss) ? ds.sources.rss : [];
  const rssHealthy = rssSources.filter(s => s.ok).length;
  const gh = ds.sources?.github || { verified: 0, total: 0, broken: [] };

  return {
    generatedAt: ds.generatedAt,
    terms: {
      total: totalTerms,
      liveTrends,
      liveTrendsPct: totalTerms ? Math.round((liveTrends / totalTerms) * 1000) / 10 : 0,
    },
    sources: {
      rssHealthy,
      rssTotal: rssSources.length,
      rss: rssSources,
      hnStories: ds.sources?.hn?.stories ?? ds.news?.length ?? 0,
      githubVerified: gh.verified || 0,
      githubTotal: gh.total || 0,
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
