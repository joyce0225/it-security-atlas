/**
 * Browser UI for `google-trends-radar` plugin (`atlasApi: 1`).
 * Upgraded v3: IME-safe persistent search input, interactive SVG hover crosshair tooltip,
 * Criticality (FI Urgency) sort, and RFC-4180 formula-safe Export CSV button.
 */

const CHART_PALETTE = ['#22d3ee', '#a78bfa', '#34d399', '#fbbf24'];

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function escapeCsvCell(value) {
  let s = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[\t\n ]*[=+\-@]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

function buildRadarCsv(rows, termMap, layerMap) {
  const headers = [
    'Rank',
    'Term ID',
    'Technology',
    'Layer',
    'Tier',
    'Composite Heat',
    'FI Urgency',
    '90d Velocity (%)',
    'Anchored Search Volume',
    'Community Buzz',
    'Regulatory Frameworks',
    'Brief Glossary',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    const t = termMap.get(r.termId);
    const l = layerMap.get(r.layer);
    const urgency = t?.bridgeUrgency ?? r.breakdown?.bridgeUrgency ?? '';
    const cols = [
      r.rank,
      r.termId,
      r.name,
      l?.shortName || r.layer,
      r.tier,
      r.composite,
      urgency,
      r.velocityPct,
      r.relativeVolume,
      r.breakdown?.communityBuzz ?? '',
      (t?.forSecurityAnalysts?.frameworks || []).join('; '),
      t?.glossary || '',
    ];
    lines.push(cols.map(escapeCsvCell).join(','));
  }
  return lines.join('\n') + '\n';
}

function renderSparklineSvg(timeline, color = '#22d3ee', width = 96, height = 26) {
  if (!Array.isArray(timeline) || timeline.length < 4) {
    return `<span class="gtr-muted">—</span>`;
  }
  const pts = timeline.slice(0, -1);
  const max = Math.max(1, ...pts.map(p => p.value));
  const min = Math.min(...pts.map(p => p.value));
  const span = Math.max(1, max - min);
  const coords = pts.map((p, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * (width - 4) + 2;
    const y = height - 3 - ((p.value - min) / span) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `2,${height - 2} ${coords.join(' ')} ${(width - 2).toFixed(1)},${height - 2}`;
  return `<svg class="gtr-spark" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
    <polygon points="${area}" fill="${color}" fill-opacity="0.14"/>
    <polyline points="${coords.join(' ')}" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function renderCompareChartSvg(seriesList) {
  const W = 760;
  const H = 230;
  const padL = 36;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const valid = seriesList.filter(s => s.trend?.timeline?.length > 4);
  if (!valid.length) {
    return `<div class="gtr-empty">Select up to 4 technologies below to overlay their 52-week Google Trends trajectories.</div>`;
  }

  const refPts = valid[0].trend.timeline.slice(0, -1);
  const gridLines = [0, 25, 50, 75, 100].map(val => {
    const y = padT + plotH - (val / 100) * plotH;
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="var(--surface-border)" stroke-dasharray="3 3"/>
      <text x="${padL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="var(--muted)" font-size="10">${val}</text>`;
  }).join('');

  const xIndices = [0, Math.floor(refPts.length / 4), Math.floor(refPts.length / 2), Math.floor((refPts.length * 3) / 4), refPts.length - 1];
  const xLabels = xIndices.map(idx => {
    const x = padL + (idx / Math.max(1, refPts.length - 1)) * plotW;
    const label = refPts[idx]?.date?.slice(0, 7) || '';
    return `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--muted)" font-size="10">${esc(label)}</text>`;
  }).join('');

  const lines = valid.map((item, sIdx) => {
    const color = CHART_PALETTE[sIdx % CHART_PALETTE.length];
    const pts = item.trend.timeline.slice(0, -1);
    const coords = pts.map((p, i) => {
      const x = padL + (i / Math.max(1, pts.length - 1)) * plotW;
      const y = padT + plotH - (Math.min(100, Math.max(0, p.value)) / 100) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const last = coords.at(-1).split(',');
    return `<polyline class="gtr-curve" pathLength="1000" style="animation-delay:${sIdx * 110}ms" points="${coords.join(' ')}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle class="gtr-live-dot" cx="${last[0]}" cy="${last[1]}" r="3.8" fill="${color}"/>`;
  }).join('');

  return `<div class="gtr-chart-stage">
    <svg class="gtr-compare-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="52-week Google Trends Comparison">
      ${gridLines}
      ${xLabels}
      ${lines}
      <line class="gtr-hover-line" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/>
    </svg>
    <div class="gtr-tooltip" hidden></div>
  </div>`;
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        layer: 'all',
        tier: 'all',
        sortBy: 'composite',
        query: '',
        compared: [],
      };
      let lastFilteredRows = [];

      function ensureDefaultCompared(ds) {
        if (state.compared.length > 0) return;
        const preferred = ['agentic-workflows', 'mcp', 'kubernetes', 'prompt-injection'];
        const avail = new Set((ds?.terms || []).map(t => t.id));
        state.compared = preferred.filter(id => avail.has(id));
        if (state.compared.length < 3 && ds?.rankings?.length) {
          state.compared = ds.rankings.slice(0, 4).map(r => r.termId);
        }
      }

      const root = document.createElement('div');
      root.className = 'gtr-root';
      // Build stable shell once so the search input NEVER loses focus or breaks IME typing!
      root.innerHTML = `
        <div class="gtr-kpis"></div>
        <section class="gtr-hero-grid"></section>
        <section class="gtr-card gtr-table-card">
          <div class="gtr-toolbar">
            <div class="gtr-filters">
              <input type="search" class="gtr-search" placeholder="Filter technologies or frameworks..." aria-label="Filter technologies" />
              <div class="gtr-tier-pills"></div>
            </div>
            <div class="gtr-sort-group">
              <label class="gtr-muted">Sort:</label>
              <select class="gtr-select" aria-label="Sort technologies">
                <option value="composite">Composite Heat Rank</option>
                <option value="criticality">Criticality (FI Urgency)</option>
                <option value="velocity">90d Google Trends Velocity</option>
                <option value="volume">Anchored Search Volume</option>
                <option value="buzz">HN / News / GitHub Buzz</option>
              </select>
              <button type="button" class="gtr-pill gtr-export-btn" data-export-csv title="Export filtered radar rows as RFC-4180 CSV">⬇ Export CSV</button>
              <span class="gtr-clear-slot"></span>
            </div>
          </div>
          <div class="gtr-table-wrap"></div>
        </section>
      `;
      container.append(root);

      const kpisEl = root.querySelector('.gtr-kpis');
      const heroEl = root.querySelector('.gtr-hero-grid');
      const searchEl = root.querySelector('.gtr-search');
      const tierPillsEl = root.querySelector('.gtr-tier-pills');
      const selectEl = root.querySelector('.gtr-select');
      const exportCsvBtn = root.querySelector('[data-export-csv]');
      const clearSlotEl = root.querySelector('.gtr-clear-slot');
      const tableWrapEl = root.querySelector('.gtr-table-wrap');

      searchEl.addEventListener('input', e => {
        state.query = e.target.value;
        renderTableOnly();
      });

      selectEl.addEventListener('change', e => {
        state.sortBy = e.target.value;
        renderTableOnly();
      });

      exportCsvBtn.addEventListener('click', () => {
        const ds = state.dataset;
        if (!ds) return;
        const termMap = new Map(ds.terms.map(t => [t.id, t]));
        const layerMap = new Map(ds.layers.map(l => [l.id, l]));
        const csv = buildRadarCsv(lastFilteredRows, termMap, layerMap);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `it-security-atlas-radar-${state.layer}-${state.sortBy}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });

      function wireChartHover(comparedSeries) {
        const valid = comparedSeries.filter(s => s.trend?.timeline?.length > 4);
        const svg = heroEl.querySelector('.gtr-compare-svg');
        const hoverLine = heroEl.querySelector('.gtr-hover-line');
        const tooltip = heroEl.querySelector('.gtr-tooltip');
        if (!svg || !hoverLine || !tooltip || !valid.length) return;
        const refPts = valid[0].trend.timeline.slice(0, -1);

        svg.addEventListener('mousemove', e => {
          const rect = svg.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 760;
          const clamped = Math.max(36, Math.min(744, relX));
          const ratio = (clamped - 36) / (744 - 36);
          const idx = Math.max(0, Math.min(refPts.length - 1, Math.round(ratio * (refPts.length - 1))));
          const snapX = 36 + (idx / Math.max(1, refPts.length - 1)) * (744 - 36);
          hoverLine.setAttribute('x1', snapX.toFixed(1));
          hoverLine.setAttribute('x2', snapX.toFixed(1));
          hoverLine.setAttribute('visibility', 'visible');

          const weekDate = refPts[idx]?.date || '';
          tooltip.hidden = false;
          tooltip.innerHTML = `<div class="gtr-tt-date">Week of ${esc(weekDate)}</div>` +
            valid.map((s, sIdx) => {
              const pt = s.trend.timeline[idx];
              return `<div class="gtr-tt-row"><span class="gtr-dot" style="background:${CHART_PALETTE[sIdx % CHART_PALETTE.length]}"></span><span>${esc(s.name.split('(')[0].trim())}</span><strong>${pt?.value ?? 0}</strong></div>`;
            }).join('');
        });

        svg.addEventListener('mouseleave', () => {
          hoverLine.setAttribute('visibility', 'hidden');
          tooltip.hidden = true;
        });
      }

      function renderTopSections() {
        const ds = state.dataset;
        if (!ds) return;
        ensureDefaultCompared(ds);
        const termMap = new Map(ds.terms.map(t => [t.id, t]));
        const breakouts = ds.rankings.filter(r => r.tier === 'BREAKOUT');
        const surging = ds.rankings.filter(r => r.tier === 'SURGING');
        const liveCount = Object.values(ds.trends || {}).filter(t => t.source === 'google-trends-live').length;
        const fastest = [...ds.rankings].sort((a, b) => b.velocityPct - a.velocityPct)[0];

        kpisEl.innerHTML = `
          <div class="gtr-kpi">
            <span class="gtr-kpi-label">Breakout / Surging</span>
            <strong class="gtr-kpi-val">${breakouts.length} <small>/ ${surging.length} surging</small></strong>
            <span class="gtr-kpi-sub">90-day benchmark-detrended velocity leaders</span>
          </div>
          <div class="gtr-kpi">
            <span class="gtr-kpi-label">#1 Hottest Technology</span>
            <strong class="gtr-kpi-val gtr-accent">${esc(ds.rankings[0]?.name || '—')}</strong>
            <span class="gtr-kpi-sub">Composite ${ds.rankings[0]?.composite ?? 0}/100 · ${ds.rankings[0]?.tier || ''}</span>
          </div>
          <div class="gtr-kpi">
            <span class="gtr-kpi-label">Fastest Rising (90d)</span>
            <strong class="gtr-kpi-val gtr-up">${esc(fastest?.name || '—')}</strong>
            <span class="gtr-kpi-sub">${fastest?.velocityPct >= 0 ? '+' : ''}${fastest?.velocityPct ?? 0}% excess vs IT median</span>
          </div>
          <div class="gtr-kpi">
            <span class="gtr-kpi-label">Live Google Trends Series</span>
            <strong class="gtr-kpi-val">${liveCount} <small>/ ${ds.terms.length}</small></strong>
            <span class="gtr-kpi-sub">3-tier anchored (Kubernetes → Zero Trust → eBPF)</span>
          </div>
        `;

        const layerHeat = ds.layers.map(l => {
          const items = ds.rankings.filter(r => r.layer === l.id);
          const avgHeat = items.length ? Number((items.reduce((s, r) => s + r.composite, 0) / items.length).toFixed(1)) : 0;
          const avgVel = items.length ? Number((items.reduce((s, r) => s + r.velocityPct, 0) / items.length).toFixed(1)) : 0;
          return { layer: l, avgHeat, avgVel, top: items[0] };
        }).sort((a, b) => b.avgHeat - a.avgHeat);

        const comparedSeries = state.compared.map(id => ({
          termId: id,
          name: termMap.get(id)?.name || id,
          rank: ds.rankings.find(r => r.termId === id),
          trend: ds.trends?.[id] || null,
        }));

        heroEl.innerHTML = `
          <div class="gtr-card gtr-chart-card">
            <div class="gtr-card-head">
              <div>
                <h3>52-Week Google Trends Comparison</h3>
                <p class="gtr-muted">Benchmark-detrended 0–100 trajectories · Hover chart for weekly values or pick up to 4 below</p>
              </div>
              <div class="gtr-legend">
                ${comparedSeries.map((s, idx) => `
                  <button type="button" class="gtr-legend-pill" data-remove-compare="${esc(s.termId)}" title="Click to remove from chart">
                    <span class="gtr-dot" style="background:${CHART_PALETTE[idx % CHART_PALETTE.length]}"></span>
                    ${esc(s.name.split('(')[0].trim())}
                    <span class="gtr-x">×</span>
                  </button>
                `).join('')}
              </div>
            </div>
            ${renderCompareChartSvg(comparedSeries)}
          </div>

          <div class="gtr-card gtr-layer-card">
            <div class="gtr-card-head">
              <div>
                <h3>7-Layer Heat Index</h3>
                <p class="gtr-muted">Click a layer to filter rankings</p>
              </div>
            </div>
            <div class="gtr-layer-list">
              ${layerHeat.map(lh => `
                <button type="button" class="gtr-layer-row ${state.layer === lh.layer.id ? 'is-active' : ''}" data-layer="${esc(lh.layer.id)}">
                  <div class="gtr-layer-meta">
                    <span class="gtr-dot" style="background:${lh.layer.colorDark}"></span>
                    <strong>${esc(lh.layer.shortName)}</strong>
                    <span class="gtr-vel ${lh.avgVel >= 0 ? 'up' : 'down'}">${lh.avgVel >= 0 ? '+' : ''}${lh.avgVel}%</span>
                  </div>
                  <div class="gtr-bar-track">
                    <div class="gtr-bar-fill" style="width:${Math.min(100, lh.avgHeat)}%;background:${lh.layer.colorDark}"></div>
                  </div>
                  <div class="gtr-layer-sub">
                    <span>Avg Heat <b>${lh.avgHeat}</b></span>
                    <span>Top: ${esc(lh.top?.name?.split('(')[0] || '')}</span>
                  </div>
                </button>
              `).join('')}
            </div>
          </div>
        `;

        wireChartHover(comparedSeries);

        heroEl.querySelectorAll('[data-layer]').forEach(btn => {
          btn.addEventListener('click', () => {
            const target = btn.dataset.layer;
            state.layer = state.layer === target ? 'all' : target;
            renderTopSections();
            renderTableOnly();
          });
        });

        heroEl.querySelectorAll('[data-remove-compare]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.compared = state.compared.filter(id => id !== btn.dataset.removeCompare);
            renderTopSections();
            renderTableOnly();
          });
        });
      }

      function renderTableOnly() {
        const ds = state.dataset;
        if (!ds) return;
        const layerMap = new Map(ds.layers.map(l => [l.id, l]));
        const termMap = new Map(ds.terms.map(t => [t.id, t]));

        tierPillsEl.innerHTML = ['all', 'BREAKOUT', 'SURGING', 'HOT', 'STEADY', 'EMERGING'].map(tier => `
          <button type="button" class="gtr-pill ${state.tier === tier ? 'is-active' : ''}" data-tier="${tier}">
            ${tier === 'all' ? 'All Tiers' : tier}
          </button>
        `).join('');

        tierPillsEl.querySelectorAll('[data-tier]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.tier = btn.dataset.tier;
            renderTableOnly();
          });
        });

        clearSlotEl.innerHTML = state.layer !== 'all'
          ? `<button type="button" class="gtr-pill" data-clear-layer>Clear Layer ×</button>`
          : '';
        clearSlotEl.querySelector('[data-clear-layer]')?.addEventListener('click', () => {
          state.layer = 'all';
          renderTopSections();
          renderTableOnly();
        });

        const q = state.query.toLowerCase().trim();
        const rows = ds.rankings.filter(r => {
          if (state.layer !== 'all' && r.layer !== state.layer) return false;
          if (state.tier !== 'all' && r.tier !== state.tier) return false;
          if (q) {
            const t = termMap.get(r.termId);
            const hay = [
              r.name,
              r.termId,
              ...(t?.aliases || []),
              ...(t?.tags || []),
              ...(t?.forSecurityAnalysts?.frameworks || []),
            ].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        rows.sort((a, b) => {
          if (state.sortBy === 'criticality' || state.sortBy === 'urgency') {
            const ub = termMap.get(b.termId)?.bridgeUrgency ?? b.breakdown?.bridgeUrgency ?? 0;
            const ua = termMap.get(a.termId)?.bridgeUrgency ?? a.breakdown?.bridgeUrgency ?? 0;
            return ub - ua || b.composite - a.composite;
          }
          if (state.sortBy === 'velocity') return b.velocityPct - a.velocityPct;
          if (state.sortBy === 'volume') return b.relativeVolume - a.relativeVolume;
          if (state.sortBy === 'buzz') return b.breakdown.communityBuzz - a.breakdown.communityBuzz;
          return b.composite - a.composite;
        });

        lastFilteredRows = rows;

        tableWrapEl.innerHTML = `
          <table class="gtr-table">
            <thead>
              <tr>
                <th title="Compare on 52w chart">Plot</th>
                <th>#</th>
                <th>Technology &amp; Brief Glossary</th>
                <th>Layer</th>
                <th>52w Google Trend</th>
                <th>90d Vel</th>
                <th>Search Vol</th>
                <th>Buzz</th>
                <th>${state.sortBy === 'criticality' ? 'FI Urgency' : 'Heat Score'}</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(r => {
                const t = termMap.get(r.termId);
                const l = layerMap.get(r.layer);
                const trend = ds.trends?.[r.termId];
                const checked = state.compared.includes(r.termId);
                const urgency = t?.bridgeUrgency ?? r.breakdown?.bridgeUrgency ?? 0;
                const displayScore = state.sortBy === 'criticality' ? urgency : r.composite;
                return `<tr data-open-term="${esc(r.termId)}">
                  <td class="gtr-plot-cell">
                    <input type="checkbox" data-toggle-compare="${esc(r.termId)}" ${checked ? 'checked' : ''} aria-label="Compare ${esc(r.name)}" />
                  </td>
                  <td class="gtr-rank-num">${r.rank}</td>
                  <td>
                    <div class="gtr-term-title">
                      <strong>${esc(r.name)}</strong>
                      <span class="gtr-tier-badge tier-${r.tier.toLowerCase()}">${r.tier}</span>
                      ${state.sortBy === 'criticality' ? `<span class="gtr-fi-badge">FI ${urgency}/100</span>` : ''}
                    </div>
                    <div class="gtr-term-gloss">${esc(t?.glossary || '')}</div>
                  </td>
                  <td>
                    <span class="gtr-layer-tag" style="--lc:${l?.colorDark || '#5b9dff'}">${esc(l?.shortName || r.layer)}</span>
                  </td>
                  <td>${renderSparklineSvg(trend?.timeline, l?.colorDark || '#22d3ee')}</td>
                  <td class="gtr-num ${r.velocityPct >= 0 ? 'up' : 'down'}">${r.velocityPct >= 0 ? '+' : ''}${r.velocityPct}%</td>
                  <td class="gtr-num">${r.relativeVolume}</td>
                  <td class="gtr-num">${r.breakdown.communityBuzz}</td>
                  <td class="gtr-score-cell">
                    <strong>${displayScore}</strong>
                    <div class="gtr-mini-bar"><div style="width:${Math.min(100, displayScore)}%;background:${l?.colorDark || '#22d3ee'}"></div></div>
                  </td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        `;

        tableWrapEl.querySelectorAll('[data-toggle-compare]').forEach(cb => {
          cb.addEventListener('click', e => e.stopPropagation());
          cb.addEventListener('change', e => {
            const id = cb.dataset.toggleCompare;
            if (e.target.checked) {
              state.compared = [...state.compared.filter(x => x !== id), id].slice(-4);
            } else {
              state.compared = state.compared.filter(x => x !== id);
            }
            renderTopSections();
            renderTableOnly();
          });
        });

        tableWrapEl.querySelectorAll('tr[data-open-term]').forEach(tr => {
          tr.addEventListener('click', () => {
            ctx.navigate?.('dictionary', { termId: tr.dataset.openTerm });
          });
        });
      }

      renderTopSections();
      renderTableOnly();

      return {
        update(next) {
          state.dataset = next.dataset;
          renderTopSections();
          renderTableOnly();
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
