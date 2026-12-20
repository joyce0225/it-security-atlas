/**
 * Browser UI for `tech-news-pulse` plugin (`atlasApi: 1`).
 * Upgraded v3: numeric/named HTML entity decoding before escape, recency pills (All / 24h / 7d),
 * CVE/KEV Only quick toggle, IME-safe search, and zero mobile overflow.
 */

const NAMED_HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
};

const CVE_KEV_RE = /\b(cve-\d{4}-\d{4,7}|kev|known exploited|zero[- ]?day|0[- ]?day|actively exploited|under active attack|cisa\s+(flags|adds|warns))\b/i;

function decodeHtmlEntities(str) {
  let out = String(str ?? '');
  if (!out.includes('&')) return out;
  out = out.replace(/&amp;(#\d+;|#x[0-9a-f]+;|[a-z]+;)/gi, '&$1');
  out = out.replace(/&#(\d+);/g, (_, dec) => {
    const cp = Number.parseInt(dec, 10);
    return cp >= 0x20 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
      ? String.fromCodePoint(cp)
      : '';
  });
  out = out.replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
    const cp = Number.parseInt(hex, 16);
    return cp >= 0x20 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
      ? String.fromCodePoint(cp)
      : '';
  });
  out = out.replace(/&([a-z]+);/gi, (m, name) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? m);
  return out;
}

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function escDecoded(str) {
  return esc(decodeHtmlEntities(str));
}

function isCveOrKev(item) {
  if (!item) return false;
  if (/cisa/i.test(String(item.source || ''))) return true;
  const text = decodeHtmlEntities(`${item.title || ''} ${item.summary || ''}`);
  return CVE_KEV_RE.test(text);
}

