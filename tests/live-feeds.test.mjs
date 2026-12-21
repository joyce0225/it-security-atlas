import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_FEEDS,
  STRUCTURED_FEEDS,
  CollectionError,
  fetchBounded,
  parseStructuredFeed,
  recordFeedHistory,
  syncAllFeeds,
} from '../scripts/collect-live-feeds.mjs';
import { parseRssOrAtom } from '../plugins/tech-news-pulse/fetcher.mjs';

const CISA_KEV_URL = STRUCTURED_FEEDS.find(f => f.id === 'cisa-kev').endpoint;
const FEODO_URL = STRUCTURED_FEEDS.find(f => f.id === 'feodo-tracker').endpoint;
const WIZ_URL = STRUCTURED_FEEDS.find(f => f.id === 'wiz-agentic-iocs').endpoint;

function makeStreamResponse(chunks, { status = 200, headers = {} } = {}) {
  const hdrs = new Headers(headers);
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
  return {
    status,
    headers: hdrs,
    body,
    text: async () => chunks.map(c => (typeof c === 'string' ? c : new TextDecoder().decode(c))).join(''),
  };
}

test('fetchBounded blocks unapproved URLs (SSRF allowlist guard)', async () => {
  let called = false;
  await assert.rejects(
    () => fetchBounded('https://evil.internal/metadata', {
      fetcher: async () => {
        called = true;
        return makeStreamResponse(['secret']);
      },
    }),
    err => {
      assert.ok(err instanceof CollectionError);
      assert.equal(err.retryable, false);
      assert.match(err.message, /Unapproved collection URL/i);
      return true;
    },
  );
  assert.equal(called, false);
});

test('fetchBounded handles HTTP 304 ETag caching cleanly', async () => {
  let sentHeaders = null;
  const res = await fetchBounded(CISA_KEV_URL, {
    etag: '"abc-123"',
    fetcher: async (_url, init) => {
      sentHeaders = init.headers;
      return {
        status: 304,
        headers: new Headers(),
        body: null,
      };
    },
  });
  assert.equal(sentHeaders['If-None-Match'], '"abc-123"');
  assert.equal(res.status, 304);
  assert.equal(res.bytes, 0);
  assert.equal(res.etag, '"abc-123"');
});

test('fetchBounded enforces maxBytes via Content-Length and streaming cap', async () => {
  // Content-Length check
  await assert.rejects(
    () => fetchBounded(WIZ_URL, {
      limit: 64,
      fetcher: async () => makeStreamResponse(['ok'], { headers: { 'content-length': '2048' } }),
    }),
    err => err instanceof CollectionError && /larger than 64 bytes/i.test(err.message),
  );

  // Streaming cap check (no Content-Length header)
  await assert.rejects(
    () => fetchBounded(WIZ_URL, {
      limit: 20,
      fetcher: async () => makeStreamResponse(['a'.repeat(12), 'b'.repeat(15)]),
    }),
    err => err instanceof CollectionError && /exceeded 20 bytes/i.test(err.message),
  );
});

