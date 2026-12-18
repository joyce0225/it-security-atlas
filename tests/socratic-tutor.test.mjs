import test from 'node:test';
import assert from 'node:assert/strict';
import { REPO_ROOT, loadAtlasDataset } from '../kernel/model-loader.mjs';
import {
  listSocraticTracks,
  createSocraticSession,
  renderSkillMapAscii,
  buildSocraticPrompt,
  submitSocraticAnswer,
  requestJustTellMe,
  adjustDifficulty,
  buildBlindSpotsReport,
  serializeSocraticState,
  restoreSocraticState,
  activate,
} from '../plugins/socratic-tutor/backend.mjs';

test('Socratic Tutor: diagnostic placement runs closed-book, renders Unicode 0-5 ASCII skill map, and sets honest baseline', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const tracks = listSocraticTracks(ds);
  assert.ok(tracks.length >= 8, `Expected sprint + 7 layer tracks, got ${tracks.length}`);

  let session = createSocraticSession(ds, { trackId: 'cross-layer-sprint', targetLevel: 4 });
  assert.equal(session.phase, 'diagnostic');
  assert.equal(session.subskills.length, 4);

  // Answer Q1 & Q2 right, Q3 & Q4 wrong during diagnostic placement
  for (let i = 0; i < 4; i++) {
    const prompt = buildSocraticPrompt(ds, session);
    assert.equal(prompt.mode, 'diagnostic');
    const wrongOpt = prompt.options.find(o => o.id !== prompt.correctId).id;
    const pick = i < 2 ? prompt.correctId : wrongOpt;
    const res = submitSocraticAnswer(ds, session, pick);
    session = res.session;
  }

  assert.equal(session.phase, 'loop', 'Diagnostic must transition cleanly into Socratic loop');
  assert.equal(session.subskills[0].level, 2, 'Right diagnostic answer starts honestly at Lv.2/5 (never gifts 4/5)');
  assert.equal(session.subskills[2].level, 0, 'Wrong diagnostic answer starts honestly at Lv.0/5');
  assert.equal(session.focusTermId, session.subskills[2].termId, 'Loop must focus weakest subskill first');

  const ascii = renderSkillMapAscii(session);
  assert.match(ascii, /█/);
  assert.match(ascii, /░/);
  assert.match(ascii, /← current focus/);
});

test('Socratic Tutor: wrong attempt 1 fires zero-spoiler contradiction probe; attempt 2 clarifies without cold-recall credit', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  let session = createSocraticSession(ds, { trackId: 'cross-layer-sprint' });
  // Fast-forward diagnostic
  for (let i = 0; i < 4; i++) {
    const p = buildSocraticPrompt(ds, session);
    session = submitSocraticAnswer(ds, session, p.correctId).session;
  }

  const p1 = buildSocraticPrompt(ds, session);
  const wrong1 = p1.options.find(o => o.id !== p1.correctId).id;
  const r1 = submitSocraticAnswer(ds, session, wrong1);
  assert.equal(r1.isCorrect, false);
  assert.equal(r1.retrySameQuestion, true, 'First miss must NOT spoil answer — must probe and require retry');
  assert.match(r1.session.lastFeedback.headline, /Zero Spoilers/i);

  const r2 = submitSocraticAnswer(ds, r1.session, wrong1);
  assert.equal(r2.isCorrect, false);
  assert.equal(r2.retrySameQuestion, undefined);
  assert.match(r2.session.lastFeedback.headline, /Clarification/i);
  const focusSkill = r2.session.subskills.find(s => s.termId === p1.termId);
  assert.ok(focusSkill.misses >= 2);
});

test('Socratic Tutor: Devil Advocate challenge, ambush demotion, gated Capstone unlock, Blind-Spots report & Save/Resume state', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  let session = createSocraticSession(ds, { trackId: 'cross-layer-sprint', targetLevel: 4 });
  // Complete diagnostic with all correct (every skill starts at Lv.2 with 1/2 checks, 1/1 cold)
  for (let i = 0; i < 4; i++) {
    const p = buildSocraticPrompt(ds, session);
    session = submitSocraticAnswer(ds, session, p.correctId).session;
  }

  // Test `harder` / `easier` / `just tell me` commands
  session = adjustDifficulty(session, 'harder');
  assert.equal(session.difficultyBias, 'harder');
  session = adjustDifficulty(session, 'easier');
  assert.equal(session.difficultyBias, 'normal');
  const jtBefore = session.subskills.find(s => s.termId === session.focusTermId).justTellMeCount;
  session = requestJustTellMe(ds, session);
  assert.equal(session.subskills.find(s => s.termId === session.focusTermId).justTellMeCount, jtBefore + 1);

  // Test Save State -> Resume From round-trip
  const saved = serializeSocraticState(session);
  assert.ok(saved.startsWith('SOCRATIC-STATE-V1:'));
  const restored = restoreSocraticState(ds, `resume from: ${saved}`);
  assert.equal(restored.trackId, session.trackId);
  assert.equal(restored.turn, session.turn);
  assert.equal(restored.subskills.length, session.subskills.length);

  // Drive loop cleanly until Devil's Advocate & Ambush fire, intentionally fail one Ambush to verify DEMOTION,
  // then answer everything right to unlock and pass the Final Capstone!
  let sawDevil = false;
  let sawDemotion = false;
  let steps = 0;
  while (session.phase !== 'completed' && steps < 120) {
    steps++;
    const prompt = buildSocraticPrompt(ds, session);
    if (prompt.mode === 'devil_advocate') sawDevil = true;
    if (prompt.mode === 'ambush' && !sawDemotion) {
      const wrong = prompt.options.find(o => o.id !== prompt.correctId).id;
      const res = submitSocraticAnswer(ds, session, wrong);
      assert.equal(res.demoted, true, 'Missing an ambush review MUST demote the subskill on the spot');
      sawDemotion = true;
      session = res.session;
      continue;
    }
    session = submitSocraticAnswer(ds, session, prompt.correctId).session;
  }

  assert.equal(sawDevil, true, 'Devil Advocate pressure-test must trigger before independent promotions');
  assert.equal(sawDemotion, true, 'Unannounced ambush review must trigger and demote on miss');
  assert.equal(session.phase, 'completed', `Should graduate Final Capstone within bounded steps (finished in ${steps})`);

  const report = buildBlindSpotsReport(session);
  assert.equal(report.ranked.length, 4);
  assert.ok(report.ranked[0].demotions >= 1, 'Demoted subskill must rank #1 in Weakest Blind-Spots Report');
  assert.match(report.markdown, /Socratic Mastery Blind-Spots Report/);
});

test('Socratic Tutor backend RPC responds cleanly across tracks, start, answer, and blindSpots', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const mod = activate({ host: { getDataset: async () => ds } });
  const tracks = await mod.call('tracks');
  assert.ok(tracks.length >= 8);
  const started = await mod.call('start', { trackId: 'cross-layer-sprint' });
  assert.ok(started.prompt && started.asciiMap);
  const answered = await mod.call('answer', { session: started.session, optionId: started.prompt.correctId });
  assert.equal(answered.isCorrect, true);
  const bs = await mod.call('blindSpots', { session: answered.session });
  assert.ok(bs.markdown.includes('Weakest Areas'));
  await assert.rejects(() => mod.call('nonexistent'));
});