function getRecencyCutoffMs(ds, recency) {
  if (recency !== '24h' && recency !== '7d') return null;
  const hours = recency === '24h' ? 24 : 24 * 7;
  const nowMs = Date.now();
  const snapMs = ds?.generatedAt ? Date.parse(ds.generatedAt) : NaN;
  const anchorMs = Number.isFinite(snapMs) && (nowMs - snapMs > 24 * 3600 * 1000) ? snapMs : nowMs;
  return anchorMs - hours * 3600 * 1000;
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        category: 'all',
        recency: 'all', // 'all' | '24h' | '7d'
        cveOnly: false,
        termFilter: 'all',
        query: '',
      };

      const CUSTOM_FEEDS_KEY = 'it-security-atlas:custom-rss-feeds:v1';
      let customFeeds = [];
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CUSTOM_FEEDS_KEY) : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) customFeeds = parsed.filter(u => typeof u === 'string' && /^https:\/\//i.test(u));
        }
      } catch { customFeeds = []; }

      const root = document.createElement('div');
      root.className = 'tnp-root';
      root.innerHTML = `
        <div class="tnp-layout">
          <div class="tnp-main">
            <div class="tnp-toolbar">
              <div class="tnp-pills"></div>
              <div class="tnp-search-row">
                <input type="search" class="tnp-search" placeholder="Search trending stories or CVEs..." aria-label="Search trending stories" />
                <div class="tnp-recency-group" role="group" aria-label="Filter by recency"></div>
                <span class="tnp-cve-slot"></span>
                <span class="tnp-term-clear"></span>
              </div>
              <details class="tnp-custom-rss">
                <summary>➕ Custom FS-ISAC / Regulatory / STIX-RSS Feeds (${customFeeds.length})</summary>
                <div class="tnp-custom-rss-body">
                  <div class="tnp-custom-rss-row">
                    <input type="url" class="tnp-search" data-rss-input placeholder="https://example.org/advisories/rss.xml (saved locally in browser)" aria-label="Custom HTTPS RSS feed URL" />
                    <button type="button" class="tnp-pill" data-rss-add>Add Feed</button>
                  </div>
                  <div class="tnp-custom-rss-list" data-rss-list></div>
                </div>
              </details>
            </div>
            <div class="tnp-feed"></div>
          </div>
          <aside class="tnp-aside"></aside>
        </div>
      `;
      container.append(root);

      const pillsEl = root.querySelector('.tnp-pills');
      const searchEl = root.querySelector('.tnp-search');
      const recencyEl = root.querySelector('.tnp-recency-group');
      const cveSlotEl = root.querySelector('.tnp-cve-slot');
      const clearEl = root.querySelector('.tnp-term-clear');
      const feedEl = root.querySelector('.tnp-feed');
      const asideEl = root.querySelector('.tnp-aside');
      const rssInputEl = root.querySelector('[data-rss-input]');
      const rssListEl = root.querySelector('[data-rss-list]');
      const rssSummaryEl = root.querySelector('.tnp-custom-rss summary');

      function renderCustomFeeds() {
        if (rssSummaryEl) rssSummaryEl.textContent = `➕ Custom FS-ISAC / Regulatory / STIX-RSS Feeds (${customFeeds.length})`;
        if (!rssListEl) return;
        rssListEl.innerHTML = customFeeds.length
          ? customFeeds.map((u, idx) => `<div class="tnp-custom-rss-item"><span>${esc(u)}</span><button type="button" class="tnp-pill" data-rss-del="${idx}">Remove</button></div>`).join('')
          : '<span class="tnp-muted" style="font-size:12px;">Built-in live sources include HKCERT, BIS/FSI Supervision, UK NCSC, CISA, SANS ISC, Krebs, Trail of Bits &amp; AWS Security. Add your internal/ISAC HTTPS feed URLs here for local sync config.</span>';
        rssListEl.querySelectorAll('[data-rss-del]').forEach(btn => {
          btn.addEventListener('click', () => {
            customFeeds.splice(Number(btn.dataset.rssDel), 1);
            try { localStorage.setItem(CUSTOM_FEEDS_KEY, JSON.stringify(customFeeds)); } catch { /* ignore */ }
            renderCustomFeeds();
          });
        });
      }
      root.querySelector('[data-rss-add]')?.addEventListener('click', () => {
        const val = String(rssInputEl?.value || '').trim();
        if (!/^https:\/\/[^\s]+$/i.test(val)) return;
        if (!customFeeds.includes(val)) customFeeds.push(val);
        try { localStorage.setItem(CUSTOM_FEEDS_KEY, JSON.stringify(customFeeds)); } catch { /* ignore */ }
        if (rssInputEl) rssInputEl.value = '';
        renderCustomFeeds();
      });
      renderCustomFeeds();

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
          ['reg-cert', '🏛️ Reg / CERT Only'],
          ['security', '🛡️ Security Advisories & Breaches'],
          ['hn', '🔥 Hacker News Discussions'],
          ['engineering', '⚙️ Cloud & Infra Engineering'],
        ].map(([id, label]) => `
          <button type="button" class="tnp-pill ${state.category === id ? 'is-active' : ''}" data-cat="${id}">${label}</button>
        `).join('');

        pillsEl.querySelectorAll('[data-cat]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.category = btn.dataset.cat;
            renderFeedAndControls();
          });
        });

        recencyEl.innerHTML = [
          ['all', 'All'],
          ['24h', '24h'],
          ['7d', '7d'],
        ].map(([id, label]) => `
          <button type="button" class="tnp-subpill ${state.recency === id ? 'is-active' : ''}" data-recency="${id}" aria-pressed="${state.recency === id ? 'true' : 'false'}">${label}</button>
        `).join('');

        recencyEl.querySelectorAll('[data-recency]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.recency = btn.dataset.recency;
            renderFeedAndControls();
          });
        });

        cveSlotEl.innerHTML = `
          <button type="button" class="tnp-subpill tnp-cve-toggle ${state.cveOnly ? 'is-active' : ''}" data-toggle-cve aria-pressed="${state.cveOnly ? 'true' : 'false'}">
            🚨 CVE / KEV Only
          </button>
        `;
        cveSlotEl.querySelector('[data-toggle-cve]')?.addEventListener('click', () => {
          state.cveOnly = !state.cveOnly;
          renderFeedAndControls();
        });

        clearEl.innerHTML = state.termFilter !== 'all'
          ? `<button type="button" class="tnp-pill is-active" data-term-filter="all">Term: ${esc(termMap.get(state.termFilter)?.name || state.termFilter)} ×</button>`
          : '';
        clearEl.querySelector('[data-term-filter]')?.addEventListener('click', () => {
          state.termFilter = 'all';
          renderFeedAndControls();
          renderAside();
        });

        const cutoffMs = getRecencyCutoffMs(ds, state.recency);
        const q = state.query.toLowerCase().trim();
        const items = (ds.news || []).filter(n => {
          if (state.category === 'reg-cert') {
            const src = String(n.source || '');
            if (/(hkcert|ncsc|cisa|sans isc)/i.test(src)) {
              // always include CERT advisories
            } else if (/(bis|fsi)/i.test(src)) {
              const txt = `${n.title || ''} ${n.summary || ''}`;
              if (!/\b(cyber|resilience|cloud|crypto|quantum|payment|swift|iso\s*20022|fraud|api|ict|privacy|security|third[- ]party|dora|ransomware|malware|ai\s+governance|model\s+risk)\b/i.test(txt)) return false;
            } else {
              return false;
            }
          } else if (state.category !== 'all' && n.category !== state.category) {
            return false;
          }
          if (state.termFilter !== 'all' && !(n.linkedTerms || []).includes(state.termFilter)) return false;
          if (state.cveOnly && !isCveOrKev(n)) return false;
          if (cutoffMs !== null) {
            const ts = Date.parse(n.publishedAt || '');
            if (!Number.isFinite(ts) || ts < cutoffMs) return false;
          }
          if (q) {
            const decodedTitle = decodeHtmlEntities(n.title);
            const decodedSummary = decodeHtmlEntities(n.summary);
            const hay = `${decodedTitle} ${n.source} ${decodedSummary} ${(n.linkedTerms || []).join(' ')}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        feedEl.innerHTML = items.length === 0
          ? `<div class="tnp-empty">No matching stories found for current filters (${esc(state.recency)}${state.cveOnly ? ' · CVE/KEV Only' : ''}). Clear filters to view all live tech &amp; security items.</div>`
          : items.slice(0, 60).map((n, idx) => {
            const cveBadge = isCveOrKev(n) ? '<span class="tnp-cve-badge">CVE / KEV</span>' : '';
            return `
            <article class="tnp-card">
              <div class="tnp-card-top">
                <span class="tnp-rank">#${idx + 1}</span>
                <span class="tnp-cat cat-${esc(n.category)}">${esc(n.source)}</span>
                ${cveBadge}
                <span class="tnp-date">${esc((n.publishedAt || '').slice(0, 10))}</span>
                ${n.points ? `<span class="tnp-pts">▲ ${n.points} pts${n.comments ? ` · ${n.comments} comments` : ''}</span>` : ''}
                <span class="tnp-score">Score ${n.trendScore ?? '—'}</span>
              </div>
              <h4>
                <a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${escDecoded(n.title)}</a>
              </h4>
              ${n.summary ? `<p class="tnp-summary">${escDecoded(n.summary)}</p>` : ''}
              <div class="tnp-footer">
                <div class="tnp-tags">
                  ${(n.linkedTerms || []).map(tid => {
                    const t = termMap.get(tid);
                    const l = layerMap.get(t?.layer);
                    return `<button type="button" class="tnp-term-btn" style="--lc:${l?.colorDark || '#5b9dff'}" data-open-term="${esc(tid)}" title="Click to read 60s first-principles mechanism">
                      ${esc(t?.name?.split('(')[0]?.trim() || tid)} →
                    </button>`;
                  }).join('')}
                </div>
                ${n.hnUrl ? `<a class="tnp-hn-link" href="${esc(n.hnUrl)}" target="_blank" rel="noopener noreferrer">HN Thread ↗</a>` : ''}
              </div>
            </article>
          `;
          }).join('');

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
                  <button type="button" class="tnp-hot-filter ${state.termFilter === h.id ? 'is-active' : ''}" data-term-filter="${esc(h.id)}">
                    <span class="tnp-dot" style="background:${l?.colorDark || '#5b9dff'}"></span>
                    <strong>${esc(h.term.name.split('(')[0].trim())}</strong>
                    <span class="tnp-count">${h.count} stories</span>
                  </button>
                  <button type="button" class="tnp-go" data-open-term="${esc(h.id)}" title="Open term in Dictionary" aria-label="Open ${esc(h.term.name)} in Dictionary">↗</button>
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
