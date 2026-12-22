/**
 * Deterministic Patrol Rules & Markdown Lessons Parser (`kernel/patrol-rules.mjs`)
 *
 * Zero third-party dependencies (`node:*` optional; pure JS logic!).
 * Encodes the "AI For Security" compounding-loop principles:
 *   1. Read compact Markdown lessons (`memory/LESSONS.md`) FIRST — zero heavy RAG.
 *   2. Evaluate deterministic replayable rules (not vague one-off LLM guesses).
 *   3. Separate actionable `@human` escalations from lesson-suppressed benign noise.
 *   4. Pass ONLY incremental facts forward across loops (never rubber-stamp prior verdicts).
 */

/**
 * Parse structured rows from `memory/LESSONS.md`.
 * @param {string} markdown
 * @returns {Array<{id:string,status:string,rule:string,scope:string,pattern:string,verdict:string,date:string}>}
 */
export function parseLessonsMarkdown(markdown = '') {
  const lines = String(markdown).split(/\r?\n/);
  const lessons = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line.startsWith('|') || !line.endsWith('|')) continue;
    const cols = line.slice(1, -1).split('|').map(c => c.trim().replace(/^`|`$/g, ''));
    if (cols.length < 7) continue;
    if (cols[0] === 'ID' || /^:?-+:?$/.test(cols[0])) continue;
    lessons.push({
      id: cols[0],
      status: cols[1].toLowerCase(),
      rule: cols[2],
      scope: cols[3],
      pattern: cols[4],
      verdict: cols[5],
      date: cols[6],
    });
  }
  return lessons;
}

/**
 * Re-serialize deduplicated lessons back into canonical Markdown table format.
 */
