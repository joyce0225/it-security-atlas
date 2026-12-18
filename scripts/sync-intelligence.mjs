#!/usr/bin/env node
/**
 * Scalable Intelligence Harvester (`npm run sync:intel`)
 *
 * Designed to scale smoothly from 140 -> 500 -> 1,000+ terms without hitting Google Trends 429
 * or GitHub REST API rate limits:
 *   1. Google Trends: Staleness-prioritized rolling budget (`--budget=80 --stale-hours=24`)
 *      Priority 1: missing terms | Priority 2: oldest stale terms | Fresh cached terms reused
 *   2. GitHub REST API: TTL freshness cache (`--repo-ttl-hours=48`) — skips fresh repos
 *   3. Hacker News Algolia: Rolling TTL cache (`--hn-ttl-hours=12`, capped per run)
 *   4. Security & Cloud RSS Feeds: Parallel 8-feed harvester with AbortSignal.timeout
 *
 * Writes `data/snapshots/v1.json` atomically while preserving last-known-good records on transient rate limits.
 */

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO_ROOT, loadModel, loadSnapshot, writeJsonAtomic } from '../kernel/model-loader.mjs';
import { syncAllGoogleTrends } from '../plugins/google-trends-radar/fetcher.mjs';
import { fetchHackerNewsSignals, fetchRssNews } from '../plugins/tech-news-pulse/fetcher.mjs';

function parseNumFlag(argv, name, fallback) {
  const found = argv.find(a => a.startsWith(`--${name}=`));
  if (!found) return fallback;
  const val = Number(found.split('=')[1]);
  return Number.isFinite(val) ? val : fallback;
}

function getGitHubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

async function fetchGitHubRepoMetadata(terms, existingRepoMeta = {}, { repoTtlHours = 48, forceRepos = false } = {}) {
  const token = getGitHubToken();
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'IT-Security-Atlas/3.0',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const uniqueUrls = new Set();
  for (const t of terms) {
    for (const r of t.repos || []) {
      if (r.url) uniqueUrls.add(r.url);
    }
  }

  const nowMs = Date.now();
  const ttlMs = repoTtlHours * 3600_000;
  const repoMeta = { ...existingRepoMeta };
  const broken = [];
  const queue = [];
  let cacheReused = 0;

  for (const url of uniqueUrls) {
    const cached = repoMeta[url];
    const ageMs = cached?.verifiedAt ? (nowMs - Date.parse(cached.verifiedAt)) : Infinity;
    if (!forceRepos && cached && Number.isFinite(ageMs) && ageMs < ttlMs) {
      cacheReused++;
    } else {
      queue.push(url);
    }
  }

  let queriedOk = 0;

  async function worker() {
    while (queue.length > 0) {
      const url = queue.shift();
      const match = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/#?]+)/);
      if (!match) continue;
      const [, owner, repo] = match;
      try {
        const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
          headers,
          signal: AbortSignal.timeout(10000),
        });
        if (res.status === 404) {
          broken.push({ url, status: 404 });
          continue;
        }
        if (!res.ok) continue;
        const j = await res.json();
        repoMeta[url] = {
          stars: Number(j.stargazers_count) || 0,
          language: j.language || null,
          license: j.license?.spdx_id || null,
          archived: Boolean(j.archived),
          pushedAt: j.pushed_at || null,
          verifiedAt: new Date().toISOString(),
        };
        queriedOk++;
      } catch {
        // Keep existing cached metadata if network blips
      }
    }
  }

  await Promise.all(Array.from({ length: 8 }, () => worker()));
  const verifiedTotal = [...uniqueUrls].filter(u => repoMeta[u]?.verifiedAt).length;
  return {
    repoMeta,
    verified: verifiedTotal,
    queried: queriedOk,
    cacheReused,
    total: uniqueUrls.size,
    broken,
  };
}

