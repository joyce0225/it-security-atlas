/**
 * Official Plugin #11: `socratic-tutor` ("Socratic Dojo") — Jane Street Socratic Mastery Engine.
 *
 * Implements Jane Street's open-source `socratic-tutor` methodology deterministically in pure JS
 * (zero dependencies — runs identically in Node 22 and Browser):
 *   1. Diagnostic Placement ("Test Before Teaching"): 4-5 escalating probes -> honest 0-5 baseline
 *   2. 0-5 Skill Map with Unicode block bars (`█` / `░`), updated on every level change
 *   3. One-Question Socratic Loop: wrong -> narrowing contradiction probe (no spoiler until 2 misses);
 *      right -> periodic Devil's Advocate pressure-test ("sure that wasn't a guess?")
 *   4. Earned Level-Ups: requires >= 2 independent checks including >= 1 unprompted cold recall
 *   5. Unannounced Ambush Reviews: fail an earlier subskill -> IMMEDIATE DEMOTION on the spot
 *   6. Gated Final Capstone: unlocks only when ALL subskills reach target (4/5 or 5/5) -> Blind-Spots Dossier
 *   7. Full Commands: show progress, harder/easier, just tell me, save state / resume from
 */

export const LEVEL_LABELS = Object.freeze({
  0: 'unaware',
  1: 'heard of it',
  2: 'can follow along',
  3: 'can do with help',
  4: 'independent',
  5: 'teachable / edge cases',
});

const ANGLES = ['trust_boundary', 'abuse_mode', 'hardening', 'devil_advocate'];

