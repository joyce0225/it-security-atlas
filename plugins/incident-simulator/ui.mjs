/**
 * Browser UI Plugin for `incident-simulator` (`atlasApi: 1`).
 * Interactive SOC Alert, Engineering PR, FI/Insurance & SRE/DR Resilience Drill.
 * Locks first-attempt scoring for honest audit metrics & awards one-time +20 XP on first-try solve.
 */

import { INCIDENT_SCENARIOS, DRILL_TRACKS } from './backend.mjs';

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const STORAGE_KEY = 'atlas-incident-drill-v1';
const STORAGE_PROGRESS = 'it-security-atlas:progress:v1';
const FIRST_TRY_XP = 20;

const SCENARIO_BY_ID = new Map(INCIDENT_SCENARIOS.map(s => [s.id, s]));

function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeRecords(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, val] of Object.entries(raw)) {
    if (['__proto__', 'constructor', 'prototype'].includes(id)) continue;
    const scenario = SCENARIO_BY_ID.get(id);
    if (!scenario) continue;
    if (typeof val === 'string') {
      out[id] = {
        firstAttempt: val,
        currentAttempt: val,
        firstCorrect: val === scenario.correctId,
        xpAwarded: false,
        attempts: 1,
      };
    } else if (val && typeof val === 'object' && typeof val.firstAttempt === 'string') {
      const firstAttempt = val.firstAttempt;
      const currentAttempt = typeof val.currentAttempt === 'string' ? val.currentAttempt : firstAttempt;
      out[id] = {
        firstAttempt,
        currentAttempt,
        firstCorrect: firstAttempt === scenario.correctId,
        xpAwarded: Boolean(val.xpAwarded),
        attempts: Math.max(1, Number(val.attempts) || 1),
      };
    }
  }
  return out;
}

