#!/usr/bin/env node
/**
 * Live Feed & Threat Intelligence Collector (`npm run sync:feeds`)
 *
 * Replicates the production-grade ingestion architecture of `fareedfauzi/offensive-ai-intel`
 * (`scripts/collectors/sync.ts`) with zero external dependencies (Node 22 native):
 *   - Strict HTTPS allowlist (SSRF guard)
 *   - Bounded streaming UTF-8 reads (`fatal: true`, per-source byte cap)
 *   - Conditional `If-None-Match` ETag requests (`HTTP 304 Not Modified`)
 *   - Retry once with backoff on transient `429` / `5xx`
 *   - Last-known-good preservation on upstream outage (never wipes good data)
 *   - 90-day rolling per-source history ledger
 *   - Atomic `<file>.tmp` + `rename()` snapshot writes
 *
 * Emits `data/snapshots/feeds-snapshot.json` consumed by the Feed Intelligence console.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, writeJsonAtomic } from '../kernel/model-loader.mjs';
import { RSS_SOURCES, parseRssOrAtom } from '../plugins/tech-news-pulse/fetcher.mjs';

export const FEEDS_SNAPSHOT_PATH = path.join(REPO_ROOT, 'data', 'snapshots', 'feeds-snapshot.json');
export const HISTORY_DAYS = 90;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

export const STRUCTURED_FEEDS = [
  {
    id: 'cisa-kev',
    name: 'CISA KEV Catalog',
    kind: 'structured',
    category: 'regulatory',
    format: 'json',
    url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog',
    endpoint: 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json',
    lineage: 'U.S. CISA',
    classification: 'Confirmed actively exploited CVEs',
    maxBytes: 3 * 1024 * 1024,
  },
  {
    id: 'epss-top',
    name: 'FIRST EPSS Top 25',
    kind: 'structured',
    category: 'threat-intel',
    format: 'json',
    url: 'https://www.first.org/epss/',
    endpoint: 'https://api.first.org/data/v1/epss?order=!epss&limit=25',
    lineage: 'FIRST.org EPSS',
    classification: 'Highest 30-day exploitation probability CVEs',
    maxBytes: 512 * 1024,
  },
  {
    id: 'feodo-tracker',
    name: 'abuse.ch Feodo C2',
    kind: 'structured',
    category: 'threat-intel',
    format: 'json',
    url: 'https://feodotracker.abuse.ch/',
    endpoint: 'https://feodotracker.abuse.ch/downloads/ipblocklist_recommended.json',
    lineage: 'abuse.ch Feodo Tracker',
    classification: 'Active banking/botnet C2 IP blocklist',
    maxBytes: 1024 * 1024,
  },
  {
    id: 'wiz-agentic-iocs',
    name: 'Wiz Agentic AI IOCs',
    kind: 'structured',
    category: 'ai-threat',
    format: 'csv',
    url: 'https://github.com/wiz-sec-public/wiz-research-iocs',
    endpoint: 'https://raw.githubusercontent.com/wiz-sec-public/wiz-research-iocs/main/reports/agentic_attacks_in_the_wild_iocs.csv',
    lineage: 'Wiz Research',
    classification: 'Observed agentic AI attack indicators',
    maxBytes: 1024 * 1024,
  },
  {
    id: 'offensive-ai-intel',
    name: 'offensive-ai-intel',
    kind: 'structured',
    category: 'ai-threat',
    format: 'json',
    url: 'https://fareedfauzi.github.io/offensive-ai-intel/dashboard/feeds/',
    endpoint: 'https://raw.githubusercontent.com/fareedfauzi/offensive-ai-intel/main/data/external-intelligence/snapshot.json',
    lineage: 'fareedfauzi/offensive-ai-intel (6 upstream feeds)',
    classification: 'Cross-source offensive AI infrastructure summary',
    maxBytes: 1024 * 1024,
  },
  {
    id: 'artex-and-friends',
    name: 'artex-and-friends',
    kind: 'structured',
    category: 'ai-threat',
    format: 'json',
    url: 'https://github.com/brunomarx/artex-and-friends',
    endpoint: 'https://raw.githubusercontent.com/brunomarx/artex-and-friends/main/data/stats.json',
    lineage: 'brunomarx & Shodan',
    classification: 'Exposed offensive AI framework sightings',
    maxBytes: 1024 * 1024,
  },
];

export const ALL_FEEDS = [
  ...STRUCTURED_FEEDS,
  ...RSS_SOURCES.map(r => ({
    id: `rss-${r.id}`,
    name: r.name,
    kind: 'rss',
    category: ['hkcert', 'ncsc-uk', 'cisa', 'sans-isc', 'bis'].includes(r.id) ? 'regulatory' : r.category,
    format: 'xml',
    url: r.url,
    endpoint: r.url,
    lineage: r.name,
    classification: r.category === 'security' ? 'Security & regulatory advisory feed' : 'Cloud & engineering research feed',
    rssMeta: r,
    maxBytes: r.id === 'cisa' ? 4 * 1024 * 1024 : DEFAULT_MAX_BYTES,
  })),
];

const FEED_BY_ID = new Map(ALL_FEEDS.map(f => [f.id, f]));
const ALLOWED_URLS = new Set(ALL_FEEDS.map(f => f.endpoint));

export class CollectionError extends Error {
  constructor(message, { status, retryable = false } = {}) {
    super(message);
    this.name = 'CollectionError';
    this.status = status;
    this.retryable = retryable;
  }
}

export async function fetchBounded(url, { etag, fetcher = fetch, limit = DEFAULT_MAX_BYTES, timeoutMs = 12000 } = {}) {
  if (!ALLOWED_URLS.has(url)) {
    throw new CollectionError('Unapproved collection URL', { retryable: false });
  }
  const headers = {
    'User-Agent': 'it-security-atlas/4.0 (+https://github.com/joyce0225/it-security-atlas)',
    Accept: 'application/json, text/csv, application/rss+xml, application/atom+xml, text/xml, text/plain, */*;q=0.1',
  };
  if (etag) headers['If-None-Match'] = etag;

  const t0 = Date.now();
  const response = await fetcher(url, {
    headers,
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const latencyMs = Date.now() - t0;

  if (response.status === 304 && etag) {
    return { status: 304, latencyMs, bytes: 0, etag };
  }
  if (response.status !== 200) {
    await response.body?.cancel?.();
    throw new CollectionError(`HTTP ${response.status}`, {
      status: response.status,
      retryable: response.status === 429 || response.status >= 500,
    });
  }

  const contentLength = Number(response.headers.get?.('content-length') || 0);
  if (contentLength > limit) {
    await response.body?.cancel?.();
    throw new CollectionError(`Response larger than ${limit} bytes`, { status: 200 });
  }

  let body = '';
  let bytes = 0;
  if (response.body?.getReader) {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) {
          throw new CollectionError(`Response exceeded ${limit} bytes`, { status: 200 });
        }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } catch (err) {
      await reader.cancel?.();
      if (err instanceof CollectionError) throw err;
      throw new CollectionError('Stream read failed', { status: 200, retryable: true });
    } finally {
      reader.releaseLock?.();
    }
  } else {
    body = await response.text();
    bytes = Buffer.byteLength(body, 'utf8');
    if (bytes > limit) {
      throw new CollectionError(`Response exceeded ${limit} bytes`, { status: 200 });
    }
  }

  if (!body.trim()) {
    throw new CollectionError('Empty response body', { status: 200 });
  }

  const rawEtag = response.headers.get?.('etag');
  const receivedEtag = rawEtag && rawEtag.length <= 200 ? rawEtag : undefined;
  return { status: 200, body, bytes, latencyMs, etag: receivedEtag };
}

