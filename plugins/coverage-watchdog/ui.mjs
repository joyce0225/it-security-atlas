/**
 * Browser UI Plugin for `coverage-watchdog` (`atlasApi: 1`).
 * Displays live Node c8 coverage, Playwright E2E dual-mode audit, V8 JS/CSS coverage,
 * deterministic CI gate checks, and Google Trends / RSS / GitHub pipeline health.
 */

import { buildHealthSummary } from './backend.mjs';

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function pctBar(label, pct, sub = '') {
  const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
  const tone = safePct >= 80 ? 'good' : safePct >= 60 ? 'warn' : 'low';
  return `
    <div class="cw-bar-row">
      <div class="cw-bar-head">
        <span>${esc(label)}</span>
        <span class="cw-mono">${safePct.toFixed(1)}% ${sub ? `<small>${esc(sub)}</small>` : ''}</span>
      </div>
      <div class="cw-track"><div class="cw-fill ${tone}" style="width:${safePct}%"></div></div>
    </div>
  `;
}

export function activate() {
  return {
    mount(container, initialContext) {
      let currentCtx = initialContext;
      let checkFilter = 'all';

      function render() {
        const ds = currentCtx?.dataset;
        if (!ds) return;
        const summary = buildHealthSummary(ds);
        const cov = summary.coverage;
        const gate = summary.gate;
        const auto = summary.autoloop;

        const allPwChecks = cov?.checks || [];
        const filteredPwChecks = checkFilter === 'all'
          ? allPwChecks
          : allPwChecks.filter(c => c.name.startsWith(`${checkFilter}:`));

        container.innerHTML = `
          <div class="cw-root">
            <div class="cw-hero">
              <div>
                <h2>System Health, Playwright E2E &amp; Code Coverage Watchdog</h2>
                <p class="cw-sub">Evidence-based quality telemetry produced by <code>npm run audit:coverage</code> (Node <code>c8</code> + Playwright Chromium across both Static GitHub Pages &amp; Local SQLite Hub) and <code>npm run test:gate</code>.</p>
              </div>
              <div class="cw-badge-group">
                <span class="cw-pill-badge ${gate?.passed ? 'pass' : 'warn'}">${gate?.passed ? '✓ GATE PASS' : '⚠ GATE PENDING'}</span>
                <span class="cw-pill-badge ${cov?.passed ? 'pass' : 'warn'}">${cov?.passed ? `✓ PLAYWRIGHT ${cov.playwright.passedChecks}/${cov.playwright.totalChecks}` : '⚠ AUDIT PENDING'}</span>
              </div>
            </div>

            <div class="cw-kpi-grid">
              <div class="cw-kpi">
                <div class="cw-kpi-label">Node c8 Line Coverage</div>
                <div class="cw-kpi-val">${cov ? `${cov.nodeCoverage.linesPct}%` : '—'}</div>
                <div class="cw-kpi-sub">${cov ? `Funcs ${cov.nodeCoverage.functionsPct}% · Branches ${cov.nodeCoverage.branchesPct}%` : 'Run npm run audit:coverage'}</div>
              </div>
              <div class="cw-kpi">
                <div class="cw-kpi-label">Playwright Dual-Mode E2E</div>
                <div class="cw-kpi-val">${cov ? `${cov.playwright.passedChecks}/${cov.playwright.totalChecks}` : '—'}</div>
                <div class="cw-kpi-sub">${cov ? `${cov.playwright.failedChecks} failures · Static + SQLite Hub` : 'Desktop 1280px + Mobile 390px'}</div>
              </div>
              <div class="cw-kpi">
                <div class="cw-kpi-label">Browser V8 Runtime Coverage</div>
                <div class="cw-kpi-val">${cov?.browserCoverage?.js ? `${cov.browserCoverage.js.functionsPct}%` : '—'}</div>
                <div class="cw-kpi-sub">${cov?.browserCoverage ? `JS bytes ${cov.browserCoverage.js.bytePct}% · CSS ${cov.browserCoverage.css.bytePct}%` : 'Chromium V8 profiler'}</div>
              </div>
              <div class="cw-kpi">
                <div class="cw-kpi-label">Live Google Trends Coverage</div>
                <div class="cw-kpi-val">${summary.terms.liveTrends}/${summary.terms.total}</div>
                <div class="cw-kpi-sub">${summary.terms.liveTrendsPct}% live 52-week curves · ${summary.sources.githubVerified}/${summary.sources.githubTotal} repos</div>
              </div>
            </div>

            <div class="cw-two-col">
              <section class="cw-card">
                <h3>Code Coverage Breakdown</h3>
                ${cov ? `
                  ${pctBar('Node.js Lines (c8)', cov.nodeCoverage.linesPct)}
                  ${pctBar('Node.js Statements (c8)', cov.nodeCoverage.statementsPct)}
                  ${pctBar('Node.js Functions (c8)', cov.nodeCoverage.functionsPct)}
                  ${pctBar('Node.js Branches (c8)', cov.nodeCoverage.branchesPct)}
                  ${pctBar('Browser Bundle Functions (Playwright V8)', cov.browserCoverage?.js?.functionsPct ?? 0, 'incl. React 19')}
                  ${pctBar('Browser CSS Bytes Used (Playwright V8)', cov.browserCoverage?.css?.bytePct ?? 0)}
                  <div class="cw-foot">Last audited: <code>${esc(cov.auditedAt)}</code> (${((cov.durationMs || 0) / 1000).toFixed(1)}s)</div>
                ` : '<p class="cw-muted">No coverage-audit.json snapshot loaded yet. Run <code>npm run audit:coverage</code>.</p>'}
              </section>

              <section class="cw-card">
                <h3>Live Intelligence Pipeline &amp; Gate Checks</h3>
                <div class="cw-check-list">
                  ${(gate?.checks || []).map(c => `
                    <div class="cw-check-row ${c.passed ? 'ok' : 'fail'}">
                      <span class="cw-icon">${c.passed ? '✓' : '✕'}</span>
                      <span class="cw-check-name">${esc(c.name)}</span>
                      <span class="cw-check-detail">${esc(c.detail)}</span>
                    </div>
                  `).join('') || '<p class="cw-muted">Run <code>npm run test:gate</code> to populate gate evidence.</p>'}
                </div>
                ${summary.sources.rss.length ? `
                  <h4 class="cw-subhead">RSS Feeds (${summary.sources.rssHealthy}/${summary.sources.rssTotal} healthy)</h4>
                  <div class="cw-rss-chips">
                    ${summary.sources.rss.map(r => `
                      <span class="cw-rss-chip ${r.ok ? 'ok' : 'fail'}">${r.ok ? '●' : '○'} ${esc(r.name)} (${r.count || 0})</span>
                    `).join('')}
                  </div>
                ` : ''}
                ${auto ? `
                  <div class="cw-autoloop-box">
                    <strong>Autoloop Runner:</strong> ${esc(auto.status)} · ${auto.cyclesCompleted} cycle(s) · last run <code>${esc(auto.finishedAt)}</code>
                  </div>
                ` : ''}
              </section>
            </div>

            ${ds.scorecard ? `
              <section class="cw-card">
                <div class="cw-table-head">
                  <h3>Self-Improvement Scorecard &amp; Competitive Benchmark (${ds.scorecard.overallScore}/100 · Grade ${esc(ds.scorecard.grade)})</h3>
                  <span class="cw-mono cw-muted">Generated by <code>npm run audit:self</code> · see <code>docs/BENCHMARK.md</code></span>
                </div>
                <div class="cw-two-col">
                  <div>
                    ${(ds.scorecard.dimensions || []).map(d => pctBar(d.label, d.score, d.detail)).join('')}
                  </div>
                  <div>
                    <h4 class="cw-subhead" style="margin-top:0">Honest Gaps &amp; Next Auto-Improvement Backlog</h4>
                    <div class="cw-check-list">
                      ${(ds.scorecard.gaps || []).map(g => `
                        <div class="cw-check-row ok">
                          <span class="cw-icon">${esc(g.priority)}</span>
                          <span class="cw-check-name">${esc(g.title)}</span>
                          <span class="cw-check-detail">${esc(g.action)}</span>
                        </div>
                      `).join('') || '<p class="cw-muted">No open P0/P1 blockers detected.</p>'}
                    </div>
                  </div>
                </div>
              </section>
            ` : ''}

            <section class="cw-card">
              <div class="cw-table-head">
                <h3>Auto-Ingestion Candidate Radar (${ds.candidates?.candidateCount || 0} Queued Emerging Terms · ${ds.candidates?.openWorldCount || 0} Open-World)</h3>
                <span class="cw-mono cw-muted">Run: <code>npm run ingest:discover</code> → <code>npm run ingest:promote -- &lt;id&gt;</code></span>
              </div>
              ${(ds.candidates?.candidates || []).length ? `
                <div class="cw-cand-grid">
                  ${ds.candidates.candidates.map(c => `
                    <div class="cw-cand-card">
                      <div class="cw-cand-top">
                        <span class="cw-cand-score">SCORE ${c.discoveryScore}</span>
                        <span class="cw-cand-layer">${esc(c.layer)}</span>
                      </div>
                      <h4>${esc(c.name)}</h4>
                      <p>${esc(c.wikiSummary || `High-signal emerging ${c.layer} mechanism verified via GitHub & security feeds.`)}</p>
                      <div class="cw-cand-meta">
                        ${c.repos?.[0] ? `<a href="${esc(c.repos[0].url)}" target="_blank" rel="noopener">★ ${esc(c.repos[0].name)} (${(c.repos[0].stars || 0).toLocaleString()})</a>` : ''}
                      </div>
                      <code class="cw-cand-cmd">npm run ingest:promote -- ${esc(c.id)}</code>
                    </div>
                  `).join('')}
                </div>
              ` : '<p class="cw-muted">All radar seeds are ingested! Run <code>npm run ingest:discover</code> to scan for new emerging technologies.</p>'}
            </section>

            <section class="cw-card">
              <div class="cw-table-head">
                <h3>Playwright E2E Assertions (${filteredPwChecks.length})</h3>
                <div class="cw-filter-pills">
                  ${[
                    ['all', `All (${allPwChecks.length})`],
                    ['static', 'Static Pages Mode'],
                    ['hub', 'Local SQLite Hub'],
                  ].map(([val, label]) => `
                    <button class="cw-pill ${checkFilter === val ? 'active' : ''}" data-cw-filter="${val}">${label}</button>
                  `).join('')}
                </div>
              </div>
              <div class="cw-table-wrap">
                <table class="cw-table">
                  <thead>
                    <tr><th>Status</th><th>Assertion</th><th>Measured Evidence</th></tr>
                  </thead>
                  <tbody>
                    ${filteredPwChecks.map(c => `
                      <tr>
                        <td><span class="cw-status ${c.passed ? 'ok' : 'fail'}">${c.passed ? 'PASS' : 'FAIL'}</span></td>
                        <td class="cw-mono">${esc(c.name)}</td>
                        <td class="cw-detail">${esc(c.detail)}</td>
                      </tr>
                    `).join('') || '<tr><td colspan="3" class="cw-muted">No Playwright assertions recorded yet.</td></tr>'}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        `;

        container.querySelectorAll('[data-cw-filter]').forEach(btn => {
          btn.addEventListener('click', () => {
            checkFilter = btn.dataset.cwFilter;
            render();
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