function selectStaleHnTerms(terms, prevBuzz = {}, { hnTtlHours = 12, maxHnTerms = 90 } = {}) {
  if (hnTtlHours <= 0) return { targetTerms: terms, cacheReused: 0 };
  const nowMs = Date.now();
  const ttlMs = hnTtlHours * 3600_000;
  const stale = [];
  for (const t of terms) {
    const b = prevBuzz[t.id];
    const ageMs = b?.hnUpdatedAt ? (nowMs - Date.parse(b.hnUpdatedAt)) : Infinity;
    if (!b || !Number.isFinite(ageMs) || ageMs >= ttlMs) {
      stale.push({ term: t, ageMs: Number.isFinite(ageMs) ? ageMs : Infinity });
    }
  }
  stale.sort((a, b) => b.ageMs - a.ageMs);
  const picked = maxHnTerms > 0 ? stale.slice(0, maxHnTerms).map(s => s.term) : stale.map(s => s.term);
  return { targetTerms: picked, cacheReused: terms.length - picked.length };
}

async function main() {
  const argv = process.argv.slice(2);
  const skipTrends = argv.includes('--skip-trends');
  const missingOnly = argv.includes('--missing-only');
  const forceRepos = argv.includes('--force-repos');
  const budget = parseNumFlag(argv, 'budget', 0);
  const staleHours = parseNumFlag(argv, 'stale-hours', 0);
  const repoTtlHours = parseNumFlag(argv, 'repo-ttl-hours', 48);
  const hnTtlHours = parseNumFlag(argv, 'hn-ttl-hours', 12);
  const delayMs = Math.max(500, parseNumFlag(argv, 'delay-ms', missingOnly || budget > 0 ? 2200 : 1800));

  const t0 = Date.now();
  const model = await loadModel(REPO_ROOT);
  const previous = await loadSnapshot(REPO_ROOT);
  console.log(`[sync:intel] Loaded ${model.terms.length} terms across ${model.layers.length} layers`);

  const hnPlan = selectStaleHnTerms(model.terms, previous?.buzz || {}, { hnTtlHours, maxHnTerms: 100 });
  console.log(
    `[sync:intel] Scalable sync plan: HN=${hnPlan.targetTerms.length}/${model.terms.length} (cached ${hnPlan.cacheReused}), ` +
    `RepoTTL=${forceRepos ? 'force' : repoTtlHours + 'h'}, Trends=${skipTrends ? 'skip' : missingOnly ? 'missing-only' : budget > 0 ? `rolling(${budget}, stale>=${staleHours}h)` : 'full'}`
  );

  // Run HN + RSS + GitHub metadata in parallel!
  const [hnRes, rssRes, ghRes] = await Promise.all([
    hnPlan.targetTerms.length ? fetchHackerNewsSignals(hnPlan.targetTerms) : Promise.resolve({ buzzByTerm: {}, hnStories: [] }),
    fetchRssNews(model.terms),
    fetchGitHubRepoMetadata(model.terms, previous?.repoMeta || {}, { repoTtlHours, forceRepos }),
  ]);

  console.log(
    `[sync:intel] HN stories: ${hnRes.hnStories.length} | RSS stories: ${rssRes.rssItems.length} | ` +
    `GitHub repos verified: ${ghRes.verified}/${ghRes.total} (live=${ghRes.queried}, cached=${ghRes.cacheReused})`
  );
  if (ghRes.broken.length > 0) {
    console.warn('[sync:intel] WARNING — Broken GitHub repos detected:', ghRes.broken);
  }

  // Merge and deduplicate news (preserve fresh HN stories from previous snapshot within 14d when using HN TTL cache)
  const newsByUrl = new Map();
  const prevHnStories = (previous?.news || []).filter(n => n.category === 'hn');
  for (const item of [...rssRes.rssItems, ...hnRes.hnStories, ...prevHnStories.slice(0, 80)]) {
    if (!newsByUrl.has(item.url)) {
      newsByUrl.set(item.url, item);
    } else {
      const prev = newsByUrl.get(item.url);
      prev.linkedTerms = [...new Set([...(prev.linkedTerms || []), ...(item.linkedTerms || [])])];
      if ((item.points || 0) > (prev.points || 0)) {
        prev.points = item.points;
        prev.hnUrl = item.hnUrl || prev.hnUrl;
      }
    }
  }
  const mergedNews = [...newsByUrl.values()].slice(0, 240);

  // Compute per-term buzz summary (HN + news mentions + top GitHub repo stars)
  const newsCountByTerm = new Map();
  for (const n of mergedNews) {
    for (const tid of n.linkedTerms || []) {
      newsCountByTerm.set(tid, (newsCountByTerm.get(tid) || 0) + 1);
    }
  }
  const nowIso = new Date().toISOString();
  const buzz = {};
  for (const term of model.terms) {
    const freshHn = hnRes.buzzByTerm[term.id];
    const prevHn = previous?.buzz?.[term.id];
    const hn = freshHn
      ? { ...freshHn, hnUpdatedAt: nowIso }
      : (prevHn || { hnHits30d: 0, hnPoints30d: 0, hnUpdatedAt: null });
    const topRepoStars = Math.max(
      0,
      ...(term.repos || []).map(r => ghRes.repoMeta[r.url]?.stars || 0)
    );
    buzz[term.id] = {
      hnHits30d: hn.hnHits30d || 0,
      hnPoints30d: hn.hnPoints30d || 0,
      hnUpdatedAt: hn.hnUpdatedAt || null,
      newsMentions: newsCountByTerm.get(term.id) || 0,
      topRepoStars,
    };
  }

  // Fetch live 3-tier anchored Google Trends with rolling staleness budget
  let trends = previous?.trends || {};
  const existingLiveCount = Object.values(trends).filter(t => t?.source === 'google-trends-live' && t?.timeline?.length >= 20).length;
  let trendStats = { fetchedLive: existingLiveCount, total: model.terms.length, skipped: skipTrends, missingOnly };
  if (!skipTrends) {
    const tr = await syncAllGoogleTrends(model.terms, {
      existingTrends: trends,
      existingCalibration: previous?.sources?.googleTrends?.calibration || null,
      missingOnly,
      staleHours,
      maxTermsPerRun: budget,
      delayMs,
      onProgress: ({ tier, fetchedCount, failedCount, total }) => {
        if (fetchedCount % 8 === 0 || fetchedCount + failedCount === total) {
          console.log(`  [google-trends:${tier}] newlyFetched=${fetchedCount} failed=${failedCount} / ${total}`);
        }
      },
    });
    trends = tr.trends;
    trendStats = tr.stats;
    console.log('[sync:intel] Google Trends summary:', JSON.stringify(trendStats));
  }

  const snapshot = {
    version: 1,
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    scalability: {
      mode: skipTrends ? 'skip-trends' : missingOnly ? 'missing-only' : budget > 0 ? 'rolling-window' : 'full',
      totalTerms: model.terms.length,
      trendsBudgetPerRun: budget || model.terms.length,
      trendsRefreshed: trendStats.newlyFetched || 0,
      trendsCacheReused: trendStats.cacheReused || 0,
      trendsStaleRemaining: trendStats.staleRemaining || 0,
      reposLiveQueried: ghRes.queried,
      reposCacheReused: ghRes.cacheReused,
      hnLiveQueried: hnPlan.targetTerms.length,
      hnCacheReused: hnPlan.cacheReused,
    },
    sources: {
      googleTrends: trendStats,
      rss: rssRes.sourceStatus,
      hn: { stories: mergedNews.filter(n => n.category === 'hn').length },
      github: { verified: ghRes.verified, total: ghRes.total, broken: ghRes.broken },
    },
    trends,
    buzz,
    repoMeta: ghRes.repoMeta,
    news: mergedNews,
  };

  const outPath = process.env.ATLAS_SNAPSHOT_OUTPUT || path.join(REPO_ROOT, 'data', 'snapshots', 'v1.json');
  await writeJsonAtomic(outPath, snapshot);
  console.log(`[sync:intel] Wrote validated snapshot to ${outPath} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

main().catch(err => {
  console.error('[sync:intel] Fatal error:', err);
  process.exit(1);
});
