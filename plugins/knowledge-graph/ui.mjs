/**
 * Browser UI for `knowledge-graph` plugin (`atlasApi: 1`).
 * LASR-inspired 7-Layer First-Principles Stack Explorer + Prerequisite Pathfinder.
 */

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function computeLearningPath(terms, targetId) {
  const byId = new Map(terms.map(t => [t.id, t]));
  const visited = new Set();
  const order = [];
  function dfs(id) {
    if (visited.has(id) || !byId.has(id)) return;
    visited.add(id);
    for (const req of byId.get(id).prerequisites || []) dfs(req);
    order.push(byId.get(id));
  }
  dfs(targetId);
  return order;
}

function computeUnlocks(terms, sourceId) {
  return terms.filter(t => (t.prerequisites || []).includes(sourceId));
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        focusId: 'mcp',
      };

      const root = document.createElement('div');
      root.className = 'kgr-root';
      container.append(root);

      function render() {
        const ds = state.dataset;
        if (!ds) return;
        const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));
        const layerMap = new Map(ds.layers.map(l => [l.id, l]));
        if (!ds.terms.some(t => t.id === state.focusId)) state.focusId = ds.terms[0]?.id;

        const path = computeLearningPath(ds.terms, state.focusId);
        const pathIds = new Set(path.map(n => n.id));
        const unlocks = computeUnlocks(ds.terms, state.focusId);
        const unlockIds = new Set(unlocks.map(n => n.id));

        // Central hub nodes (most depended-upon foundations)
        const hubCounts = ds.terms.map(t => ({
          term: t,
          unlocks: computeUnlocks(ds.terms, t.id).length,
          connections: (t.prerequisites?.length || 0) + (t.related?.length || 0),
        })).sort((a, b) => b.unlocks - a.unlocks || b.connections - a.connections).slice(0, 8);

        root.innerHTML = `
          <section class="kgr-path-card">
            <div class="kgr-path-head">
              <div>
                <h3>First-Principles Prerequisite Pathfinder</h3>
                <p class="kgr-muted">Pick any advanced technology to trace its irreducible foundations from bottom-up—and see what it unlocks next.</p>
              </div>
              <div class="kgr-picker">
                <label class="kgr-muted">Target Technology:</label>
                <select class="kgr-select">
                  ${[...ds.terms].sort((a, b) => a.name.localeCompare(b.name)).map(t => `
                    <option value="${esc(t.id)}" ${t.id === state.focusId ? 'selected' : ''}>${esc(t.name)}</option>
                  `).join('')}
                </select>
                <button class="kgr-open-btn" data-open-term="${esc(state.focusId)}">Open Deep Dive →</button>
              </div>
            </div>

            <div class="kgr-chain">
              ${path.map((node, idx) => {
                const l = layerMap.get(node.layer);
                const isTarget = node.id === state.focusId;
                return `<div class="kgr-chain-step ${isTarget ? 'is-target' : ''}" style="--lc:${l?.colorDark || '#5b9dff'}" data-focus="${esc(node.id)}">
                  <div class="kgr-step-num">Step ${idx + 1} · ${esc(l?.shortName || node.layer)}</div>
                  <strong>${esc(node.name.split('(')[0].trim())}</strong>
                  <p>${esc(node.glossary)}</p>
                </div>${idx < path.length - 1 ? '<span class="kgr-arrow">→</span>' : ''}`;
              }).join('')}
            </div>

            ${unlocks.length ? `
            <div class="kgr-unlocks">
              <span class="kgr-muted">Mastering this unlocks (${unlocks.length}):</span>
              ${unlocks.map(u => `<button class="kgr-pill" data-focus="${esc(u.id)}">${esc(u.name.split('(')[0].trim())}</button>`).join('')}
            </div>` : ''}
          </section>

          <section class="kgr-stack">
            <div class="kgr-stack-head">
              <div>
                <h3>7-Layer First-Principles Computing & Security Stack</h3>
                <p class="kgr-muted">Highlighted pills trace your selected prerequisite path (cyan border) and unlocked concepts (emerald border). Click any term to trace or double-click to open.</p>
              </div>
            </div>
            ${ds.layers.map(layer => {
              const layerTerms = ds.terms
                .filter(t => t.layer === layer.id)
                .sort((a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0));
              return `<div class="kgr-layer-band" style="--lc:${layer.colorDark}">
                <div class="kgr-band-left">
                  <div class="kgr-layer-order">LAYER 0${layer.order}</div>
                  <h4>${esc(layer.name)}</h4>
                  <p class="kgr-q">${esc(layer.coreQuestion)}</p>
                  <div class="kgr-fail"><strong>Breaks via:</strong> ${esc(layer.primaryFailureMode)}</div>
                </div>
                <div class="kgr-band-terms">
                  ${layerTerms.map(t => {
                    const r = rankMap.get(t.id);
                    const cls = t.id === state.focusId
                      ? 'is-focus'
                      : pathIds.has(t.id)
                        ? 'is-prereq'
                        : unlockIds.has(t.id)
                          ? 'is-unlock'
                          : '';
                    return `<button class="kgr-node ${cls}" data-focus="${esc(t.id)}" data-term="${esc(t.id)}" title="${esc(t.glossary)}">
                      <span class="kgr-node-name">${esc(t.name.split('(')[0].trim())}</span>
                      <span class="kgr-node-rank">#${r?.rank ?? '-'}</span>
                    </button>`;
                  }).join('')}
                </div>
              </div>`;
            }).join('')}
          </section>

          <section class="kgr-hubs-card">
            <h3>High-Leverage Foundation Hubs (Learn These First!)</h3>
            <p class="kgr-muted">The highest-centrality primitives in the knowledge graph—mastering these unlocks the largest number of downstream cloud, security, and AI technologies.</p>
            <div class="kgr-hubs-grid">
              ${hubCounts.map(h => {
                const l = layerMap.get(h.term.layer);
                return `<button class="kgr-hub" style="--lc:${l?.colorDark || '#5b9dff'}" data-open-term="${esc(h.term.id)}">
                  <strong>${esc(h.term.name.split('(')[0].trim())}</strong>
                  <span>Unlocks ${h.unlocks} advanced terms · ${esc(l?.shortName || '')}</span>
                </button>`;
              }).join('')}
            </div>
          </section>
        `;

        root.querySelector('.kgr-select')?.addEventListener('change', e => {
          state.focusId = e.target.value;
          render();
        });

        root.querySelectorAll('[data-focus]').forEach(el => {
          el.addEventListener('click', () => {
            state.focusId = el.dataset.focus;
            render();
          });
          el.addEventListener('dblclick', () => {
            ctx.navigate?.('dictionary', { termId: el.dataset.focus });
          });
        });

        root.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate?.('dictionary', { termId: btn.dataset.openTerm });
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
