/**
 * Canonical First-Principles Schema & Validators for IT & Security Atlas.
 * Zero external dependencies. Works identically in Node 22 and Browser.
 */

export const CANONICAL_LAYERS = Object.freeze([
  'compute-execution',
  'network-transport',
  'identity-crypto',
  'data-storage',
  'cloud-supply-chain',
  'ai-agents',
  'app-observability-secops',
]);

export const DIFFICULTY_LEVELS = Object.freeze([
  'foundational',
  'intermediate',
  'advanced',
]);

export const HEAT_TIERS = Object.freeze([
  'BREAKOUT',
  'SURGING',
  'HOT',
  'STEADY',
  'EMERGING',
]);

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
const HTTPS_URL_RE = /^https:\/\/[^\s/$.?#].[^\s]*$/i;
const GITHUB_REPO_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/.*)?$/;

function nonEmptyString(v, minLen = 2) {
  return typeof v === 'string' && v.trim().length >= minLen;
}

export function validateTerm(term) {
  const errors = [];
  if (!term || typeof term !== 'object') {
    return { ok: false, errors: ['Term must be an object'] };
  }
  const id = term.id ?? '<missing-id>';

  if (!nonEmptyString(term.id) || !SLUG_RE.test(term.id)) {
    errors.push(`${id}: id must be kebab-case slug`);
  }
  if (!nonEmptyString(term.name, 2)) {
    errors.push(`${id}: name required`);
  }
  if (!CANONICAL_LAYERS.includes(term.layer)) {
    errors.push(`${id}: invalid layer "${term.layer}"`);
  }
  if (!DIFFICULTY_LEVELS.includes(term.difficulty)) {
    errors.push(`${id}: invalid difficulty "${term.difficulty}"`);
  }
  if (!nonEmptyString(term.glossary, 30)) {
    errors.push(`${id}: glossary must be >= 30 chars`);
  }
  if (!nonEmptyString(term.trendKeyword, 2)) {
    errors.push(`${id}: trendKeyword required for Google Trends lookup`);
  }
  if (!Number.isFinite(term.bridgeUrgency) || term.bridgeUrgency < 1 || term.bridgeUrgency > 100) {
    errors.push(`${id}: bridgeUrgency must be a number 1..100`);
  }

  // First-principles block
  const fp = term.firstPrinciples;
  if (!fp || typeof fp !== 'object') {
    errors.push(`${id}: firstPrinciples object required`);
  } else {
    if (!nonEmptyString(fp.whyItExists, 25)) errors.push(`${id}: firstPrinciples.whyItExists too short`);
    if (!nonEmptyString(fp.howItWorks, 35)) errors.push(`${id}: firstPrinciples.howItWorks too short`);
    if (!nonEmptyString(fp.mentalModel, 10)) errors.push(`${id}: firstPrinciples.mentalModel required`);
    if (!nonEmptyString(fp.trustBoundary, 20)) errors.push(`${id}: firstPrinciples.trustBoundary required`);
  }

  // Security analyst lens
  const sec = term.forSecurityAnalysts;
  if (!sec || typeof sec !== 'object') {
    errors.push(`${id}: forSecurityAnalysts object required`);
  } else {
    if (!nonEmptyString(sec.attackSurface, 20)) errors.push(`${id}: forSecurityAnalysts.attackSurface required`);
    if (!Array.isArray(sec.abuseModes) || sec.abuseModes.length < 2) {
      errors.push(`${id}: forSecurityAnalysts.abuseModes requires >= 2 items`);
    }
    if (!Array.isArray(sec.telemetry) || sec.telemetry.length < 2) {
      errors.push(`${id}: forSecurityAnalysts.telemetry requires >= 2 items`);
    }
    if (!Array.isArray(sec.questionsForEngineers) || sec.questionsForEngineers.length < 2) {
      errors.push(`${id}: forSecurityAnalysts.questionsForEngineers requires >= 2 items`);
    }
  }

  // Software/IT engineer lens
  const eng = term.forEngineers;
  if (!eng || typeof eng !== 'object') {
    errors.push(`${id}: forEngineers object required`);
  } else {
    if (!Array.isArray(eng.hardeningRules) || eng.hardeningRules.length < 2) {
      errors.push(`${id}: forEngineers.hardeningRules requires >= 2 items`);
    }
    if (!nonEmptyString(eng.antiPattern, 15)) errors.push(`${id}: forEngineers.antiPattern required`);
    if (!nonEmptyString(eng.securePattern, 15)) errors.push(`${id}: forEngineers.securePattern required`);
    if (!nonEmptyString(eng.snippet, 12)) errors.push(`${id}: forEngineers.snippet required`);
  }

  // Verified external references
  if (!Array.isArray(term.repos) || term.repos.length < 2) {
    errors.push(`${id}: repos requires >= 2 real GitHub repositories`);
  } else {
    for (const r of term.repos) {
      if (!r || !nonEmptyString(r.name) || !GITHUB_REPO_RE.test(String(r.url || ''))) {
        errors.push(`${id}: invalid GitHub repo entry (${r?.url})`);
      }
    }
  }

  if (!Array.isArray(term.articles) || term.articles.length < 2) {
    errors.push(`${id}: articles requires >= 2 authoritative HTTPS links`);
  } else {
    for (const a of term.articles) {
      if (!a || !nonEmptyString(a.title) || !HTTPS_URL_RE.test(String(a.url || ''))) {
        errors.push(`${id}: invalid article entry (${a?.url})`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateTrendRecord(record) {
  const errors = [];
  if (!record || typeof record !== 'object') {
    return { ok: false, errors: ['Trend record must be an object'] };
  }
  if (!nonEmptyString(record.keyword)) errors.push('keyword required');
  if (!Array.isArray(record.timeline) || record.timeline.length < 12) {
    errors.push(`${record.keyword}: timeline requires >= 12 weekly points`);
  } else {
    for (const pt of record.timeline) {
      if (typeof pt.date !== 'string' || !Number.isFinite(pt.value) || pt.value < 0 || pt.value > 100) {
        errors.push(`${record.keyword}: invalid timeline point`);
        break;
      }
    }
  }
  if (!Number.isFinite(record.relativeVolume) || record.relativeVolume < 0) {
    errors.push(`${record.keyword}: relativeVolume must be >= 0`);
  }
  if (!Number.isFinite(record.velocityPct)) {
    errors.push(`${record.keyword}: velocityPct must be finite`);
  }
  return { ok: errors.length === 0, errors };
}

export function validateSnapshotV1(snapshot) {
  const errors = [];
  if (!snapshot || typeof snapshot !== 'object') {
    return { ok: false, errors: ['Snapshot must be an object'] };
  }
  if (snapshot.version !== 1) errors.push('snapshot.version must be 1');
  if (!nonEmptyString(snapshot.generatedAt)) errors.push('snapshot.generatedAt required');
  if (!Array.isArray(snapshot.layers) || snapshot.layers.length !== CANONICAL_LAYERS.length) {
    errors.push(`snapshot.layers must contain all ${CANONICAL_LAYERS.length} canonical layers`);
  }
  if (!Array.isArray(snapshot.terms) || snapshot.terms.length === 0) {
    errors.push('snapshot.terms must be a non-empty array');
  }
  if (!snapshot.trends || typeof snapshot.trends !== 'object') {
    errors.push('snapshot.trends map required');
  }
  if (!Array.isArray(snapshot.news)) {
    errors.push('snapshot.news array required');
  }
  return { ok: errors.length === 0, errors };
}
