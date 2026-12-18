/**
 * Live Google Trends Fetcher with 3-Tier Anchor Bridging.
 *
 * Why 3-Tier Anchor Bridging?
 * Google Trends returns integer 0..100 values normalized to the peak within each query.
 * Comparing "eBPF" directly against "Kubernetes" quantizes "eBPF" to 0..3 and destroys
 * curve precision. Instead we bridge 3 tiers:
 *   Tier High  -> anchored against "Kubernetes" (scale = 100)
 *   Tier Mid   -> anchored against "Zero Trust" (ratio calibrated vs "Kubernetes")
 *   Tier Niche -> anchored against "eBPF"       (ratio calibrated vs "Zero Trust")
 *
 * Every term ALSO retains its own full-precision 0..100 normalized 52-week shape
 * so sparklines and 90-day velocity calculations are accurate for both mainstream and niche tech.
 *
 * Zero external dependencies — pure Node 22 fetch + AbortSignal.timeout.
 */

import { computeVelocityFromTimeline } from '../../kernel/ranking.mjs';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function stripXssiPrefix(text) {
  const idx = text.indexOf('{');
  if (idx === -1) throw new Error('Unexpected Google Trends response format');
  return JSON.parse(text.slice(idx));
}

export async function createGoogleTrendsSession(request = fetch) {
  const res = await request('https://trends.google.com/trends/?geo=US', {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    signal: AbortSignal.timeout(15000),
  });
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [];
  const cookieHeader = setCookies.map(c => c.split(';')[0]).join('; ');
  return { cookieHeader, request };
}

/**
 * Fetch 52-week multi-keyword timeline (1 to 5 keywords) from Google Trends API.
 */
export async function fetchMultilineBatch(session, keywords, { geo = '', time = 'today 12-m', retries = 3, retryBaseMs = 3500 } = {}) {
  const reqPayload = JSON.stringify({
    comparisonItem: keywords.map(keyword => ({ keyword, geo, time })),
    category: 0,
    property: '',
  });

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const exploreUrl = `https://trends.google.com/trends/api/explore?hl=en-US&tz=0&req=${encodeURIComponent(reqPayload)}`;
      const r1 = await session.request(exploreUrl, {
        headers: {
          'User-Agent': UA,
          Cookie: session.cookieHeader,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15000),
      });

      if (r1.status === 429) {
        const waitMs = retryBaseMs * attempt + (retryBaseMs > 0 ? Math.floor(Math.random() * 1500) : 0);
        if (waitMs > 0) await sleep(waitMs);
        // Refresh cookie on rate limit
        const refreshed = await createGoogleTrendsSession(session.request);
        session.cookieHeader = refreshed.cookieHeader;
        continue;
      }
      if (!r1.ok) throw new Error(`Google Trends explore HTTP ${r1.status}`);

      const exploreJson = stripXssiPrefix(await r1.text());
      const tsWidget = exploreJson.widgets?.find(w => w.id === 'TIMESERIES');
      if (!tsWidget) throw new Error('TIMESERIES widget missing in explore response');

      const multiUrl = `https://trends.google.com/trends/api/widgetdata/multiline?hl=en-US&tz=0&req=${encodeURIComponent(JSON.stringify(tsWidget.request))}&token=${encodeURIComponent(tsWidget.token)}`;
      const r2 = await session.request(multiUrl, {
        headers: {
          'User-Agent': UA,
          Cookie: session.cookieHeader,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15000),
      });
      if (r2.status === 429) {
        if (retryBaseMs > 0) await sleep(retryBaseMs * attempt);
        continue;
      }
      if (!r2.ok) throw new Error(`Google Trends multiline HTTP ${r2.status}`);

      const multiJson = stripXssiPrefix(await r2.text());
      const rawPoints = multiJson.default?.timelineData || [];
      if (rawPoints.length === 0) {
        throw new Error('Empty timelineData returned from Google Trends');
      }

      const seriesByKeyword = {};
      for (let idx = 0; idx < keywords.length; idx++) {
        const kw = keywords[idx];
        const points = rawPoints.map(pt => ({
          date: new Date(Number(pt.time) * 1000).toISOString().slice(0, 10),
          value: Number(pt.value?.[idx] ?? 0),
        }));
        seriesByKeyword[kw] = points;
      }

      return { ok: true, seriesByKeyword };
    } catch (err) {
      if (attempt === retries) {
        return { ok: false, error: err.message, seriesByKeyword: {} };
      }
      if (retryBaseMs > 0) await sleep(Math.round(retryBaseMs * 0.5) * attempt);
    }
  }
  return { ok: false, error: 'Exhausted retries', seriesByKeyword: {} };
}

