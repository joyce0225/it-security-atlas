/**
 * First-Principles Composite Heat & Velocity Ranking Engine.
 *
 * Combines 4 independent, transparent signals:
 *   35% Google Trends Relative Search Heat (3-tier anchor-bridged, log-scaled 0..100)
 *   25% Google Trends 90-Day Velocity / Momentum (recent 12 complete weeks vs prior 36 weeks)
 *   25% Community & News Buzz (live HN 30d mentions/points + GitHub ecosystem + Sec/IT RSS)
 *   15% Security-IT Bridge Urgency (active cross-discipline engineering/security friction)
 *
 * Zero external dependencies. Works in Node 22 and Browser.
 */

export const DEFAULT_WEIGHTS = Object.freeze({
  searchHeat: 0.35,
  momentum: 0.25,
  communityBuzz: 0.25,
  bridgeUrgency: 0.15,
});

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Compute 90-day velocity percentage from a 52-week Google Trends self-normalized timeline.
 * Strictly drops the final incomplete partial week to avoid artificial drop-offs.
 */
export function computeVelocityFromTimeline(timeline) {
  if (!Array.isArray(timeline) || timeline.length < 16) {
    return { velocityPct: 0, recentAvg: 0, baselineAvg: 0, peakValue: 0, peakDate: null, currentValue: 0 };
  }
  // Drop trailing partial week
  const complete = timeline.slice(0, -1);
  const recentWindow = complete.slice(-12);
  const baselineWindow = complete.slice(0, Math.max(1, complete.length - 12));

  const avg = arr => arr.reduce((sum, p) => sum + (Number(p.value) || 0), 0) / Math.max(1, arr.length);
  const recentAvg = avg(recentWindow);
  const baselineAvg = avg(baselineWindow);

  let peakValue = -1;
  let peakDate = null;
  for (const pt of complete) {
    if (pt.value >= peakValue) {
      peakValue = pt.value;
      peakDate = pt.date;
    }
  }

  let velocityPct = 0;
  if (baselineAvg < 1 && recentAvg >= 2) {
    velocityPct = 150; // breakout from near-zero baseline
  } else if (baselineAvg >= 1) {
    velocityPct = ((recentAvg - baselineAvg) / baselineAvg) * 100;
  }

  return {
    velocityPct: round1(clamp(velocityPct, -90, 300)),
    recentAvg: round1(recentAvg),
    baselineAvg: round1(baselineAvg),
    peakValue: round1(Math.max(0, peakValue)),
    peakDate,
    currentValue: round1(complete.at(-1)?.value ?? 0),
  };
}

/**
 * Map relative anchored volume (where Kubernetes ≈ 100) onto a 0..100 log-compressed score
 * so niche but vital technologies (e.g. eBPF, SPIFFE) retain meaningful differentiation
 * without being flattened to 0 by mainstream giants (Docker, Python, SQL).
 */
export function normalizeSearchHeat(relativeVolume, maxAnchorVolume = 160) {
  const safe = Math.max(0, Number(relativeVolume) || 0);
  if (safe <= 0) return 8;
  const scaled = (Math.log1p(safe) / Math.log1p(maxAnchorVolume)) * 100;
  return round1(clamp(scaled, 5, 100));
}

/**
 * Map velocityPct (-90%..+300%) onto a 0..100 momentum score (0% steady = 50).
 */
export function normalizeMomentumScore(velocityPct) {
  const v = Number(velocityPct) || 0;
  if (v >= 0) {
    // +100% -> ~92, +200% -> 100
    return round1(clamp(50 + Math.log1p(v / 12) * 20, 50, 100));
  }
  // -50% -> ~22, -90% -> 5
  return round1(clamp(50 + v * 0.55, 5, 50));
}

/**
 * Compute community buzz score (0..100) from Hacker News 30-day mentions/points,
 * linked news items, and top verified GitHub repository star counts.
 */
export function normalizeBuzzScore(buzz = {}) {
  const hnHits = Math.max(0, Number(buzz.hnHits30d) || 0);
  const hnPoints = Math.max(0, Number(buzz.hnPoints30d) || 0);
  const newsMentions = Math.max(0, Number(buzz.newsMentions) || 0);
  const topRepoStars = Math.max(0, Number(buzz.topRepoStars) || 0);

  const hnComponent = clamp((Math.log1p(hnHits) / Math.log1p(120)) * 35 + (Math.log1p(hnPoints) / Math.log1p(4000)) * 30, 0, 65);
  const newsComponent = clamp(newsMentions * 7, 0, 20);
  const repoComponent = clamp((Math.log1p(topRepoStars) / Math.log1p(120000)) * 15, 0, 15);

  return round1(clamp(hnComponent + newsComponent + repoComponent, 5, 100));
}

export function classifyHeatTier(compositeScore, velocityPct) {
  if (velocityPct >= 28 || (compositeScore >= 82 && velocityPct >= 8)) return 'BREAKOUT';
  if (velocityPct >= 10 || compositeScore >= 72) return 'SURGING';
  if (compositeScore >= 58) return 'HOT';
  if (compositeScore >= 42) return 'STEADY';
  return 'EMERGING';
}

/**
 * Compute full transparent ranking breakdown for a single term.
 */
