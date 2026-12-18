#!/usr/bin/env node
/**
 * Master Intelligence Harvester (`npm run sync:intel`)
 * Modeled after Javis603/token-monitor's `scripts/update-model-intelligence.mjs`.
 *
 * Pulls live signals from 4 independent public sources:
 *   1. Google Trends (3-tier anchor-bridged 52-week time series for all 105 terms)
 *   2. Hacker News Algolia API (30-day mentions, upvotes & top front-page stories)
 *   3. Security & Cloud Engineering RSS Feeds (BleepingComputer, THN, Krebs, CISA, Cloudflare, CNCF, Trail of Bits, AWS)
 *   4. GitHub REST API (live star counts, primary language, license & existence check for every referenced repo)
 *
 * Writes `data/snapshots/v1.json` atomically while preserving last-known-good records on transient rate limits.
 */

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO_ROOT, loadModel, loadSnapshot, writeJsonAtomic } from '../kernel/model-loader.mjs';
import { syncAllGoogleTrends } from '../plugins/google-trends-radar/fetcher.mjs';
import { fetchHackerNewsSignals, fetchRssNews } from '../plugins/tech-news-pulse/fetcher.mjs';

function getGitHubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

async function fetchGitHubRepoMetadata(terms, existingRepoMeta = {}) {
  const token = getGitHubToken();
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'IT-Security-Atlas/1.0',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const uniqueUrls = new Set();
  for (const t of terms) {
    for (const r of t.repos || []) {
      if (r.url) uniqueUrls.add(r.url);
    }
  }

  const repoMeta = { ...existingRepoMeta };
  const broken = [];
  const queue = [...uniqueUrls];
  let verified = 0;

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
        verified++;
      } catch {
        // Keep existing cached metadata if network blips
      }
    }
  }

  await Promise.all(Array.from({ length: 8 }, () => worker()));
  return { repoMeta, verified, total: uniqueUrls.size, broken };
}

async function main() {
  const skipTrends = process.argv.includes('--skip-trends');
  const missingOnly = process.argv.includes('--missing-only');
  const delayArg = process.argv.find(a => a.startsWith('--delay-ms='));
  const delayMs = delayArg ? Math.max(500, Number(delayArg.split('=')[1]) || 1800) : (missingOnly ? 2200 : 1600);
  const t0 = Date.now();
  const model = await loadModel(REPO_ROOT);
  const previous = await loadSnapshot(REPO_ROOT);
  console.log(`[sync:intel] Loaded ${model.terms.length} terms across ${model.layers.length} layers`);

  // Run HN + RSS + GitHub metadata in parallel!
  console.log('[sync:intel] Fetching Hacker News 30d signals, Security/Tech RSS feeds, and GitHub repo metadata...');
  const [hnRes, rssRes, ghRes] = await Promise.all([
    fetchHackerNewsSignals(model.terms),
    fetchRssNews(model.terms),
    fetchGitHubRepoMetadata(model.terms, previous?.repoMeta || {}),
  ]);

  console.log(`[sync:intel] HN stories: ${hnRes.hnStories.length} | RSS stories: ${rssRes.rssItems.length} | GitHub repos verified: ${ghRes.verified}/${ghRes.total}`);
  if (ghRes.broken.length > 0) {
    console.warn('[sync:intel] WARNING — Broken GitHub repos detected:', ghRes.broken);
  }

  // Merge and deduplicate news
  const newsByUrl = new Map();
  for (const item of [...rssRes.rssItems, ...hnRes.hnStories]) {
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
  const mergedNews = [...newsByUrl.values()];

  // Compute per-term buzz summary (HN + news mentions + top GitHub repo stars)
  const newsCountByTerm = new Map();
  for (const n of mergedNews) {
    for (const tid of n.linkedTerms || []) {
      newsCountByTerm.set(tid, (newsCountByTerm.get(tid) || 0) + 1);
    }
  }
  const buzz = {};
  for (const term of model.terms) {
    const hn = hnRes.buzzByTerm[term.id] || previous?.buzz?.[term.id] || { hnHits30d: 0, hnPoints30d: 0 };
    const topRepoStars = Math.max(
      0,
      ...(term.repos || []).map(r => ghRes.repoMeta[r.url]?.stars || 0)
    );
    buzz[term.id] = {
      hnHits30d: hn.hnHits30d || 0,
      hnPoints30d: hn.hnPoints30d || 0,
      newsMentions: newsCountByTerm.get(term.id) || 0,
      topRepoStars,
    };
  }

  // Fetch live 3-tier anchored Google Trends
  let trends = previous?.trends || {};
  const existingLiveCount = Object.values(trends).filter(t => t?.source === 'google-trends-live' && t?.timeline?.length >= 20).length;
  let trendStats = { fetchedLive: existingLiveCount, total: model.terms.length, skipped: skipTrends, missingOnly };
  if (!skipTrends) {
    console.log(`[sync:intel] Fetching live 52-week Google Trends (${missingOnly ? 'missing-only backfill' : 'full 3-tier anchor bridge'}, delay=${delayMs}ms)...`);
    const tr = await syncAllGoogleTrends(model.terms, {
      existingTrends: trends,
      existingCalibration: previous?.sources?.googleTrends?.calibration || null,
      missingOnly,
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
    sources: {
      googleTrends: trendStats,
      rss: rssRes.sourceStatus,
      hn: { stories: hnRes.hnStories.length },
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