test('syncAllFeeds retries transient 503 once and preserves lastGood on persistent error', async () => {
  const attempts = new Map();
  const priorSnapshot = {
    version: 1,
    generatedAt: '2026-12-20T00:00:00.000Z',
    sources: [
      {
        id: 'feodo-tracker',
        history: [{ date: '2026-12-20', count: 4 }],
        lastGood: {
          collectedAt: '2026-12-20T00:00:00.000Z',
          publishedAt: '2026-12-19T12:00:00.000Z',
          itemCount: 4,
          summary: { activeC2Ips: 4, families: [{ label: 'QakBot', count: 4 }], sampleIps: [] },
        },
        etag: '"old-etag"',
        checkedAt: '2026-12-20T00:00:00.000Z',
      },
    ],
  };

  const snap = await syncAllFeeds(priorSnapshot, {
    retryDelayMs: 1,
    nowIso: '2026-12-21T16:00:00.000Z',
    fetcher: async url => {
      const n = (attempts.get(url) || 0) + 1;
      attempts.set(url, n);

      // cisa-kev fails first attempt with 503, succeeds on retry
      if (url === CISA_KEV_URL) {
        if (n === 1) {
          return { status: 503, headers: new Headers(), body: { cancel: async () => {} } };
        }
        return makeStreamResponse([JSON.stringify({
          catalogVersion: '2026.12.21',
          dateReleased: '2026-12-21T10:00:00Z',
          vulnerabilities: [
            {
              cveID: 'CVE-2026-99999',
              vendorProject: 'Microsoft',
              product: 'Exchange',
              dateAdded: '2026-12-21',
              knownRansomwareCampaignUse: 'Known',
            },
          ],
        })], { headers: { etag: '"kev-etag-2"' } });
      }

      // feodo-tracker fails persistently with 500 -> must preserve lastGood
      if (url === FEODO_URL) {
        return { status: 500, headers: new Headers(), body: { cancel: async () => {} } };
      }

      // Other feeds return 502 quickly so test stays isolated & fast
      return { status: 502, headers: new Headers(), body: { cancel: async () => {} } };
    },
  });

  const kev = snap.sources.find(s => s.id === 'cisa-kev');
  assert.equal(attempts.get(CISA_KEV_URL), 2);
  assert.equal(kev.status, 'ok');
  assert.equal(kev.httpStatus, 200);
  assert.equal(kev.etag, '"kev-etag-2"');
  assert.equal(kev.lastGood.itemCount, 1);

  const feodo = snap.sources.find(s => s.id === 'feodo-tracker');
  assert.equal(attempts.get(FEODO_URL), 2);
  assert.equal(feodo.status, 'error');
  assert.equal(feodo.httpStatus, 500);
  assert.match(feodo.error, /HTTP 500/);
  assert.equal(feodo.attemptedAt, '2026-12-21T16:00:00.000Z');
  assert.equal(feodo.checkedAt, '2026-12-20T00:00:00.000Z');
  assert.equal(feodo.lastGood.itemCount, 4);
  assert.equal(snap.sources.length, ALL_FEEDS.length);
});

