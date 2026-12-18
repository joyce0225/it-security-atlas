import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGoogleTrendsSession,
  fetchMultilineBatch,
  syncAllGoogleTrends,
} from '../plugins/google-trends-radar/fetcher.mjs';
import {
  fetchHackerNewsSignals,
  fetchRssNews,
  parseRssOrAtom,
  buildTermMatcher,
} from '../plugins/tech-news-pulse/fetcher.mjs';

function makeFakeTimeline(values) {
  const baseSec = 1735689600; // 2025-01-01
  return values.map((arr, idx) => ({
    time: String(baseSec + idx * 7 * 86400),
    value: arr,
  }));
}

function createMockTrendsFetch({ fail429Once = false, failExplore500 = false, emptyTimeline = false } = {}) {
  let exploreCalls = 0;
  return async function mockFetch(url) {
    if (url.includes('/trends/?geo=US')) {
      return {
        ok: true,
        status: 200,
        headers: { getSetCookie: () => ['NID=abc123; Path=/; HttpOnly'] },
        text: async () => '<html></html>',
      };
    }
    if (url.includes('/trends/api/explore')) {
      exploreCalls++;
      if (fail429Once && exploreCalls === 1) {
        return { ok: false, status: 429, text: async () => 'Too Many Requests' };
      }
      if (failExplore500) {
        return { ok: false, status: 500, text: async () => 'Server Error' };
      }
      const reqMatch = new URL(url).searchParams.get('req');
      const parsed = JSON.parse(reqMatch);
      return {
        ok: true,
        status: 200,
        text: async () => `)]}'\n${JSON.stringify({
          widgets: [
            { id: 'TIMESERIES', token: 'tok-123', request: { comparisonItem: parsed.comparisonItem } },
          ],
        })}`,
      };
    }
    if (url.includes('/trends/api/widgetdata/multiline')) {
      const reqMatch = new URL(url).searchParams.get('req');
      const parsed = JSON.parse(reqMatch);
      const count = parsed.comparisonItem.length;
      const rows = emptyTimeline
        ? []
        : Array.from({ length: 24 }, (_, week) =>
            Array.from({ length: count }, (__, col) => (col === 0 ? 80 : 30 + (week % 20)))
          );
      return {
        ok: true,
        status: 200,
        text: async () => `)]}',\n${JSON.stringify({ default: { timelineData: makeFakeTimeline(rows) } })}`,
      };
    }
    return { ok: false, status: 404, text: async () => '' };
  };
}

test('Google Trends fetcher handles cookie handshake, 429 retry, 3-tier anchor bridging, and missingOnly', async () => {
  const mockRequest = createMockTrendsFetch({ fail429Once: true });
  const session = await createGoogleTrendsSession(mockRequest);
  assert.equal(session.cookieHeader, 'NID=abc123');

  const batch = await fetchMultilineBatch(session, ['Kubernetes', 'eBPF'], { retryBaseMs: 0 });
  assert.equal(batch.ok, true);
  assert.equal(batch.seriesByKeyword.Kubernetes.length, 24);
  assert.equal(batch.seriesByKeyword.eBPF.length, 24);

  const terms = [
    { id: 'kubernetes', trendKeyword: 'Kubernetes', trendTier: 'anchor' },
    { id: 'ztna', trendKeyword: 'Zero Trust', trendTier: 'mid' },
    { id: 'ebpf', trendKeyword: 'eBPF', trendTier: 'niche' },
  ];
  const progressEvents = [];
  const full = await syncAllGoogleTrends(terms, {
    request: createMockTrendsFetch(),
    delayMs: 0,
    retryBaseMs: 0,
    onProgress: p => progressEvents.push(p),
  });
  assert.equal(full.stats.fetchedLive, 3);
  assert.equal(full.stats.failed, 0);
  assert.ok(progressEvents.length >= 3);
  assert.equal(full.trends.ebpf.source, 'google-trends-live');

  // Calling again with missingOnly: true should skip all network fetches!
  let networkCalls = 0;
  const skipped = await syncAllGoogleTrends(terms, {
    existingTrends: full.trends,
    existingCalibration: full.stats.calibration,
    missingOnly: true,
    delayMs: 0,
    retryBaseMs: 0,
    request: async () => { networkCalls++; throw new Error('Should not fetch'); },
  });
  assert.equal(networkCalls, 0);
  assert.equal(skipped.stats.newlyFetched, 0);
  assert.equal(skipped.stats.fetchedLive, 3);
});

test('Google Trends fetcher degrades gracefully on HTTP 500 and empty timelineData', async () => {
  const errSession = await createGoogleTrendsSession(createMockTrendsFetch({ failExplore500: true }));
  const failed = await fetchMultilineBatch(errSession, ['Kubernetes'], { retries: 2, retryBaseMs: 0 });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /HTTP 500/);

  const emptySession = await createGoogleTrendsSession(createMockTrendsFetch({ emptyTimeline: true }));
  const emptyRes = await fetchMultilineBatch(emptySession, ['Kubernetes'], { retries: 1, retryBaseMs: 0 });
  assert.equal(emptyRes.ok, false);
  assert.match(emptyRes.error, /Empty timelineData/);
});

test('HN and RSS fetchers parse Atom + RSS, dedupe stories, and handle feed failures gracefully', async () => {
  const sampleTerms = [
    { id: 'mcp', name: 'Model Context Protocol (MCP)', trendKeyword: 'Model Context Protocol', aliases: ['MCP'] },
    { id: 'ebpf', name: 'eBPF', trendKeyword: 'eBPF', aliases: ['Cilium'] },
  ];
  const matcher = buildTermMatcher(sampleTerms);
  assert.deepEqual(matcher('Hardening Model Context Protocol with eBPF'), ['mcp', 'ebpf']);

  const atomXml = `<?xml version="1.0"?><feed><entry><title>Securing eBPF workloads</title><link href="https://example.com/ebpf-atom"/><updated>2026-12-10T00:00:00Z</updated><summary>Deep dive</summary></entry></feed>`;
  const parsedAtom = parseRssOrAtom(atomXml, { id: 'test', name: 'Test Atom', category: 'engineering' });
  assert.equal(parsedAtom.length, 1);
  assert.equal(parsedAtom[0].url, 'https://example.com/ebpf-atom');

  // Mock HN Algolia API returning duplicate story across two terms + low-point ignored story
  const hnRes = await fetchHackerNewsSignals(sampleTerms, {
    request: async () => ({
      ok: true,
      json: async () => ({
        nbHits: 12,
        hits: [
          { objectID: '999', title: 'eBPF + MCP runtime sandbox', url: 'https://example.com/hn1', points: 140, num_comments: 42, created_at: '2026-12-12T00:00:00Z' },
          { objectID: '100', title: 'Low points story', url: 'https://example.com/low', points: 5, num_comments: 1 },
        ],
      }),
    }),
  });
  assert.equal(hnRes.hnStories.length, 1);
  assert.equal(hnRes.hnStories[0].linkedTerms.length, 2);
  assert.equal(hnRes.buzzByTerm.mcp.hnHits30d, 12);

  // Mock RSS feeds where half succeed and half return 503
  let idx = 0;
  const rssRes = await fetchRssNews(sampleTerms, {
    request: async () => {
      idx++;
      if (idx % 2 === 0) return { ok: false, status: 503, text: async () => '' };
      return { ok: true, status: 200, text: async () => atomXml };
    },
  });
  assert.ok(rssRes.rssItems.length >= 1);
  assert.ok(rssRes.sourceStatus.some(s => s.ok));
  assert.ok(rssRes.sourceStatus.some(s => !s.ok));
});
