/**
 * Browser UI Plugin for `incident-simulator` (`atlasApi: 1`).
 * Interactive SOC Alert & Engineering PR Security Diagnosis Drill.
 */

import { INCIDENT_SCENARIOS } from './backend.mjs';

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const STORAGE_KEY = 'atlas-incident-drill-v1';

function loadAnswers() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveAnswers(obj) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // ignore storage errors
  }
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      let currentCtx = initialContext;
      let mode = 'all';
      let difficulty = 'all';
      let selectedId = INCIDENT_SCENARIOS[0].id;
      let answers = loadAnswers();

      function render() {
        const ds = currentCtx?.dataset;
        if (!ds) return;
        const termMap = new Map(ds.terms.map(t => [t.id, t]));
        const layerMap = new Map(ds.layers.map(l => [l.id, l]));

        const filtered = INCIDENT_SCENARIOS.filter(s =>
          (mode === 'all' || s.mode === mode) && (difficulty === 'all' || s.difficulty === difficulty)
        );
        const active = filtered.find(s => s.id === selectedId) || filtered[0] || INCIDENT_SCENARIOS[0];
        selectedId = active.id;

        const totalSolved = Object.keys(answers).length;
        const totalCorrect = INCIDENT_SCENARIOS.filter(s => answers[s.id] === s.correctId).length;
        const activeAnswer = answers[active.id] || null;
        const isCorrect = activeAnswer === active.correctId;
        const layer = layerMap.get(active.layer);

        container.innerHTML = `
          <div class="sim-root">
            <div class="sim-hero">
              <div>
                <h2>Incident &amp; PR Security Diagnosis Drill</h2>
                <p class="sim-sub">Practice first-principles diagnosis across 12 real-world SOC alerts &amp; engineering PR reviews spanning all 7 IT layers—then jump straight into the underlying Atlas mechanisms.</p>
              </div>
              <div class="sim-scorebox">
                <div class="sim-score-num">${totalCorrect} / ${INCIDENT_SCENARIOS.length}</div>
                <div class="sim-score-label">Correct (${totalSolved} attempted)</div>
                ${totalSolved > 0 ? '<button class="sim-reset-btn" data-reset-drill="1">Reset Progress</button>' : ''}
              </div>
            </div>

            <div class="sim-toolbar">
              <div class="sim-pills">
                ${[
                  ['all', `All Drills (${INCIDENT_SCENARIOS.length})`],
                  ['soc', 'SOC Alerts'],
                  ['pr', 'Engineering PR Reviews'],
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

            <div class="sim-layout">
              <aside class="sim-list" aria-label="Incident scenarios">
                ${filtered.map(s => {
                  const ans = answers[s.id];
                  const status = !ans ? '○' : ans === s.correctId ? '✓' : '✕';
                  const statusCls = !ans ? 'pending' : ans === s.correctId ? 'ok' : 'wrong';
                  return `
                    <button class="sim-list-item ${s.id === active.id ? 'active' : ''}" data-pick-scenario="${esc(s.id)}">
                      <div class="sim-item-top">
                        <span class="sim-status ${statusCls}">${status}</span>
                        <span class="sim-badge ${s.mode}">${s.mode === 'soc' ? 'SOC' : 'PR'}</span>
                        <span class="sim-diff">${esc(s.difficulty)}</span>
                      </div>
                      <div class="sim-item-title">${esc(s.title)}</div>
                    </button>
                  `;
                }).join('')}
              </aside>

              <section class="sim-stage">
                <div class="sim-stage-head">
                  <div class="sim-meta">
                    <span class="sim-badge ${active.mode}">${active.mode === 'soc' ? 'SOC ALERT TRIAGE' : 'ENGINEERING PR REVIEW'}</span>
                    <span class="sim-diff">${esc(active.difficulty)}</span>
                    ${layer ? `<span class="sim-layer-chip" style="border-color:${layer.colorDark};color:${layer.colorDark}">L0${layer.order} ${esc(layer.shortName)}</span>` : ''}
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

                ${activeAnswer ? `
                  <div class="sim-feedback ${isCorrect ? 'ok' : 'wrong'}">
                    <div class="sim-feedback-head">
                      ${isCorrect ? '✓ Correct First-Principles Diagnosis' : `✕ Not quite — Option ${active.correctId.toUpperCase()} is the root mechanism`}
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

        container.querySelectorAll('[data-mode]').forEach(btn => {
          btn.addEventListener('click', () => { mode = btn.dataset.mode; render(); });
        });
        container.querySelectorAll('[data-diff]').forEach(btn => {
          btn.addEventListener('click', () => { difficulty = btn.dataset.diff; render(); });
        });
        container.querySelectorAll('[data-pick-scenario]').forEach(btn => {
          btn.addEventListener('click', () => { selectedId = btn.dataset.pickScenario; render(); });
        });
        container.querySelectorAll('[data-choose-opt]').forEach(btn => {
          btn.addEventListener('click', () => {
            answers[active.id] = btn.dataset.chooseOpt;
            saveAnswers(answers);
            render();
          });
        });
        container.querySelector('[data-reset-drill]')?.addEventListener('click', () => {
          answers = {};
          saveAnswers(answers);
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
