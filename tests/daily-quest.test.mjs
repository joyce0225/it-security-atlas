import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT, loadAtlasDataset } from '../kernel/model-loader.mjs';
import { createPluginRuntime } from '../host/plugin-runtime.mjs';
import { createEventBus } from '../protocol/event-bus.mjs';
import {
  createDefaultProgress,
  computeLevelInfo,
  generateDailyQuest,
  recordDailyQuestCompletion,
  recordSrsReview,
  getReviewQueue,
  buildShareCard,
  buildWeeklyTeamDigest,
  computeReadinessStats,
} from '../plugins/daily-quest/backend.mjs';

test('generateDailyQuest is deterministic per dateKey and rotates fresh questions across days', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const qDay1a = generateDailyQuest(ds, '2026-12-18');
  const qDay1b = generateDailyQuest(ds, '2026-12-18');
  const qDay2 = generateDailyQuest(ds, '2026-12-19');

  assert.equal(qDay1a.questions.length, 5);
  assert.deepEqual(qDay1a.questions.map(q => q.termId), qDay1b.questions.map(q => q.termId));
  assert.notDeepEqual(qDay1a.questions.map(q => q.termId), qDay2.questions.map(q => q.termId));
  assert.ok(qDay1a.termOfTheDay?.id);
});

test('streak, automatic streak freeze, XP ladder, SM-2 spaced repetition, badges & share card work cleanly', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  let p = createDefaultProgress();

  // Day 1: Perfect 5/5 quest
  p = recordDailyQuestCompletion(p, { dateKey: '2026-12-10', results: [true, true, true, true, true], missedTermIds: [] });
  assert.equal(p.streak, 1);
  assert.equal(p.perfectQuests, 1);
  assert.equal(p.xp, 155); // 100 base + 50 perfect + 5 streak

  // Day 1 duplicate replay yields 0 extra XP
  const replay = recordDailyQuestCompletion(p, { dateKey: '2026-12-10', results: [true, true, true, true, true], missedTermIds: [] });
  assert.equal(replay.xp, p.xp);

  // Day 3 (missed Day 2!) -> Streak Freeze automatically saves the streak!
  p = recordDailyQuestCompletion(p, { dateKey: '2026-12-12', results: [true, true, true, true, false], missedTermIds: ['mcp'] });
  assert.equal(p.streak, 2);
  assert.equal(p.streakFreezes, 0);
  assert.equal(p.srs.mcp.dueDate, '2026-12-12');

  // Day 4 -> reaches 3-day milestone and earns a bonus Streak Freeze!
  p = recordDailyQuestCompletion(p, { dateKey: '2026-12-13', results: [true, true, true, true, true], missedTermIds: [] });
  assert.equal(p.streak, 3);
  assert.equal(p.streakFreezes, 1);

  const lvl = computeLevelInfo(p.xp);
  assert.ok(lvl.level >= 2 && lvl.progressPct >= 0);

  // SM-2 spaced repetition: again -> good -> easy
  p = recordSrsReview(p, { termId: 'mcp', rating: 'again', dateKey: '2026-12-13' });
  assert.equal(p.srs.mcp.intervalDays, 1);
  p = recordSrsReview(p, { termId: 'mcp', rating: 'good', dateKey: '2026-12-14' });
  assert.equal(p.srs.mcp.intervalDays, 1);
  p = recordSrsReview(p, { termId: 'mcp', rating: 'easy', dateKey: '2026-12-15' });
  assert.ok(p.srs.mcp.intervalDays >= 4);

  const queue = getReviewQueue(ds, p, { ebpf: { mastery: 'learning' } }, '2026-12-15', 6);
  assert.equal(queue.length, 6);
  assert.ok(queue.some(item => item.term.id === 'ebpf'));

  const share = buildShareCard({ dateKey: '2026-12-13', results: [true, true, false, true, true], streak: 3, xpEarned: 95, rankTitle: lvl.title });
  assert.match(share, /🟩🟩🟥🟩🟩/);
  assert.match(share, /3-Day Streak/);

  const digest = buildWeeklyTeamDigest(ds, '2026-12-18');
  assert.match(digest, /Weekly Team Briefing/);
  assert.match(digest, /60-Second Team Slack Poll/);

  const readiness = computeReadinessStats(ds, p, { mcp: { mastery: 'mastered' }, rag: { mastery: 'mastered' }, 'prompt-injection': { mastery: 'mastered' } });
  assert.equal(readiness.layers.length, 7);
  assert.ok(readiness.badges.some(b => b.id === 'first-quest' && b.unlocked));
  assert.ok(readiness.badges.some(b => b.id === 'ai-guardian' && b.unlocked));
  assert.ok(readiness.readinessScore > 0);
});

test('daily-quest plugin backend RPC works end-to-end inside plugin runtime', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const tmpData = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-dq-rpc-'));
  const rt = createPluginRuntime({
    pluginDirs: [path.join(REPO_ROOT, 'plugins')],
    dataRoot: tmpData,
    eventBus: createEventBus(),
    getDataset: async () => ds,
  });
  try {
    await rt.init();
    await rt.activatePlugin('daily-quest');
    const q = await rt.callPlugin('daily-quest', 'dailyQuest', { dateKey: '2026-12-18' });
    assert.equal(q.questions.length, 5);
    const d = await rt.callPlugin('daily-quest', 'weeklyDigest', { dateKey: '2026-12-18' });
    assert.match(d.markdown, /Top 3 Rising Technologies/);
    const r = await rt.callPlugin('daily-quest', 'readiness', {});
    assert.equal(r.layers.length, 7);
    const rq = await rt.callPlugin('daily-quest', 'reviewQueue', { limit: 4 });
    assert.equal(rq.length, 4);
    await assert.rejects(() => rt.callPlugin('daily-quest', 'unknownMethod', {}));
    await rt.disposeAll();
  } finally {
    await fs.rm(tmpData, { recursive: true, force: true });
  }
});
