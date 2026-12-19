/**
 * Pure & Node-RPC Engine for `daily-quest` plugin (`atlasApi: 1`).
 * Zero Node built-in imports so both Node backend RPC & Browser UI share identical deterministic logic.
 *
 * Powers:
 *   1. Deterministic Daily 5-Question Micro-Quest (fresh every local calendar day, with roleTrack prioritization)
 *   2. Streaks, Streak Freezes, XP, Levels & Rank Progression
 *   3. Lightweight SM-2 Spaced Repetition Review Queue ("Due Today")
 *   4. 7-Layer Mastery Rings + 8 Unlockable Achievement Badges
 *   5. Shareable Wordle/Duolingo Emoji Score Card + Weekly Team SaaS Slack/Email Digest
 */

export const ROLE_TRACKS = [
  { id: 'dual', label: 'All Tracks', icon: '🌐', desc: 'Balanced across all 7 IT & Security layers' },
  { id: 'soc', label: 'SOC / Security', icon: '🛡️', desc: 'Threat detection, telemetry, SIEM/SOAR, IR & abuse patterns' },
  { id: 'appsec', label: 'AppSec / Eng', icon: '🔧', desc: 'API authz, OAuth/JWT, SSRF, XSS, AI guardrails & secure patterns' },
  { id: 'fi-grc', label: 'FI / GRC & Audit', icon: '🏦', desc: 'HKMA, MAS, DORA, PCI-DSS, SWIFT, HSM, OSCAL, PII & cyber vaults' },
  { id: 'cloud-sre', label: 'Cloud / SRE', icon: '☁️', desc: 'Kubernetes, eBPF, Terraform, PostgreSQL WAL/PITR, DR & resilience' },
];

const VALID_ROLE_TRACKS = new Set(ROLE_TRACKS.map(t => t.id));

const ROLE_TRACK_PATTERNS = {
  soc: {
    layers: new Set(['app-observability-secops', 'network-transport', 'identity-crypto']),
    regex: /\b(soc|siem|soar|edr|xdr|sigma|yara|mitre|threat|forensic|incident|phishing|ransomware|deception|canary|bloodhound|packet|zeek|suricata|osquery|wazuh|tetragon|falco|purple|triage|detection|easm|adcs|kerberos)\b/i,
  },
  appsec: {
    layers: new Set(['app-observability-secops', 'ai-agents', 'identity-crypto']),
    regex: /\b(owasp|bola|idor|ssrf|xss|csrf|jwt|oauth|oidc|graphql|rest|openapi|smuggling|deserialization|sast|dast|sca|sbom|vex|devsecops|prompt-injection|mcp|guardrails|browser|csp|rust|memory-safety|api-gateway|shadow-drift|bug-bounty|supply-chain|sigstore)\b/i,
  },
  'fi-grc': {
    layers: new Set(['identity-crypto', 'data-storage', 'app-observability-secops']),
    regex: /\b(hkma|mas|dora|hkia|pci|swift|iso\s*27001|nist|oscal|sox|pdpo|hipaa|fapi|hsm|fips|tokenization|pii|dlp|dspm|compliance|audit|grc|governance|insurance|banking|payment|ledger|backup|airgap|ransomware|resilience|lineage|mrm|kyc|aml|ftc|pra|apra|tr31|3ds|fhir|mft|bordereaux|sod|tlpt)\b/i,
  },
  'cloud-sre': {
    layers: new Set(['cloud-supply-chain', 'compute-execution', 'data-storage', 'network-transport']),
    regex: /\b(kubernetes|k8s|container|terraform|gitops|cilium|ebpf|istio|service-mesh|sre|chaos|resilience|wal|pitr|backup|autoscaling|karpenter|finops|kubecost|cloud|microvm|gvisor|kata|sandbox|cgroups|kafka|nats|redis|postgres|postgresql|dr|active-active|landing-zone|crossplane|talos|nix|buildkit|opentelemetry)\b/i,
  },
};

export function normalizeRoleTrack(track) {
  if (track === 'all' || !track) return 'dual';
  if (track === 'security') return 'soc';
  if (track === 'engineer') return 'appsec';
  return VALID_ROLE_TRACKS.has(track) ? track : 'dual';
}

