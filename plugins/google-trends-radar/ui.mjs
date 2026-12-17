/**
 * Browser UI for `google-trends-radar` plugin (`atlasApi: 1`).
 * Renders the Composite Heat Leaderboard, Multi-Term 52-Week Google Trends SVG Comparator,
 * and Layer Heat Heatmap with zero framework lock-in.
 */

const CHART_PALETTE = ['#22d3ee', '#a78bfa', '#34d399', '#fbbf24'];

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderSparklineSvg(timeline, color = '#22d3ee', width = 96, height = 26) {
  if (!Array.isArray(timeline) || timeline.length < 4) {
    return `<span class="gtr-muted">—</span>`;
  }
  const pts = timeline.slice(0, -1); // exclude trailing partial week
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
    return `<polyline points="${coords.join(' ')}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="${color}"/>`;
  }).join('');

  return `<svg class="gtr-compare-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="52-week Google Trends Comparison">
    ${gridLines}
    ${xLabels}
    ${lines}
  </svg>`;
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

      // Pick compelling default 4 terms across layers for the comparison chart
      function ensureDefaultCompared(ds) {
        if (state.compared.length > 0) return;
        const preferred = ['mcp', 'agentic-workflows', 'kubernetes', 'prompt-injection'];
        const avail = new Set((ds?.terms || []).map(t => t.id));
        state.compared = preferred.filter(id => avail.has(id));
        if (state.compared.length < 3 && ds?.rankings?.length) {
          state.compared = ds.rankings.slice(0, 4).map(r => r.termId);
        }
      }

      const root = document.createElement('div');
      root.className = 'gtr-root';
      container.append(root);

      function render() {
        const ds = state.dataset;
        if (!ds) {
          root.innerHTML = `<div class="gtr-empty">Loading Google Trends dataset...</div>`;
          return;
        }
        ensureDefaultCompared(ds);

        const layerMap = new Map(ds.layers.map(l => [l.id, l]));
        const termMap = new Map(ds.terms.map(t => [t.id, t]));

        const breakouts = ds.rankings.filter(r => r.tier === 'BREAKOUT');
        const surging = ds.rankings.filter(r => r.tier === 'SURGING');
        const liveCount = Object.values(ds.trends || {}).filter(t => t.source === 'google-trends-live').length;

        // Layer heatmap cards
        const layerHeat = ds.layers.map(l => {
          const items = ds.rankings.filter(r => r.layer === l.id);
          const avgHeat = items.length ? (items.reduce((s, r) => s + r.composite, 0) / items.length).toFixed(1) : '0';
          const avgVel = items.length ? (items.reduce((s, r) => s + r.velocityPct, 0) / items.length).toFixed(1) : '0';
          return { layer: l, avgHeat: Number(avgHeat), avgVel: Number(avgVel), top: items[0] };
        }).sort((a, b) => b.avgHeat - a.avgHeat);

        // Filtered rows
        const q = state.query.toLowerCase().trim();
        const rows = ds.rankings.filter(r => {
          if (state.layer !== 'all' && r.layer !== state.layer) return false;
          if (state.tier !== 'all' && r.tier !== state.tier) return false;
          if (q) {
            const t = termMap.get(r.termId);
            const hay = `${r.name} ${r.termId} ${(t?.aliases || []).join(' ')} ${(t?.tags || []).join(' ')}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        rows.sort((a, b) => {
          if (state.sortBy === 'velocity') return b.velocityPct - a.velocityPct;
          if (state.sortBy === 'volume') return b.relativeVolume - a.relativeVolume;
          if (state.sortBy === 'buzz') return b.breakdown.communityBuzz - a.breakdown.communityBuzz;
          if (state.sortBy === 'urgency') return b.breakdown.bridgeUrgency - a.breakdown.bridgeUrgency;
          return b.composite - a.composite;
        });

        const comparedSeries = state.compared.map(id => ({
          termId: id,
          name: termMap.get(id)?.name || id,
          rank: ds.rankings.find(r => r.termId === id),
          trend: ds.trends?.[id] || null,
        }));

        root.innerHTML = `
          <div class="gtr-kpis">
            <div class="gtr-kpi">
              <span class="gtr-kpi-label">Breakout / Surging</span>
              <strong class="gtr-kpi-val">${breakouts.length} <small>/ ${surging.length} surging</small></strong>
              <span class="gtr-kpi-sub">90-day Google Trends velocity leaders</span>
            </div>
            <div class="gtr-kpi">
              <span class="gtr-kpi-label">#1 Hottest Technology</span>
              <strong class="gtr-kpi-val gtr-accent">${esc(ds.rankings[0]?.name || '—')}</strong>
              <span class="gtr-kpi-sub">Composite ${ds.rankings[0]?.composite ?? 0}/100 · ${ds.rankings[0]?.tier || ''}</span>
            </div>
            <div class="gtr-kpi">
              <span class="gtr-kpi-label">Fastest Rising (90d)</span>
              ${(() => {
                const fastest = [...ds.rankings].sort((a, b) => b.velocityPct - a.velocityPct)[0];
                return `<strong class="gtr-kpi-val gtr-up">${esc(fastest?.name || '—')}</strong>
                <span class="gtr-kpi-sub">${fastest?.velocityPct >= 0 ? '+' : ''}${fastest?.velocityPct ?? 0}% vs prior 9m baseline</span>`;
              })()}
            </div>
            <div class="gtr-kpi">
              <span class="gtr-kpi-label">Live Google Trends Series</span>
              <strong class="gtr-kpi-val">${liveCount} <small>/ ${ds.terms.length}</small></strong>
              <span class="gtr-kpi-sub">3-tier anchored (Kubernetes → Zero Trust → eBPF)</span>
            </div>
          </div>

          <section class="gtr-hero-grid">
            <div class="gtr-card gtr-chart-card">
              <div class="gtr-card-head">
                <div>
                  <h3>52-Week Google Trends Comparison</h3>
                  <p class="gtr-muted">Self-normalized 0–100 weekly trajectories (click any checkbox below to compare up to 4 terms)</p>
                </div>
                <div class="gtr-legend">
                  ${comparedSeries.map((s, idx) => `
                    <button class="gtr-legend-pill" data-remove-compare="${esc(s.termId)}" title="Click to remove from chart">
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
                  <button class="gtr-layer-row ${state.layer === lh.layer.id ? 'is-active' : ''}" data-layer="${esc(lh.layer.id)}">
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
          </section>

          <section class="gtr-card gtr-table-card">
            <div class="gtr-toolbar">
              <div class="gtr-filters">
                <input type="search" class="gtr-search" placeholder="Filter 105 technologies..." value="${esc(state.query)}" />
                <div class="gtr-tier-pills">
                  ${['all', 'BREAKOUT', 'SURGING', 'HOT', 'STEADY', 'EMERGING'].map(tier => `
                    <button class="gtr-pill ${state.tier === tier ? 'is-active' : ''}" data-tier="${tier}">
                      ${tier === 'all' ? 'All Tiers' : tier}
                    </button>
                  `).join('')}
                </div>
              </div>
              <div class="gtr-sort-group">
                <label class="gtr-muted">Sort:</label>
                <select class="gtr-select">
                  <option value="composite" ${state.sortBy === 'composite' ? 'selected' : ''}>Composite Heat Rank</option>
                  <option value="velocity" ${state.sortBy === 'velocity' ? 'selected' : ''}>90d Google Trends Velocity</option>
                  <option value="volume" ${state.sortBy === 'volume' ? 'selected' : ''}>Anchored Search Volume</option>
                  <option value="buzz" ${state.sortBy === 'buzz' ? 'selected' : ''}>HN / News / GitHub Buzz</option>
                  <option value="urgency" ${state.sortBy === 'urgency' ? 'selected' : ''}>Security↔IT Urgency</option>
                </select>
                ${state.layer !== 'all' ? `<button class="gtr-pill" data-layer="all">Clear Layer ×</button>` : ''}
              </div>
            </div>

            <div class="gtr-table-wrap">
              <table class="gtr-table">
                <thead>
                  <tr>
                    <th title="Compare on 52w chart">Plot</th>
                    <th>#</th>
                    <th>Technology & Brief Glossary</th>
                    <th>Layer</th>
                    <th>52w Google Trend</th>
                    <th>90d Vel</th>
                    <th>Search Vol</th>
                    <th>Buzz</th>
                    <th>Heat Score</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows.map(r => {
                    const t = termMap.get(r.termId);
                    const l = layerMap.get(r.layer);
                    const trend = ds.trends?.[r.termId];
                    const checked = state.compared.includes(r.termId);
                    return `<tr data-open-term="${esc(r.termId)}">
                      <td class="gtr-plot-cell">
                        <input type="checkbox" data-toggle-compare="${esc(r.termId)}" ${checked ? 'checked' : ''} aria-label="Compare ${esc(r.name)}" />
                      </td>
                      <td class="gtr-rank-num">${r.rank}</td>
                      <td>
                        <div class="gtr-term-title">
                          <strong>${esc(r.name)}</strong>
                          <span class="gtr-tier-badge tier-${r.tier.toLowerCase()}">${r.tier}</span>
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
                        <strong>${r.composite}</strong>
                        <div class="gtr-mini-bar"><div style="width:${r.composite}%;background:${l?.colorDark || '#22d3ee'}"></div></div>
                      </td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </section>
        `;

        // Wire events
        const searchEl = root.querySelector('.gtr-search');
        searchEl?.addEventListener('input', e => {
          state.query = e.target.value;
          render();
          const next = root.querySelector('.gtr-search');
          next?.focus();
          next?.setSelectionRange(state.query.length, state.query.length);
        });

        root.querySelector('.gtr-select')?.addEventListener('change', e => {
          state.sortBy = e.target.value;
          render();
        });

        root.querySelectorAll('[data-tier]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.tier = btn.dataset.tier;
            render();
          });
        });

        root.querySelectorAll('[data-layer]').forEach(btn => {
          btn.addEventListener('click', () => {
            const target = btn.dataset.layer;
            state.layer = state.layer === target ? 'all' : target;
            render();
          });
        });

        root.querySelectorAll('[data-remove-compare]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.compared = state.compared.filter(id => id !== btn.dataset.removeCompare);
            render();
          });
        });

        root.querySelectorAll('[data-toggle-compare]').forEach(cb => {
          cb.addEventListener('click', e => e.stopPropagation());
          cb.addEventListener('change', e => {
            const id = cb.dataset.toggleCompare;
            if (e.target.checked) {
              state.compared = [...state.compared.filter(x => x !== id), id].slice(-4);
            } else {
              state.compared = state.compared.filter(x => x !== id);
            }
            render();
          });
        });

        root.querySelectorAll('tr[data-open-term]').forEach(tr => {
          tr.addEventListener('click', () => {
            ctx.navigate?.('dictionary', { termId: tr.dataset.openTerm });
          });
        });
      }

      render();
      return {
        update(next) {
          state.dataset = next.dataset;
          render();
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
