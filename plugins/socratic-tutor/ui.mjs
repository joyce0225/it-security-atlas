/**
 * Browser UI for Official Plugin #11: `socratic-tutor` ("Socratic Dojo").
 * Faithful interactive implementation of Jane Street's `socratic-tutor` skill
 * grounded in IT & Security Atlas's 215+ first-principles mechanisms.
 */

import {
  LEVEL_LABELS,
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
} from './backend.mjs';

const STORAGE_SOCRATIC = 'it-security-atlas:socratic:v1';
const STORAGE_PROGRESS = 'it-security-atlas:progress:v1';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readLatestProgress(ctxProgress) {
  let local = null;
  try {
    const raw = localStorage.getItem(STORAGE_PROGRESS);
    if (raw) local = JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  if (ctxProgress && local) {
    const ctxTs = Date.parse(ctxProgress.updatedAt || '') || 0;
    const locTs = Date.parse(local.updatedAt || '') || 0;
    return locTs > ctxTs ? local : ctxProgress;
  }
  return ctxProgress || local || { xp: 0, streak: 0 };
}

function loadSavedSession(ds) {
  try {
    const raw = localStorage.getItem(STORAGE_SOCRATIC);
    if (!raw) return null;
    return restoreSocraticState(ds, raw);
  } catch {
    return null;
  }
}

function persistSession(session) {
  try {
    localStorage.setItem(STORAGE_SOCRATIC, serializeSocraticState(session));
  } catch {
    // ignore storage quota errors
  }
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      let ds = initialContext.dataset;
      let currentProgress = initialContext.progress || null;
      let session = loadSavedSession(ds) || createSocraticSession(ds, { trackId: 'cross-layer-sprint', targetLevel: 4 });
      let showAsciiMap = (typeof window !== 'undefined' && window.innerWidth < 640) ? false : true;
      let guidedMode = false;
      let statusToast = '';
      let resumeDraft = '';

      const root = document.createElement('div');
      root.className = 'soc-root';
      container.append(root);

      function render() {
        const tracks = listSocraticTracks(ds);
        const prompt = buildSocraticPrompt(ds, session);
        const asciiMap = renderSkillMapAscii(session);
        const blindSpots = buildBlindSpotsReport(session);
        const readyCount = session.subskills.filter(s => s.level >= session.targetLevel).length;
        const totalSkills = session.subskills.length;

        const phaseLabel = session.phase === 'diagnostic'
          ? `PHASE 1 · DIAGNOSTIC PLACEMENT (${session.diagIndex + 1}/${session.diagQueue.length})`
          : session.phase === 'capstone'
            ? `PHASE 4 · GATED FINAL CAPSTONE (${session.capstoneIndex + 1}/${session.capstoneQueue.length})`
            : session.phase === 'completed'
              ? '🏆 MASTERY PROVEN — CAPSTONE PASSED'
              : `PHASE 2/3 · SOCRATIC LOOP (${readyCount}/${totalSkills} AT Lv.${session.targetLevel}+)`;

        const fb = session.lastFeedback;

        root.innerHTML = `
          <section class="soc-hero">
            <div class="soc-hero-top">
              <div>
                <div class="soc-eyebrow">JANE STREET MAIEUTIC ENGINE · ZERO LECTURING · ZERO FLATTERY</div>
                <h2>Socratic Mastery Dojo — Prove It Before You Move On</h2>
                <p>Diagnostic placement first → ONE question at a time → wrong answers get sharper probes (zero spoilers) → right answers face Devil’s Advocate pressure tests → unannounced ambush reviews <strong>demote you on miss</strong> → Final Capstone unlocks only at Lv.${session.targetLevel}/5 across every subskill.</p>
              </div>
              <div class="soc-phase-pill phase-${esc(session.phase)}">${esc(phaseLabel)}</div>
            </div>

            <div class="soc-toolbar">
              <div class="soc-toolbar-group">
                <label class="soc-muted" for="soc-track-select">Track:</label>
                <select id="soc-track-select" class="soc-select" data-track-select>
                  ${tracks.map(t => `<option value="${esc(t.id)}" ${t.id === session.trackId ? 'selected' : ''}>${esc(t.name)} (~${t.estimatedMin}m)</option>`).join('')}
                </select>
                <div class="soc-seg" role="group" aria-label="Target Mastery Level">
                  <button type="button" class="${session.targetLevel === 4 ? 'is-active' : ''}" data-set-target="4">Target: 4/5 Independent</button>
                  <button type="button" class="${session.targetLevel === 5 ? 'is-active' : ''}" data-set-target="5">5/5 Edge Cases</button>
                </div>
                <button type="button" class="soc-btn" data-reset-session>↺ Restart Track</button>
              </div>
              <div class="soc-toolbar-group">
                <button type="button" class="soc-btn" data-cmd="easier">Easier</button>
                <button type="button" class="soc-btn" data-cmd="harder">Harder (${esc(session.difficultyBias)})</button>
                <button type="button" class="soc-btn ${guidedMode ? 'is-active' : ''}" data-toggle-guided aria-pressed="${guidedMode}">${guidedMode ? '🎓 Guided ✓' : '🔥 Hardcore'}</button>
                <button type="button" class="soc-btn" data-cmd="toggle-map">${showAsciiMap ? 'Hide' : 'Show'} Progress</button>
              </div>
            </div>
            ${guidedMode ? `<div class="soc-guided-banner">🎓 <strong>Guided Tutor Mode Active:</strong> Take your time — think about <em>which trust boundary</em> breaks before answering. Toggle back to <strong>Hardcore</strong> anytime for strict Jane Street pressure testing.</div>` : ''}
          </section>

          ${showAsciiMap ? `
            <section class="soc-map-card">
              <div class="soc-map-head">
                <strong>0–5 Subskill Mastery Map (${readyCount}/${totalSkills} Ready · Earned XP: ⚡ ${session.xpEarned})</strong>
                <span class="soc-muted">0 unaware · 1 heard · 2 follow · 3 guided · 4 independent · 5 teachable</span>
              </div>
              <pre class="soc-ascii" aria-label="ASCII Skill Map"><code>${esc(asciiMap)}</code></pre>
              <div class="soc-skill-chips">
                ${session.subskills.map(s => `
                  <div class="soc-skill-chip ${s.demotedRecently ? 'is-demoted' : s.termId === session.focusTermId ? 'is-focus' : s.level >= session.targetLevel ? 'is-ready' : ''}">
                    <div class="soc-chip-top">
                      <strong>${esc(s.name)}</strong>
                      <span class="soc-mono">Lv.${s.level}/5</span>
                    </div>
                    <div class="soc-chip-sub">
                      <span>${esc(LEVEL_LABELS[s.level])}</span>
                      <span>Checks ${s.verifiedChecks}/2 · Cold ${s.coldPasses}/1${s.demotions ? ` · ⚡-${s.demotions}` : ''}</span>
                    </div>
                  </div>
                `).join('')}
              </div>
            </section>
          ` : ''}

          ${fb ? `
            <div class="soc-feedback tone-${esc(fb.tone)}" role="status">
              <strong>${esc(fb.headline)}</strong>
              <p>${esc(fb.detail)}</p>
            </div>
          ` : ''}

          ${statusToast ? `<div class="soc-toast" role="status">${esc(statusToast)}</div>` : ''}

          ${session.phase === 'completed' ? `
            <section class="soc-card soc-complete-card">
              <div class="soc-complete-head">
                <div>
                  <div class="soc-eyebrow">🏆 FINAL CAPSTONE PASSED · ALL SUBSKILLS AT INDEPENDENT MASTERY</div>
                  <h3>Your Brutal Weakest Blind-Spots Dossier</h3>
                  <p class="soc-muted">Ranked by ambush demotions, misses, and "just tell me" overrides — study these exact trust boundaries next.</p>
                </div>
                <button type="button" class="soc-btn-primary" data-copy-dossier>📋 Copy Markdown Dossier</button>
              </div>
              <div class="soc-blind-list">
                ${blindSpots.ranked.map((s, i) => `
                  <div class="soc-blind-row">
                    <div>
                      <strong>#${i + 1} ${esc(s.name)}</strong>
                      <span class="soc-mono">Lv.${s.level}/5 · Misses: ${s.misses} · Demotions: ${s.demotions} · Overrides: ${s.justTellMeCount}</span>
                      ${s.misconceptions.length ? `<div class="soc-muted">${esc(s.misconceptions.slice(-2).join(' · '))}</div>` : '<div class="soc-muted">Clean independent execution across all angles.</div>'}
                    </div>
                    <button type="button" class="soc-btn" data-open-term="${esc(s.termId)}">Inspect Card →</button>
                  </div>
                `).join('')}
              </div>
            </section>
          ` : prompt ? `
            <section class="soc-card soc-prompt-card mode-${esc(prompt.mode)}">
              <div class="soc-prompt-top">
                <span class="soc-mode-badge mode-${esc(prompt.mode)}">${esc(prompt.eyebrow)}</span>
                <span class="soc-mono soc-muted">Turn #${session.turn + 1} · ${session.attemptOnCurrent > 0 ? 'Retry (No Cold-Recall Credit)' : 'Cold Recall Eligible'}</span>
              </div>
              <h3 class="soc-question">${esc(prompt.question)}</h3>
              <div class="soc-options">
                ${prompt.options.map(opt => `
                  <button type="button" class="soc-option" data-answer="${esc(opt.id)}">
                    <span class="soc-opt-key">${esc(opt.id.toUpperCase())}</span>
                    <span>${esc(opt.text)}</span>
                  </button>
                `).join('')}
              </div>
              <div class="soc-prompt-foot">
                <div class="soc-cmd-row">
                  ${session.phase === 'loop' ? `<button type="button" class="soc-btn soc-btn-warn" data-cmd="just-tell-me">🏳️ "Just Tell Me" (Override — Forfeits Cold Recall)</button>` : '<span class="soc-muted">Placement &amp; Capstone run strictly closed-book (no overrides).</span>'}
                </div>
                ${session.phase === 'diagnostic' || session.phase === 'capstone'
                  ? '<span class="soc-muted soc-closed-book">Closed-book phase — Dictionary locked until Socratic Loop</span>'
                  : `<button type="button" class="soc-link-btn" data-open-term="${esc(prompt.termId)}">Open ${esc(prompt.termName)} in Dictionary →</button>`}
              </div>
            </section>
          ` : ''}

          <section class="soc-state-bar">
            <div class="soc-state-info">
              <strong>Jane Street Commands (<code>save state</code> / <code>resume from:</code>):</strong>
              <span class="soc-muted">Export your exact 0–5 skill map &amp; misconception log to resume in another browser or paste into an AI chat using <code>skills/socratic-tutor/SKILL.md</code>.</span>
            </div>
            <div class="soc-state-actions">
              <button type="button" class="soc-btn" data-save-state>⬇ Save State</button>
              <input type="text" class="soc-resume-input" data-resume-input value="${esc(resumeDraft)}" placeholder="Paste SOCRATIC-STATE-V1:... to resume" aria-label="Resume Socratic state" />
              <button type="button" class="soc-btn" data-resume-state>⬆ Resume From</button>
            </div>
          </section>
        `;

        // Wire event listeners
        root.querySelector('[data-track-select]')?.addEventListener('change', e => {
          session = createSocraticSession(ds, {
            trackId: e.target.value,
            targetLevel: session.targetLevel,
            difficultyBias: session.difficultyBias,
          });
          statusToast = '';
          persistSession(session);
          render();
        });

        root.querySelectorAll('[data-set-target]').forEach(btn => {
          btn.addEventListener('click', () => {
            const targetLevel = Number(btn.dataset.setTarget) === 5 ? 5 : 4;
            session = createSocraticSession(ds, {
              trackId: session.trackId,
              targetLevel,
              difficultyBias: session.difficultyBias,
            });
            statusToast = `Target set to Lv.${targetLevel}/5 — starting fresh diagnostic placement.`;
            persistSession(session);
            render();
          });
        });

        root.querySelector('[data-reset-session]')?.addEventListener('click', () => {
          session = createSocraticSession(ds, {
            trackId: session.trackId,
            targetLevel: session.targetLevel,
            difficultyBias: session.difficultyBias,
          });
          statusToast = 'Track reset — starting Diagnostic Placement from scratch.';
          persistSession(session);
          render();
        });

        root.querySelector('[data-toggle-guided]')?.addEventListener('click', () => {
          guidedMode = !guidedMode;
          render();
        });

        root.querySelectorAll('[data-cmd]').forEach(btn => {
          btn.addEventListener('click', () => {
            const cmd = btn.dataset.cmd;
            if (cmd === 'toggle-map') {
              showAsciiMap = !showAsciiMap;
              render();
              return;
            }
            if (cmd === 'harder' || cmd === 'easier') {
              session = adjustDifficulty(session, cmd);
              persistSession(session);
              render();
              return;
            }
            if (cmd === 'just-tell-me') {
              session = requestJustTellMe(ds, session);
              persistSession(session);
              render();
            }
          });
        });

        root.querySelectorAll('[data-answer]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const prevPhase = session.phase;
            const prevXp = Number(session.xpEarned) || 0;
            const res = submitSocraticAnswer(ds, session, btn.dataset.answer);
            session = res.session;
            const xpDelta = Math.max(0, (Number(session.xpEarned) || 0) - prevXp);
            statusToast = '';
            persistSession(session);

            if (xpDelta > 0) {
              const baseProg = readLatestProgress(currentProgress);
              const today = localDateKey();
              const nextProg = {
                ...baseProg,
                xp: (Number(baseProg.xp) || 0) + xpDelta,
                todayDate: today,
                todayXp: (baseProg.todayDate === today ? (Number(baseProg.todayXp) || 0) : 0) + xpDelta,
                socraticXp: (Number(baseProg.socraticXp) || 0) + xpDelta,
              };
              const saved = await ctx.host?.call?.('saveProgress', nextProg);
              currentProgress = saved || nextProg;
            }

            // When user graduates Capstone, promote every track mechanism to Mastered in Atlas!
            if (prevPhase !== 'completed' && session.phase === 'completed') {
              for (const s of session.subskills) {
                await ctx.host?.call?.('setBookmark', { termId: s.termId, mastery: 'mastered', termName: s.name });
              }
            }
            render();
          });
        });

        root.querySelector('[data-copy-dossier]')?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(blindSpots.markdown);
          } catch {
            // ignore clipboard failure in headless browsers
          }
          statusToast = '✓ Weakest Blind-Spots Markdown Dossier copied to clipboard!';
          render();
        });

        root.querySelector('[data-resume-input]')?.addEventListener('input', e => {
          resumeDraft = e.target.value;
        });

        root.querySelector('[data-save-state]')?.addEventListener('click', async () => {
          const stateStr = serializeSocraticState(session);
          resumeDraft = stateStr;
          try {
            await navigator.clipboard.writeText(stateStr);
          } catch {
            // ignore
          }
          statusToast = '✓ Portable SOCRATIC-STATE-V1 block ready & copied to clipboard!';
          render();
        });

        root.querySelector('[data-resume-state]')?.addEventListener('click', () => {
          const raw = (root.querySelector('[data-resume-input]')?.value ?? resumeDraft).trim();
          if (!raw) {
            statusToast = 'Paste a SOCRATIC-STATE-V1 block first.';
            render();
            return;
          }
          try {
            session = restoreSocraticState(ds, raw);
            resumeDraft = raw;
            persistSession(session);
            statusToast = '✓ Socratic session restored cleanly!';
          } catch (err) {
            statusToast = `✗ Could not restore state: ${err.message}`;
          }
          render();
        });

        root.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => ctx.navigate?.('dictionary', { termId: btn.dataset.openTerm }));
        });
      }

      render();

      return {
        update(next) {
          ds = next.dataset || ds;
          if (next.progress) currentProgress = next.progress;
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