export function matchesRoleTrack(term, roleTrack = 'dual') {
  const track = normalizeRoleTrack(roleTrack);
  if (track === 'dual') return true;
  const spec = ROLE_TRACK_PATTERNS[track];
  if (!spec || !term) return true;
  const haystack = [
    term.id,
    term.name,
    term.glossary,
    ...(term.tags || []),
    ...(term.aliases || []),
    ...(term.forSecurityAnalysts?.frameworks || []),
    term.forSecurityAnalysts?.attackSurface || '',
  ].join(' ');
  if (spec.regex.test(haystack)) return true;
  return spec.layers.has(term.layer) && track !== 'fi-grc';
}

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

/**
 * Compute YYYY-MM-DD date key in the user's LOCAL timezone (preventing HKT/SGT 08:00 streak breaks).
 * Pass a specific Date or use explicit dateKey overrides for deterministic tests.
 */
export function getTodayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftDateKey(dateKey, deltaDays) {
  const [y, m, day] = String(dateKey).split('-').map(Number);
  const d = new Date(Date.UTC(y || 1970, (m || 1) - 1, (day || 1) + deltaDays));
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
    badges: [],
    perfectQuests: 0,
    srsReviews: 0,
    dailyGoalXp: 100,
    todayXp: 0,
    todayDate: getTodayKey(),
    dailyHistory: {}, // dateKey -> { score, total, results: boolean[], xpEarned }
    srs: {}, // termId -> { intervalDays, reps, dueDate, misses }
    roleTrack: 'dual', // dual | soc | appsec | fi-grc | cloud-sre
  };
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Safely sanitize and restore a portable Progress Sync JSON object.
 * Preserves completedDates (with legacy completedDays fallback), badges, xp, streak,
 * streakFreezes (preserving 0 accurately!), dailyHistory, srs history, and roleTrack.
 */
