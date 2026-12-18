/**
 * Pure & Node-RPC Engine for `daily-quest` plugin (`atlasApi: 1`).
 * Zero Node built-in imports so both Node backend RPC & Browser UI share identical deterministic logic.
 *
 * Powers:
 *   1. Deterministic Daily 5-Question Micro-Quest (fresh every UTC calendar day across 140 terms)
 *   2. Streaks, Streak Freezes, XP, Levels & Rank Progression
 *   3. Lightweight SM-2 Spaced Repetition Review Queue ("Due Today")
 *   4. 7-Layer Mastery Rings + 8 Unlockable Achievement Badges
 *   5. Shareable Wordle/Duolingo Emoji Score Card + Weekly Team SaaS Slack/Email Digest
 */

export const RANK_LADDER = [
  { level: 1, minXp: 0, title: 'Packet Novice', icon: '🌱' },
  { level: 2, minXp: 150, title: 'Boundary Scout', icon: '🧭' },
  { level: 3, minXp: 400, title: 'Zero-Trust Ranger', icon: '🛡️' },
  { level: 4, minXp: 800, title: 'Kernel Defender', icon: '⚡' },
  { level: 5, minXp: 1400, title: 'Cloud Sentinel', icon: '🔥' },
  { level: 6, minXp: 2200, title: 'Staff Security Architect', icon: '👑' },
];

export const BADGE_DEFS = [
  { id: 'first-quest', icon: '🔥', name: 'Day One Spark', desc: 'Complete your first Daily Quest', check: p => (p.completedDates?.length || 0) >= 1 },
  { id: 'streak-3', icon: '⚡', name: '3-Day Habit', desc: 'Maintain a 3-day learning streak', check: p => (p.bestStreak || 0) >= 3 },
  { id: 'perfect-5', icon: '💎', name: 'Flawless 5/5', desc: 'Score 5/5 on any Daily Quest without losing a heart', check: p => (p.perfectQuests || 0) >= 1 },
  { id: 'srs-reviewer', icon: '🧠', name: 'Memory Forger', desc: 'Complete 5 Spaced-Repetition reviews', check: p => (p.srsReviews || 0) >= 5 },
  { id: 'xp-500', icon: '🏆', name: '500 XP Club', desc: 'Accumulate 500+ XP across quests & reviews', check: p => (p.xp || 0) >= 500 },
  { id: 'master-10', icon: '📚', name: 'Mechanism Polymath', desc: 'Mark 10+ Atlas terms as Mastered', check: (_p, bms) => Object.values(bms || {}).filter(b => b.mastery === 'mastered').length >= 10 },
  { id: 'ai-guardian', icon: '🤖', name: 'AI Boundary Defender', desc: 'Master 3+ mechanisms in AI & Agents layer', check: (_p, bms, ds) => countLayerMastered('ai-agents', bms, ds) >= 3 },
  { id: 'dual-bilingual', icon: '🌉', name: 'Sec ↔ Eng Bilingual', desc: 'Master terms across 4+ distinct IT layers', check: (_p, bms, ds) => countCoveredLayers(bms, ds) >= 4 },
];

function countLayerMastered(layerId, bookmarks, ds) {
  const layerIds = new Set((ds?.terms || []).filter(t => t.layer === layerId).map(t => t.id));
  return Object.entries(bookmarks || {}).filter(([id, b]) => b.mastery === 'mastered' && layerIds.has(id)).length;
}

function countCoveredLayers(bookmarks, ds) {
  const termLayer = new Map((ds?.terms || []).map(t => [t.id, t.layer]));
  const layers = new Set();
  for (const [id, b] of Object.entries(bookmarks || {})) {
    if (b.mastery === 'mastered' && termLayer.has(id)) layers.add(termLayer.get(id));
  }
  return layers.size;
}