function hashString(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicShuffle(arr, seedStr) {
  const out = [...arr];
  let seed = hashString(seedStr) || 1;
  for (let i = out.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function shortTitle(term) {
  return String(term?.name || term?.id || '').split('(')[0].trim();
}

function clip(str, max = 148) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * List available Socratic Tracks: 1 fast Cross-Layer 4-Subskill Sprint + all 7 Computing Layers (6 subskills each).
 */
export function listSocraticTracks(ds) {
  const terms = ds?.terms || [];
  const layers = ds?.layers || [];
  const rankMap = new Map((ds?.rankings || []).map(r => [r.termId, r]));
  const termMap = new Map(terms.map(t => [t.id, t]));

  const sprintIds = ['mcp', 'oauth2', 'ssrf-egress-control', 'ebpf'].filter(id => termMap.has(id));
  const fallbackSprint = sprintIds.length >= 4
    ? sprintIds
    : terms.slice(0, 4).map(t => t.id);

  const tracks = [
    {
      id: 'cross-layer-sprint',
      name: 'Cross-Layer Security Sprint (4 Subskills)',
      shortName: '4-Skill Sprint',
      description: 'Fastest full Jane Street loop (Diagnostic → Grilling → Ambush → Capstone) across AI, Identity, Network, and Kernel boundaries.',
      termIds: fallbackSprint,
      estimatedMin: 5,
    },
  ];

  for (const layer of layers) {
    const layerTerms = terms
      .filter(t => t.layer === layer.id)
      .sort((a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0))
      .slice(0, 6);
    if (layerTerms.length >= 4) {
      tracks.push({
        id: `layer:${layer.id}`,
        name: `L0${layer.order} ${layer.name} (${layerTerms.length} Subskills)`,
        shortName: `L0${layer.order} ${layer.shortName}`,
        description: layer.coreQuestion,
        termIds: layerTerms.map(t => t.id),
        estimatedMin: 12,
      });
    }
  }

  return tracks;
}

/**
 * Create a brand-new Socratic tutoring session starting in Diagnostic Placement ("test before teaching").
 */
export function createSocraticSession(ds, {
  trackId = 'cross-layer-sprint',
  targetLevel = 4,
  difficultyBias = 'normal',
} = {}) {
  const tracks = listSocraticTracks(ds);
  const track = tracks.find(t => t.id === trackId) || tracks[0];
  const termMap = new Map((ds?.terms || []).map(t => [t.id, t]));
  const safeTarget = targetLevel === 5 ? 5 : 4;

  const subskills = track.termIds
    .map(id => termMap.get(id))
    .filter(Boolean)
    .map(t => ({
      termId: t.id,
      name: shortTitle(t),
      layer: t.layer,
      level: 0,
      verifiedChecks: 0, // independent checks at current level (need >= 2 to level up)
      coldPasses: 0,     // unprompted cold-recall passes at current level (need >= 1 to level up)
      devilPassed: false,
      misses: 0,
      demotions: 0,
      justTellMeCount: 0,
      lastTestedTurn: -1,
      lastAngleIdx: 0,
      demotedRecently: false,
      misconceptions: [],
    }));

  // Diagnostic spans easy -> hard across up to 5 subskills
  const diagQueue = subskills.slice(0, Math.min(5, subskills.length)).map(s => s.termId);

  return {
    version: 1,
    trackId: track.id,
    trackName: track.name,
    targetLevel: safeTarget,
    difficultyBias: ['easier', 'normal', 'harder'].includes(difficultyBias) ? difficultyBias : 'normal',
    phase: 'diagnostic', // 'diagnostic' | 'loop' | 'capstone' | 'completed'
    turn: 0,
    subskills,
    focusTermId: diagQueue[0] || null,
    diagQueue,
    diagIndex: 0,
    pendingMode: 'diagnostic', // 'diagnostic' | 'normal' | 'devil_advocate' | 'ambush' | 'capstone'
    pendingAngle: 'trust_boundary',
    attemptOnCurrent: 0,
    hintUsedOnCurrent: false,
    capstoneQueue: [],
    capstoneIndex: 0,
    capstoneResults: [],
    lastFeedback: null,
    history: [],
    xpEarned: 0,
    startedAt: new Date().toISOString(),
  };
}

/**
 * Render Jane Street's exact Unicode block progress bar (`█` / `░`) and 0-5 Skill Map.
 */
export function renderSkillMapAscii(session) {
  const skills = session?.subskills || [];
  const target = session?.targetLevel || 4;
  const maxTotal = Math.max(1, skills.length * target);
  const currentTotal = skills.reduce((sum, s) => sum + Math.min(target, s.level), 0);
  const overallPct = Math.round((currentTotal / maxTotal) * 100);
  const overallFilled = Math.round((overallPct / 100) * 10);
  const overallBar = '█'.repeat(overallFilled) + '░'.repeat(10 - overallFilled);

  const shortTopic = String(session.trackName || 'Topic').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const lines = [
    `Topic: ${shortTopic.slice(0, 34).padEnd(34)} overall: ${overallBar} ${overallPct}%`,
    '--------------------------------------------------------------------',
  ];

  for (const s of skills) {
    const filled = Math.max(0, Math.min(5, s.level)) * 2;
    const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
    const label = s.name.slice(0, 24).padEnd(24);
    let tag;
    if (s.demotedRecently) tag = '⚡ DEMOTED';
    else if (s.termId === session.focusTermId && session.phase !== 'completed') tag = '← current focus';
    else if (s.level >= target) tag = `★ ${LEVEL_LABELS[s.level]}`;
    else tag = LEVEL_LABELS[s.level] || '';
    lines.push(`${label} [${bar}]  ${s.level}/5  ${tag}`);
  }
  lines.push('--------------------------------------------------------------------');
  return lines.join('\n');
}

/**
 * Build one sharp Socratic question for the active turn from real first-principles Atlas data.
 */
export function buildSocraticPrompt(ds, session) {
  if (!session || session.phase === 'completed') return null;

  const terms = ds?.terms || [];
  const termMap = new Map(terms.map(t => [t.id, t]));
  const targetId = session.phase === 'diagnostic'
    ? session.diagQueue[session.diagIndex]
    : session.phase === 'capstone'
      ? session.capstoneQueue[session.capstoneIndex]?.termId
      : session.focusTermId;

  const term = termMap.get(targetId) || terms[0];
  if (!term) return null;

  const skill = session.subskills.find(s => s.termId === term.id) || session.subskills[0];
  const mode = session.phase === 'diagnostic'
    ? 'diagnostic'
    : session.phase === 'capstone'
      ? 'capstone'
      : session.pendingMode || 'normal';

  const angle = session.phase === 'capstone'
    ? (session.capstoneQueue[session.capstoneIndex]?.angle || 'trust_boundary')
    : (session.pendingAngle || ANGLES[(skill?.lastAngleIdx || 0) % ANGLES.length]);

  const seed = `${session.trackId}:${term.id}:${angle}:${session.turn}:${session.difficultyBias}`;
  const optionCount = session.difficultyBias === 'easier' ? 3 : 4;

  // Prefer peers from the same layer as harder distractors when difficultyBias === 'harder'
  const otherPool = terms.filter(t => t.id !== term.id);
  const sameLayer = otherPool.filter(t => t.layer === term.layer);
  const distractorPool = session.difficultyBias === 'harder' && sameLayer.length >= 3
    ? sameLayer
    : otherPool;
  const distractors = deterministicShuffle(distractorPool, seed).slice(0, optionCount - 1);

  let eyebrow;
  let question;
  let correctText;
  let distractorTexts;
  let socraticProbe;
  let directExplanation;

  const tName = shortTitle(term);

  if (angle === 'devil_advocate' && term.confusedWith?.length) {
    const cw = term.confusedWith[0];
    const twin = termMap.get(cw.termId);
    const twinName = twin ? shortTitle(twin) : cw.termId;
    eyebrow = mode === 'devil_advocate'
      ? '🔥 DEVIL’S ADVOCATE CHALLENGE — PROVE IT WASN’T A LUCKY GUESS'
      : '⚡ DISTINCTION PROBE';
    question = `A teammate argues "${tName}" and "${twinName}" solve the exact same security problem so we can drop one. What is the real first-principles distinction that refutes them?`;
    correctText = clip(cw.distinction, 165);
    distractorTexts = distractors.map(d => {
      if (d.confusedWith?.[0]?.distinction) return clip(d.confusedWith[0].distinction, 165);
      return clip(d.firstPrinciples.trustBoundary, 165);
    });
    socraticProbe = `Not quite — trace the actual mechanism of ${tName}: "${clip(term.firstPrinciples.mentalModel, 110)}". What responsibility stays strictly inside ${tName} vs ${twinName}?`;
    directExplanation = `${tName} vs ${twinName}: ${cw.distinction}`;
  } else if (angle === 'abuse_mode' || (angle === 'devil_advocate' && !term.confusedWith?.length)) {
    eyebrow = mode === 'ambush'
      ? '⚡ UNANNOUNCED AMBUSH REVIEW — MISS AND YOU GET DEMOTED'
      : mode === 'devil_advocate'
        ? '🔥 DEVIL’S ADVOCATE — DEFEND YOUR ANSWER UNDER ATTACK'
        : mode === 'diagnostic'
          ? `🎯 DIAGNOSTIC PROBE ${session.diagIndex + 1}/${session.diagQueue.length} (NO HINTS — BASELINE TEST)`
          : mode === 'capstone'
            ? `🏆 FINAL CAPSTONE ${session.capstoneIndex + 1}/${session.capstoneQueue.length}`
            : `🧠 SOCRATIC DRILL · ${tName} (Lv.${skill?.level ?? 0}/5)`;
    question = mode === 'devil_advocate'
      ? `Hold on — suppose an engineer claims "${tName}" is already deployed so we're safe. Which real-world abuse mode STILL breaks it if its core assumption fails?`
      : `An incident alert fires involving ${tName}. Which concrete abuse mode exploits its broken trust boundary?`;
    correctText = clip(term.forSecurityAnalysts.abuseModes[0], 165);
    distractorTexts = distractors.map(d => clip(d.forSecurityAnalysts.abuseModes[0], 165));
    socraticProbe = `Look closer at where security breaks inside ${tName}: "${clip(term.firstPrinciples.trustBoundary, 130)}". Which failure directly violates THAT boundary?`;
    directExplanation = `In ${tName}, attackers exploit: ${term.forSecurityAnalysts.abuseModes[0]} (Boundary: ${term.firstPrinciples.trustBoundary})`;
  } else if (angle === 'hardening') {
    eyebrow = mode === 'ambush'
      ? '⚡ UNANNOUNCED AMBUSH REVIEW — MISS AND YOU GET DEMOTED'
      : mode === 'capstone'
        ? `🏆 FINAL CAPSTONE ${session.capstoneIndex + 1}/${session.capstoneQueue.length}`
        : `🔧 ENGINEER HARDENING PROBE · ${tName} (Lv.${skill?.level ?? 0}/5)`;
    question = `A PR introduces this anti-pattern for ${tName}: "${clip(term.forEngineers.antiPattern, 135)}". Which secure-by-default pattern actually fixes the root cause?`;
    correctText = clip(term.forEngineers.securePattern, 165);
    distractorTexts = distractors.map(d => clip(d.forEngineers.securePattern, 165));
    socraticProbe = `Think from first principles — WHY does "${clip(term.forEngineers.antiPattern, 90)}" fail? Look at "${clip(term.firstPrinciples.mentalModel, 100)}" and pick the control that closes that exact gap.`;
    directExplanation = `Secure pattern for ${tName}: ${term.forEngineers.securePattern}`;
  } else {
    eyebrow = mode === 'diagnostic'
      ? `🎯 DIAGNOSTIC PROBE ${session.diagIndex + 1}/${session.diagQueue.length} (TEST BEFORE TEACHING)`
      : mode === 'ambush'
        ? '⚡ UNANNOUNCED AMBUSH REVIEW — MISS AND YOU GET DEMOTED'
        : mode === 'capstone'
          ? `🏆 FINAL CAPSTONE ${session.capstoneIndex + 1}/${session.capstoneQueue.length}`
          : `🧠 TRUST-BOUNDARY PROBE · ${tName} (Lv.${skill?.level ?? 0}/5)`;
    question = `Without looking up docs: what is the core Trust Boundary where security breaks inside ${tName}?`;
    correctText = clip(term.firstPrinciples.trustBoundary, 165);
    distractorTexts = distractors.map(d => clip(d.firstPrinciples.trustBoundary, 165));
    socraticProbe = `Pause and trace how ${tName} works: "${clip(term.firstPrinciples.whyItExists, 130)}". Where do untrusted inputs meet privileged execution or state?`;
    directExplanation = `${tName} Trust Boundary: ${term.firstPrinciples.trustBoundary}`;
  }

  const rawOptions = [
    { id: 'opt-correct', text: correctText, isCorrect: true },
    ...distractorTexts.map((txt, idx) => ({ id: `opt-d-${idx}`, text: txt, isCorrect: false })),
  ];
  const options = deterministicShuffle(rawOptions, `${seed}:opts`).map((o, idx) => ({
    id: String.fromCharCode(97 + idx), // a, b, c, d
    text: o.text,
    isCorrect: o.isCorrect,
  }));

  const correctOption = options.find(o => o.isCorrect);

  return {
    termId: term.id,
    termName: tName,
    mode,
    angle,
    eyebrow,
    question,
    options: options.map(({ id, text }) => ({ id, text })),
    correctId: correctOption.id,
    socraticProbe,
    directExplanation,
    attemptOnCurrent: session.attemptOnCurrent,
  };
}

function pickNextFocusSubskill(subskills, targetLevel, excludeId = null) {
  const below = subskills
    .filter(s => s.level < targetLevel && s.termId !== excludeId)
    .sort((a, b) => (b.demotedRecently ? 1 : 0) - (a.demotedRecently ? 1 : 0) || a.level - b.level || a.lastTestedTurn - b.lastTestedTurn);
  if (below.length > 0) return below[0];
  const anyBelow = subskills.filter(s => s.level < targetLevel).sort((a, b) => a.level - b.level);
  return anyBelow[0] || subskills[0];
}

function shouldTriggerAmbush(nextSession, currentTermId) {
  if (nextSession.phase !== 'loop') return null;
  if (nextSession.turn > 0 && nextSession.turn % 3 === 0) {
    const candidates = nextSession.subskills
      .filter(s => s.termId !== currentTermId && s.level >= 2 && (nextSession.turn - s.lastTestedTurn) >= 2)
      .sort((a, b) => a.lastTestedTurn - b.lastTestedTurn);
    if (candidates.length > 0) return candidates[0];
  }
  return null;
}

function allSubskillsAtTarget(session) {
  return session.subskills.every(s => s.level >= session.targetLevel);
}

function buildCapstoneQueue(session) {
  const queue = session.subskills.map((s, i) => ({
    termId: s.termId,
    angle: ANGLES[(i + 1) % ANGLES.length],
  }));
  // Add 1 integrative cross-skill hard probe on the historically weakest subskill
  const weakest = [...session.subskills].sort((a, b) => (b.demotions + b.misses) - (a.demotions + a.misses))[0];
  if (weakest) {
    queue.push({ termId: weakest.termId, angle: 'devil_advocate' });
  }
  return queue;
}

/**
 * Process a learner's answer under strict Jane Street Socratic evaluation rules.
 */
export function submitSocraticAnswer(ds, prevSession, chosenOptionId) {
  const session = structuredClone(prevSession);
  const prompt = buildSocraticPrompt(ds, session);
  if (!prompt) return { session, outcome: 'completed' };

  const isCorrect = chosenOptionId === prompt.correctId;
  const skill = session.subskills.find(s => s.termId === prompt.termId);

  // --- PHASE 1: DIAGNOSTIC PLACEMENT (Test Before Teaching) ---
  if (session.phase === 'diagnostic') {
    session.turn += 1;
    if (skill) {
      skill.lastTestedTurn = session.turn;
      if (isCorrect) {
        // Honest baseline: 1 cold check places at 2/5 (never gifts 4/5 from a single diagnostic question!)
        skill.level = 2;
        skill.verifiedChecks = 1;
        skill.coldPasses = 1;
        session.xpEarned += 15;
      } else {
        skill.level = 0;
        skill.misses += 1;
        skill.misconceptions.push(`Diagnostic miss on ${prompt.angle}`);
      }
    }
    session.diagIndex += 1;

    if (session.diagIndex >= session.diagQueue.length) {
      session.phase = 'loop';
      const nextSkill = pickNextFocusSubskill(session.subskills, session.targetLevel);
      session.focusTermId = nextSkill.termId;
      session.pendingMode = 'normal';
      session.pendingAngle = 'abuse_mode';
      session.attemptOnCurrent = 0;
      session.hintUsedOnCurrent = false;
      session.lastFeedback = {
        tone: isCorrect ? 'pass' : 'probe',
        headline: 'Diagnostic Complete — Here Is Your Honest 0–5 Baseline',
        detail: `No sugarcoating: we start with your weakest subskill (${nextSkill.name}, Lv.${nextSkill.level}/5). Earn Level ${session.targetLevel}/5 on EVERY subskill to unlock the Final Capstone.`,
      };
    } else {
      const nextDiagTermId = session.diagQueue[session.diagIndex];
      session.focusTermId = nextDiagTermId;
      session.pendingAngle = ANGLES[session.diagIndex % 3];
      session.lastFeedback = {
        tone: 'neutral',
        headline: `Diagnostic ${session.diagIndex}/${session.diagQueue.length} Recorded`,
        detail: 'No lecturing during placement — moving straight to the next diagnostic probe.',
      };
    }
    return { session, isCorrect };
  }

  // --- PHASE 4: GATED FINAL CAPSTONE ---
  if (session.phase === 'capstone') {
    session.turn += 1;
    session.capstoneResults.push({ termId: prompt.termId, termName: prompt.termName, angle: prompt.angle, ok: isCorrect });
    if (!isCorrect && skill) {
      skill.misses += 1;
      skill.misconceptions.push(`Capstone slip on ${prompt.angle}`);
    } else {
      session.xpEarned += 25;
    }
    session.capstoneIndex += 1;

    if (session.capstoneIndex >= session.capstoneQueue.length) {
      const passedCount = session.capstoneResults.filter(r => r.ok).length;
      const total = session.capstoneResults.length;
      const passThreshold = Math.ceil(total * 0.8);
      if (passedCount >= passThreshold) {
        session.phase = 'completed';
        session.xpEarned += 100;
        session.lastFeedback = {
          tone: 'pass',
          headline: `🏆 CAPSTONE PASSED (${passedCount}/${total}) — Independent Mastery Proven!`,
          detail: 'All track mechanisms earned Mastered status. Review your Weakest Blind-Spots Dossier below.',
        };
      } else {
        // Failed Capstone -> demote missed subskills and send back into Socratic loop!
        const missedIds = [...new Set(session.capstoneResults.filter(r => !r.ok).map(r => r.termId))];
        for (const mid of missedIds) {
          const ms = session.subskills.find(s => s.termId === mid);
          if (ms) {
            ms.level = Math.max(2, session.targetLevel - 1);
            ms.verifiedChecks = 0;
            ms.coldPasses = 0;
            ms.demotions += 1;
            ms.demotedRecently = true;
          }
        }
        session.phase = 'loop';
        const nextFocus = pickNextFocusSubskill(session.subskills, session.targetLevel);
        session.focusTermId = nextFocus.termId;
        session.pendingMode = 'normal';
        session.pendingAngle = 'hardening';
        session.capstoneQueue = [];
        session.capstoneIndex = 0;
        session.capstoneResults = [];
        session.lastFeedback = {
          tone: 'demote',
          headline: `⚡ CAPSTONE FAILED (${passedCount}/${total}) — Demoted & Returned to Socratic Loop`,
          detail: `Weak subskill(s) were demoted back to Lv.${nextFocus.level}/5. Re-earn independent mastery before retrying the Capstone.`,
        };
      }
    } else {
      session.lastFeedback = {
        tone: isCorrect ? 'pass' : 'probe',
        headline: `Capstone Question ${session.capstoneIndex}/${session.capstoneQueue.length} Logged`,
        detail: 'Keep going — full Capstone verdict unlocks after the final integrative check.',
      };
    }
    return { session, isCorrect };
  }

  // --- PHASE 2 & 3: SOCRATIC LOOP + DEVIL'S ADVOCATE + AMBUSH DEMOTIONS ---
  if (!isCorrect) {
    // AMBUSH FAILURE -> IMMEDIATE DEMOTION ON THE SPOT!
    if (prompt.mode === 'ambush' && skill) {
      const oldLvl = skill.level;
      skill.level = oldLvl >= 4 ? Math.max(1, oldLvl - 2) : Math.max(0, oldLvl - 1);
      skill.verifiedChecks = 0;
      skill.coldPasses = 0;
      skill.misses += 1;
      skill.demotions += 1;
      skill.demotedRecently = true;
      skill.misconceptions.push(`Failed ambush review on ${prompt.angle} (demoted ${oldLvl}→${skill.level})`);
      session.turn += 1;
      skill.lastTestedTurn = session.turn;
      session.focusTermId = skill.termId; // pull demoted skill back to front immediately!
      session.pendingMode = 'normal';
      skill.lastAngleIdx = (skill.lastAngleIdx + 1) % ANGLES.length;
      session.pendingAngle = ANGLES[skill.lastAngleIdx];
      session.attemptOnCurrent = 0;
      session.hintUsedOnCurrent = false;
      session.lastFeedback = {
        tone: 'demote',
        headline: `⚡ AMBUSH FAILED — ${skill.name} DEMOTED (Lv.${oldLvl}/5 → Lv.${skill.level}/5)`,
        detail: `Spaced recall caught a gap. ${prompt.socraticProbe} We're bringing ${skill.name} back to current focus immediately.`,
      };
      return { session, isCorrect: false, demoted: true };
    }

    // DEVIL'S ADVOCATE FAILURE -> caught a lucky guess! No level up, reset streak on this check
    if (prompt.mode === 'devil_advocate' && skill) {
      skill.misses += 1;
      skill.verifiedChecks = Math.max(0, skill.verifiedChecks - 1);
      skill.misconceptions.push(`Broke under Devil's Advocate pressure on ${prompt.angle}`);
      session.turn += 1;
      skill.lastTestedTurn = session.turn;
      session.pendingMode = 'normal';
      skill.lastAngleIdx = (skill.lastAngleIdx + 1) % ANGLES.length;
      session.pendingAngle = ANGLES[skill.lastAngleIdx];
      session.attemptOnCurrent = 0;
      session.hintUsedOnCurrent = false;
      session.lastFeedback = {
        tone: 'probe',
        headline: `🔥 Devil’s Advocate Caught a Crack — No Level-Up Yet`,
        detail: `Your previous answer looked right, but couldn't survive pressure. ${prompt.socraticProbe}`,
      };
      return { session, isCorrect: false };
    }

    // NORMAL WRONG ATTEMPT 1 -> NO SPOILER! Narrowing Socratic Contradiction Probe!
    if (session.attemptOnCurrent === 0) {
      session.attemptOnCurrent = 1;
      session.hintUsedOnCurrent = true;
      if (skill) skill.misses += 1;
      session.lastFeedback = {
        tone: 'probe',
        headline: 'Not quite — Zero Spoilers. Find the Contradiction Yourself:',
        detail: prompt.socraticProbe,
      };
      return { session, isCorrect: false, retrySameQuestion: true };
    }

    // NORMAL WRONG ATTEMPT 2 -> Give concise direct explanation, NO cold-recall credit, switch angle!
    session.turn += 1;
    if (skill) {
      skill.misses += 1;
      skill.lastTestedTurn = session.turn;
      skill.lastAngleIdx = (skill.lastAngleIdx + 1) % ANGLES.length;
      skill.misconceptions.push(`2 consecutive misses on ${prompt.angle}`);
    }
    session.attemptOnCurrent = 0;
    session.hintUsedOnCurrent = false;
    session.pendingMode = 'normal';
    session.pendingAngle = ANGLES[(skill?.lastAngleIdx || 1) % ANGLES.length];
    session.lastFeedback = {
      tone: 'explain',
      headline: 'Direct First-Principles Clarification (Re-Testing From a Fresh Angle Next)',
      detail: `${prompt.directExplanation} — Now prove you actually absorbed it on a different angle (cold recall required).`,
    };
    return { session, isCorrect: false };
  }

  // --- CORRECT ANSWER IN SOCRATIC LOOP ---
  session.turn += 1;
  const wasCold = !session.hintUsedOnCurrent && session.attemptOnCurrent === 0;
  let promoted = false;
  let feedbackHeadline = '';
  let feedbackDetail = '';

  if (skill) {
    skill.lastTestedTurn = session.turn;
    skill.demotedRecently = false;
    skill.verifiedChecks += 1;
    if (wasCold) skill.coldPasses += 1;
    if (prompt.mode === 'devil_advocate') skill.devilPassed = true;
    session.xpEarned += wasCold ? 20 : 10;

    // Trigger Devil's Advocate Challenge BEFORE promoting to Lv.3, Lv.4, or Lv.5!
    const readyToPromote = skill.verifiedChecks >= 2 && skill.coldPasses >= 1;
    const needsDevilGate = prompt.mode === 'normal' && skill.level >= 2 && !skill.devilPassed && readyToPromote;

    if (needsDevilGate) {
      session.pendingMode = 'devil_advocate';
      session.pendingAngle = 'devil_advocate';
      session.attemptOnCurrent = 0;
      session.hintUsedOnCurrent = false;
      session.lastFeedback = {
        tone: 'devil',
        headline: `🔥 Hold On — Are You Sure You Didn’t Guess?`,
        detail: `You answered ${skill.name} correctly, but Jane Street rules require surviving a Devil’s Advocate pressure test before advancing to Lv.${skill.level + 1}/5.`,
      };
      return { session, isCorrect: true, devilTriggered: true };
    }

    if (readyToPromote && skill.level < 5) {
      const oldLvl = skill.level;
      skill.level += 1;
      skill.verifiedChecks = 0;
      skill.coldPasses = 0;
      skill.devilPassed = false;
      promoted = true;
      session.xpEarned += 25;
      feedbackHeadline = `⬆ ${skill.name} Promoted: Lv.${oldLvl}/5 → Lv.${skill.level}/5 (${LEVEL_LABELS[skill.level]})`;
      feedbackDetail = prompt.mode === 'ambush'
        ? 'Ambush survived and mastery reinforced!'
        : `Earned via independent verified checks + cold recall (+25 XP).`;
    } else {
      const checksNeeded = Math.max(0, 2 - skill.verifiedChecks);
      const coldNeeded = Math.max(0, 1 - skill.coldPasses);
      feedbackHeadline = prompt.mode === 'ambush'
        ? `✓ Ambush Survived — ${skill.name} Holds Lv.${skill.level}/5`
        : `✓ Verified Check (${skill.verifiedChecks}/2 checks, ${skill.coldPasses}/1 cold recall)`;
      feedbackDetail = checksNeeded > 0 || coldNeeded > 0
        ? `Still need ${checksNeeded} more check(s) and ${coldNeeded} cold recall(s) to earn Lv.${Math.min(5, skill.level + 1)}/5.`
        : 'Mastery verified.';
    }

    skill.lastAngleIdx = (skill.lastAngleIdx + 1) % ANGLES.length;
  }

  session.attemptOnCurrent = 0;
  session.hintUsedOnCurrent = false;

  // Check if ALL subskills hit target -> Unlock Gated Final Capstone!
  if (allSubskillsAtTarget(session)) {
    session.phase = 'capstone';
    session.capstoneQueue = buildCapstoneQueue(session);
    session.capstoneIndex = 0;
    session.capstoneResults = [];
    session.pendingMode = 'capstone';
    session.lastFeedback = {
      tone: 'pass',
      headline: `🏆 ALL SUBSKILLS REACHED Lv.${session.targetLevel}/5 — FINAL CAPSTONE UNLOCKED!`,
      detail: `Every subskill passed independent mastery. Complete the ${session.capstoneQueue.length}-question mixed Capstone to graduate and generate your Weakest Blind-Spots Dossier.`,
    };
    return { session, isCorrect: true, promoted, capstoneUnlocked: true };
  }

  // Decide next step: Unannounced Ambush Review vs Next Focus Subskill
  const ambushSkill = shouldTriggerAmbush(session, prompt.termId);
  if (ambushSkill) {
    session.focusTermId = ambushSkill.termId;
    session.pendingMode = 'ambush';
    session.pendingAngle = ANGLES[(ambushSkill.lastAngleIdx + 2) % ANGLES.length];
    session.lastFeedback = {
      tone: 'ambush',
      headline: `${feedbackHeadline} · ⚡ AMBUSH REVIEW INCOMING!`,
      detail: `Unannounced spaced-recall check on earlier subskill "${ambushSkill.name}" (Lv.${ambushSkill.level}/5). Miss this and you drop a level!`,
    };
    return { session, isCorrect: true, promoted, ambushTriggered: true };
  }

  // Otherwise rotate smoothly to weakest subskill below target (or continue current if mid-promotion)
  const nextFocus = (skill && skill.level < session.targetLevel && !promoted)
    ? skill
    : pickNextFocusSubskill(session.subskills, session.targetLevel, promoted ? prompt.termId : null);
  session.focusTermId = nextFocus.termId;
  session.pendingMode = 'normal';
  session.pendingAngle = ANGLES[nextFocus.lastAngleIdx % ANGLES.length];
  session.lastFeedback = {
    tone: 'pass',
    headline: feedbackHeadline,
    detail: feedbackDetail,
  };
  return { session, isCorrect: true, promoted };
}

/**
 * Jane Street Command: `just tell me` — override Socratic mode for this question only (forfeits cold recall!).
 */
export function requestJustTellMe(ds, prevSession) {
  const session = structuredClone(prevSession);
  const prompt = buildSocraticPrompt(ds, session);
  if (!prompt) return session;
  const skill = session.subskills.find(s => s.termId === prompt.termId);
  if (skill) {
    skill.justTellMeCount += 1;
    skill.lastAngleIdx = (skill.lastAngleIdx + 1) % ANGLES.length;
    skill.misconceptions.push(`Used 'just tell me' override on ${prompt.angle}`);
  }
  session.hintUsedOnCurrent = false;
  session.attemptOnCurrent = 0;
  session.pendingMode = session.phase === 'diagnostic' ? 'diagnostic' : 'normal';
  session.pendingAngle = ANGLES[(skill?.lastAngleIdx || 1) % ANGLES.length];
  session.lastFeedback = {
    tone: 'explain',
    headline: `Override ("Just Tell Me") — Cold-Recall Credit Forfeited`,
    detail: `${prompt.directExplanation} — Switching to a fresh angle so you still have to prove cold recall.`,
  };
  return session;
}

/**
 * Jane Street Command: `harder` / `easier` — recalibrate question distractor tightness.
 */
export function adjustDifficulty(prevSession, direction) {
  const session = structuredClone(prevSession);
  const order = ['easier', 'normal', 'harder'];
  const idx = order.indexOf(session.difficultyBias);
  const nextIdx = direction === 'harder' ? Math.min(2, idx + 1) : Math.max(0, idx - 1);
  session.difficultyBias = order[nextIdx];
  session.lastFeedback = {
    tone: 'neutral',
    headline: `Difficulty Calibrated → ${session.difficultyBias.toUpperCase()}`,
    detail: session.difficultyBias === 'harder'
      ? 'Distractors now come exclusively from sibling mechanisms in the SAME layer.'
      : session.difficultyBias === 'easier'
        ? 'Narrowed to 3 options with wider cross-layer contrast.'
        : 'Standard 4-option cross-discipline rigor restored.',
  };
  return session;
}

/**
 * Compile the Brutal Weakest Blind-Spots Report after passing Capstone (or anytime as a live diagnostic).
 */
export function buildBlindSpotsReport(session) {
  const ranked = [...(session?.subskills || [])]
    .map(s => ({
      ...s,
      weaknessScore: s.demotions * 30 + s.misses * 10 + s.justTellMeCount * 15 + Math.max(0, (session.targetLevel - s.level) * 20),
    }))
    .sort((a, b) => b.weaknessScore - a.weaknessScore);

  const mdLines = [
    `# Socratic Mastery Blind-Spots Report — ${session.trackName}`,
    '',
    '```text',
    renderSkillMapAscii(session),
    '```',
    '',
    '## Weakest Areas & Recommended Re-Drills',
    ...ranked.map((s, idx) =>
      `${idx + 1}. **${s.name}** (Lv.${s.level}/5) — Misses: ${s.misses}, Ambush Demotions: ${s.demotions}, Overrides: ${s.justTellMeCount}` +
      (s.misconceptions.length ? ` · Notes: ${s.misconceptions.slice(-2).join('; ')}` : ' · Clean mastery')
    ),
  ];

  return { ranked, markdown: mdLines.join('\n') };
}

/**
 * Jane Street Commands: `save state` / `resume from:` — portable, prototype-pollution-safe session serialization.
 */
export function serializeSocraticState(session) {
  const compact = {
    v: 1,
    trackId: session.trackId,
    targetLevel: session.targetLevel,
    difficultyBias: session.difficultyBias,
    phase: session.phase,
    turn: session.turn,
    focusTermId: session.focusTermId,
    diagQueue: session.diagQueue,
    diagIndex: session.diagIndex,
    pendingMode: session.pendingMode,
    pendingAngle: session.pendingAngle,
    xpEarned: session.xpEarned,
    subskills: session.subskills.map(s => ({
      termId: s.termId,
      level: s.level,
      verifiedChecks: s.verifiedChecks,
      coldPasses: s.coldPasses,
      devilPassed: s.devilPassed,
      misses: s.misses,
      demotions: s.demotions,
      justTellMeCount: s.justTellMeCount,
      lastTestedTurn: s.lastTestedTurn,
      lastAngleIdx: s.lastAngleIdx,
      misconceptions: (s.misconceptions || []).slice(-3),
    })),
  };
  return `SOCRATIC-STATE-V1:${JSON.stringify(compact)}`;
}

export function restoreSocraticState(ds, rawInput) {
  const str = String(rawInput || '').trim().replace(/^resume from:\s*/i, '').trim();
  const payloadStr = str.startsWith('SOCRATIC-STATE-V1:') ? str.slice('SOCRATIC-STATE-V1:'.length) : str;
  const parsed = JSON.parse(payloadStr);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('State payload must be a valid JSON object');
  }
  const fresh = createSocraticSession(ds, {
    trackId: typeof parsed.trackId === 'string' ? parsed.trackId : 'cross-layer-sprint',
    targetLevel: parsed.targetLevel === 5 ? 5 : 4,
    difficultyBias: parsed.difficultyBias,
  });

  const savedMap = new Map(
    (Array.isArray(parsed.subskills) ? parsed.subskills : [])
      .filter(s => s && typeof s.termId === 'string')
      .map(s => [s.termId, s])
  );

  fresh.phase = ['diagnostic', 'loop', 'capstone', 'completed'].includes(parsed.phase) ? parsed.phase : 'loop';
  fresh.turn = Math.max(0, Math.min(10000, Number(parsed.turn) || 0));
  fresh.diagIndex = Math.max(0, Math.min(fresh.diagQueue.length, Number(parsed.diagIndex) || 0));
  fresh.pendingMode = ['diagnostic', 'normal', 'devil_advocate', 'ambush', 'capstone'].includes(parsed.pendingMode)
    ? parsed.pendingMode
    : 'normal';
  fresh.pendingAngle = ANGLES.includes(parsed.pendingAngle) ? parsed.pendingAngle : 'trust_boundary';
  fresh.xpEarned = Math.max(0, Math.min(100000, Number(parsed.xpEarned) || 0));
  fresh.subskills = fresh.subskills.map(s => {
    const m = savedMap.get(s.termId);
    if (!m) return s;
    return {
      ...s,
      level: Math.max(0, Math.min(5, Number(m.level) || 0)),
      verifiedChecks: Math.max(0, Math.min(10, Number(m.verifiedChecks) || 0)),
      coldPasses: Math.max(0, Math.min(10, Number(m.coldPasses) || 0)),
      devilPassed: Boolean(m.devilPassed),
      misses: Math.max(0, Math.min(1000, Number(m.misses) || 0)),
      demotions: Math.max(0, Math.min(100, Number(m.demotions) || 0)),
      justTellMeCount: Math.max(0, Math.min(100, Number(m.justTellMeCount) || 0)),
      lastTestedTurn: Number.isFinite(Number(m.lastTestedTurn)) ? Number(m.lastTestedTurn) : -1,
      lastAngleIdx: Math.max(0, Math.min(10, Number(m.lastAngleIdx) || 0)),
      misconceptions: Array.isArray(m.misconceptions) ? m.misconceptions.filter(x => typeof x === 'string').slice(-3) : [],
    };
  });
  if (typeof parsed.focusTermId === 'string' && fresh.subskills.some(s => s.termId === parsed.focusTermId)) {
    fresh.focusTermId = parsed.focusTermId;
  }
  if (fresh.phase === 'capstone') {
    fresh.capstoneQueue = buildCapstoneQueue(fresh);
  }
  fresh.lastFeedback = {
    tone: 'neutral',
    headline: '✓ Session Restored via `resume from:`',
    detail: `Resumed "${fresh.trackName}" at turn ${fresh.turn} (${fresh.phase} phase).`,
  };
  return fresh;
}

export function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');
      if (method === 'tracks') return listSocraticTracks(ds);
      if (method === 'start') {
        const session = createSocraticSession(ds, args);
        return { session, asciiMap: renderSkillMapAscii(session), prompt: buildSocraticPrompt(ds, session) };
      }
      if (method === 'answer') {
        const { session, isCorrect, demoted, promoted } = submitSocraticAnswer(ds, args.session, args.optionId);
        return { session, isCorrect, demoted: Boolean(demoted), promoted: Boolean(promoted), asciiMap: renderSkillMapAscii(session), prompt: buildSocraticPrompt(ds, session) };
      }
      if (method === 'blindSpots') return buildBlindSpotsReport(args.session);
      throw new Error(`Unknown method on socratic-tutor: ${method}`);
    },
    dispose() {},
  };
}