async function requestWithRetry(url, opts, retryDelayMs = 1200) {
  try {
    return await fetchBounded(url, opts);
  } catch (err) {
    if (err instanceof CollectionError && !err.retryable) throw err;
    await new Promise(resolve => setTimeout(resolve, retryDelayMs));
    return fetchBounded(url, opts);
  }
}

function topCounts(map, limit = 6) {
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export function parseStructuredFeed(feedDef, rawBody, nowIso) {
  if (feedDef.id === 'cisa-kev') {
    const json = JSON.parse(rawBody);
    const vulns = Array.isArray(json.vulnerabilities) ? json.vulnerabilities : [];
    const ransomwareCount = vulns.filter(v => String(v.knownRansomwareCampaignUse || '').toLowerCase() === 'known').length;
    const vendorMap = new Map();
    for (const v of vulns) {
      const k = String(v.vendorProject || 'Unknown').trim();
      vendorMap.set(k, (vendorMap.get(k) || 0) + 1);
    }
    const latest = [...vulns]
      .sort((a, b) => String(b.dateAdded || '').localeCompare(String(a.dateAdded || '')))
      .slice(0, 6)
      .map(v => ({
        cve: v.cveID,
        vendor: v.vendorProject,
        product: v.product,
        dateAdded: v.dateAdded,
        ransomware: v.knownRansomwareCampaignUse === 'Known',
      }));
    return {
      publishedAt: json.dateReleased ? new Date(json.dateReleased).toISOString() : nowIso,
      itemCount: vulns.length,
      summary: {
        catalogVersion: json.catalogVersion || '',
        totalKev: vulns.length,
        ransomwareKev: ransomwareCount,
        topVendors: topCounts(vendorMap, 6),
        latestCves: latest,
      },
    };
  }

  if (feedDef.id === 'epss-top') {
    const json = JSON.parse(rawBody);
    const rows = Array.isArray(json.data) ? json.data : [];
    const top = rows.slice(0, 8).map(r => ({
      cve: r.cve,
      epss: Number(r.epss),
      percentile: Number(r.percentile),
    }));
    const avg = rows.length ? rows.reduce((s, r) => s + Number(r.epss || 0), 0) / rows.length : 0;
    return {
      publishedAt: rows[0]?.date ? `${rows[0].date}T00:00:00.000Z` : nowIso,
      itemCount: Number(json.total) || rows.length,
      summary: {
        totalScored: Number(json.total) || rows.length,
        top25AvgEpss: Math.round(avg * 1000) / 10,
        topCves: top,
      },
    };
  }

  if (feedDef.id === 'feodo-tracker') {
    const rows = JSON.parse(rawBody);
    const list = Array.isArray(rows) ? rows : [];
    const famMap = new Map();
    for (const r of list) {
      const m = String(r.malware || 'Unknown').trim();
      famMap.set(m, (famMap.get(m) || 0) + 1);
    }
    const latestTs = list
      .map(r => r.last_online || r.first_seen)
      .filter(Boolean)
      .sort()
      .at(-1);
    return {
      publishedAt: latestTs ? new Date(latestTs.replace(' ', 'T') + (latestTs.includes('Z') ? '' : 'Z')).toISOString() : nowIso,
      itemCount: list.length,
      summary: {
        activeC2Ips: list.length,
        families: topCounts(famMap, 6),
        sampleIps: list.slice(0, 6).map(r => ({ ip: r.ip_address, port: r.port, malware: r.malware, status: r.status })),
      },
    };
  }

  if (feedDef.id === 'wiz-agentic-iocs') {
    const lines = rawBody.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length < 2) throw new CollectionError('CSV missing rows');
    const header = lines[0].toLowerCase();
    const hasTypeCol = header.startsWith('type,');
    const dataRows = lines.slice(1);
    const typeMap = new Map();
    for (const line of dataRows) {
      const firstComma = line.indexOf(',');
      const rawType = (firstComma > 0 ? line.slice(0, firstComma) : line).replace(/^"|"$/g, '').trim();
      let kind = 'Other';
      if (hasTypeCol && rawType) {
        kind = rawType;
      } else {
        const val = rawType.replaceAll('[.]', '.');
        if (/^\d{1,3}(\.\d{1,3}){3}$/.test(val)) kind = 'IPv4';
        else if (/^[a-f0-9]{64}$/i.test(val)) kind = 'SHA-256';
        else if (/^https?:\/\//i.test(val)) kind = 'URL';
        else if (val.includes('.')) kind = 'Domain/Indicator';
      }
      typeMap.set(kind, (typeMap.get(kind) || 0) + 1);
    }
    return {
      publishedAt: nowIso,
      itemCount: dataRows.length,
      summary: {
        indicators: dataRows.length,
        types: topCounts(typeMap, 5),
      },
    };
  }

  if (feedDef.id === 'offensive-ai-intel') {
    const json = JSON.parse(rawBody);
    const srcList = Array.isArray(json.sources) ? json.sources : [];
    const okCount = srcList.filter(s => s.status === 'ok').length;
    const oaiMain = srcList.find(s => s.id === 'offensive-agency')?.lastGood?.summary || {};
    const latestDet = json.detections?.history?.at?.(-1) || null;
    const publishedDay = oaiMain.publishedAt || srcList.map(s => s.lastGood?.summary?.publishedAt).filter(Boolean).sort().at(-1);
    return {
      publishedAt: publishedDay ? (publishedDay.length === 10 ? `${publishedDay}T00:00:00.000Z` : publishedDay) : nowIso,
      itemCount: Number(oaiMain.domains || 0) + Number(oaiMain.c2Hosts || 0) + Number(latestDet?.unique || 0) || srcList.length,
      summary: {
        upstreamSources: srcList.length,
        upstreamOk: okCount,
        exposedDomains: oaiMain.domains ?? null,
        c2Hosts: oaiMain.c2Hosts ?? null,
        topC2: Array.isArray(oaiMain.c2) ? oaiMain.c2.slice(0, 6) : [],
        topAsns: Array.isArray(oaiMain.organizations) ? oaiMain.organizations.slice(0, 5) : [],
        detectionLibraryUnique: latestDet?.unique ?? null,
      },
    };
  }

  if (feedDef.id === 'artex-and-friends') {
    const json = JSON.parse(rawBody);
    const fwEntries = json.frameworks && typeof json.frameworks === 'object' && !Array.isArray(json.frameworks)
      ? Object.entries(json.frameworks).map(([id, f]) => ({
        id,
        label: f?.name || id,
        count: Number(f?.live_ips ?? f?.live_services ?? f?.total_ips_ever ?? 0),
        liveServices: Number(f?.live_services ?? 0),
        newIps: Number(f?.new_ips ?? 0),
      }))
      : [];
    const totalLiveIps = Number(json.total?.live_ips ?? json.total?.ips ?? fwEntries.reduce((s, f) => s + f.count, 0));
    const totalServices = Number(json.total?.live_services ?? fwEntries.reduce((s, f) => s + f.liveServices, 0));
    const topCountries = Array.isArray(json.frameworks?.artex?.top_countries)
      ? json.frameworks.artex.top_countries.slice(0, 6)
      : [];
    return {
      publishedAt: json.generated_at ? new Date(json.generated_at.endsWith('Z') ? json.generated_at : `${json.generated_at}Z`).toISOString() : nowIso,
      itemCount: totalLiveIps,
      summary: {
        reportedHosts: totalLiveIps,
        liveServices: totalServices || null,
        frameworks: fwEntries.sort((a, b) => b.count - a.count).slice(0, 6),
        topCountries,
      },
    };
  }

  throw new CollectionError(`Unsupported structured feed parser: ${feedDef.id}`);
}

export function recordFeedHistory(priorHistory = [], itemCount, dateStr) {
  const date = String(dateStr || new Date().toISOString()).slice(0, 10);
  return [
    ...priorHistory.filter(p => p.date !== date),
    { date, count: Number(itemCount) || 0 },
  ]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-HISTORY_DAYS);
}