test('parseStructuredFeed parses CISA KEV, Feodo, Wiz CSV, offensive-ai-intel, and artex-and-friends', () => {
  const nowIso = '2026-12-21T16:00:00.000Z';

  // CISA KEV
  const kevParsed = parseStructuredFeed(
    { id: 'cisa-kev' },
    JSON.stringify({
      catalogVersion: '2026.12.21',
      dateReleased: '2026-12-20T12:00:00Z',
      vulnerabilities: [
        { cveID: 'CVE-2026-1001', vendorProject: 'Microsoft', product: 'IIS', dateAdded: '2026-12-19', knownRansomwareCampaignUse: 'Known' },
        { cveID: 'CVE-2026-1002', vendorProject: 'Microsoft', product: 'Edge', dateAdded: '2026-12-20', knownRansomwareCampaignUse: 'Unknown' },
        { cveID: 'CVE-2026-1003', vendorProject: 'Cisco', product: 'ASA', dateAdded: '2026-12-18', knownRansomwareCampaignUse: 'Known' },
      ],
    }),
    nowIso,
  );
  assert.equal(kevParsed.itemCount, 3);
  assert.equal(kevParsed.summary.ransomwareKev, 2);
  assert.equal(kevParsed.summary.topVendors[0].label, 'Microsoft');
  assert.equal(kevParsed.summary.latestCves[0].cve, 'CVE-2026-1002');

  // Feodo Tracker
  const feodoParsed = parseStructuredFeed(
    { id: 'feodo-tracker' },
    JSON.stringify([
      { ip_address: '198.51.100.10', port: 443, malware: 'QakBot', status: 'online', last_online: '2026-12-20 08:30:00' },
      { ip_address: '203.0.113.5', port: 8080, malware: 'Pikabot', status: 'online', first_seen: '2026-12-18 01:00:00' },
      { ip_address: '203.0.113.6', port: 443, malware: 'QakBot', status: 'offline', first_seen: '2026-12-17 01:00:00' },
    ]),
    nowIso,
  );
  assert.equal(feodoParsed.itemCount, 3);
  assert.equal(feodoParsed.summary.activeC2Ips, 3);
  assert.equal(feodoParsed.summary.families[0].label, 'QakBot');
  assert.equal(feodoParsed.summary.families[0].count, 2);
  assert.equal(feodoParsed.publishedAt, '2026-12-20T08:30:00.000Z');

  // Wiz CSV
  const wizCsv = [
    'indicator,type,note',
    '192.0.2.42,ip,relay',
    '"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",sha256,payload',
    'https://malicious.example/agent,url,stage2',
    'c2.malicious.example,domain,beacon',
  ].join('\n');
  const wizParsed = parseStructuredFeed({ id: 'wiz-agentic-iocs' }, wizCsv, nowIso);
  assert.equal(wizParsed.itemCount, 4);
  const wizTypes = Object.fromEntries(wizParsed.summary.types.map(t => [t.label, t.count]));
  assert.equal(wizTypes.IPv4, 1);
  assert.equal(wizTypes['SHA-256'], 1);
  assert.equal(wizTypes.URL, 1);
  assert.equal(wizTypes['Domain/Indicator'], 1);
  assert.throws(() => parseStructuredFeed({ id: 'wiz-agentic-iocs' }, 'indicator,type\n', nowIso), CollectionError);

  // offensive-ai-intel
  const oaiParsed = parseStructuredFeed(
    { id: 'offensive-ai-intel' },
    JSON.stringify({
      sources: [
        {
          id: 'offensive-agency',
          status: 'ok',
          lastGood: {
            summary: {
              publishedAt: '2026-12-20',
              domains: 1200,
              c2Hosts: 40,
              c2: [{ label: 'Vshell', count: 22 }, { label: 'Sliver', count: 10 }],
              organizations: [{ label: 'Example Cloud', count: 500 }],
            },
          },
        },
        { id: 'other-feed', status: 'error' },
      ],
      detections: { history: [{ date: '2026-12-20', unique: 900 }] },
    }),
    nowIso,
  );
  assert.equal(oaiParsed.itemCount, 2140);
  assert.equal(oaiParsed.summary.upstreamSources, 2);
  assert.equal(oaiParsed.summary.upstreamOk, 1);
  assert.equal(oaiParsed.summary.exposedDomains, 1200);
  assert.equal(oaiParsed.summary.c2Hosts, 40);
  assert.equal(oaiParsed.summary.topC2[0].label, 'Vshell');
  assert.equal(oaiParsed.summary.detectionLibraryUnique, 900);
  assert.equal(oaiParsed.publishedAt, '2026-12-20T00:00:00.000Z');

  // artex-and-friends
  const artexParsed = parseStructuredFeed(
    { id: 'artex-and-friends' },
    JSON.stringify({
      generated_at: '2026-12-19T05:00:00',
      total: { live_ips: 3500, live_services: 5100 },
      frameworks: {
        artex: {
          name: 'ARTEX',
          live_ips: 3100,
          live_services: 4600,
          new_ips: 120,
          top_countries: [{ code: 'US', count: 800 }, { code: 'HK', count: 650 }],
        },
        cairn: { name: 'Cairn', live_ips: 400, live_services: 500, new_ips: 5 },
      },
    }),
    nowIso,
  );
  assert.equal(artexParsed.itemCount, 3500);
  assert.equal(artexParsed.summary.reportedHosts, 3500);
  assert.equal(artexParsed.summary.liveServices, 5100);
  assert.equal(artexParsed.summary.frameworks[0].label, 'ARTEX');
  assert.equal(artexParsed.summary.topCountries[1].code, 'HK');
  assert.equal(artexParsed.publishedAt, '2026-12-19T05:00:00.000Z');
});

test('recordFeedHistory deduplicates same-day entries and caps at 90 days', () => {
  const initial = Array.from({ length: 95 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10);
    return { date: d, count: i };
  });
  const latestDay = initial.at(-1).date;
  const updated = recordFeedHistory(initial, 999, `${latestDay}T22:00:00Z`);
  assert.equal(updated.length, 90);
  assert.equal(updated.at(-1).date, latestDay);
  assert.equal(updated.at(-1).count, 999);
});

test('parseRssOrAtom extracts dc:date and returns null when date is missing (never fabricates now)', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rdf:RDF xmlns:dc="http://purl.org/dc/elements/1.1/">
    <item>
      <title>BIS Cyber Resilience Working Paper</title>
      <link>https://www.bis.org/publ/cyber-paper.htm</link>
      <dc:date>2026-12-15T00:00:00Z</dc:date>
      <description>Guidance on operational resilience and third-party risk.</description>
    </item>
    <item>
      <title>Undated Advisory Entry</title>
      <link>https://www.bis.org/publ/undated.htm</link>
      <description>No timestamp present in feed XML.</description>
    </item>
  </rdf:RDF>`;

  const items = parseRssOrAtom(xml, { id: 'bis', name: 'BIS / FSI Supervision', category: 'security' });
  assert.equal(items.length, 2);
  assert.equal(items[0].publishedAt, '2026-12-15T00:00:00.000Z');
  assert.equal(items[1].publishedAt, null);
});