export function formatLessonsTable(lessons = []) {
  const rows = [
    '| ID | Status | Rule | Scope | Pattern / Evidence | Verdict | Date |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
  ];
  for (const l of lessons) {
    const clean = v => String(v ?? '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
    rows.push(`| ${clean(l.id)} | ${clean(l.status)} | \`${clean(l.rule)}\` | \`${clean(l.scope)}\` | ${clean(l.pattern)} | ${clean(l.verdict)} | ${clean(l.date)} |`);
  }
  return rows.join('\n');
}

/**
 * Deduplicate & compact lessons while preserving newest verdict per `(rule, scope, pattern)`.
 */
export function compactLessons(lessons = []) {
  const byKey = new Map();
  let duplicatesRemoved = 0;
  for (const l of lessons) {
    const key = `${l.rule.toLowerCase()}::${l.scope.toLowerCase()}::${l.pattern.toLowerCase().slice(0, 64)}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, l);
    } else {
      duplicatesRemoved++;
      if (String(l.date || '') >= String(existing.date || '')) {
        byKey.set(key, { ...l, id: existing.id });
      }
    }
  }
  const compacted = [...byKey.values()].sort((a, b) => a.id.localeCompare(b.id));
  return { compacted, duplicatesRemoved, originalCount: lessons.length };
}

function findMatchingLesson(lessons, rule, scope) {
  return lessons.find(
    l =>
      l.status === 'active' &&
      (l.verdict === 'suppress_noise' || l.verdict === 'known_benign') &&
      l.rule === rule &&
      (l.scope === '*' || l.scope === scope)
  ) || null;
}

/**
 * Evaluate all deterministic patrol rules over the live Atlas dataset, feed snapshot,
 * prior patrol summary (for delta/incremental facts ONLY — never trusting prior verdict!),
 * and active lessons from `memory/LESSONS.md`.
 */
export function evaluatePatrolRules({
  dataset,
  feedIntel,
  lessons = [],
  priorPatrol = null,
  nowIso = new Date().toISOString(),
} = {}) {
  const nowMs = Date.parse(nowIso) || Date.now();
  const rawFindings = [];

  // Rule 1: Live feed errors & 48h staleness
  const sources = Array.isArray(feedIntel?.sources) ? feedIntel.sources : [];
  if (sources.length === 0) {
    rawFindings.push({
      rule: 'FEED_DOWN',
      scope: 'feeds-snapshot',
      severity: 'high',
      title: 'Live feed snapshot missing or empty',
      detail: 'Run `npm run sync:feeds` to restore 18-source ingestion visibility.',
    });
  } else {
    for (const s of sources) {
      if (s.status !== 'ok') {
        rawFindings.push({
          rule: 'FEED_DOWN',
          scope: s.id,
          severity: s.kind === 'structured' ? 'high' : 'medium',
          title: `Feed failed: ${s.name}`,
          detail: `HTTP=${s.httpStatus ?? 'ERR'} error=${s.error || 'unknown'}; preserving lastGood=${s.lastGood?.collectedAt || 'none'}`,
        });
      }
      const pubMs = s.lastGood?.publishedAt ? Date.parse(s.lastGood.publishedAt) : NaN;
      if (Number.isFinite(pubMs) && nowMs - pubMs > 14 * 86400_000 && s.kind === 'structured') {
        const ageDays = Math.round((nowMs - pubMs) / 86400_000);
        rawFindings.push({
          rule: 'FEED_STALE_48H',
          scope: s.id,
          severity: 'low',
          title: `Structured feed data day is ${ageDays}d old: ${s.name}`,
          detail: `Latest publishedAt=${s.lastGood.publishedAt.slice(0, 10)} (HTTP ${s.httpStatus ?? '—'})`,
        });
      }
    }
  }

  // Rule 2: CISA KEV ransomware delta (incremental fact!)
  const kev = sources.find(s => s.id === 'cisa-kev')?.lastGood?.summary || {};
  const priorKevCount = Number(priorPatrol?.incrementalFacts?.cisaKevTotal ?? NaN);
  const priorRansomware = Number(priorPatrol?.incrementalFacts?.cisaRansomwareTotal ?? NaN);
  if (Number.isFinite(kev.totalKev) && Number.isFinite(priorKevCount) && kev.totalKev > priorKevCount) {
    rawFindings.push({
      rule: 'KEV_DELTA',
      scope: 'cisa-kev',
      severity: 'high',
      title: `+${kev.totalKev - priorKevCount} new CISA KEV vulnerabilit(ies) added`,
      detail: `Catalog grew ${priorKevCount} → ${kev.totalKev} (ransomware: ${kev.ransomwareKev ?? 0})`,
    });
  }
  if (Number.isFinite(kev.ransomwareKev) && Number.isFinite(priorRansomware) && kev.ransomwareKev > priorRansomware) {
    rawFindings.push({
      rule: 'KEV_RANSOMWARE_SPIKE',
      scope: 'cisa-kev',
      severity: 'critical',
      title: `+${kev.ransomwareKev - priorRansomware} ransomware-linked CISA KEV entry added`,
      detail: `Ransomware-linked KEV count grew ${priorRansomware} → ${kev.ransomwareKev}. Check Exposure & Incident Drills.`,
    });
  }

  // Rule 3: Hong Kong exposed ARTEX/offensive-AI IP monitor (FI/HK priority!)
  const artex = sources.find(s => s.id === 'artex-and-friends')?.lastGood?.summary || {};
  const hkEntry = (artex.topCountries || []).find(c => c.code === 'HK');
  const priorHk = Number(priorPatrol?.incrementalFacts?.artexHkIps ?? NaN);
  if (hkEntry && Number.isFinite(priorHk) && hkEntry.count > priorHk) {
    rawFindings.push({
      rule: 'ARTEX_HK_EXPOSURE',
      scope: 'artex-and-friends',
      severity: 'high',
      title: `HK offensive-AI exposed IPs rose (${priorHk} → ${hkEntry.count})`,
      detail: `Source: brunomarx/artex-and-friends & Shodan (+${hkEntry.count - priorHk} IPs).`,
    });
  }

  // Rule 4: Active banking botnet C2 check
  const feodo = sources.find(s => s.id === 'feodo-tracker')?.lastGood?.summary || {};
  const priorFeodo = Number(priorPatrol?.incrementalFacts?.feodoActiveC2 ?? NaN);
  if (Number.isFinite(feodo.activeC2Ips) && Number.isFinite(priorFeodo) && feodo.activeC2Ips > priorFeodo) {
    rawFindings.push({
      rule: 'FEODO_ACTIVE_C2',
      scope: 'feodo-tracker',
      severity: 'high',
      title: `Feodo banking botnet C2 count increased (${priorFeodo} → ${feodo.activeC2Ips})`,
      detail: 'Update egress blocklists and alert SOC payment-rail monitoring.',
    });
  }

  // Rule 5: Google Trends live coverage threshold (<95%)
  const termsTotal = dataset?.terms?.length || 0;
  const trendsLive = Object.values(dataset?.trends || {}).filter(r => r?.source === 'google-trends-live').length;
  const trendsPct = termsTotal ? Math.round((trendsLive / termsTotal) * 1000) / 10 : 0;
  if (termsTotal > 0 && trendsPct < 95) {
    rawFindings.push({
      rule: 'TRENDS_COVERAGE_DROP',
      scope: 'google-trends',
      severity: 'medium',
      title: `Google Trends live coverage dropped to ${trendsPct}% (${trendsLive}/${termsTotal})`,
      detail: 'Run `npm run sync:missing` to backfill missing terms.',
    });
  }

  // Rule 6: Unlinked CVE/KEV news (signal gap in dictionary matcher)
  const unlinkedCve = (dataset?.news || []).filter(n => {
    const hasCve = /\bcve-\d{4}-\d{4,7}\b/i.test(`${n.title || ''} ${n.summary || ''}`);
    return hasCve && (!Array.isArray(n.linkedTerms) || n.linkedTerms.length === 0);
  });
  if (unlinkedCve.length >= 3) {
    rawFindings.push({
      rule: 'UNLINKED_CVE_NEWS',
      scope: 'term-matcher',
      severity: 'low',
      title: `${unlinkedCve.length} CVE news items unlinked to Atlas mechanisms`,
      detail: `Sample: ${unlinkedCve.slice(0, 2).map(x => String(x.title || '').slice(0, 60)).join(' | ')}`,
    });
  }

  // Separate lesson-suppressed noise vs actionable `@human` escalations
  const escalated = [];
  const suppressed = [];
  for (const f of rawFindings) {
    const match = findMatchingLesson(lessons, f.rule, f.scope);
    if (match) {
      suppressed.push({ ...f, suppressedByLesson: match.id, lessonPattern: match.pattern });
    } else {
      escalated.push(f);
    }
  }

  const incrementalFacts = {
    cisaKevTotal: Number.isFinite(kev.totalKev) ? kev.totalKev : null,
    cisaRansomwareTotal: Number.isFinite(kev.ransomwareKev) ? kev.ransomwareKev : null,
    artexHkIps: hkEntry ? Number(hkEntry.count) : null,
    feodoActiveC2: Number.isFinite(feodo.activeC2Ips) ? feodo.activeC2Ips : null,
    feedsOk: Number(feedIntel?.summary?.okCount ?? 0),
    feedsTotal: Number(feedIntel?.summary?.totalSources ?? 0),
    trendsLive,
    termsTotal,
    unlinkedCveCount: unlinkedCve.length,
  };

  return {
    version: 1,
    patrolledAt: nowIso,
    status: escalated.some(e => e.severity === 'critical' || e.severity === 'high')
      ? 'ESCALATE'
      : escalated.length > 0
        ? 'REVIEW'
        : 'STEADY_CLEAN',
    lessonsLoaded: lessons.length,
    totalChecksEvaluated: 6,
    rawFindingsCount: rawFindings.length,
    suppressedCount: suppressed.length,
    escalatedCount: escalated.length,
    escalated,
    suppressed,
    incrementalFacts,
  };
}