function meanComplete(points) {
  if (!points || points.length < 2) return 0;
  const complete = points.slice(0, -1);
  return complete.reduce((s, p) => s + p.value, 0) / complete.length;
}

function normalizeToSelf100(points) {
  const max = Math.max(1, ...points.map(p => p.value));
  return points.map(p => ({
    date: p.date,
    value: Math.round((p.value / max) * 100),
  }));
}

/**
 * Sync live Google Trends using 3-tier anchor bridging with scalable staleness prioritization:
 *   - Priority 1: missing terms (never fetched or incomplete timeline)
 *   - Priority 2: stale terms whose `fetchedAt` is older than `staleHours` (oldest first)
 *   - Capped at `maxTermsPerRun` (e.g. 80 terms = 20 batches) so 500–1,000+ term catalogs never hit IP 429 walls.
 */
export async function syncAllGoogleTrends(terms, {
  existingTrends = {},
  existingCalibration = null,
  missingOnly = false,
  staleHours = 0,
  maxTermsPerRun = 0,
  request = fetch,
  delayMs = 1100,
  retryBaseMs = 3500,
  onProgress = null,
} = {}) {
  const results = { ...existingTrends };
  const nowMs = Date.now();
  const staleThresholdMs = staleHours > 0 ? staleHours * 3600_000 : 0;

  const isLiveValid = cur => Boolean(cur && Array.isArray(cur.timeline) && cur.timeline.length >= 20 && cur.source === 'google-trends-live');

  let candidates;
  if (missingOnly) {
    candidates = terms.filter(t => !isLiveValid(results[t.id]));
  } else if (staleThresholdMs > 0) {
    const missing = [];
    const stale = [];
    for (const t of terms) {
      const cur = results[t.id];
      if (!isLiveValid(cur)) {
        missing.push(t);
      } else {
        const ageMs = cur.fetchedAt ? (nowMs - Date.parse(cur.fetchedAt)) : Infinity;
        if (!Number.isFinite(ageMs) || ageMs >= staleThresholdMs) {
          stale.push({ term: t, ageMs: Number.isFinite(ageMs) ? ageMs : Infinity });
        }
      }
    }
    stale.sort((a, b) => b.ageMs - a.ageMs);
    candidates = [...missing, ...stale.map(s => s.term)];
  } else {
    candidates = [...terms];
  }

  const targetTerms = maxTermsPerRun > 0 ? candidates.slice(0, maxTermsPerRun) : candidates;
  const cacheReused = terms.length - targetTerms.length;

  const ANCHOR_HIGH = 'Kubernetes';
  const ANCHOR_MID = 'Zero Trust';
  const ANCHOR_NICHE = 'eBPF';

  let midToHighRatio = existingCalibration?.midToHighRatio || 0.22;
  let nicheToMidRatio = existingCalibration?.nicheToMidRatio || 0.14;

  if (targetTerms.length === 0) {
    const totalLive = terms.filter(t => isLiveValid(results[t.id])).length;
    return {
      trends: results,
      stats: {
        total: terms.length,
        fetchedLive: totalLive,
        newlyFetched: 0,
        cacheReused,
        staleRemaining: 0,
        failed: 0,
        missingOnly,
        calibration: {
          anchorHigh: ANCHOR_HIGH,
          anchorMid: ANCHOR_MID,
          anchorNiche: ANCHOR_NICHE,
          midToHighRatio,
          nicheToMidRatio,
        },
      },
    };
  }

  const session = await createGoogleTrendsSession(request);

  // Step 1: Calibrate tier bridges unless reusing fresh calibration during partial backfill/rolling pass
  if ((!missingOnly && staleThresholdMs === 0) || !existingCalibration?.midToHighRatio) {
    const cal1 = await fetchMultilineBatch(session, [ANCHOR_HIGH, ANCHOR_MID], { retryBaseMs });
    if (cal1.ok) {
      const hMean = Math.max(1, meanComplete(cal1.seriesByKeyword[ANCHOR_HIGH]));
      const mMean = meanComplete(cal1.seriesByKeyword[ANCHOR_MID]);
      if (mMean > 0) midToHighRatio = mMean / hMean;
    }
    if (delayMs > 0) await sleep(delayMs);

    const cal2 = await fetchMultilineBatch(session, [ANCHOR_MID, ANCHOR_NICHE], { retryBaseMs });
    if (cal2.ok) {
      const mMean = Math.max(1, meanComplete(cal2.seriesByKeyword[ANCHOR_MID]));
      const nMean = meanComplete(cal2.seriesByKeyword[ANCHOR_NICHE]);
      if (nMean > 0) nicheToMidRatio = nMean / mMean;
    }
    if (delayMs > 0) await sleep(delayMs);
  }

  const tierAnchor = {
    anchor: { kw: ANCHOR_HIGH, scaleVsHigh: 1.0 },
    high: { kw: ANCHOR_HIGH, scaleVsHigh: 1.0 },
    mid: { kw: ANCHOR_MID, scaleVsHigh: midToHighRatio },
    niche: { kw: ANCHOR_NICHE, scaleVsHigh: midToHighRatio * nicheToMidRatio },
  };

  // Group target terms by trendTier so peers share a comparable scale without quantization collapse
  const groups = { high: [], mid: [], niche: [] };
  for (const term of targetTerms) {
    const tier = term.trendTier === 'anchor' ? 'high' : (groups[term.trendTier] ? term.trendTier : 'mid');
    groups[tier].push(term);
  }

  let fetchedCount = 0;
  let failedCount = 0;
  let consecutiveBatchFailures = 0;
  let circuitBroken = false;

  for (const [tierKey, tierTerms] of Object.entries(groups)) {
    if (circuitBroken) break;
    const { kw: anchorKw, scaleVsHigh } = tierAnchor[tierKey];
    // Batch up to 4 terms + 1 tier anchor = 5 keywords per Google Trends request
    for (let i = 0; i < tierTerms.length; i += 4) {
      if (circuitBroken) break;
      const batchTerms = tierTerms.slice(i, i + 4);
      const batchKeywords = [anchorKw];
      for (const t of batchTerms) {
        if (!batchKeywords.includes(t.trendKeyword)) batchKeywords.push(t.trendKeyword);
      }

      const res = await fetchMultilineBatch(session, batchKeywords, { retryBaseMs });
      if (res.ok) {
        consecutiveBatchFailures = 0;
        const anchorSeries = res.seriesByKeyword[anchorKw];
        const anchorMean = Math.max(0.5, meanComplete(anchorSeries));

        for (const t of batchTerms) {
          const rawSeries = res.seriesByKeyword[t.trendKeyword];
          if (!rawSeries || rawSeries.length < 12) {
            failedCount++;
            continue;
          }
          const termMean = meanComplete(rawSeries);
          // Relative volume normalized so Kubernetes ≈ 100
          const relativeVolume = Math.round((termMean / anchorMean) * scaleVsHigh * 100 * 10) / 10;
          const selfTimeline = normalizeToSelf100(rawSeries);
          const velocity = computeVelocityFromTimeline(selfTimeline);

          results[t.id] = {
            keyword: t.trendKeyword,
            tier: tierKey,
            anchor: anchorKw,
            source: 'google-trends-live',
            fetchedAt: new Date().toISOString(),
            relativeVolume: Math.max(0.5, relativeVolume),
            velocityPct: velocity.velocityPct,
            recentAvg: velocity.recentAvg,
            baselineAvg: velocity.baselineAvg,
            peakValue: velocity.peakValue,
            peakDate: velocity.peakDate,
            currentValue: velocity.currentValue,
            timeline: selfTimeline,
          };
          fetchedCount++;
        }
      } else {
        failedCount += batchTerms.length;
        consecutiveBatchFailures++;
        if (consecutiveBatchFailures >= 2) {
          circuitBroken = true;
        }
      }

      if (typeof onProgress === 'function') {
        onProgress({ tier: tierKey, fetchedCount, failedCount, total: targetTerms.length, circuitBroken });
      }
      if (!circuitBroken && delayMs > 0) await sleep(delayMs);
    }
  }

  const totalLive = terms.filter(t => results[t.id]?.source === 'google-trends-live' && results[t.id]?.timeline?.length >= 20).length;

  return {
    trends: results,
    stats: {
      total: terms.length,
      fetchedLive: totalLive,
      newlyFetched: fetchedCount,
      cacheReused,
      staleRemaining: Math.max(0, candidates.length - targetTerms.length),
      failed: failedCount,
      missingOnly,
      circuitBroken,
      calibration: {
        anchorHigh: ANCHOR_HIGH,
        anchorMid: ANCHOR_MID,
        anchorNiche: ANCHOR_NICHE,
        midToHighRatio: Math.round(midToHighRatio * 1000) / 1000,
        nicheToMidRatio: Math.round(nicheToMidRatio * 1000) / 1000,
      },
    },
  };
}