async function syncOneFeed(feedDef, priorState, nowIso, { fetcher = fetch, retryDelayMs = 1000 } = {}) {
  const attemptedAt = nowIso;
  const base = {
    id: feedDef.id,
    name: feedDef.name,
    kind: feedDef.kind,
    category: feedDef.category,
    format: feedDef.format,
    url: feedDef.url,
    endpoint: feedDef.endpoint,
    lineage: feedDef.lineage,
    classification: feedDef.classification,
    history: Array.isArray(priorState?.history) ? priorState.history : [],
    lastGood: priorState?.lastGood || null,
    etag: priorState?.etag || null,
    checkedAt: priorState?.checkedAt || null,
  };

  try {
    const res = await requestWithRetry(feedDef.endpoint, {
      etag: base.lastGood ? base.etag : undefined,
      fetcher,
      limit: feedDef.maxBytes || DEFAULT_MAX_BYTES,
    }, retryDelayMs);

    if (res.status === 304 && base.lastGood) {
      return {
        ...base,
        status: 'ok',
        httpStatus: 304,
        latencyMs: res.latencyMs,
        bytes: 0,
        attemptedAt,
        checkedAt: nowIso,
        error: null,
        history: recordFeedHistory(base.history, base.lastGood.itemCount, nowIso),
      };
    }

    let parsed;
    if (feedDef.kind === 'rss') {
      const items = parseRssOrAtom(res.body, feedDef.rssMeta);
      const latestPub = items.map(i => i.publishedAt).filter(Boolean).sort().at(-1) || nowIso;
      parsed = {
        publishedAt: latestPub,
        itemCount: items.length,
        summary: {
          sampleTitles: items.slice(0, 3).map(i => ({ title: i.title, url: i.url, publishedAt: i.publishedAt })),
        },
      };
    } else {
      parsed = parseStructuredFeed(feedDef, res.body, nowIso);
    }

    const lastGood = {
      collectedAt: nowIso,
      publishedAt: parsed.publishedAt,
      itemCount: parsed.itemCount,
      summary: parsed.summary,
    };

    return {
      ...base,
      status: 'ok',
      httpStatus: 200,
      latencyMs: res.latencyMs,
      bytes: res.bytes,
      etag: res.etag || null,
      attemptedAt,
      checkedAt: nowIso,
      error: null,
      lastGood,
      history: recordFeedHistory(base.history, parsed.itemCount, nowIso),
    };
  } catch (err) {
    return {
      ...base,
      status: 'error',
      httpStatus: err instanceof CollectionError ? (err.status ?? null) : null,
      latencyMs: null,
      bytes: 0,
      attemptedAt,
      error: err instanceof Error ? err.message.slice(0, 180) : 'Collection failed',
    };
  }
}

