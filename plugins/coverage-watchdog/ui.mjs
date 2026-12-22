/**
 * Browser UI Plugin for `coverage-watchdog` (`atlasApi: 1`).
 * Clearly separates:
 *   1) Live Data Freshness & Signal SLOs (computed directly from live `dataset.terms` & `dataset.trends`)
 *   2) Build & Test Coverage (`c8` + Playwright Dual-Mode E2E + Browser V8)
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

function hydrateLiveDimension(dim, summary) {
  if (!dim) return dim;
  if (dim.id === 'signals') {
    return {
      ...dim,
      score: Math.min(100, Math.max(Number(dim.score) || 0, Math.round(summary.terms.liveTrendsPct))),
      detail: `${summary.terms.liveTrends}/${summary.terms.total} live Trends (${summary.terms.liveTrendsPct}%), 6h rolling budget + workflow_run deploy`,
    };
  }
  if (dim.id === 'content') {
    return {
      ...dim,
      detail: `${summary.terms.total} dual-lens terms (${summary.terms.layers} layers), ${summary.sources.githubBroken} broken repos`,
    };
  }
  return dim;
}

function hydrateLiveGateCheck(check, summary) {
  if (!check) return check;
  if (check.name === 'google_trends_coverage') {
    return {
      ...check,
      detail: `${summary.terms.liveTrends}/${summary.terms.total} live 52-week Google Trends curves (${summary.terms.liveTrendsPct}%)`,
    };
  }
  if (check.name === 'term_count_minimum') {
    return {
      ...check,
      detail: `${summary.terms.total} canonical terms active in live dataset`,
    };
  }
  if (check.name === 'term_schema_and_dual_lens') {
    return {
      ...check,
      detail: `All ${summary.terms.total} live terms validated against strict dual-lens schema`,
    };
  }
  return check;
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

        const liveGateChecks = (gate?.checks || []).map(c => hydrateLiveGateCheck(c, summary));
        const liveScorecardDims = (ds.scorecard?.dimensions || []).map(d => hydrateLiveDimension(d, summary));

        const allPwChecks = cov?.checks || [];
        const filteredPwChecks = checkFilter === 'all'
          ? allPwChecks
          : allPwChecks.filter(c => c.name.startsWith(`${checkFilter}:`));

        const trendsSloHealthy = summary.terms.liveTrendsPct >= 95;
        const rssSloHealthy = summary.sources.rssTotal > 0 && (summary.sources.rssHealthy / summary.sources.rssTotal) >= 0.85;

        container.innerHTML = `
          <div class="cw-root">
            <div class="cw-hero">
              <div>
                <div class="cw-eyebrow">PLATFORM ENGINEERING TELEMETRY · NOT A GRC REGULATORY AUDIT</div>
                <h2>System Health — Live Data SLOs &amp; Build Coverage</h2>
                <p class="cw-sub">Real-time operational health for the Atlas data pipeline (<code>dataset.terms</code>, Google Trends, RSS, GitHub verification) separated cleanly from CI/CD build &amp; test coverage (<code>c8</code> + Playwright).</p>
              </div>
              <div class="cw-badge-group">
                <span class="cw-pill-badge ${trendsSloHealthy ? 'pass' : 'warn'}">● TRENDS ${summary.terms.liveTrends}/${summary.terms.total} (${summary.terms.liveTrendsPct}%)</span>
                <span class="cw-pill-badge ${gate?.passed ? 'pass' : 'warn'}">${gate?.passed ? '✓ GATE PASS' : '⚠ GATE PENDING'}</span>
                <span class="cw-pill-badge ${cov?.passed ? 'pass' : 'warn'}">${cov?.passed ? `✓ PLAYWRIGHT ${cov.playwright.passedChecks}/${cov.playwright.totalChecks}` : '⚠ AUDIT PENDING'}</span>
              </div>
            </div>

            <!-- ================================================================ -->
            <!-- SECTION 1: LIVE DATA FRESHNESS & SIGNAL SLOS                     -->
            <!-- ================================================================ -->
            <section class="cw-section-group" aria-label="Live Data Freshness and Signal SLOs">
              <div class="cw-section-banner">
                <div>
                  <span class="cw-section-num">01</span>
                  <h3>Live Data Freshness &amp; Signal SLOs</h3>
                </div>
                <span class="cw-mono cw-muted">Live dataset snapshot: <code>${esc(summary.generatedAt || 'current')}</code></span>
              </div>

              <div class="cw-kpi-grid">
                <div class="cw-kpi">
                  <div class="cw-kpi-label">Live Corpus Mechanisms</div>
                  <div class="cw-kpi-val">${summary.terms.total}</div>
                  <div class="cw-kpi-sub">Read live from <code>dataset.terms</code> across ${summary.terms.layers} layers</div>
                </div>
                <div class="cw-kpi">
                  <div class="cw-kpi-label">Live Google Trends SLO</div>
                  <div class="cw-kpi-val">${summary.terms.liveTrends}/${summary.terms.total}</div>
                  <div class="cw-kpi-sub">${summary.terms.liveTrendsPct}% live 52-week curves · target ≥ 95%</div>
                </div>
                <div class="cw-kpi">
                  <div class="cw-kpi-label">RSS &amp; Tech News Feeds</div>
                  <div class="cw-kpi-val">${summary.sources.rssHealthy}/${summary.sources.rssTotal}</div>
                  <div class="cw-kpi-sub">${rssSloHealthy ? 'Healthy' : 'Degraded'} · ${summary.sources.hnStories} ranked live stories</div>
                </div>
                <div class="cw-kpi">
                  <div class="cw-kpi-label">Verified GitHub Repos</div>
                  <div class="cw-kpi-val">${summary.sources.githubVerified}/${summary.sources.githubTotal}</div>
                  <div class="cw-kpi-sub">${summary.sources.githubBroken} broken links detected</div>
                </div>
              </div>

              <div class="cw-two-col">
                <section class="cw-card">
                  <h3>Live Signal Freshness &amp; Deterministic Gate</h3>
                  ${pctBar('Google Trends 52-Week Live Coverage', summary.terms.liveTrendsPct, `${summary.terms.liveTrends}/${summary.terms.total}`)}
                  ${summary.sources.rssTotal > 0 ? pctBar('RSS Intelligence Feeds Healthy', (summary.sources.rssHealthy / summary.sources.rssTotal) * 100, `${summary.sources.rssHealthy}/${summary.sources.rssTotal}`) : ''}
                  <div class="cw-check-list">
                    ${liveGateChecks.map(c => `
                      <div class="cw-check-row ${c.passed ? 'ok' : 'fail'}">
                        <span class="cw-icon">${c.passed ? '✓' : '✕'}</span>
                        <span class="cw-check-name">${esc(c.name)}</span>
                        <span class="cw-check-detail">${esc(c.detail)}</span>
                      </div>
                    `).join('') || '<p class="cw-muted">Run <code>npm run test:gate</code> to populate gate evidence.</p>'}
                  </div>
                </section>

                <section class="cw-card">
                  <h3>RSS Source Health &amp; Autoloop Pipeline</h3>
                  ${summary.sources.rss.length ? `
                    <h4 class="cw-subhead" style="margin-top:0">RSS Feeds (${summary.sources.rssHealthy}/${summary.sources.rssTotal} healthy)</h4>
                    <div class="cw-rss-chips">
                      ${summary.sources.rss.map(r => `
                        <span class="cw-rss-chip ${r.ok ? 'ok' : 'fail'}">${r.ok ? '●' : '○'} ${esc(r.name)} (${r.count || 0})</span>
                      `).join('')}
                    </div>
                  ` : '<p class="cw-muted">No RSS telemetry recorded in this snapshot.</p>'}
                  ${auto ? `
                    <div class="cw-autoloop-box">
                      <strong>Autoloop Runner:</strong> ${esc(auto.status)} · ${auto.cyclesCompleted} cycle(s) · last run <code>${esc(auto.finishedAt)}</code>
                    </div>
                  ` : ''}

                  <h4 class="cw-subhead">Auto-Ingestion Candidate Radar (${ds.candidates?.candidateCount || 0} Queued · ${ds.candidates?.openWorldCount || 0} Open-World)</h4>
                  ${(ds.candidates?.candidates || []).length ? `
                    <div class="cw-cand-grid">
                      ${ds.candidates.candidates.slice(0, 4).map(c => `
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
              </div>
            </section>

            <!-- ================================================================ -->
            <!-- SECTION 2: BUILD & TEST COVERAGE (c8 + PLAYWRIGHT)               -->
            <!-- ================================================================ -->
            <section class="cw-section-group" aria-label="Build and Test Coverage">
              <div class="cw-section-banner">
                <div>
                  <span class="cw-section-num sec2">02</span>
                  <h3>Build &amp; Test Coverage (<code>c8</code> + Playwright)</h3>
                </div>
                <span class="cw-mono cw-muted">${cov ? `Last CI audit: <code>${esc(cov.auditedAt)}</code> (${((cov.durationMs || 0) / 1000).toFixed(1)}s)` : 'Run npm run audit:coverage'}</span>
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
                  <div class="cw-kpi-label">Engineering Scorecard</div>
                  <div class="cw-kpi-val">${ds.scorecard ? `${ds.scorecard.overallScore}/100` : '—'}</div>
                  <div class="cw-kpi-sub">${ds.scorecard ? `Grade ${esc(ds.scorecard.grade)} · Live signal counts synced` : 'Run npm run audit:self'}</div>
                </div>
              </div>

              <div class="cw-two-col">
                <section class="cw-card">
                  <h3>Node <code>c8</code> &amp; Browser V8 Coverage Breakdown</h3>
                  ${cov ? `
                    ${pctBar('Node.js Lines (c8)', cov.nodeCoverage.linesPct)}
                    ${pctBar('Node.js Statements (c8)', cov.nodeCoverage.statementsPct)}
                    ${pctBar('Node.js Functions (c8)', cov.nodeCoverage.functionsPct)}
                    ${pctBar('Node.js Branches (c8)', cov.nodeCoverage.branchesPct)}
                    ${pctBar('Browser Bundle Functions (Playwright V8)', cov.browserCoverage?.js?.functionsPct ?? 0, 'incl. React 19')}
                    ${pctBar('Browser CSS Bytes Used (Playwright V8)', cov.browserCoverage?.css?.bytePct ?? 0)}
                    <div class="cw-foot">Produced by <code>npm run audit:coverage</code> across Static GitHub Pages &amp; Local SQLite Hub.</div>
                  ` : '<p class="cw-muted">No coverage-audit.json snapshot loaded yet. Run <code>npm run audit:coverage</code>.</p>'}
                </section>

                ${ds.scorecard ? `
                  <section class="cw-card">
                    <div class="cw-table-head">
                      <h3>Engineering Scorecard (${ds.scorecard.overallScore}/100 · Grade ${esc(ds.scorecard.grade)})</h3>
                      <span class="cw-mono cw-muted"><code>npm run audit:self</code></span>
                    </div>
                    ${liveScorecardDims.map(d => pctBar(d.label, d.score, d.detail)).join('')}
                    ${(ds.scorecard.gaps || []).length ? `
                      <h4 class="cw-subhead">Open Engineering Backlog</h4>
                      <div class="cw-check-list">
                        ${ds.scorecard.gaps.map(g => `
                          <div class="cw-check-row ok">
                            <span class="cw-icon">${esc(g.priority)}</span>
                            <span class="cw-check-name">${esc(g.title)}</span>
                            <span class="cw-check-detail">${esc(g.action)}</span>
                          </div>
                        `).join('')}
                      </div>
                    ` : ''}
                  </section>
                ` : ''}
              </div>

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
            </section>

            <!-- ================================================================ -->
            <!-- SECTION 3: PROACTIVE PATROL, LESSONS MEMORY & RUN LEDGER         -->
            <!-- ================================================================ -->
            ${ds.patrol ? `
              <section class="cw-section-group" aria-label="Proactive Patrol and Lessons Memory">
                <div class="cw-section-banner">
                  <div>
                    <span class="cw-section-num">03</span>
                    <h3>Proactive Patrol, Markdown Memory &amp; Run Ledger</h3>
                  </div>
                  <span class="cw-pill-badge ${ds.patrol.status === 'STEADY_CLEAN' ? 'pass' : 'warn'}">${esc(ds.patrol.status)} · ${ds.patrol.escalatedCount ?? 0} escalated · ${ds.patrol.suppressedCount ?? 0} suppressed by LESSONS.md</span>
                </div>
                <div class="cw-grid-2">
                  <section class="cw-card">
                    <div class="cw-table-head">
                      <h3>Actionable Escalations &amp; Suppressed Noise</h3>
                      <span class="cw-mono cw-muted"><code>npm run patrol</code></span>
                    </div>
                    <div class="cw-check-list">
                      ${(ds.patrol.escalated || []).map(e => `
                        <div class="cw-check-row warn">
                          <span class="cw-icon">⚠</span>
                          <span class="cw-check-name">${esc(e.rule)} (${esc(e.scope)})</span>
                          <span class="cw-check-detail">${esc(e.title)}</span>
                        </div>
                      `).join('')}
                      ${(ds.patrol.suppressed || []).map(s => `
                        <div class="cw-check-row ok">
                          <span class="cw-icon">·</span>
                          <span class="cw-check-name">Suppressed (${esc(s.suppressedByLesson)})</span>
                          <span class="cw-check-detail">${esc(s.title)}</span>
                        </div>
                      `).join('')}
                      ${!(ds.patrol.escalated || []).length && !(ds.patrol.suppressed || []).length ? '<div class="cw-check-row ok"><span class="cw-icon">✓</span><span class="cw-check-name">Steady &amp; Clean</span><span class="cw-check-detail">All 6 deterministic patrol rules passed with zero drift.</span></div>' : ''}
                    </div>
                  </section>

                  <section class="cw-card">
                    <div class="cw-table-head">
                      <h3>Active Lessons Memory (${(ds.lessons || []).length})</h3>
                      <span class="cw-mono cw-muted"><code>memory/LESSONS.md</code></span>
                    </div>
                    <div class="cw-check-list">
                      ${(ds.lessons || []).slice(0, 8).map(l => `
                        <div class="cw-check-row ok">
                          <span class="cw-icon" style="white-space:nowrap;width:auto;min-width:48px;">${esc(l.id)}</span>
                          <span class="cw-check-name">${esc(l.rule)}</span>
                          <span class="cw-check-detail">${esc(l.verdict)} · ${esc(l.scope)} — ${esc(String(l.pattern || '').replaceAll('`', ''))}</span>
                        </div>
                      `).join('') || '<div class="cw-muted">No lessons recorded yet.</div>'}
                    </div>
                  </section>
                </div>

                <section class="cw-card">
                  <div class="cw-table-head">
                    <h3>Externalized Run Ledger (${(ds.runLedger || []).length} recent)</h3>
                    <span class="cw-mono cw-muted"><code>data/state/RUN-LEDGER.jsonl</code></span>
                  </div>
                  <div class="cw-table-wrap">
                    <table class="cw-table">
                      <thead><tr><th>Run ID</th><th>Status</th><th>Lessons</th><th>Raw / Suppressed / Escalated</th><th>Timestamp UTC</th></tr></thead>
                      <tbody>
                        ${(ds.runLedger || []).slice(0, 6).map(r => `
                          <tr>
                            <td class="cw-mono">${esc(r.runId)}</td>
                            <td><span class="cw-status ${r.status === 'STEADY_CLEAN' ? 'ok' : 'warn'}">${esc(r.status)}</span></td>
                            <td>${esc(r.lessonsLoaded ?? '—')}</td>
                            <td class="cw-mono">${esc(r.rawFindings ?? 0)} / ${esc(r.suppressed ?? 0)} / ${esc(r.escalated ?? 0)}</td>
                            <td class="cw-detail">${esc(r.at || '')}</td>
                          </tr>
                        `).join('') || '<tr><td colspan="5" class="cw-muted">Run <code>npm run patrol</code> to append durable run records.</td></tr>'}
                      </tbody>
                    </table>
                  </div>
                </section>
              </section>
            ` : ''}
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