export function sanitizeRestoredProgress(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Sync payload must be a JSON object');
  }
  const base = createDefaultProgress();
  const streak = Math.max(0, Math.min(3650, Math.floor(Number(parsed.streak) || 0)));
  const bestStreak = Math.max(streak, Math.min(3650, Math.floor(Number(parsed.bestStreak) || 0)));

  const rawFreeze = parsed.streakFreezes !== undefined ? parsed.streakFreezes : parsed.freezes;
  const parsedFreeze = Number(rawFreeze);
  const streakFreezes = rawFreeze !== undefined && Number.isFinite(parsedFreeze)
    ? Math.max(0, Math.min(5, Math.floor(parsedFreeze)))
    : base.streakFreezes;

  const rawDates = Array.isArray(parsed.completedDates)
    ? parsed.completedDates
    : (Array.isArray(parsed.completedDays) ? parsed.completedDays : []);
  const completedDates = [...new Set(
    rawDates
      .filter(d => typeof d === 'string')
      .map(d => d.slice(0, 10))
      .filter(d => ISO_DATE_RE.test(d))
  )].sort().slice(-730);

  const rawBadges = Array.isArray(parsed.badges) ? parsed.badges : [];
  const badges = [...new Set(
    rawBadges
      .map(b => (typeof b === 'string' ? b : (b && typeof b === 'object' && b.unlocked && typeof b.id === 'string' ? b.id : null)))
      .filter(Boolean)
  )];

  const srs = {};
  if (parsed.srs && typeof parsed.srs === 'object' && !Array.isArray(parsed.srs)) {
    for (const [k, v] of Object.entries(parsed.srs)) {
      if (UNSAFE_KEYS.has(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      srs[k] = {
        intervalDays: Math.max(1, Math.min(365, Math.round(Number(v.intervalDays) || 1))),
        reps: Math.max(0, Math.min(1000, Math.floor(Number(v.reps) || 0))),
        misses: Math.max(0, Math.min(1000, Math.floor(Number(v.misses) || 0))),
        dueDate: typeof v.dueDate === 'string' && ISO_DATE_RE.test(v.dueDate.slice(0, 10))
          ? v.dueDate.slice(0, 10)
          : getTodayKey(),
      };
    }
  }

  const dailyHistory = {};
  if (parsed.dailyHistory && typeof parsed.dailyHistory === 'object' && !Array.isArray(parsed.dailyHistory)) {
    for (const [dk, entry] of Object.entries(parsed.dailyHistory)) {
      if (UNSAFE_KEYS.has(dk) || !ISO_DATE_RE.test(dk) || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const results = Array.isArray(entry.results) ? entry.results.map(Boolean).slice(0, 20) : [];
      dailyHistory[dk] = {
        score: Math.max(0, Math.min(20, Math.floor(Number(entry.score) || results.filter(Boolean).length))),
        total: Math.max(1, Math.min(20, Math.floor(Number(entry.total) || results.length || 5))),
        results,
        xpEarned: Math.max(0, Math.min(5000, Math.floor(Number(entry.xpEarned) || 0))),
        ...(entry.roleTrack ? { roleTrack: normalizeRoleTrack(entry.roleTrack) } : {}),
      };
    }
  }

  const sanitizeIdList = arr => Array.isArray(arr)
    ? [...new Set(arr.filter(id => typeof id === 'string' && id.length > 0 && id.length < 120))].slice(0, 1000)
    : undefined;

  const masteredXpIds = sanitizeIdList(parsed.masteredXpIds);
  const learningXpIds = sanitizeIdList(parsed.learningXpIds);
  const solvedDrillIds = sanitizeIdList(parsed.solvedDrillIds);

  return {
    ...base,
    xp: Math.max(0, Math.min(1000000, Math.floor(Number(parsed.xp) || 0))),
    streak,
    bestStreak,
    streakFreezes,
    lastCompletedDate: typeof parsed.lastCompletedDate === 'string' && ISO_DATE_RE.test(parsed.lastCompletedDate.slice(0, 10))
      ? parsed.lastCompletedDate.slice(0, 10)
      : (completedDates.length ? completedDates[completedDates.length - 1] : null),
    completedDates,
    badges,
    perfectQuests: Math.max(0, Math.min(10000, Math.floor(Number(parsed.perfectQuests) || 0))),
    srsReviews: Math.max(0, Math.min(100000, Math.floor(Number(parsed.srsReviews) || 0))),
    dailyGoalXp: Math.max(20, Math.min(2000, Math.floor(Number(parsed.dailyGoalXp) || base.dailyGoalXp))),
    todayDate: typeof parsed.todayDate === 'string' && ISO_DATE_RE.test(parsed.todayDate.slice(0, 10))
      ? parsed.todayDate.slice(0, 10)
      : base.todayDate,
    todayXp: Math.max(0, Math.min(50000, Math.floor(Number(parsed.todayXp) || 0))),
    dailyHistory,
    srs,
    roleTrack: normalizeRoleTrack(parsed.roleTrack),
    ...(masteredXpIds ? { masteredXpIds } : {}),
    ...(learningXpIds ? { learningXpIds } : {}),
    ...(solvedDrillIds ? { solvedDrillIds } : {}),
    ...(Number.isFinite(Number(parsed.socraticXp)) ? { socraticXp: Math.max(0, Math.floor(Number(parsed.socraticXp))) } : {}),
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

const FORMATS_BY_TRACK = {
  dual: ['trust-boundary', 'security-abuse', 'engineer-fix', 'glossary-match', 'confused-or-telemetry'],
  soc: ['security-abuse', 'confused-or-telemetry', 'trust-boundary', 'security-abuse', 'glossary-match'],
  appsec: ['engineer-fix', 'trust-boundary', 'security-abuse', 'engineer-fix', 'glossary-match'],
  'fi-grc': ['trust-boundary', 'security-abuse', 'glossary-match', 'confused-or-telemetry', 'engineer-fix'],
  'cloud-sre': ['engineer-fix', 'trust-boundary', 'confused-or-telemetry', 'engineer-fix', 'glossary-match'],
};

/**
 * Generates today's fresh 5-question Duolingo-style micro-quest deterministically.
 * Supports roleTrack prioritization (`dual` | `soc` | `appsec` | `fi-grc` | `cloud-sre`).
 */
export function generateDailyQuest(ds, dateKey = getTodayKey(), roleTrack = 'dual') {
  const terms = ds?.terms || [];
  const track = normalizeRoleTrack(roleTrack);
  const trackMeta = ROLE_TRACKS.find(t => t.id === track) || ROLE_TRACKS[0];
  if (terms.length < 8) {
    return { dateKey, roleTrack: track, roleTrackLabel: trackMeta.label, matchedTermCount: 0, questions: [], termOfTheDay: null };
  }

  const seed = track === 'dual' ? `it-security-atlas:${dateKey}` : `it-security-atlas:${dateKey}:${track}`;
  const rng = makeRng(seed);

  const trackMatches = track === 'dual' ? terms : terms.filter(t => matchesRoleTrack(t, track));
  const candidatePool = trackMatches.length >= 6 ? trackMatches : terms;
  const shuffled = seededShuffle(candidatePool, rng);
  const picked = shuffled.slice(0, 5);
  const termOfTheDay = shuffled[5] || picked[0];

  const formats = FORMATS_BY_TRACK[track] || FORMATS_BY_TRACK.dual;

  const questions = picked.map((target, idx) => {
    const distractors = seededShuffle(
      terms.filter(t => t.id !== target.id && (t.layer === target.layer || rng() > 0.35)),
      rng
    ).slice(0, 3);
    const pool = seededShuffle([target, ...distractors], rng);
    const fmt = formats[idx % formats.length];
    const baseMeta = {
      id: `${dateKey}-${track}-q${idx + 1}`,
      termId: target.id,
      termName: target.name,
      layer: target.layer,
      roleTrack: track,
      roleTrackLabel: trackMeta.label,
    };

    if (fmt === 'trust-boundary') {
      return {
        ...baseMeta,
        type: 'Trust Boundary Match',
        badge: '⚡ FIRST PRINCIPLES',
        prompt: `Which IT mechanism directly enforces or introduces this trust boundary?`,
        clue: target.firstPrinciples.trustBoundary,
        options: pool.map(t => ({ id: t.id, label: t.name, sub: t.layer })),
        correctId: target.id,
        explanation: `${target.name}: ${target.glossary}`,
      };
    }

    if (fmt === 'security-abuse') {
      return {
        ...baseMeta,
        type: 'SOC Abuse Diagnosis',
        badge: '🛡️ SECURITY LENS',
        prompt: `A SOC analyst flags this abuse pattern. Which mechanism is under attack?`,
        clue: target.forSecurityAnalysts.abuseModes?.[0] || target.forSecurityAnalysts.attackSurface,
        options: pool.map(t => ({ id: t.id, label: t.name, sub: t.layer })),
        correctId: target.id,
        explanation: `Key telemetry to pull: ${target.forSecurityAnalysts.telemetry?.[0] || 'Control-plane audit logs'}`,
      };
    }

    if (fmt === 'engineer-fix') {
      return {
        ...baseMeta,
        type: 'Engineering Root Fix',
        badge: '🔧 ENGINEER LENS',
        prompt: `How do you structurally fix this engineering anti-pattern in ${target.name}?`,
        clue: `Anti-pattern: ${target.forEngineers.antiPattern}`,
        options: pool.map(t => ({
          id: t.id,
          label: t.forEngineers.securePattern.slice(0, 145),
          sub: t.layer,
        })),
        correctId: target.id,
        explanation: `Hardening rule: ${target.forEngineers.hardeningRules?.[0] || target.forEngineers.securePattern}`,
      };
    }

    if (fmt === 'glossary-match') {
      return {
        ...baseMeta,
        type: '60-Second Glossary Sprint',
        badge: '📖 GLOSSARY',
        prompt: `Identify the technology from its plain-English first-principles glossary definition:`,
        clue: target.glossary,
        options: pool.map(t => ({ id: t.id, label: t.name, sub: t.layer })),
        correctId: target.id,
        explanation: `Mental model: ${target.firstPrinciples.mentalModel}`,
      };
    }

    // 5th question: telemetry / mental model check
    return {
      ...baseMeta,
      type: 'Detection Signal Match',
      badge: '📡 TELEMETRY',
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
    roleTrack: track,
    roleTrackLabel: trackMeta.label,
    matchedTermCount: trackMatches.length,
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
export function recordDailyQuestCompletion(prevProgress, { dateKey = getTodayKey(), results = [], missedTermIds = [], roleTrack } = {}) {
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

  const nextState = {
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
        ...(roleTrack ? { roleTrack: normalizeRoleTrack(roleTrack) } : {}),
      },
    },
    srs: nextSrs,
  };

  // Persist earned progress-based badge IDs directly so portable backup/restore preserves them cleanly
  const earnedBadges = new Set(Array.isArray(p.badges) ? p.badges : []);
  for (const b of BADGE_DEFS) {
    if (b.id === 'first-quest' || b.id === 'streak-3' || b.id === 'perfect-5' || b.id === 'srs-reviewer' || b.id === 'xp-500') {
      if (b.check(nextState, {}, null)) earnedBadges.add(b.id);
    }
  }
  nextState.badges = [...earnedBadges];

  return nextState;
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
  const nextState = {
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

  const earnedBadges = new Set(Array.isArray(p.badges) ? p.badges : []);
  if (nextState.srsReviews >= 5) earnedBadges.add('srs-reviewer');
  if (nextState.xp >= 500) earnedBadges.add('xp-500');
  nextState.badges = [...earnedBadges];

  return nextState;
}

/**
 * Build the prioritized Spaced-Repetition queue ("Due Today") combining missed quiz items,
 * `learning` bookmarks, and top surging mechanisms not yet mastered (prioritizing active roleTrack).
 */
export function getReviewQueue(ds, progress, bookmarks = {}, dateKey = getTodayKey(), limit = 8) {
  const srs = progress?.srs || {};
  const activeTrack = normalizeRoleTrack(progress?.roleTrack);
  const trackMeta = ROLE_TRACKS.find(t => t.id === activeTrack);
  const due = [];
  const seen = new Set();

  // 1. Explicitly due SRS terms (missed in Daily Quest or scheduled today/overdue)
  for (const [termId, state] of Object.entries(srs)) {
    if (!state.dueDate || state.dueDate <= dateKey) {
      const term = (ds?.terms || []).find(t => t.id === termId);
      if (term) {
        due.push({
          term,
          reason: state.misses > 0 ? `Missed ${state.misses}x · Reinforce` : 'Scheduled Review',
          state,
          trackMatch: matchesRoleTrack(term, activeTrack),
        });
        seen.add(termId);
      }
    }
  }

  // 2. User-bookmarked `learning` terms (prioritize active roleTrack first)
  const learningEntries = Object.entries(bookmarks || {})
    .filter(([termId, bm]) => bm.mastery === 'learning' && !seen.has(termId))
    .map(([termId]) => (ds?.terms || []).find(t => t.id === termId))
    .filter(Boolean)
    .sort((a, b) => Number(matchesRoleTrack(b, activeTrack)) - Number(matchesRoleTrack(a, activeTrack)));

  for (const term of learningEntries) {
    due.push({
      term,
      reason: activeTrack !== 'dual' && matchesRoleTrack(term, activeTrack)
        ? `In Progress · ${trackMeta?.label || activeTrack}`
        : 'In Progress Bookmark',
      state: srs[term.id] || { intervalDays: 1, reps: 0 },
      trackMatch: matchesRoleTrack(term, activeTrack),
    });
    seen.add(term.id);
  }

  // 3. Fill remaining slots with top rising ranked terms not yet mastered (prioritizing active roleTrack)
  const rankedCandidates = (ds?.rankings || [])
    .filter(r => !seen.has(r.termId) && bookmarks?.[r.termId]?.mastery !== 'mastered')
    .map(r => ({ r, term: (ds?.terms || []).find(t => t.id === r.termId) }))
    .filter(x => Boolean(x.term));

  if (activeTrack !== 'dual') {
    rankedCandidates.sort((a, b) => Number(matchesRoleTrack(b.term, activeTrack)) - Number(matchesRoleTrack(a.term, activeTrack)));
  }

  for (const { r, term } of rankedCandidates) {
    if (due.length >= limit) break;
    const isTrackMatch = activeTrack !== 'dual' && matchesRoleTrack(term, activeTrack);
    due.push({
      term,
      reason: isTrackMatch
        ? `${trackMeta?.icon || ''} ${trackMeta?.label} · #${r.rank} ${r.tier}`.trim()
        : `#${r.rank} ${r.tier} Priority`,
      state: srs[r.termId] || { intervalDays: 1, reps: 0 },
      trackMatch: isTrackMatch,
    });
    seen.add(r.termId);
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
export function buildWeeklyTeamDigest(ds, dateKey = getTodayKey(), roleTrack = 'dual') {
  const topBreakouts = (ds?.rankings || []).slice(0, 3);
  const quest = generateDailyQuest(ds, dateKey, roleTrack);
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

  const savedBadges = new Set(Array.isArray(progress?.badges) ? progress.badges : []);
  const badges = BADGE_DEFS.map(b => ({
    id: b.id,
    icon: b.icon,
    name: b.name,
    desc: b.desc,
    unlocked: Boolean(b.check(progress || {}, bookmarks, ds) || savedBadges.has(b.id)),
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
      const roleTrack = normalizeRoleTrack(args.roleTrack);

      if (method === 'dailyQuest') {
        return generateDailyQuest(ds, dateKey, roleTrack);
      }

      if (method === 'weeklyDigest') {
        return { dateKey, roleTrack, markdown: buildWeeklyTeamDigest(ds, dateKey, roleTrack) };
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
