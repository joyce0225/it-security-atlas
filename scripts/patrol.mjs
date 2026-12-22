#!/usr/bin/env node
/**
 * Proactive Security & Data-Health Patrol (`npm run patrol`)
 *
 * Implements the compounding patrol loop from *"聊聊我们在探索的 AI For Security"*:
 *   1. Reads `memory/LESSONS.md` FIRST (lightweight Markdown memory, zero heavy RAG).
 *   2. Re-verifies ALL live feed & dataset invariants FRESH (carries only incremental facts
 *      from the previous patrol — NEVER rubber-stamps the prior verdict).
 *   3. Separates known-benign suppressed noise from `@human` escalations.
 *   4. Writes `data/snapshots/patrol-report.json` atomically.
 *   5. Appends a durable record to `data/state/RUN-LEDGER.jsonl` (externalized task state).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { REPO_ROOT, loadAtlasDataset, loadFeedIntel, writeJsonAtomic } from '../kernel/model-loader.mjs';
import { parseLessonsMarkdown, evaluatePatrolRules } from '../kernel/patrol-rules.mjs';

export const LESSONS_PATH = path.join(REPO_ROOT, 'memory', 'LESSONS.md');
export const PATROL_REPORT_PATH = path.join(REPO_ROOT, 'data', 'snapshots', 'patrol-report.json');
export const RUN_LEDGER_PATH = path.join(REPO_ROOT, 'data', 'state', 'RUN-LEDGER.jsonl');

async function appendRunLedger(entry) {
  await fs.mkdir(path.dirname(RUN_LEDGER_PATH), { recursive: true });
  await fs.appendFile(RUN_LEDGER_PATH, JSON.stringify(entry) + '\n', 'utf8');
}

async function main() {
  const t0 = Date.now();
  const dataset = await loadAtlasDataset(REPO_ROOT);
  const feedIntel = await loadFeedIntel(REPO_ROOT);

  const lessonsMd = await fs.readFile(LESSONS_PATH, 'utf8').catch(() => '');
  const lessons = parseLessonsMarkdown(lessonsMd);

  const priorPatrol = await fs
    .readFile(PATROL_REPORT_PATH, 'utf8')
    .then(raw => JSON.parse(raw))
    .catch(() => null);

  const report = evaluatePatrolRules({
    dataset,
    feedIntel,
    lessons,
    priorPatrol,
    nowIso: new Date().toISOString(),
  });

  await writeJsonAtomic(PATROL_REPORT_PATH, report);

  const runEntry = {
    runId: `patrol-${Date.now()}`,
    kind: 'patrol',
    at: report.patrolledAt,
    durationMs: Date.now() - t0,
    status: report.status,
    lessonsLoaded: report.lessonsLoaded,
    rawFindings: report.rawFindingsCount,
    suppressed: report.suppressedCount,
    escalated: report.escalatedCount,
    incrementalFacts: report.incrementalFacts,
  };
  await appendRunLedger(runEntry);

  console.log(
    `[patrol] status=${report.status} | lessons=${report.lessonsLoaded} | ` +
    `raw=${report.rawFindingsCount} | suppressed=${report.suppressedCount} | escalated=${report.escalatedCount}`
  );
  for (const e of report.escalated) {
    console.log(`  ⚠ [${e.severity.toUpperCase()}] ${e.rule} (${e.scope}): ${e.title}`);
  }
  for (const s of report.suppressed) {
    console.log(`  · [SUPPRESSED by ${s.suppressedByLesson}] ${s.rule} (${s.scope}): ${s.title}`);
  }
  console.log(`[patrol] Report -> ${PATROL_REPORT_PATH}`);
  console.log(`[patrol] Ledger -> ${RUN_LEDGER_PATH}`);
}

main().catch(err => {
  console.error('[patrol] Fatal error:', err);
  process.exit(1);
});