function loadRecords() {
  try {
    return normalizeRecords(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'));
  } catch {
    return {};
  }
}

function saveRecords(obj) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage errors
  }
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

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      let currentCtx = initialContext;
      let track = 'all';
      let mode = 'all';
      let difficulty = 'all';
      let selectedId = INCIDENT_SCENARIOS[0].id;
      let records = loadRecords();
      let xpNotice = '';

      function render() {
        const ds = currentCtx?.dataset;
        if (!ds) return;
        const termMap = new Map(ds.terms.map(t => [t.id, t]));
        const layerMap = new Map(ds.layers.map(l => [l.id, l]));

        const filtered = INCIDENT_SCENARIOS.filter(s =>
          (track === 'all' || (s.tracks || []).includes(track)) &&
          (mode === 'all' || s.mode === mode) &&
          (difficulty === 'all' || s.difficulty === difficulty)
        );
        const active = filtered.find(s => s.id === selectedId) || filtered[0] || INCIDENT_SCENARIOS[0];
        selectedId = active.id;

        const totalAttempted = INCIDENT_SCENARIOS.filter(s => Boolean(records[s.id]?.firstAttempt)).length;
        const totalFirstTryCorrect = INCIDENT_SCENARIOS.filter(s => records[s.id]?.firstAttempt === s.correctId).length;
        const activeRecord = records[active.id] || null;
        const activeAnswer = activeRecord?.currentAttempt || null;
        const isCurrentCorrect = activeAnswer === active.correctId;
        const isFirstTryCorrect = Boolean(activeRecord?.firstCorrect);
        const isPracticeRetry = Boolean(activeRecord && activeRecord.attempts > 1);
        const layer = layerMap.get(active.layer);

        container.innerHTML = `
          <div class="sim-root">
            <div class="sim-hero">
              <div>
                <h2>Incident, FI &amp; Operational Resilience Diagnosis Drill</h2>
                <p class="sim-sub">Practice first-principles diagnosis across ${INCIDENT_SCENARIOS.length} real-world SOC alerts, engineering PR reviews, FI/Insurance payment &amp; claims attacks, and SRE/DR resilience scenarios. First-attempt scores stay locked for honest audit readiness (+${FIRST_TRY_XP} XP on first-try solve).</p>
              </div>
              <div class="sim-scorebox">
                <div class="sim-score-num">${totalFirstTryCorrect} / ${INCIDENT_SCENARIOS.length}</div>
                <div class="sim-score-label">First-Try Score (${totalAttempted} attempted)</div>
                ${totalAttempted > 0 ? '<button class="sim-reset-btn" data-reset-drill="1">Reset Drill State</button>' : ''}
              </div>
            </div>

            <div class="sim-toolbar sim-toolbar-tracks" role="group" aria-label="Drill domain filter">
              <div class="sim-pills">
                ${DRILL_TRACKS.map(tr => {
                  const count = tr.id === 'all'
                    ? INCIDENT_SCENARIOS.length
                    : INCIDENT_SCENARIOS.filter(s => (s.tracks || []).includes(tr.id)).length;
                  return `<button class="sim-pill sim-pill-track ${track === tr.id ? 'active' : ''}" data-track="${esc(tr.id)}">${esc(tr.label)} (${count})</button>`;
                }).join('')}
              </div>
            </div>

            <div class="sim-toolbar">
              <div class="sim-pills">
                ${[
                  ['all', 'All Formats'],
                  ['soc', 'SOC Alerts'],
                  ['pr', 'Engineering PR / DR Reviews'],
                ].map(([val, label]) => `
                  <button class="sim-pill ${mode === val ? 'active' : ''}" data-mode="${val}">${label}</button>
                `).join('')}
              </div>
              <div class="sim-pills">
                ${['all', 'L1', 'L2', 'L3'].map(d => `
                  <button class="sim-pill ${difficulty === d ? 'active' : ''}" data-diff="${d}">${d === 'all' ? 'All Levels' : d}</button>
                `).join('')}
              </div>
            </div>

            ${xpNotice ? `<div class="sim-xp-toast" role="status">${esc(xpNotice)}</div>` : ''}

            <div class="sim-layout">
              <aside class="sim-list" aria-label="Incident scenarios">
                ${filtered.length ? filtered.map(s => {
                  const rec = records[s.id];
                  const firstAns = rec?.firstAttempt || null;
                  const status = !firstAns ? '○' : firstAns === s.correctId ? '✓' : '✕';
                  const statusCls = !firstAns ? 'pending' : firstAns === s.correctId ? 'ok' : 'wrong';
                  const isFi = (s.tracks || []).includes('fi-insurance');
                  const isSre = (s.tracks || []).includes('sre-dr');
                  return `
                    <button class="sim-list-item ${s.id === active.id ? 'active' : ''}" data-pick-scenario="${esc(s.id)}">
                      <div class="sim-item-top">
                        <span class="sim-status ${statusCls}" title="${!firstAns ? 'Unattempted' : firstAns === s.correctId ? 'Solved on first try (locked)' : 'Missed on first try (locked)'}">${status}</span>
                        <span class="sim-badge ${s.mode}">${s.mode === 'soc' ? 'SOC' : 'PR'}</span>
                        <span class="sim-diff">${esc(s.difficulty)}</span>
                        ${isFi ? '<span class="sim-domain-tag fi">FI</span>' : ''}
                        ${isSre ? '<span class="sim-domain-tag sre">SRE/DR</span>' : ''}
                      </div>
                      <div class="sim-item-title">${esc(s.title)}</div>
                    </button>
                  `;
                }).join('') : '<div class="sim-empty-list">No drills match the active track + level filter.</div>'}
              </aside>

              <section class="sim-stage">
                <div class="sim-stage-head">
                  <div class="sim-meta">
                    <span class="sim-badge ${active.mode}">${active.mode === 'soc' ? 'SOC ALERT TRIAGE' : 'ENGINEERING PR / DR REVIEW'}</span>
                    <span class="sim-diff">${esc(active.difficulty)}</span>
                    ${layer ? `<span class="sim-layer-chip" style="border-color:${layer.colorDark};color:${layer.colorDark}">L0${layer.order} ${esc(layer.shortName)}</span>` : ''}
                    ${(active.tags || []).map(tag => `<span class="sim-tag-chip">#${esc(tag)}</span>`).join('')}
                  </div>
                  <h3>${esc(active.title)}</h3>
                  <div class="sim-alert-banner">${esc(active.alertHeader)}</div>
                </div>

                <pre class="sim-code"><code>${esc(active.artifact)}</code></pre>

                <div class="sim-question">${esc(active.question)}</div>

                <div class="sim-options">
                  ${active.options.map((opt, idx) => {
                    const letter = String.fromCharCode(65 + idx);
                    let cls = 'sim-option';
                    if (activeAnswer) {
                      if (opt.id === active.correctId) cls += ' is-correct';
                      else if (opt.id === activeAnswer) cls += ' is-wrong';
                    }
                    return `
                      <button class="${cls}" data-choose-opt="${esc(opt.id)}">
                        <span class="sim-opt-key">${letter}</span>
                        <span class="sim-opt-text">${esc(opt.text)}</span>
                      </button>
                    `;
                  }).join('')}
                </div>

                ${activeRecord ? `
                  <div class="sim-feedback ${isCurrentCorrect ? 'ok' : 'wrong'}">
                    <div class="sim-feedback-head">
                      <span>
                        ${isCurrentCorrect
                          ? (isFirstTryCorrect
                            ? `✓ Correct First-Principles Diagnosis (First-Try Locked${activeRecord.xpAwarded ? ` · ⚡ +${FIRST_TRY_XP} XP` : ''})`
                            : '✓ Correct on Practice Retry — First-attempt audit score remains locked (✕)')
                          : `✕ Not quite — Option ${active.correctId.toUpperCase()} is the root mechanism${isPracticeRetry ? ' (First-attempt score locked)' : ' (First attempt locked · retry anytime for practice)'}`}
                      </span>
                      <span class="sim-lock-pill ${isFirstTryCorrect ? 'ok' : 'locked'}">
                        🔒 1st Attempt: ${esc(activeRecord.firstAttempt.toUpperCase())} (${isFirstTryCorrect ? 'PASS' : 'MISS'})
                      </span>
                    </div>
                    <div class="sim-feedback-grid">
                      <div class="sim-fb-card">
                        <h4>First-Principles Root Mechanism</h4>
                        <p>${esc(active.firstPrinciples)}</p>
                      </div>
                      <div class="sim-fb-card sec">
                        <h4>Security Analyst Detection Signal</h4>
                        <p>${esc(active.securityDetection)}</p>
                      </div>
                      <div class="sim-fb-card eng">
                        <h4>Software Engineer Structural Fix</h4>
                        <p>${esc(active.engineerFix)}</p>
                      </div>
                    </div>
                    <div class="sim-related">
                      <span class="sim-related-label">Deep-dive in Atlas Dictionary:</span>
                      ${active.relatedTerms.map(tid => {
                        const t = termMap.get(tid);
                        return t ? `<button class="sim-term-chip" data-open-term="${esc(tid)}">${esc(t.name)}</button>` : '';
                      }).join('')}
                    </div>
                  </div>
                ` : ''}
              </section>
            </div>
          </div>
        `;

        container.querySelectorAll('[data-track]').forEach(btn => {
          btn.addEventListener('click', () => { track = btn.dataset.track; xpNotice = ''; render(); });
        });
        container.querySelectorAll('[data-mode]').forEach(btn => {
          btn.addEventListener('click', () => { mode = btn.dataset.mode; xpNotice = ''; render(); });
        });
        container.querySelectorAll('[data-diff]').forEach(btn => {
          btn.addEventListener('click', () => { difficulty = btn.dataset.diff; xpNotice = ''; render(); });
        });
        container.querySelectorAll('[data-pick-scenario]').forEach(btn => {
          btn.addEventListener('click', () => { selectedId = btn.dataset.pickScenario; xpNotice = ''; render(); });
        });
        container.querySelectorAll('[data-choose-opt]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const chosen = btn.dataset.chooseOpt;
            const prev = records[active.id];
            xpNotice = '';

            if (!prev) {
              const firstCorrect = chosen === active.correctId;
              let xpAwarded = false;

              if (firstCorrect) {
                const baseProg = readLatestProgress(currentCtx?.progress);
                const solvedDrillIds = Array.isArray(baseProg.solvedDrillIds) ? baseProg.solvedDrillIds : [];
                if (!solvedDrillIds.includes(active.id)) {
                  const today = localDateKey();
                  const nextProg = {
                    ...baseProg,
                    xp: (Number(baseProg.xp) || 0) + FIRST_TRY_XP,
                    todayDate: today,
                    todayXp: (baseProg.todayDate === today ? (Number(baseProg.todayXp) || 0) : 0) + FIRST_TRY_XP,
                    solvedDrillIds: [...solvedDrillIds, active.id],
                  };
                  await ctx.host?.call?.('saveProgress', nextProg);
                  if (currentCtx) currentCtx = { ...currentCtx, progress: nextProg };
                  xpAwarded = true;
                  xpNotice = `⚡ +${FIRST_TRY_XP} XP synced to Atlas Progress for solving "${active.title}" on first attempt!`;
                }
              }

              records[active.id] = {
                firstAttempt: chosen,
                currentAttempt: chosen,
                firstCorrect,
                xpAwarded,
                attempts: 1,
              };
            } else {
              // Preserve locked firstAttempt & firstCorrect while letting user practice!
              records[active.id] = {
                ...prev,
                currentAttempt: chosen,
                attempts: (prev.attempts || 1) + 1,
              };
            }

            saveRecords(records);
            render();
          });
        });
        container.querySelector('[data-reset-drill]')?.addEventListener('click', () => {
          records = {};
          xpNotice = '';
          saveRecords(records);
          render();
        });
        container.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate('dictionary', { termId: btn.dataset.openTerm });
          });
        });
      }

      render();
      return {
        update(nextContext) {
          currentCtx = nextContext;
          render();
        },
        dispose() {
          container.innerHTML = '';
        },
      };
    },
  };
}