export function scoreTerm(term, trendRecord, buzz = {}, weights = DEFAULT_WEIGHTS) {
  const searchHeat = normalizeSearchHeat(trendRecord?.relativeVolume ?? 0);
  const velocityPct = Number(trendRecord?.velocityPct ?? 0);
  const momentumScore = normalizeMomentumScore(velocityPct);
  const communityBuzz = normalizeBuzzScore(buzz);
  const bridgeUrgency = clamp(Number(term.bridgeUrgency) || 60, 1, 100);

  const composite = round1(
    searchHeat * weights.searchHeat +
    momentumScore * weights.momentum +
    communityBuzz * weights.communityBuzz +
    bridgeUrgency * weights.bridgeUrgency
  );

  const tier = classifyHeatTier(composite, velocityPct);

  return {
    termId: term.id,
    composite,
    tier,
    velocityPct: round1(velocityPct),
    relativeVolume: round1(trendRecord?.relativeVolume ?? 0),
    breakdown: {
      searchHeat,
      momentumScore,
      communityBuzz,
      bridgeUrgency,
    },
  };
}

/**
 * Cross-Sectional Benchmark Detrending for Google Trends.
 *
 * Google Trends expresses values as a share of total Google searches and periodically
 * shifts its global sampling denominator, causing ALL IT terms to step down together.
 * Dividing each week t by the cross-sectional median M(t) across all tracked IT terms
 * cancels global sampling artifacts and reveals true excess momentum (alpha) per technology.
 */
export function detrendTrendsAgainstBenchmark(trendsByTermId = {}) {
  const entries = Object.entries(trendsByTermId)
    .filter(([, rec]) => Array.isArray(rec?.timeline) && rec.timeline.length >= 16);
  if (entries.length < 10) return trendsByTermId;

  const minLen = Math.min(...entries.map(([, r]) => r.timeline.length));
  const completeWeeks = minLen - 1; // exclude trailing incomplete partial week
  if (completeWeeks < 15) return trendsByTermId;

  const weekMedians = [];
  for (let w = 0; w < completeWeeks; w++) {
    const vals = entries.map(([, r]) => Number(r.timeline[w]?.value) || 0).sort((a, b) => a - b);
    weekMedians.push(Math.max(1, vals[Math.floor(vals.length / 2)]));
  }

  const out = { ...trendsByTermId };
  for (const [id, rec] of entries) {
    const ratios = rec.timeline.slice(0, completeWeeks).map((pt, w) => (Number(pt.value) || 0) / weekMedians[w]);
    const maxRatio = Math.max(0.01, ...ratios);
    const detrendedComplete = rec.timeline.slice(0, completeWeeks).map((pt, w) => ({
      date: pt.date,
      value: Math.round((ratios[w] / maxRatio) * 100),
    }));
    // Append trailing partial point so computeVelocityFromTimeline drops it consistently
    const lastPt = rec.timeline[completeWeeks] || rec.timeline.at(-1);
    const detrendedTimeline = [...detrendedComplete, { date: lastPt.date, value: detrendedComplete.at(-1).value }];
    const stats = computeVelocityFromTimeline(detrendedTimeline);

    out[id] = {
      ...rec,
      rawVelocityPct: rec.velocityPct,
      velocityPct: stats.velocityPct,
      recentAvg: stats.recentAvg,
      baselineAvg: stats.baselineAvg,
      peakValue: stats.peakValue,
      peakDate: stats.peakDate,
      currentValue: stats.currentValue,
      benchmarkDetrended: true,
      timeline: detrendedTimeline,
    };
  }
  return out;
}

/**
 * Rank all terms deterministically (tie-breaker: velocityPct desc, then id asc).
 */
export function rankTerms(terms, trendsByTermId = {}, buzzByTermId = {}, weights = DEFAULT_WEIGHTS) {
  const alreadyDetrended = Object.values(trendsByTermId).some(r => r?.benchmarkDetrended);
  const calibratedTrends = alreadyDetrended ? trendsByTermId : detrendTrendsAgainstBenchmark(trendsByTermId);
  const scored = terms.map(term => {
    const score = scoreTerm(term, calibratedTrends[term.id], buzzByTermId[term.id], weights);
    return { term, score };
  });

  scored.sort((a, b) => {
    if (b.score.composite !== a.score.composite) return b.score.composite - a.score.composite;
    if (b.score.velocityPct !== a.score.velocityPct) return b.score.velocityPct - a.score.velocityPct;
    return a.term.id.localeCompare(b.term.id);
  });

  return scored.map((entry, idx) => ({
    rank: idx + 1,
    ...entry.score,
    termId: entry.term.id,
    name: entry.term.name,
    layer: entry.term.layer,
  }));
}

/**
 * Rank live tech & security news items by recency decay, community points, and linked term heat.
 */
export function rankNewsItems(newsItems, termRankMap = new Map(), nowMs = Date.now()) {
  return [...newsItems]
    .map(item => {
      const publishedMs = Date.parse(item.publishedAt) || nowMs;
      const ageHours = Math.max(0.5, (nowMs - publishedMs) / 3600000);
      const recency = 100 / Math.pow(ageHours / 24 + 1, 0.7);
      const pointsBoost = Math.log1p(Math.max(0, Number(item.points) || 0)) * 8;
      const linkedScores = (item.linkedTerms || [])
        .map(tid => termRankMap.get(tid)?.composite ?? 50);
      const avgTermHeat = linkedScores.length
        ? linkedScores.reduce((a, b) => a + b, 0) / linkedScores.length
        : 45;
      const authority = item.category === 'security' ? 12 : item.category === 'hn' ? 10 : 8;
      const trendScore = round1(recency * 0.45 + pointsBoost + avgTermHeat * 0.3 + authority);
      return { ...item, trendScore };
    })
    .sort((a, b) => b.trendScore - a.trendScore);
}