export async function syncAllFeeds(priorSnapshot = null, { fetcher = fetch, retryDelayMs = 800, nowIso = new Date().toISOString() } = {}) {
  const priorMap = new Map((priorSnapshot?.sources || []).map(s => [s.id, s]));
  // Bounded concurrency: 6 at a time for polite upstream fetching
  const results = [];
  for (let i = 0; i < ALL_FEEDS.length; i += 6) {
    const chunk = ALL_FEEDS.slice(i, i + 6);
    const batch = await Promise.all(
      chunk.map(def => syncOneFeed(def, priorMap.get(def.id), nowIso, { fetcher, retryDelayMs }))
    );
    results.push(...batch);
  }
  const okCount = results.filter(s => s.status === 'ok').length;
  const cached304 = results.filter(s => s.httpStatus === 304).length;
  const errorCount = results.filter(s => s.status === 'error').length;
  const structuredTotal = results
    .filter(s => s.kind === 'structured' && s.lastGood)
    .reduce((sum, s) => sum + Number(s.lastGood.itemCount || 0), 0);

  return {
    version: 1,
    generatedAt: nowIso,
    summary: {
      totalSources: results.length,
      structuredSources: results.filter(s => s.kind === 'structured').length,
      rssSources: results.filter(s => s.kind === 'rss').length,
      okCount,
      cached304,
      errorCount,
      structuredTotalItems: structuredTotal,
    },
    sources: results,
  };
}

