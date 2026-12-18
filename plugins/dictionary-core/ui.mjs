/**
 * Browser UI for `dictionary-core` plugin (`atlasApi: 1`).
 * Upgraded v2: IME-safe persistent controls, Copy Snippet button, Personal Study Notes (SQLite/localStorage),
 * deep-link hash updates on term click, and zero mobile horizontal overflow!
 */

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderMiniTrendSvg(timeline, color = '#22d3ee') {
  if (!Array.isArray(timeline) || timeline.length < 4) return '';
  const pts = timeline.slice(0, -1);
  const W = 280;
  const H = 64;
  const max = Math.max(1, ...pts.map(p => p.value));
  const min = Math.min(...pts.map(p => p.value));
  const span = Math.max(1, max - min);
  const coords = pts.map((p, i) => {
    const x = (i / Math.max(1, pts.length - 1)) * (W - 8) + 4;
    const y = H - 6 - ((p.value - min) / span) * (H - 12);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `4,${H - 4} ${coords.join(' ')} ${(W - 4).toFixed(1)},${H - 4}`;
  return `<svg class="dic-trend-svg" viewBox="0 0 ${W} ${H}" aria-label="52-week Google Trends curve">
    <polygon points="${area}" fill="${color}" fill-opacity="0.16"/>
    <polyline points="${coords.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        lens: initialContext.lens || 'both',
        bookmarks: initialContext.bookmarks || {},
        mode: 'explorer',
        layer: 'all',
        difficulty: 'all',
        masteryFilter: 'all',
        sortBy: 'heat',
        query: '',
        selectedId: initialContext.params?.termId || null,
        lastAction: null,
      };

      const root = document.createElement('div');
      root.className = 'dic-root';
      // Stable control shell — search input never re-created on keystroke!
      root.innerHTML = `
        <div class="dic-controls">
          <div class="dic-controls-left">
            <input type="search" class="dic-search" placeholder="Search terms, attacks, fixes, RFCs..." aria-label="Search dictionary" />
            <select class="dic-select" data-filter="layer" aria-label="Filter by layer"></select>
            <select class="dic-select" data-filter="difficulty" aria-label="Filter by level">
              <option value="all">All Levels</option>
              <option value="foundational">Foundational</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
            <select class="dic-select" data-filter="mastery" aria-label="Filter by mastery">
              <option value="all">All Mastery</option>
              <option value="unread">○ Unread</option>
              <option value="learning">📖 Learning</option>
              <option value="mastered">✓ Mastered</option>
            </select>
            <select class="dic-select" data-filter="sortBy" aria-label="Sort dictionary">
              <option value="heat">Sort: Heat Rank</option>
              <option value="velocity">Sort: 90d Velocity</option>
              <option value="alpha">Sort: A → Z</option>
            </select>
          </div>
          <div class="dic-controls-right">
            <span class="dic-mastery-summary" aria-live="polite"></span>
            <div class="dic-mode-toggle">
              <button class="is-active" data-mode="explorer">Mechanism Explorer</button>
              <button data-mode="glossary">Brief A–Z Glossary</button>
            </div>
          </div>
        </div>
        <div class="dic-body"></div>
      `;
      container.append(root);

      const searchEl = root.querySelector('.dic-search');
      const layerSel = root.querySelector('[data-filter="layer"]');
      const diffSel = root.querySelector('[data-filter="difficulty"]');
      const masterySel = root.querySelector('[data-filter="mastery"]');
      const sortSel = root.querySelector('[data-filter="sortBy"]');
      const masterySummaryEl = root.querySelector('.dic-mastery-summary');
      const bodyEl = root.querySelector('.dic-body');

      function populateLayerSelect() {
        const ds = state.dataset;
        if (!ds) return;
        layerSel.innerHTML = `<option value="all">All ${ds.layers.length} Layers (${ds.terms.length})</option>` +
          ds.layers.map(l => `<option value="${esc(l.id)}">${esc(l.shortName)}</option>`).join('');
        layerSel.value = state.layer;
      }

      function updateMasterySummary() {
        const vals = Object.values(state.bookmarks || {});
        const mastered = vals.filter(b => b?.mastery === 'mastered').length;
        const learning = vals.filter(b => b?.mastery === 'learning').length;
        const total = state.dataset?.terms?.length || 0;
        masterySummaryEl.innerHTML = `<span class="dic-sum-mastered">✓ ${mastered}/${total}</span> · <span class="dic-sum-learning">📖 ${learning}</span>`;
      }

      searchEl.addEventListener('input', e => {
        state.query = e.target.value;
        renderBody();
      });
      layerSel.addEventListener('change', e => { state.layer = e.target.value; renderBody(); });
      diffSel.addEventListener('change', e => { state.difficulty = e.target.value; renderBody(); });
      masterySel.addEventListener('change', e => { state.masteryFilter = e.target.value; renderBody(); });
      sortSel.addEventListener('change', e => { state.sortBy = e.target.value; renderBody(); });

      root.querySelectorAll('[data-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.mode = btn.dataset.mode;
          root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('is-active', b.dataset.mode === state.mode));
          renderBody();
        });
      });

      function filterTerms() {
        const ds = state.dataset;
        if (!ds) return [];
        const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));
        const q = state.query.toLowerCase().trim();
        const list = ds.terms.filter(t => {
          if (state.layer !== 'all' && t.layer !== state.layer) return false;
          if (state.difficulty !== 'all' && t.difficulty !== state.difficulty) return false;
          if (state.masteryFilter !== 'all') {
            const tm = state.bookmarks[t.id]?.mastery || 'unread';
            if (tm !== state.masteryFilter) return false;
          }
          if (q) {
            const hay = [
              t.name, t.id, ...(t.aliases || []), ...(t.tags || []), t.glossary,
              t.firstPrinciples?.whyItExists, t.firstPrinciples?.howItWorks,
              ...(t.forSecurityAnalysts?.abuseModes || []),
              ...(t.forEngineers?.hardeningRules || []),
            ].join(' ').toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        list.sort((a, b) => {
          if (state.sortBy === 'alpha') return a.name.localeCompare(b.name);
          if (state.sortBy === 'velocity') return (rankMap.get(b.id)?.velocityPct ?? 0) - (rankMap.get(a.id)?.velocityPct ?? 0);
          return (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0);
        });
        return list;
      }

      const MASTERY_META = {
        unread: { icon: '○', label: 'Unread' },
        learning: { icon: '📖', label: 'Learning' },
        mastered: { icon: '✓', label: 'Mastered' },
      };

      function renderDetail(term, ds) {
        if (!term) return `<div class="dic-empty">Select a term to inspect its first-principles mechanism.</div>`;
        const layer = ds.layers.find(l => l.id === term.layer);
        const rank = ds.rankings.find(r => r.termId === term.id);
        const trend = ds.trends?.[term.id];
        const termMap = new Map(ds.terms.map(t => [t.id, t]));
        const bm = state.bookmarks[term.id];
        const mastery = bm?.mastery || 'unread';
        const noteText = bm?.note || '';
        const showSec = state.lens === 'both' || state.lens === 'security';
        const showEng = state.lens === 'both' || state.lens === 'engineer';
        const relatedNews = (ds.news || []).filter(n => (n.linkedTerms || []).includes(term.id)).slice(0, 3);
        const justUpdated = state.lastAction && state.lastAction.termId === term.id ? state.lastAction : null;
        const xpNote = justUpdated?.xpDelta > 0 ? ` · <strong>+${justUpdated.xpDelta} XP earned!</strong>` : '';

        const masteryBanner = mastery === 'mastered'
          ? `<div class="dic-mastery-banner is-mastered" role="status">
              <span>✓ <strong>Mastered</strong>${xpNote} — counted toward Layer Mastery Rings, Daily Quest badges &amp; Study Tracks.</span>
              <button class="dic-banner-link" data-open-quest>View Mastery Rings →</button>
            </div>`
          : mastery === 'learning'
            ? `<div class="dic-mastery-banner is-learning" role="status">
                <span>📖 <strong>In Learning Queue</strong>${xpNote} — prioritized in your Daily Quest &amp; Spaced-Repetition Flashcards.</span>
                <button class="dic-banner-link" data-open-quest>Practice Now →</button>
              </div>`
            : justUpdated
              ? `<div class="dic-mastery-banner is-unread" role="status">
                  <span>○ Reset to <strong>Unread</strong> — removed from active mastery &amp; learning counts.</span>
                </div>`
              : '';

        return `
          <article class="dic-detail" data-mastery="${esc(mastery)}">
            <header class="dic-detail-head">
              <div>
                <div class="dic-badges">
                  <span class="dic-layer-chip" style="--lc:${layer?.colorDark || '#5b9dff'}">${esc(layer?.name || term.layer)}</span>
                  <span class="dic-chip">${esc(term.difficulty)}</span>
                  ${rank ? `<span class="dic-chip tier-${rank.tier.toLowerCase()}">#${rank.rank} · ${rank.tier} (${rank.composite}/100)</span>` : ''}
                  ${mastery === 'mastered' ? '<span class="dic-badge-mastered">✓ Mastered</span>' : ''}
                  ${mastery === 'learning' ? '<span class="dic-badge-learning">📖 Learning</span>' : ''}
                </div>
                <h2>${esc(term.name)}</h2>
                ${term.aliases?.length ? `<div class="dic-aliases">Also known as: ${term.aliases.map(a => `<code>${esc(a)}</code>`).join(' ')}</div>` : ''}
              </div>
              <div class="dic-mastery-box">
                <label class="dic-muted">Mastery:</label>
                <div class="dic-seg" role="group" aria-label="Term mastery status">
                  ${['unread', 'learning', 'mastered'].map(m => `
                    <button
                      type="button"
                      class="${mastery === m ? 'is-active' : ''}"
                      aria-pressed="${mastery === m ? 'true' : 'false'}"
                      data-set-mastery="${m}"
                    >${MASTERY_META[m].icon} ${MASTERY_META[m].label}</button>
                  `).join('')}
                </div>
              </div>
            </header>
            ${masteryBanner}

            <section class="dic-glossary-banner">
              <div class="dic-sec-label">Brief Glossary</div>
              <p>${esc(term.glossary)}</p>
            </section>

            <section class="dic-trend-strip">
              <div class="dic-trend-left">
                <div class="dic-sec-label">Google Trends 52-Week Heat (${esc(trend?.keyword || term.trendKeyword)})</div>
                ${renderMiniTrendSvg(trend?.timeline, layer?.colorDark || '#22d3ee')}
              </div>
              <div class="dic-trend-metrics">
                <div><span>90d Velocity</span><strong class="${(rank?.velocityPct ?? 0) >= 0 ? 'up' : 'down'}">${(rank?.velocityPct ?? 0) >= 0 ? '+' : ''}${rank?.velocityPct ?? 0}%</strong></div>
                <div><span>Anchored Vol</span><strong>${rank?.relativeVolume ?? 0}</strong></div>
                <div><span>Community Buzz</span><strong>${rank?.breakdown?.communityBuzz ?? 0}/100</strong></div>
                <div><span>Bridge Urgency</span><strong>${rank?.breakdown?.bridgeUrgency ?? term.bridgeUrgency}/100</strong></div>
              </div>
            </section>

            <section class="dic-fp-card">
              <div class="dic-sec-label">First-Principles Mechanism</div>
              <div class="dic-fp-grid">
                <div>
                  <h4>Why It Exists</h4>
                  <p>${esc(term.firstPrinciples.whyItExists)}</p>
                </div>
                <div>
                  <h4>How It Works Under the Hood</h4>
                  <p>${esc(term.firstPrinciples.howItWorks)}</p>
                </div>
              </div>
              <div class="dic-mental-model">
                <span>Mental Model</span>
                <code>${esc(term.firstPrinciples.mentalModel)}</code>
              </div>
              <div class="dic-trust-box">
                <strong>Core Trust Boundary (Where Security Breaks):</strong> ${esc(term.firstPrinciples.trustBoundary)}
              </div>
            </section>

            <section class="dic-bridge-grid ${state.lens !== 'both' ? 'single-col' : ''}">
              ${showSec ? `
              <div class="dic-lens-card lens-sec">
                <div class="dic-lens-title">🛡️ For Security Analysts (Understanding IT)</div>
                <p class="dic-attack-surface"><strong>Attack Surface:</strong> ${esc(term.forSecurityAnalysts.attackSurface)}</p>
                <h4>Top Real-World Abuse Modes</h4>
                <ul>${term.forSecurityAnalysts.abuseModes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                <h4>Telemetry &amp; Logs to Pull</h4>
                <ul>${term.forSecurityAnalysts.telemetry.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                <h4>Sharp Questions to Ask Engineers</h4>
                <ul class="dic-qs">${term.forSecurityAnalysts.questionsForEngineers.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                ${term.forSecurityAnalysts.frameworks?.length ? `<div class="dic-fw-tags">${term.forSecurityAnalysts.frameworks.map(f => `<span>${esc(f)}</span>`).join('')}</div>` : ''}
              </div>` : ''}

              ${showEng ? `
              <div class="dic-lens-card lens-eng">
                <div class="dic-lens-title">🔧 For IT / Software Engineers (Fixing Security)</div>
                <h4>Secure-by-Default Hardening Rules</h4>
                <ul>${term.forEngineers.hardeningRules.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
                <div class="dic-diff-box">
                  <div class="dic-anti"><span>DON'T (Anti-Pattern)</span>${esc(term.forEngineers.antiPattern)}</div>
                  <div class="dic-good"><span>DO (Secure Pattern)</span>${esc(term.forEngineers.securePattern)}</div>
                </div>
                <div class="dic-code-head">
                  <h4>Copyable Hardening Pattern</h4>
                  <button class="dic-copy-btn" data-copy-snippet>Copy Snippet</button>
                </div>
                <pre class="dic-code"><code>${esc(term.forEngineers.snippet)}</code></pre>
              </div>` : ''}
            </section>

            <section class="dic-note-box">
              <div class="dic-sec-label">Personal Study &amp; Team Notes (Saved locally / SQLite)</div>
              <div class="dic-note-row">
                <textarea class="dic-note-input" rows="2" placeholder="Add internal repo links, runbook notes, or team questions for ${esc(term.name)}...">${esc(noteText)}</textarea>
                <button class="dic-note-save">Save Note</button>
              </div>
            </section>

            <section class="dic-refs-grid">
              <div class="dic-ref-card">
                <div class="dic-sec-label">Verified Open-Source Repositories</div>
                <div class="dic-ref-list">
                  ${(term.repos || []).map(r => `
                    <a class="dic-ref-item" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">
                      <div class="dic-ref-top">
                        <strong>${esc(r.name)}</strong>
                        ${r.stars ? `<span class="dic-stars">★ ${Number(r.stars).toLocaleString()}</span>` : ''}
                      </div>
                      <span class="dic-muted">${esc(r.why)}</span>
                    </a>
                  `).join('')}
                </div>
              </div>

              <div class="dic-ref-card">
                <div class="dic-sec-label">Authoritative Articles &amp; Specifications</div>
                <div class="dic-ref-list">
                  ${(term.articles || []).map(a => `
                    <a class="dic-ref-item" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">
                      <div class="dic-ref-top">
                        <strong>${esc(a.title)}</strong>
                        <span class="dic-src">${esc(a.source || 'Docs')}</span>
                      </div>
                      <span class="dic-muted dic-url">${esc(a.url)}</span>
                    </a>
                  `).join('')}
                </div>
              </div>
            </section>

            ${(term.prerequisites?.length || term.confusedWith?.length || term.related?.length) ? `
            <section class="dic-graph-footer">
              ${term.prerequisites?.length ? `
              <div class="dic-link-row">
                <span class="dic-sec-label">Learn First (Prerequisites):</span>
                ${term.prerequisites.map(id => `<button class="dic-jump" data-select-term="${esc(id)}">${esc(termMap.get(id)?.name || id)}</button>`).join('')}
              </div>` : ''}
              ${term.related?.length ? `
              <div class="dic-link-row">
                <span class="dic-sec-label">Connected Concepts:</span>
                ${term.related.map(id => `<button class="dic-jump" data-select-term="${esc(id)}">${esc(termMap.get(id)?.name || id)}</button>`).join('')}
              </div>` : ''}
              ${term.confusedWith?.length ? `
              <div class="dic-confused-list">
                <span class="dic-sec-label">Commonly Confused With:</span>
                ${term.confusedWith.map(cw => `
                  <div class="dic-confused-item">
                    <button class="dic-jump" data-select-term="${esc(cw.termId)}">vs ${esc(termMap.get(cw.termId)?.name || cw.termId)}</button>
                    <span>${esc(cw.distinction)}</span>
                  </div>
                `).join('')}
              </div>` : ''}
            </section>` : ''}

            ${relatedNews.length ? `
            <section class="dic-news-footer">
              <div class="dic-sec-label">Recent News &amp; Discussions Mentioning This Term</div>
              ${relatedNews.map(n => `
                <a class="dic-news-row" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">
                  <strong>${esc(n.title)}</strong>
                  <span class="dic-muted">${esc(n.source)} · ${esc(n.publishedAt?.slice(0, 10) || '')}</span>
                </a>
              `).join('')}
            </section>` : ''}
          </article>
        `;
      }

      function renderBody() {
        const ds = state.dataset;
        if (!ds) return;
        updateMasterySummary();
        const filtered = filterTerms();
        const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));
        const layerMap = new Map(ds.layers.map(l => [l.id, l]));

        if (!state.selectedId || !ds.terms.some(t => t.id === state.selectedId)) {
          state.selectedId = filtered[0]?.id || ds.terms[0]?.id;
        }
        const selectedTerm = ds.terms.find(t => t.id === state.selectedId);

        bodyEl.innerHTML = state.mode === 'glossary' ? `
          <div class="dic-glossary-table-wrap">
            <table class="dic-glossary-table">
              <thead>
                <tr><th>Term</th><th>Mastery</th><th>Layer</th><th>Heat</th><th>Brief Glossary Definition</th><th>Top Repo</th></tr>
              </thead>
              <tbody>
                ${filtered.map(t => {
                  const r = rankMap.get(t.id);
                  const l = layerMap.get(t.layer);
                  const bm = state.bookmarks[t.id];
                  const m = bm?.mastery || 'unread';
                  const mBadge = m === 'mastered'
                    ? '<span class="dic-badge-mastered">✓ Mastered</span>'
                    : m === 'learning'
                      ? '<span class="dic-badge-learning">📖 Learning</span>'
                      : '<span class="dic-muted">○ Unread</span>';
                  const repo = t.repos?.[0];
                  return `<tr data-glossary-open="${esc(t.id)}">
                    <td><strong>${esc(t.name)}</strong><div class="dic-muted">${(t.aliases || []).slice(0, 3).join(', ')}</div></td>
                    <td>${mBadge}</td>
                    <td><span class="dic-layer-chip" style="--lc:${l?.colorDark || '#5b9dff'}">${esc(l?.shortName || t.layer)}</span></td>
                    <td class="dic-mono">#${r?.rank ?? '-'} (${r?.composite ?? '-'})</td>
                    <td>${esc(t.glossary)}</td>
                    <td>${repo ? `<a href="${esc(repo.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${esc(repo.name)}</a>` : '—'}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="dic-split">
            <aside class="dic-list" aria-label="Terms list">
              <div class="dic-list-count">${filtered.length} terms shown</div>
              ${filtered.length === 0 ? `<div class="dic-empty" style="padding:14px;font-size:12px;">No terms match current filter.</div>` : filtered.map(t => {
                const r = rankMap.get(t.id);
                const l = layerMap.get(t.layer);
                const bm = state.bookmarks[t.id];
                const indicator = bm?.mastery === 'mastered'
                  ? '<span class="dic-done" title="Mastered">✓</span>'
                  : bm?.mastery === 'learning'
                    ? '<span class="dic-learning" title="Learning">📖</span>'
                    : '';
                return `<button class="dic-item ${t.id === state.selectedId ? 'is-selected' : ''}" data-select-term="${esc(t.id)}">
                  <div class="dic-item-top">
                    <span class="dic-item-dot" style="background:${l?.colorDark || '#5b9dff'}"></span>
                    <strong>${esc(t.name)}</strong>
                    ${indicator}
                  </div>
                  <div class="dic-item-sub">
                    <span>#${r?.rank ?? '-'} · ${r?.tier || ''}</span>
                    <span class="${(r?.velocityPct ?? 0) >= 0 ? 'up' : 'down'}">${(r?.velocityPct ?? 0) >= 0 ? '+' : ''}${r?.velocityPct ?? 0}%</span>
                  </div>
                </button>`;
              }).join('')}
            </aside>
            <div class="dic-detail-pane">
              ${renderDetail(selectedTerm, ds)}
            </div>
          </div>
        `;

        bodyEl.querySelectorAll('[data-select-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.selectedId = btn.dataset.selectTerm;
            state.mode = 'explorer';
            root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('is-active', b.dataset.mode === 'explorer'));
            ctx.navigate?.('dictionary', { termId: state.selectedId }, { scrollTop: false });
            renderBody();
          });
        });

        bodyEl.querySelectorAll('[data-glossary-open]').forEach(tr => {
          tr.addEventListener('click', () => {
            state.selectedId = tr.dataset.glossaryOpen;
            state.mode = 'explorer';
            root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('is-active', b.dataset.mode === 'explorer'));
            ctx.navigate?.('dictionary', { termId: state.selectedId }, { scrollTop: true });
            renderBody();
          });
        });

        bodyEl.querySelectorAll('[data-set-mastery]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const mastery = btn.dataset.setMastery;
            const termId = state.selectedId;
            const saved = await ctx.host?.call?.('setBookmark', { termId, mastery, termName: selectedTerm?.name });
            state.bookmarks = { ...state.bookmarks, [termId]: saved || { termId, mastery } };
            state.lastAction = { termId, mastery, xpDelta: saved?.xpDelta || 0, at: Date.now() };
            renderBody();
          });
        });

        bodyEl.querySelectorAll('[data-open-quest]').forEach(btn => {
          btn.addEventListener('click', () => ctx.navigate?.('daily-quest'));
        });

        const copyBtn = bodyEl.querySelector('[data-copy-snippet]');
        copyBtn?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(selectedTerm?.forEngineers?.snippet || '');
            copyBtn.textContent = 'Copied ✓';
            setTimeout(() => { copyBtn.textContent = 'Copy Snippet'; }, 1400);
          } catch {
            copyBtn.textContent = 'Copied ✓';
          }
        });

        const noteSaveBtn = bodyEl.querySelector('.dic-note-save');
        noteSaveBtn?.addEventListener('click', async () => {
          const noteVal = bodyEl.querySelector('.dic-note-input')?.value || '';
          const saved = await ctx.host?.call?.('setBookmark', { termId: state.selectedId, note: noteVal, termName: selectedTerm?.name });
          state.bookmarks = { ...state.bookmarks, [state.selectedId]: saved || { ...(state.bookmarks[state.selectedId] || {}), note: noteVal } };
          noteSaveBtn.textContent = 'Saved ✓';
          setTimeout(() => { noteSaveBtn.textContent = 'Save Note'; }, 1400);
        });
      }

      populateLayerSelect();
      renderBody();

      return {
        update(next) {
          const dsChanged = next.dataset !== state.dataset;
          state.dataset = next.dataset;
          state.lens = next.lens || state.lens;
          state.bookmarks = next.bookmarks || state.bookmarks;
          if (next.params?.termId && next.params.termId !== state.selectedId) {
            state.selectedId = next.params.termId;
            state.mode = 'explorer';
            root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('is-active', b.dataset.mode === 'explorer'));
          }
          if (dsChanged) populateLayerSelect();
          renderBody();
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
