#!/usr/bin/env node
/**
 * Periodic Markdown Memory Compactor (`npm run memory:compact`)
 * Deduplicates and normalizes `memory/LESSONS.md` so the compounding patrol loop
 * stays lean, fast, and cheap without heavy vector RAG.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { REPO_ROOT } from '../kernel/model-loader.mjs';
import { parseLessonsMarkdown, compactLessons, formatLessonsTable } from '../kernel/patrol-rules.mjs';

const LESSONS_PATH = path.join(REPO_ROOT, 'memory', 'LESSONS.md');
const START_MARK = '<!-- LESSONS_TABLE_START -->';
const END_MARK = '<!-- LESSONS_TABLE_END -->';

async function main() {
  const raw = await fs.readFile(LESSONS_PATH, 'utf8');
  const startIdx = raw.indexOf(START_MARK);
  const endIdx = raw.indexOf(END_MARK);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    throw new Error('LESSONS.md missing table marker comments');
  }

  const parsed = parseLessonsMarkdown(raw.slice(startIdx + START_MARK.length, endIdx));
  const { compacted, duplicatesRemoved, originalCount } = compactLessons(parsed);
  const table = formatLessonsTable(compacted);
  const next = `${raw.slice(0, startIdx + START_MARK.length)}\n${table}\n${raw.slice(endIdx)}`;

  if (next !== raw) {
    const tmp = `${LESSONS_PATH}.tmp`;
    await fs.writeFile(tmp, next, 'utf8');
    await fs.rename(tmp, LESSONS_PATH);
  }
  console.log(`[memory:compact] ${originalCount} -> ${compacted.length} lessons (removed ${duplicatesRemoved} duplicate(s)).`);
}

main().catch(err => {
  console.error('[memory:compact] Fatal error:', err);
  process.exit(1);
});