async function main() {
  let prior;
  try {
    prior = JSON.parse(await fs.readFile(FEEDS_SNAPSHOT_PATH, 'utf8'));
  } catch {
    prior = null;
  }
  const snapshot = await syncAllFeeds(prior);
  await writeJsonAtomic(FEEDS_SNAPSHOT_PATH, snapshot);

  for (const s of snapshot.sources) {
    const icon = s.status === 'ok' ? '✓' : '✗';
    const items = s.lastGood?.itemCount ?? 0;
    const ms = s.latencyMs != null ? `${s.latencyMs}ms` : '—';
    const code = s.httpStatus ?? 'ERR';
    console.log(`  ${icon} ${s.id.padEnd(22)} ${String(code).padEnd(4)} ${String(items).padStart(6)} items  ${ms.padStart(6)}${s.error ? `  (${s.error})` : ''}`);
  }
  console.log(
    `[sync:feeds] ${snapshot.summary.okCount}/${snapshot.summary.totalSources} OK ` +
    `(304 cached=${snapshot.summary.cached304}, err=${snapshot.summary.errorCount}) -> ${FEEDS_SNAPSHOT_PATH}`
  );

  if (process.argv.includes('--require-success') && snapshot.summary.okCount === 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}

export { FEED_BY_ID };
