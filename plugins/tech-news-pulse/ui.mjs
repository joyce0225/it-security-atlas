/**
 * Browser UI for `tech-news-pulse` plugin (`atlasApi: 1`).
 * Upgraded v2: IME-safe persistent search input + zero mobile overflow.
 */

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        category: 'all',
        termFilter: 'all',
        query: '',
      };

      const root = document.createElement('div');
      root.className = 'tnp-root';
      root.innerHTML = `
        <div class="tnp-layout">
          <div class="tnp-main">
            <div class="tnp-toolbar">
              <div class="tnp-pills"></div>
              <div class="tnp-search-row">
                <input type="search" class="tnp-search" placeholder="Search trending stories..." aria-label="Search trending stories" />
                <span class="tnp-term-clear"></span>
              </div>
            </div>
            <div class="tnp-feed"></div>
          </div>
          <aside class="tnp-aside"></aside>
        </div>
      `;
      container.append(root);

      const pillsEl = root.querySelector('.tnp-pills');
      const searchEl = root.querySelector('.tnp-search');
      const clearEl = root.querySelector('.tnp-term-clear');
      const feedEl = root.querySelector('.tnp-feed');
      const asideEl = root.querySelector('.tnp-aside');

      searchEl.addEventListener('input', e => {
        state.query = e.target.value;
        renderFeedAndControls();
      });

      function renderFeedAndControls() {
        const ds = state.dataset;
        if (!ds) return;
        const termMap = new Map(ds.terms.map(t => [t.id, t]));
        const layerMap = new Map(ds.layers.map(l => [l.id, l]));

        pillsEl.innerHTML = [
          ['all', `All News (${ds.news?.length || 0})`],
          ['security', '🛡️ Security Advisories & Breaches'],
          ['hn', '🔥 Hacker News Discussions'],
          ['engineering', '⚙️ Cloud & Infra Engineering'],
        ].map(([id, label]) => `
          <button class="tnp-pill ${state.category === id ? 'is-active' : ''}" data-cat="${id}">${label}</button>
        `).join('');

        pillsEl.querySelectorAll('[data-cat]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.category = btn.dataset.cat;
            renderFeedAndControls();
          });
        });

        clearEl.innerHTML = state.termFilter !== 'all'
          ? `<button class="tnp-pill is-active" data-term-filter="all">Term: ${esc(termMap.get(state.termFilter)?.name || state.termFilter)} ×</button>`
          : '';
        clearEl.querySelector('[data-term-filter]')?.addEventListener('click', () => {
          state.termFilter = 'all';
          renderFeedAndControls();
          renderAside();
        });

        const q = state.query.toLowerCase().trim();
        const items = (ds.news || []).filter(n => {
          if (state.category !== 'all' && n.category !== state.category) return false;
          if (state.termFilter !== 'all' && !(n.linkedTerms || []).includes(state.termFilter)) return false;
          if (q) {
            const hay = `${n.title} ${n.source} ${n.summary} ${(n.linkedTerms || []).join(' ')}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        feedEl.innerHTML = items.length === 0
          ? `<div class="tnp-empty">No matching stories found. Clear filters to view all live tech &amp; security items.</div>`
          : items.slice(0, 60).map((n, idx) => `
            <article class="tnp-card">
              <div class="tnp-card-top">
                <span class="tnp-rank">#${idx + 1}</span>
                <span class="tnp-cat cat-${esc(n.category)}">${esc(n.source)}</span>
                <span class="tnp-date">${esc((n.publishedAt || '').slice(0, 10))}</span>
                ${n.points ? `<span class="tnp-pts">▲ ${n.points} pts${n.comments ? ` · ${n.comments} comments` : ''}</span>` : ''}
                <span class="tnp-score">Score ${n.trendScore ?? '—'}</span>
              </div>
              <h4>
                <a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a>
              </h4>
              ${n.summary ? `<p class="tnp-summary">${esc(n.summary)}</p>` : ''}
              <div class="tnp-footer">
                <div class="tnp-tags">
                  ${(n.linkedTerms || []).map(tid => {
                    const t = termMap.get(tid);
                    const l = layerMap.get(t?.layer);
                    return `<button class="tnp-term-btn" style="--lc:${l?.colorDark || '#5b9dff'}" data-open-term="${esc(tid)}" title="Click to read 60s first-principles mechanism">
                      ${esc(t?.name?.split('(')[0]?.trim() || tid)} →
                    </button>`;
                  }).join('')}
                </div>
                ${n.hnUrl ? `<a class="tnp-hn-link" href="${esc(n.hnUrl)}" target="_blank" rel="noopener noreferrer">HN Thread ↗</a>` : ''}
              </div>
            </article>
          `).join('');

        feedEl.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate?.('dictionary', { termId: btn.dataset.openTerm });
          });
        });
      }

      function renderAside() {
        const ds = state.dataset;
        if (!ds) return;
        const termMap = new Map(ds.terms.map(t => [t.id, t]));
        const layerMap = new Map(ds.layers.map(l => [l.id, l]));

        const mentionCounts = new Map();
        for (const item of ds.news || []) {
          for (const tid of item.linkedTerms || []) {
            mentionCounts.set(tid, (mentionCounts.get(tid) || 0) + 1);
          }
        }
        const hotMentioned = [...mentionCounts.entries()]
          .map(([id, count]) => ({ id, count, term: termMap.get(id), buzz: ds.buzz?.[id] }))
          .filter(x => x.term)
          .sort((a, b) => b.count - a.count || (b.buzz?.hnPoints30d || 0) - (a.buzz?.hnPoints30d || 0))
          .slice(0, 14);

        asideEl.innerHTML = `
          <div class="tnp-side-card">
            <h3>Most Talked-About Right Now</h3>
            <p class="tnp-muted">Technologies generating the heaviest news &amp; Hacker News discussion velocity. Click to filter stories or jump to the mechanism.</p>
            <div class="tnp-hot-list">
              ${hotMentioned.map(h => {
                const l = layerMap.get(h.term.layer);
                return `<div class="tnp-hot-row">
                  <button class="tnp-hot-filter ${state.termFilter === h.id ? 'is-active' : ''}" data-term-filter="${esc(h.id)}">
                    <span class="tnp-dot" style="background:${l?.colorDark || '#5b9dff'}"></span>
                    <strong>${esc(h.term.name.split('(')[0].trim())}</strong>
                    <span class="tnp-count">${h.count} stories</span>
                  </button>
                  <button class="tnp-go" data-open-term="${esc(h.id)}" title="Open term in Dictionary">↗</button>
                </div>`;
              }).join('')}
            </div>
          </div>

          <div class="tnp-side-card">
            <h3>Live Intelligence Sources</h3>
            <ul class="tnp-source-list">
              <li><strong>Hacker News Algolia</strong> — 30-day mentions &amp; upvotes across all Atlas terms</li>
              <li><strong>BleepingComputer &amp; THN</strong> — Active breaches, CVEs &amp; threat campaigns</li>
              <li><strong>CISA Advisories &amp; Krebs</strong> — KEV alerts &amp; critical enterprise incidents</li>
              <li><strong>Cloudflare, CNCF, AWS &amp; Trail of Bits</strong> — Deep infrastructure &amp; AppSec research</li>
            </ul>
          </div>
        `;

        asideEl.querySelectorAll('[data-term-filter]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.dataset.termFilter;
            state.termFilter = state.termFilter === id ? 'all' : id;
            renderFeedAndControls();
            renderAside();
          });
        });

        asideEl.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate?.('dictionary', { termId: btn.dataset.openTerm });
          });
        });
      }

      renderFeedAndControls();
      renderAside();
      return {
        update(next) {
          state.dataset = next.dataset;
          renderFeedAndControls();
          renderAside();
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