export function getTodayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function shiftDateKey(dateKey, deltaDays) {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/** Deterministic PRNG (Mulberry32) seeded from date string so every user sees today's same Daily Quest */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seedStr) {
  let a = hashString(seedStr) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(items, rng) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createDefaultProgress() {
  return {
    xp: 0,
    streak: 0,
    bestStreak: 0,
    streakFreezes: 1,
    lastCompletedDate: null,
    completedDates: [],
    perfectQuests: 0,
    srsReviews: 0,
    dailyGoalXp: 100,
    todayXp: 0,
    todayDate: getTodayKey(),
    dailyHistory: {}, // dateKey -> { score, total, results: boolean[], xpEarned }
    srs: {}, // termId -> { intervalDays, reps, dueDate, misses }
    roleTrack: 'dual', // dual | security | engineer
  };
}

export function computeLevelInfo(xp = 0) {
  let current = RANK_LADDER[0];
  let next = RANK_LADDER[1] || null;
  for (let i = 0; i < RANK_LADDER.length; i++) {
    if (xp >= RANK_LADDER[i].minXp) {
      current = RANK_LADDER[i];
      next = RANK_LADDER[i + 1] || null;
    }
  }
  const span = next ? Math.max(1, next.minXp - current.minXp) : 1;
  const pct = next ? Math.min(100, Math.round(((xp - current.minXp) / span) * 100)) : 100;
  return {
    ...current,
    xp,
    nextLevelXp: next ? next.minXp : current.minXp,
    xpToNext: next ? Math.max(0, next.minXp - xp) : 0,
    progressPct: pct,
  };
}

/**
 * Generates today's fresh 5-question Duolingo-style micro-quest deterministically from the 140-term model.
 * Mixes 4 distinct question types: Trust Boundary Match, Security Telemetry Pick, Engineer Fix Pick, Glossary Speed Match.
 */
export function generateDailyQuest(ds, dateKey = getTodayKey()) {
  const terms = ds?.terms || [];
  if (terms.length < 8) return { dateKey, questions: [], termOfTheDay: null };

  const rng = makeRng(`it-security-atlas:${dateKey}`);
  const shuffled = seededShuffle(terms, rng);
  const picked = shuffled.slice(0, 5);
  const termOfTheDay = shuffled[5] || picked[0];

  const formats = ['trust-boundary', 'security-abuse', 'engineer-fix', 'glossary-match', 'confused-or-telemetry'];

  const questions = picked.map((target, idx) => {
    const distractors = seededShuffle(
      terms.filter(t => t.id !== target.id && (t.layer === target.layer || rng() > 0.35)),
      rng
    ).slice(0, 3);
    const pool = seededShuffle([target, ...distractors], rng);
    const fmt = formats[idx % formats.length];

    if (fmt === 'trust-boundary') {
      return {
        id: `${dateKey}-q${idx + 1}`,
        type: 'Trust Boundary Match',
        badge: '⚡ FIRST PRINCIPLES',
        termId: target.id,
        layer: target.layer,
        prompt: `Which IT mechanism directly enforces or introduces this trust boundary?`,
        clue: target.firstPrinciples.trustBoundary,
        options: pool.map(t => ({ id: t.id, label: t.name, sub: t.layer })),
        correctId: target.id,
        explanation: `${target.name}: ${target.glossary}`,
      };
    }

    if (fmt === 'security-abuse') {
      return {
        id: `${dateKey}-q${idx + 1}`,
        type: 'SOC Abuse Diagnosis',
        badge: '🛡️ SECURITY LENS',
        termId: target.id,
        layer: target.layer,
        prompt: `A SOC analyst flags this abuse pattern. Which mechanism is under attack?`,
        clue: target.forSecurityAnalysts.abuseModes?.[0] || target.forSecurityAnalysts.attackSurface,
        options: pool.map(t => ({ id: t.id, label: t.name, sub: t.layer })),
        correctId: target.id,
        explanation: `Key telemetry to pull: ${target.forSecurityAnalysts.telemetry?.[0] || 'Control-plane audit logs'}`,
      };
    }

    if (fmt === 'engineer-fix') {
      return {
        id: `${dateKey}-q${idx + 1}`,
        type: 'Engineering Root Fix',
        badge: '🔧 ENGINEER LENS',
        termId: target.id,
        layer: target.layer,
        prompt: `How do you structurally fix this engineering anti-pattern in ${target.name}?`,
        clue: `Anti-pattern: ${target.forEngineers.antiPattern}`,
        options: pool.map(t => ({
          id: t.id,
          label: t.forEngineers.securePattern.slice(0, 145),
          sub: t.id === target.id ? target.layer : t.layer,
        })),
        correctId: target.id,
        explanation: `Hardening rule: ${target.forEngineers.hardeningRules?.[0] || target.forEngineers.securePattern}`,
      };
    }

    if (fmt === 'glossary-match') {
      return {
        id: `${dateKey}-q${idx + 1}`,
        type: '60-Second Glossary Sprint',
        badge: '📖 GLOSSARY',
        termId: target.id,
        layer: target.layer,
        prompt: `Identify the technology from its plain-English first-principles glossary definition:`,
        clue: target.glossary,
        options: pool.map(t => ({ id: t.id, label: t.name, sub: t.layer })),
        correctId: target.id,
        explanation: `Mental model: ${target.firstPrinciples.mentalModel}`,
      };
    }

    // 5th question: telemetry / mental model check
    return {
      id: `${dateKey}-q${idx + 1}`,
      type: 'Detection Signal Match',
      badge: '📡 TELEMETRY',
      termId: target.id,
      layer: target.layer,
      prompt: `Which security telemetry signal best detects abuse of ${target.name}?`,
      clue: `Attack surface: ${target.forSecurityAnalysts.attackSurface}`,
      options: pool.map(t => ({
        id: t.id,
        label: (t.forSecurityAnalysts.telemetry?.[0] || t.forSecurityAnalysts.attackSurface).slice(0, 145),
        sub: t.layer,
      })),
      correctId: target.id,
      explanation: `Ask engineers: ${target.forSecurityAnalysts.questionsForEngineers?.[0] || target.forEngineers.securePattern}`,
    };
  });

  return {
    dateKey,
    questions,
    termOfTheDay: {
      id: termOfTheDay.id,
      name: termOfTheDay.name,
      layer: termOfTheDay.layer,
      glossary: termOfTheDay.glossary,
      trustBoundary: termOfTheDay.firstPrinciples.trustBoundary,
    },
  };
}

/**
 * Apply completion of today's Daily Quest with streak calculation, streak freeze protection,
 * combo XP bonus, and SM-2 scheduling for any missed questions.
 */
export function recordDailyQuestCompletion(prevProgress, { dateKey = getTodayKey(), results = [], missedTermIds = [] }) {
  const p = { ...createDefaultProgress(), ...(prevProgress || {}) };
  const correctCount = results.filter(Boolean).length;
  const total = results.length || 5;
  const alreadyDoneToday = Boolean(p.dailyHistory?.[dateKey]);

  let streak = p.streak || 0;
  let streakFreezes = p.streakFreezes ?? 1;
  const yesterday = shiftDateKey(dateKey, -1);
  const twoDaysAgo = shiftDateKey(dateKey, -2);

  if (!alreadyDoneToday) {
    if (p.lastCompletedDate === yesterday) {
      streak += 1;
    } else if (p.lastCompletedDate === twoDaysAgo && streakFreezes > 0) {
      // Streak Freeze automatically saves a 1-day gap!
      streakFreezes -= 1;
      streak += 1;
    } else if (p.lastCompletedDate === dateKey) {
      // same day
    } else {
      streak = 1;
    }
    // Earn a bonus Streak Freeze every 3-day milestone (capped at 3)
    if (streak > 0 && streak % 3 === 0 && streakFreezes < 3) {
      streakFreezes += 1;
    }
  }

  const baseXp = correctCount * 20;
  const perfectBonus = correctCount === total ? 50 : 0;
  const streakBonus = Math.min(50, streak * 5);
  const xpEarned = alreadyDoneToday ? 0 : baseXp + perfectBonus + streakBonus;

  const completedDates = alreadyDoneToday
    ? (p.completedDates || [])
    : [...new Set([...(p.completedDates || []), dateKey])].sort();

  const nextSrs = { ...(p.srs || {}) };
  for (const tid of missedTermIds) {
    const cur = nextSrs[tid] || { intervalDays: 1, reps: 0, misses: 0 };
    nextSrs[tid] = {
      intervalDays: 1,
      reps: 0,
      misses: (cur.misses || 0) + 1,
      dueDate: dateKey, // Due immediately for reinforcement!
    };
  }

  return {
    ...p,
    xp: (p.xp || 0) + xpEarned,
    streak,
    bestStreak: Math.max(p.bestStreak || 0, streak),
    streakFreezes,
    lastCompletedDate: dateKey,
    completedDates,
    perfectQuests: (p.perfectQuests || 0) + (!alreadyDoneToday && correctCount === total ? 1 : 0),
    todayDate: dateKey,
    todayXp: (p.todayDate === dateKey ? (p.todayXp || 0) : 0) + xpEarned,
    dailyHistory: {
      ...(p.dailyHistory || {}),
      [dateKey]: {
        score: correctCount,
        total,
        results,
        xpEarned,
      },
    },
    srs: nextSrs,
  };
}

/**
 * Lightweight SM-2 Spaced-Repetition update for flashcard reviews (`again` | `good` | `easy`).
 */
export function recordSrsReview(prevProgress, { termId, rating = 'good', dateKey = getTodayKey() }) {
  const p = { ...createDefaultProgress(), ...(prevProgress || {}) };
  const cur = p.srs?.[termId] || { intervalDays: 1, reps: 0, misses: 0 };

  let nextInterval;
  let nextReps = cur.reps || 0;
  let misses = cur.misses || 0;

  if (rating === 'again') {
    nextInterval = 1;
    nextReps = 0;
    misses += 1;
  } else if (rating === 'good') {
    nextReps += 1;
    nextInterval = nextReps === 1 ? 1 : nextReps === 2 ? 3 : Math.min(30, Math.round((cur.intervalDays || 3) * 2.1));
  } else {
    // easy
    nextReps += 2;
    nextInterval = Math.min(45, Math.max(4, Math.round((cur.intervalDays || 2) * 2.8)));
  }

  const xpGain = rating === 'again' ? 5 : 15;
  return {
    ...p,
    xp: (p.xp || 0) + xpGain,
    srsReviews: (p.srsReviews || 0) + 1,
    todayDate: dateKey,
    todayXp: (p.todayDate === dateKey ? (p.todayXp || 0) : 0) + xpGain,
    srs: {
      ...(p.srs || {}),
      [termId]: {
        intervalDays: nextInterval,
        reps: nextReps,
        misses,
        dueDate: shiftDateKey(dateKey, nextInterval),
      },
    },
  };
}

/**
 * Build the prioritized Spaced-Repetition queue ("Due Today") combining missed quiz items,
 * `learning` bookmarks, and top surging mechanisms not yet mastered.
 */
export function getReviewQueue(ds, progress, bookmarks = {}, dateKey = getTodayKey(), limit = 8) {
  const srs = progress?.srs || {};
  const due = [];
  const seen = new Set();

  // 1. Explicitly due SRS terms (missed in Daily Quest or scheduled today/overdue)
  for (const [termId, state] of Object.entries(srs)) {
    if (!state.dueDate || state.dueDate <= dateKey) {
      const term = (ds?.terms || []).find(t => t.id === termId);
      if (term) {
        due.push({ term, reason: state.misses > 0 ? `Missed ${state.misses}x · Reinforce` : 'Scheduled Review', state });
        seen.add(termId);
      }
    }
  }

  // 2. User-bookmarked `learning` terms
  for (const [termId, bm] of Object.entries(bookmarks || {})) {
    if (bm.mastery === 'learning' && !seen.has(termId)) {
      const term = (ds?.terms || []).find(t => t.id === termId);
      if (term) {
        due.push({ term, reason: 'In Progress Bookmark', state: srs[termId] || { intervalDays: 1, reps: 0 } });
        seen.add(termId);
      }
    }
  }

  // 3. Fill remaining slots with top rising ranked terms not yet mastered
  for (const r of ds?.rankings || []) {
    if (due.length >= limit) break;
    if (seen.has(r.termId) || bookmarks?.[r.termId]?.mastery === 'mastered') continue;
    const term = (ds?.terms || []).find(t => t.id === r.termId);
    if (term) {
      due.push({ term, reason: `#${r.rank} ${r.tier} Priority`, state: srs[r.termId] || { intervalDays: 1, reps: 0 } });
      seen.add(r.termId);
    }
  }

  return due.slice(0, limit);
}

/**
 * Build shareable Wordle/Duolingo emoji score card for Slack, X, or LinkedIn!
 */
export function buildShareCard({ dateKey, results = [], streak = 1, xpEarned = 100, rankTitle = 'Packet Novice' }) {
  const grid = results.map(ok => (ok ? '🟩' : '🟥')).join('');
  const score = results.filter(Boolean).length;
  return [
    `🔥 IT & Security Atlas — Daily Quest (${dateKey})`,
    `${grid} ${score}/${results.length} · 🔥 ${streak}-Day Streak · ⚡ +${xpEarned} XP (${rankTitle})`,
    `Play today's 3-min Sec↔Eng drill: https://joyce0225.github.io/it-security-atlas/#view=daily-quest`,
  ].join('\n');
}

/**
 * Build a ready-to-paste Weekly Team Slack / Teams / Email Digest (SaaS Team Retention Hook!).
 */
export function buildWeeklyTeamDigest(ds, dateKey = getTodayKey()) {
  const topBreakouts = (ds?.rankings || []).slice(0, 3);
  const quest = generateDailyQuest(ds, dateKey);
  const q1 = quest.questions[0];
  const totd = quest.termOfTheDay;

  return [
    `🛡️ *IT & Security Atlas — Weekly Team Briefing (${dateKey})*`,
    '',
    `*🔥 Top 3 Rising Technologies This Week (Live Google Trends + HN):*`,
    ...topBreakouts.map((r, i) => `${i + 1}. *${r.name}* — Score ${r.composite}/100 (${r.tier}, 90d vel ${r.velocityPct >= 0 ? '+' : ''}${r.velocityPct}%)`),
    '',
    totd ? `*🎯 Mechanism of the Day: ${totd.name}*` : '',
    totd ? `• Plain English: ${totd.glossary}` : '',
    totd ? `• Trust Boundary: ${totd.trustBoundary}` : '',
    '',
    q1 ? `*⚡ 60-Second Team Slack Poll (${q1.badge}):*` : '',
    q1 ? `${q1.prompt}\n> "${q1.clue}"` : '',
    ...(q1 ? q1.options.map((o, i) => `  ${String.fromCharCode(65 + i)}) ${o.label}`) : []),
    '',
    `👉 Take today's 5-question Daily Quest & protect your streak: https://joyce0225.github.io/it-security-atlas/#view=daily-quest`,
  ].filter(Boolean).join('\n');
}

/**
 * Compute per-layer mastery rings and an overall Security ↔ Engineering Readiness Score (0..100).
 */
export function computeReadinessStats(ds, progress, bookmarks = {}) {
  const layers = (ds?.layers || []).map(l => {
    const terms = (ds?.terms || []).filter(t => t.layer === l.id);
    const mastered = terms.filter(t => bookmarks?.[t.id]?.mastery === 'mastered').length;
    const learning = terms.filter(t => bookmarks?.[t.id]?.mastery === 'learning').length;
    const pct = terms.length ? Math.round(((mastered + learning * 0.35) / terms.length) * 100) : 0;
    return {
      id: l.id,
      order: l.order,
      shortName: l.shortName,
      color: l.colorDark,
      total: terms.length,
      mastered,
      learning,
      pct,
    };
  });

  const badges = BADGE_DEFS.map(b => ({
    id: b.id,
    icon: b.icon,
    name: b.name,
    desc: b.desc,
    unlocked: Boolean(b.check(progress || {}, bookmarks, ds)),
  }));

  const avgLayerPct = layers.length ? layers.reduce((s, l) => s + l.pct, 0) / layers.length : 0;
  const streakPts = Math.min(25, (progress?.streak || 0) * 5);
  const xpPts = Math.min(25, Math.round(((progress?.xp || 0) / 600) * 25));
  const readinessScore = Math.min(100, Math.round(avgLayerPct * 0.5 + streakPts + xpPts));

  return { layers, badges, readinessScore };
}

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');
      const dateKey = args.dateKey || getTodayKey();

      if (method === 'dailyQuest') {
        return generateDailyQuest(ds, dateKey);
      }

      if (method === 'weeklyDigest') {
        return { dateKey, markdown: buildWeeklyTeamDigest(ds, dateKey) };
      }

      if (method === 'readiness') {
        return computeReadinessStats(ds, args.progress || createDefaultProgress(), args.bookmarks || {});
      }

      if (method === 'reviewQueue') {
        return getReviewQueue(ds, args.progress || createDefaultProgress(), args.bookmarks || {}, dateKey, args.limit || 8);
      }

      throw new Error(`Unknown method on daily-quest: ${method}`);
    },
    dispose() {},
  };
}
