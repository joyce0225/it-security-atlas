/**
 * Browser UI for `tech-news-pulse` plugin (`atlasApi: 1`).
 * C-suite Feed Intelligence Console backed by `dataset.feedIntel` (`data/snapshots/feeds-snapshot.json`)
 * and `dataset.news` / `dataset.buzz`. Zero `node:*` imports, strict `esc()` / `safeHref()` sanitization,
 * IME-safe search, accessible sub-tabs, and honest live-UTC recency & clipboard feedback.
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
const BIS_CYBER_RE = /\b(cyber|resilience|cloud|crypto|quantum|payment|swift|iso\s*20022|fraud|api|ict|privacy|security|third[- ]party|dora|ransomware|malware|ai\s+governance|model\s+risk)\b/i;
const CUSTOM_FEEDS_KEY = 'it-security-atlas:custom-rss-feeds:v1';

const HEALTH_LABELS = {
  ok: 'Available',
  error: 'Failed',
  not_collected: 'Awaiting',
  source_only: 'Source only',
};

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

function safeHref(url) {
  const s = String(url ?? '').trim();
  return /^https?:\/\//i.test(s) ? esc(s) : '#';
}

function fmtNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n.toLocaleString('en-US') : '—';
}

function fmtBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtUtcShort(iso) {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return `${d.toISOString().slice(0, 16).replace('T', ' ')}Z`;
}

function fmtAge(iso) {
  if (!iso) return 'unknown age';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'unknown age';
  const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

function truncateLabel(str, max = 18) {
  const s = String(str ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function shortEtag(etag) {
  if (!etag) return '—';
  const clean = String(etag).replace(/^W\//, '').replaceAll('"', '');
  const prefix = String(etag).startsWith('W/') ? 'W/' : '';
  return clean.length > 10 ? `${prefix}${clean.slice(0, 10)}…` : `${prefix}${clean}`;
}

function isCveOrKev(item) {
  if (!item) return false;
  if (/cisa/i.test(String(item.source || ''))) return true;
  const text = decodeHtmlEntities(`${item.title || ''} ${item.summary || ''}`);
  return CVE_KEV_RE.test(text);
}

/**
 * Anchors recency strictly to real UTC `Date.now()` — never re-anchors to stale snapshots.
 */
function getRecencyCutoffMs(recency) {
  if (recency !== '24h' && recency !== '7d') return null;
  const hours = recency === '24h' ? 24 : 24 * 7;
  return Date.now() - hours * 3600 * 1000;
}

/**
 * Accessible inline SVG horizontal bar chart (zero deps, responsive viewBox, dark/light aware).
 */
function renderBarChartSvg(rows, { ariaLabel, highlightCode = null, accentVar = 'var(--accent-from)' } = {}) {
  const list = (rows || []).filter(r => Number(r?.count) > 0).slice(0, 6);
  if (!list.length) {
    return '<div class="tnp-chart-empty">No chart breakdown reported.</div>';
  }
  const maxVal = Math.max(...list.map(r => Number(r.count)), 1);
  const rowH = 24;
  const padTop = 6;
  const padBottom = 6;
  const width = 360;
  const labelW = 104;
  const valW = 52;
  const barAreaW = width - labelW - valW - 12;
  const height = padTop + padBottom + list.length * rowH;

  const bars = list.map((r, i) => {
    const rawLabel = String(r.label ?? r.code ?? 'Unknown');
    const isHighlight = highlightCode && rawLabel.toUpperCase() === highlightCode.toUpperCase();
    const val = Number(r.count) || 0;
    const barW = Math.max(4, Math.round((val / maxVal) * barAreaW));
    const y = padTop + i * rowH;
    const fill = isHighlight ? 'var(--warn)' : accentVar;
    const labelText = isHighlight ? `${rawLabel} ★` : truncateLabel(rawLabel, 14);
    return `
      <g class="tnp-bar-row ${isHighlight ? 'is-highlight' : ''}">
        <title>${esc(rawLabel)}: ${fmtNum(val)}${isHighlight ? ' (HK priority hub)' : ''}</title>
        <text x="${labelW - 8}" y="${y + 15}" text-anchor="end" class="tnp-svg-label ${isHighlight ? 'is-hk' : ''}">${esc(labelText)}</text>
        <rect x="${labelW}" y="${y + 5}" width="${barAreaW}" height="12" rx="4" class="tnp-svg-track" />
        <rect x="${labelW}" y="${y + 5}" width="${barW}" height="12" rx="4" fill="${fill}" class="tnp-svg-bar" />
        <text x="${labelW + barAreaW + 8}" y="${y + 15}" text-anchor="start" class="tnp-svg-val ${isHighlight ? 'is-hk' : ''}">${fmtNum(val)}</text>
      </g>
    `;
  }).join('');

  return `
    <svg class="tnp-svg-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(ariaLabel || 'Distribution chart')}">
      ${bars}
    </svg>
  `;
}

function renderHistorySparkline(history) {
  const pts = Array.isArray(history) ? history : [];
  if (pts.length === 0) return '—';
  if (pts.length === 1) return `<span class="tnp-hist-pill" title="${esc(pts[0].date)}: ${fmtNum(pts[0].count)}">1d</span>`;
  const vals = pts.map(p => Number(p.count) || 0);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(max - min, 1);
  const w = 52;
  const h = 16;
  const coords = vals.map((v, i) => {
    const x = pts.length === 1 ? w / 2 : (i / (pts.length - 1)) * (w - 4) + 2;
    const y = h - 2 - ((v - min) / span) * (h - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const delta = vals.at(-1) - vals[0];
  const deltaLabel = delta === 0 ? '' : (delta > 0 ? `+${delta}` : `${delta}`);
  return `
    <span class="tnp-spark-wrap" title="${pts.length} daily snapshots (${esc(pts[0].date)} → ${esc(pts.at(-1).date)})">
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">
        <polyline fill="none" stroke="var(--accent-from)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" points="${coords}" />
      </svg>
      <small>${pts.length}d${deltaLabel ? ` (${esc(deltaLabel)})` : ''}</small>
    </span>
  `;
}

function legacyCopyText(text) {
  const prevFocus = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;pointer-events:none';
  document.body.append(field);
  field.select();
  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    prevFocus?.focus?.({ preventScroll: true });
  }
}

function buildEvidencePayload(feedIntel, newsCount) {
  if (!feedIntel) {
    return {
      schema: 'it-security-atlas:feed-evidence:v1',
      status: 'unavailable',
      exportedAt: new Date().toISOString(),
      rankedNewsStories: newsCount,
      note: 'data/snapshots/feeds-snapshot.json is not present in this dataset bundle.',
    };
  }
  return {
    schema: 'it-security-atlas:feed-evidence:v1',
    exportedAt: new Date().toISOString(),
    snapshotGeneratedAt: feedIntel.generatedAt,
    summary: feedIntel.summary,
    rankedNewsStories: newsCount,
    sources: (feedIntel.sources || []).map(s => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      status: s.status,
      httpStatus: s.httpStatus,
      latencyMs: s.latencyMs,
      bytes: s.bytes,
      etag: s.etag,
      checkedAt: s.checkedAt,
      attemptedAt: s.attemptedAt,
      publishedAt: s.lastGood?.publishedAt ?? null,
      itemCount: s.lastGood?.itemCount ?? 0,
      historyDays: s.history?.length ?? 0,
      error: s.error ?? null,
    })),
  };
}

function getStructuredSource(sources, id) {
  return (sources || []).find(s => s.id === id) || null;
}

function renderSourceStatusChip(src) {
  if (!src) return '<span class="tnp-status-pill is-missing">Missing</span>';
  if (src.status === 'error') {
    return `<span class="tnp-status-pill is-error">Failed${src.httpStatus ? ` ${esc(src.httpStatus)}` : ''}</span>`;
  }
  if (src.httpStatus === 304) {
    return '<span class="tnp-status-pill is-cached">304 Cached</span>';
  }
  return `<span class="tnp-status-pill is-ok">${esc(HEALTH_LABELS[src.status] || 'Available')}</span>`;
}

function renderStructuredCards(sources) {
  const kev = getStructuredSource(sources, 'cisa-kev');
  const epss = getStructuredSource(sources, 'epss-top');
  const feodo = getStructuredSource(sources, 'feodo-tracker');
  const wiz = getStructuredSource(sources, 'wiz-agentic-iocs');
  const oai = getStructuredSource(sources, 'offensive-ai-intel');
  const artex = getStructuredSource(sources, 'artex-and-friends');

  const cards = [];

  // 1. CISA KEV Catalog
  if (kev) {
    const sum = kev.lastGood?.summary || {};
    const latest = (sum.latestCves || []).slice(0, 5);
    cards.push(`
      <article class="tnp-intel-card">
        <div class="tnp-intel-head">
          <div>
            <h3><a href="${safeHref(kev.url)}" target="_blank" rel="noopener noreferrer">CISA KEV Catalog</a></h3>
            <p class="tnp-intel-sub">${esc(kev.lineage)} · ${esc(sum.catalogVersion || 'Live')} · ${fmtNum(sum.ransomwareKev)} known ransomware</p>
          </div>
          ${renderSourceStatusChip(kev)}
        </div>
        <div class="tnp-intel-metrics">
          <div><strong>${fmtNum(sum.totalKev ?? kev.lastGood?.itemCount)}</strong><span>Known Exploited</span></div>
          <div><strong class="is-danger">${fmtNum(sum.ransomwareKev)}</strong><span>Ransomware Linked</span></div>
          <div><strong>${esc((kev.lastGood?.publishedAt || '').slice(0, 10) || '—')}</strong><span>Catalog Date</span></div>
        </div>
        <div class="tnp-chart-block">
          <div class="tnp-mini-title">Top 6 Affected Vendors</div>
          ${renderBarChartSvg(sum.topVendors, { ariaLabel: 'Top 6 vendors in CISA KEV catalog', accentVar: 'var(--accent)' })}
        </div>
        <div class="tnp-mini-title">Latest 5 Exploited CVEs</div>
        <ul class="tnp-cve-list">
          ${latest.map(c => `
            <li>
              <span class="tnp-mono-id">${esc(c.cve)}</span>
              <span class="tnp-cve-desc">${esc(c.vendor)} ${esc(c.product)}</span>
              ${c.ransomware ? '<span class="tnp-cve-badge">Ransomware</span>' : ''}
              <span class="tnp-cve-date">${esc(c.dateAdded || '')}</span>
            </li>
          `).join('')}
        </ul>
      </article>
    `);
  }

  // 2. FIRST EPSS Top 25
  if (epss) {
    const sum = epss.lastGood?.summary || {};
    const topCves = (sum.topCves || []).slice(0, 6);
    const maxProb = Math.max(...topCves.map(c => Number(c.epss) || 0), 0.0001);
    cards.push(`
      <article class="tnp-intel-card">
        <div class="tnp-intel-head">
          <div>
            <h3><a href="${safeHref(epss.url)}" target="_blank" rel="noopener noreferrer">FIRST EPSS Top 25</a></h3>
            <p class="tnp-intel-sub">${esc(epss.lineage)} · 30-day exploitation probability</p>
          </div>
          ${renderSourceStatusChip(epss)}
        </div>
        <div class="tnp-intel-metrics">
          <div><strong>${fmtNum(sum.totalScored ?? epss.lastGood?.itemCount)}</strong><span>Total Scored CVEs</span></div>
          <div><strong>${Number.isFinite(Number(sum.top25AvgEpss)) ? `${Number(sum.top25AvgEpss).toFixed(2)}%` : '—'}</strong><span>Top-25 Avg EPSS</span></div>
          <div><strong>${esc((epss.lastGood?.publishedAt || '').slice(0, 10) || '—')}</strong><span>Model Day</span></div>
        </div>
        <div class="tnp-mini-title">Top Ranked CVEs (Probability &amp; Percentile)</div>
        <ul class="tnp-epss-list">
          ${topCves.map(c => {
            const pct = (Number(c.epss) || 0) * 100;
            const pctl = (Number(c.percentile) || 0) * 100;
            const barPct = Math.max(4, Math.round(((Number(c.epss) || 0) / maxProb) * 100));
            return `
              <li>
                <span class="tnp-mono-id">${esc(c.cve)}</span>
                <span class="tnp-epss-track" aria-hidden="true"><span class="tnp-epss-fill" style="width:${barPct}%"></span></span>
                <span class="tnp-epss-num">${pct.toFixed(2)}%</span>
                <span class="tnp-epss-pctl">p${pctl.toFixed(1)}</span>
              </li>
            `;
          }).join('')}
        </ul>
      </article>
    `);
  }

  // 3. abuse.ch Feodo C2
  if (feodo) {
    const sum = feodo.lastGood?.summary || {};
    const fams = sum.families || [];
    const ips = (sum.sampleIps || []).slice(0, 5);
    cards.push(`
      <article class="tnp-intel-card">
        <div class="tnp-intel-head">
          <div>
            <h3><a href="${safeHref(feodo.url)}" target="_blank" rel="noopener noreferrer">abuse.ch Feodo C2</a></h3>
            <p class="tnp-intel-sub">${esc(feodo.lineage)} · Active banking/botnet C2 blocklist</p>
          </div>
          ${renderSourceStatusChip(feodo)}
        </div>
        <div class="tnp-intel-metrics">
          <div><strong>${fmtNum(sum.activeC2Ips ?? feodo.lastGood?.itemCount)}</strong><span>Active C2 IPs</span></div>
          <div><strong>${fmtNum(fams.length)}</strong><span>Botnet Families</span></div>
          <div><strong>${esc((feodo.lastGood?.publishedAt || '').slice(0, 10) || '—')}</strong><span>Last Online</span></div>
        </div>
        <div class="tnp-mini-title">Malware Families</div>
        <div class="tnp-chip-row">
          ${fams.length
            ? fams.map(f => `<span class="tnp-chip is-danger"><strong>${esc(f.label)}</strong> ${fmtNum(f.count)}</span>`).join('')
            : '<span class="tnp-muted">No active families reported.</span>'}
        </div>
        <div class="tnp-mini-title">Observed C2 Endpoints</div>
        <ul class="tnp-cve-list">
          ${ips.length
            ? ips.map(r => `
              <li>
                <span class="tnp-mono-id">${esc(r.ip)}:${esc(r.port)}</span>
                <span class="tnp-cve-desc">${esc(r.malware)}</span>
                <span class="tnp-status-pill is-error">${esc(r.status || 'online')}</span>
              </li>
            `).join('')
            : '<li class="tnp-muted">Zero active endpoints in current blocklist.</li>'}
        </ul>
      </article>
    `);
  }

  // 4. Wiz Agentic AI IOCs
  if (wiz) {
    const sum = wiz.lastGood?.summary || {};
    const types = sum.types || [];
    cards.push(`
      <article class="tnp-intel-card">
        <div class="tnp-intel-head">
          <div>
            <h3><a href="${safeHref(wiz.url)}" target="_blank" rel="noopener noreferrer">Wiz Agentic AI IOCs</a></h3>
            <p class="tnp-intel-sub">${esc(wiz.lineage)} · In-the-wild agentic attack indicators</p>
          </div>
          ${renderSourceStatusChip(wiz)}
        </div>
        <div class="tnp-intel-metrics">
          <div><strong>${fmtNum(sum.indicators ?? wiz.lastGood?.itemCount)}</strong><span>IOC Rows (CSV)</span></div>
          <div><strong>${fmtNum(types.length)}</strong><span>Indicator Classes</span></div>
          <div><strong>${esc(String(wiz.format || 'csv').toUpperCase())}</strong><span>Feed Format</span></div>
        </div>
        <div class="tnp-chart-block">
          <div class="tnp-mini-title">Indicator Type Breakdown</div>
          ${renderBarChartSvg(types, { ariaLabel: 'Wiz Agentic AI IOC type breakdown', accentVar: 'var(--accent-from)' })}
        </div>
        <p class="tnp-intel-footnote">Source CSV classified client-verified indicator prefixes (IPv4, SHA-256, URL, Domain/Indicator, or Other structured rows).</p>
      </article>
    `);
  }

  // 5. offensive-ai-intel live cross-feed
  if (oai) {
    const sum = oai.lastGood?.summary || {};
    const topAsns = (sum.topAsns || []).slice(0, 4);
    cards.push(`
      <article class="tnp-intel-card tnp-intel-card-featured">
        <div class="tnp-intel-head">
          <div>
            <h3><a href="${safeHref(oai.url)}" target="_blank" rel="noopener noreferrer">offensive-ai-intel</a> <span class="tnp-credit-badge">Cross-Feed</span></h3>
            <p class="tnp-intel-sub">Credit: <a href="${safeHref('https://github.com/fareedfauzi/offensive-ai-intel')}" target="_blank" rel="noopener noreferrer">fareedfauzi/offensive-ai-intel</a> · ${fmtNum(sum.upstreamOk)}/${fmtNum(sum.upstreamSources)} upstream feeds OK</p>
          </div>
          ${renderSourceStatusChip(oai)}
        </div>
        <div class="tnp-intel-metrics">
          <div><strong>${fmtNum(sum.exposedDomains)}</strong><span>Exposed Domains</span></div>
          <div><strong class="is-danger">${fmtNum(sum.c2Hosts)}</strong><span>C2 Hosts</span></div>
          <div><strong>${fmtNum(sum.detectionLibraryUnique)}</strong><span>Unique Detections</span></div>
        </div>
        <div class="tnp-chart-block">
          <div class="tnp-mini-title">Top C2 Frameworks Observed</div>
          ${renderBarChartSvg(sum.topC2, { ariaLabel: 'Top C2 frameworks from offensive-ai-intel', accentVar: '#a78bfa' })}
        </div>
        ${topAsns.length ? `
          <div class="tnp-mini-title">Top Hosting ASNs</div>
          <div class="tnp-chip-row">
            ${topAsns.map(a => `<span class="tnp-chip">${esc(truncateLabel(a.label, 24))} <strong>${fmtNum(a.count)}</strong></span>`).join('')}
          </div>
        ` : ''}
      </article>
    `);
  }

  // 6. artex-and-friends
  if (artex) {
    const sum = artex.lastGood?.summary || {};
    const fws = sum.frameworks || [];
    const countries = (sum.topCountries || []).map(c => ({ label: c.code || c.label, count: c.count }));
    const hkEntry = countries.find(c => String(c.label).toUpperCase() === 'HK');
    cards.push(`
      <article class="tnp-intel-card tnp-intel-card-featured">
        <div class="tnp-intel-head">
          <div>
            <h3><a href="${safeHref(artex.url)}" target="_blank" rel="noopener noreferrer">artex-and-friends</a> ${hkEntry ? '<span class="tnp-hk-badge">HK Priority</span>' : ''}</h3>
            <p class="tnp-intel-sub">Credit: <a href="${safeHref(artex.url)}" target="_blank" rel="noopener noreferrer">brunomarx/artex-and-friends</a> &amp; Shodan</p>
          </div>
          ${renderSourceStatusChip(artex)}
        </div>
        <div class="tnp-intel-metrics">
          <div><strong>${fmtNum(sum.reportedHosts ?? artex.lastGood?.itemCount)}</strong><span>Live IPs</span></div>
          <div><strong>${fmtNum(sum.liveServices)}</strong><span>Live Services</span></div>
          <div><strong class="is-hk">${hkEntry ? fmtNum(hkEntry.count) : '—'}</strong><span>HK Exposed IPs</span></div>
        </div>
        <div class="tnp-chip-row">
          ${fws.map(f => `<span class="tnp-chip"><strong>${esc(f.label)}</strong> ${fmtNum(f.count)}${f.newIps ? ` <em class="tnp-new">+${fmtNum(f.newIps)}</em>` : ''}</span>`).join('')}
        </div>
        <div class="tnp-chart-block">
          <div class="tnp-mini-title">Top Countries by Live IPs (HK highlighted)</div>
          ${renderBarChartSvg(countries, { ariaLabel: 'Top countries exposing offensive AI frameworks with Hong Kong highlighted', highlightCode: 'HK', accentVar: 'var(--accent-from)' })}
        </div>
      </article>
    `);
  }

  return cards.join('');
}

function renderHealthLedger(sources) {
  if (!sources.length) {
    return '<div class="tnp-empty">No live feed sources recorded in snapshot. Run <code>npm run sync:feeds</code> to populate <code>data/snapshots/feeds-snapshot.json</code>.</div>';
  }
  const rows = sources.map(s => {
    const dataDay = s.lastGood?.publishedAt ? s.lastGood.publishedAt.slice(0, 10) : '—';
    const items = s.lastGood?.itemCount;
    const etagTxt = shortEtag(s.etag);
    const msTxt = s.latencyMs != null ? `${fmtNum(s.latencyMs)} ms` : '—';
    const statusAttr = s.status === 'error' ? 'error' : (s.httpStatus === 304 ? 'cached' : 'ok');
    return `
      <tr data-feed-health data-status="${esc(statusAttr)}">
        <th scope="row">
          <a href="${safeHref(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a>
          <small>${esc(s.kind)} · ${esc(s.category)}</small>
          ${s.error ? `<small class="tnp-err-note">${esc(s.error)}</small>` : ''}
        </th>
        <td data-label="Status">${renderSourceStatusChip(s)}</td>
        <td data-label="HTTP" class="tnp-num">${s.httpStatus ?? '—'}</td>
        <td data-label="Latency" class="tnp-num">${esc(msTxt)}</td>
        <td data-label="Size" class="tnp-num">${esc(fmtBytes(s.bytes))}</td>
        <td data-label="ETag" class="tnp-mono-cell" title="${esc(s.etag || '')}">${esc(etagTxt)}</td>
        <td data-label="Last Success" class="tnp-num">${esc(fmtUtcShort(s.checkedAt))}</td>
        <td data-label="Data Day" class="tnp-num">${esc(dataDay)}</td>
        <td data-label="Items" class="tnp-num">${items != null ? fmtNum(items) : '—'}</td>
        <td data-label="History">${renderHistorySparkline(s.history)}</td>
      </tr>
    `;
  }).join('');

  return `
    <div tabindex="0" role="region" aria-labelledby="tnp-health-caption" class="tnp-table-wrap">
      <table class="tnp-health-table">
        <caption id="tnp-health-caption" class="tnp-sr-only">Collection health ledger for all tracked intelligence feeds</caption>
        <thead>
          <tr>
            <th scope="col">Source</th>
            <th scope="col">Status</th>
            <th scope="col">HTTP</th>
            <th scope="col">Latency</th>
            <th scope="col">Size</th>
            <th scope="col">ETag</th>
            <th scope="col">Last Success</th>
            <th scope="col">Data Day</th>
            <th scope="col">Items</th>
            <th scope="col">History</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        activeTab: 'health', // 'health' | 'news'
        category: 'all',
        recency: 'all', // 'all' | '24h' | '7d'
        cveOnly: false,
        termFilter: 'all',
        query: '',
        isComposing: false,
      };

      let customFeeds = [];
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CUSTOM_FEEDS_KEY) : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) customFeeds = parsed.filter(u => typeof u === 'string' && /^https:\/\//i.test(u));
        }
      } catch {
        customFeeds = [];
      }

      const root = document.createElement('div');
      root.className = 'tnp-root';
      root.innerHTML = `
        <section class="tnp-kpis" aria-label="Feed intelligence summary"></section>

        <div class="tnp-subtab-bar" role="tablist" aria-label="Feed Intelligence views">
          <button type="button" role="tab" class="tnp-tab-btn" id="tnp-tab-health" data-subtab="health" aria-selected="true" tabindex="0">📡 Live Health &amp; Feeds</button>
          <button type="button" role="tab" class="tnp-tab-btn" id="tnp-tab-news" data-subtab="news" aria-selected="false" tabindex="-1">📰 News &amp; Advisories</button>
        </div>

        <div role="tabpanel" id="tnp-panel-health" aria-labelledby="tnp-tab-health" class="tnp-tabpanel">
          <div class="tnp-health-panel"></div>
        </div>

        <div role="tabpanel" id="tnp-panel-news" aria-labelledby="tnp-tab-news" class="tnp-tabpanel" hidden>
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
                <div class="tnp-age-note"></div>
                <details class="tnp-custom-rss">
                  <summary>➕ Custom Watchlist (localStorage config — server collector uses allowlisted feeds in scripts/collect-live-feeds.mjs)</summary>
                  <div class="tnp-custom-rss-body">
                    <div class="tnp-custom-rss-row">
                      <input type="url" class="tnp-search" data-rss-input placeholder="https://example.org/advisories/rss.xml (stored locally in browser)" aria-label="Custom HTTPS RSS feed URL" />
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
        </div>
      `;
      container.append(root);

      const kpisEl = root.querySelector('.tnp-kpis');
      const tabBtns = [...root.querySelectorAll('[data-subtab]')];
      const panelHealthEl = root.querySelector('#tnp-panel-health');
      const panelNewsEl = root.querySelector('#tnp-panel-news');
      const healthBodyEl = root.querySelector('.tnp-health-panel');
      const pillsEl = root.querySelector('.tnp-pills');
      const searchEl = root.querySelector('.tnp-search');
      const recencyEl = root.querySelector('.tnp-recency-group');
      const cveSlotEl = root.querySelector('.tnp-cve-slot');
      const clearEl = root.querySelector('.tnp-term-clear');
      const ageNoteEl = root.querySelector('.tnp-age-note');
      const feedEl = root.querySelector('.tnp-feed');
      const asideEl = root.querySelector('.tnp-aside');
      const rssInputEl = root.querySelector('[data-rss-input]');
      const rssListEl = root.querySelector('[data-rss-list]');
      const rssSummaryEl = root.querySelector('.tnp-custom-rss summary');

      let copyTimer = null;
      let lastCopyAnnouncement = '';

      function selectSubTab(tabId, { focus = false } = {}) {
        state.activeTab = tabId === 'news' ? 'news' : 'health';
        for (const btn of tabBtns) {
          const isActive = btn.dataset.subtab === state.activeTab;
          btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
          btn.setAttribute('tabindex', isActive ? '0' : '-1');
          if (focus && isActive) btn.focus();
        }
        panelHealthEl.hidden = state.activeTab !== 'health';
        panelNewsEl.hidden = state.activeTab !== 'news';
      }

      tabBtns.forEach((btn, idx) => {
        btn.addEventListener('click', () => selectSubTab(btn.dataset.subtab));
        btn.addEventListener('keydown', e => {
          let nextIdx = -1;
          if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabBtns.length;
          else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabBtns.length) % tabBtns.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = tabBtns.length - 1;
          if (nextIdx >= 0) {
            e.preventDefault();
            selectSubTab(tabBtns[nextIdx].dataset.subtab, { focus: true });
          }
        });
      });

      function renderKpis() {
        const ds = state.dataset;
        const fi = ds?.feedIntel || null;
        const sources = fi?.sources || [];
        const sum = fi?.summary || {};
        const totalSources = sum.totalSources ?? sources.length;
        const okCount = sum.okCount ?? sources.filter(s => s.status === 'ok').length;
        const cached304 = sum.cached304 ?? sources.filter(s => s.httpStatus === 304).length;
        const errCount = sum.errorCount ?? sources.filter(s => s.status === 'error').length;
        const structuredCount = sum.structuredSources ?? sources.filter(s => s.kind === 'structured').length;
        const rssCount = sum.rssSources ?? sources.filter(s => s.kind === 'rss').length;

        // Honest count: exclude total EPSS catalog (431k scored CVEs) from "active threat items" headline
        const epssCount = Number(getStructuredSource(sources, 'epss-top')?.lastGood?.itemCount || 0);
        const activeThreatItems = sources
          .filter(s => s.kind === 'structured' && s.id !== 'epss-top' && s.lastGood)
          .reduce((acc, s) => acc + Number(s.lastGood.itemCount || 0), 0);

        const newsCount = ds?.news?.length || 0;
        const refTs = fi?.generatedAt || ds?.generatedAt || null;
        const healthTone = !fi ? 'is-warn' : (errCount === 0 ? 'is-ok' : 'is-warn');

        kpisEl.innerHTML = `
          <div class="tnp-kpi">
            <span class="tnp-kpi-label">Sources Tracked</span>
            <strong>${fi ? fmtNum(totalSources) : '—'}</strong>
            <small>${fi ? `${fmtNum(structuredCount)} structured · ${fmtNum(rssCount)} RSS` : 'Snapshot awaiting sync'}</small>
          </div>
          <div class="tnp-kpi ${healthTone}">
            <span class="tnp-kpi-label">Live / 304 Cached</span>
            <strong>${fi ? `${fmtNum(okCount)}/${fmtNum(totalSources)}` : '0/0'}</strong>
            <small>${fi ? `${fmtNum(cached304)} HTTP 304 · ${fmtNum(errCount)} error` : 'Run npm run sync:feeds'}</small>
          </div>
          <div class="tnp-kpi">
            <span class="tnp-kpi-label">Active KEV &amp; Threat Items</span>
            <strong>${fi ? fmtNum(activeThreatItems) : '—'}</strong>
            <small>${epssCount ? `Plus ${fmtNum(epssCount)} EPSS-scored CVEs` : 'KEV · Feodo · Wiz · OAI · ARTEX'}</small>
          </div>
          <div class="tnp-kpi">
            <span class="tnp-kpi-label">Ranked News Stories</span>
            <strong>${fmtNum(newsCount)}</strong>
            <small>${refTs ? `Synced ${esc(fmtAge(refTs))} (${esc(refTs.slice(0, 10))})` : 'No sync timestamp'}</small>
          </div>
        `;
      }

      function renderHealthView() {
        const ds = state.dataset;
        const fi = ds?.feedIntel || null;
        const sources = fi?.sources || [];

        if (!fi) {
          healthBodyEl.innerHTML = `
            <div class="tnp-empty">
              <h3>Live Feed Snapshot Unavailable</h3>
              <p><code>dataset.feedIntel</code> (<code>data/snapshots/feeds-snapshot.json</code>) is not bundled in this build. Run <code>npm run sync:feeds &amp;&amp; npm run build:site</code> to collect all 18 allowlisted feeds.</p>
            </div>
          `;
          return;
        }

        healthBodyEl.innerHTML = `
          <div class="tnp-action-bar">
            <div class="tnp-action-meta">
              <span class="tnp-meta-dot ${fi.summary?.errorCount ? 'is-warn' : 'is-ok'}" aria-hidden="true"></span>
              <span>Snapshot <strong>${esc(fmtUtcShort(fi.generatedAt))}</strong> (${esc(fmtAge(fi.generatedAt))}) · Allowlisted HTTPS collector</span>
            </div>
            <div class="tnp-action-btns">
              <span class="tnp-copy-wrap">
                <button type="button" class="tnp-action-btn" data-copy-evidence>Copy Feed Evidence (JSON)</button>
                <span class="tnp-copy-tip" role="status"></span>
              </span>
              <button type="button" class="tnp-action-btn is-primary" data-download-snapshot>Download feeds-snapshot.json</button>
            </div>
          </div>

          <section class="tnp-section">
            <div class="tnp-section-head">
              <h2>Structured Threat &amp; IOC Feeds</h2>
              <span class="tnp-muted">6 live machine-readable feeds with ETag 304 caching &amp; last-known-good preservation</span>
            </div>
            <div class="tnp-intel-grid">
              ${renderStructuredCards(sources)}
            </div>
          </section>

          <section class="tnp-section">
            <div class="tnp-section-head">
              <h2>Collection Health Ledger</h2>
              <span class="tnp-muted">${fmtNum(fi.summary?.okCount ?? 0)}/${fmtNum(fi.summary?.totalSources ?? sources.length)} healthy · ${fmtNum(fi.summary?.cached304 ?? 0)} served via HTTP 304 Not Modified</span>
            </div>
            ${renderHealthLedger(sources)}
          </section>
        `;

        const copyBtn = healthBodyEl.querySelector('[data-copy-evidence]');
        const tipEl = healthBodyEl.querySelector('.tnp-copy-tip');
        copyBtn?.addEventListener('click', async () => {
          const payload = JSON.stringify(buildEvidencePayload(fi, ds?.news?.length || 0), null, 2);
          let ok;
          try {
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(payload);
              ok = true;
            } else {
              ok = legacyCopyText(payload);
            }
          } catch {
            ok = legacyCopyText(payload);
          }

          clearTimeout(copyTimer);
          copyBtn.removeAttribute('data-copied');
          copyBtn.removeAttribute('data-failed');
          let msg = ok ? 'Copied' : 'Copy failed';
          if (msg === lastCopyAnnouncement) msg += '\u00A0';
          lastCopyAnnouncement = msg;
          if (tipEl) tipEl.textContent = '';
          void copyBtn.offsetWidth;
          copyBtn.setAttribute(ok ? 'data-copied' : 'data-failed', '');
          requestAnimationFrame(() => {
            if (tipEl) tipEl.textContent = msg;
          });
          copyTimer = setTimeout(() => {
            copyBtn.removeAttribute('data-copied');
            copyBtn.removeAttribute('data-failed');
            if (tipEl) tipEl.textContent = '';
          }, 2200);
        });

        healthBodyEl.querySelector('[data-download-snapshot]')?.addEventListener('click', () => {
          const blob = new Blob([JSON.stringify(fi, null, 2)], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'feeds-snapshot.json';
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
      }

      function renderCustomFeeds() {
        if (rssSummaryEl) {
          rssSummaryEl.textContent = `➕ Custom Watchlist (${customFeeds.length}) · localStorage config — server collector uses allowlisted feeds in scripts/collect-live-feeds.mjs`;
        }
        if (!rssListEl) return;
        rssListEl.innerHTML = customFeeds.length
          ? customFeeds.map((u, idx) => `<div class="tnp-custom-rss-item"><span>${esc(u)}</span><button type="button" class="tnp-pill" data-rss-del="${idx}">Remove</button></div>`).join('')
          : '<span class="tnp-muted">Browser-only watchlist for future internal/FS-ISAC HTTPS feeds. Live scheduled collection strictly enforces the server allowlist in <code>scripts/collect-live-feeds.mjs</code>.</span>';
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

      // IME-safe search listeners (never recreate input element!)
      searchEl.addEventListener('compositionstart', () => {
        state.isComposing = true;
      });
      searchEl.addEventListener('compositionend', e => {
        state.isComposing = false;
        state.query = e.target.value;
        renderFeedAndControls();
      });
      searchEl.addEventListener('input', e => {
        if (state.isComposing || e.isComposing) return;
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
          ['security', '🛡️ Security'],
          ['hn', '🔥 HN'],
          ['engineering', '⚙️ Engineering'],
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

        // Honest snapshot age banner anchored to real UTC Date.now()
        const snapIso = ds.generatedAt || ds.feedIntel?.generatedAt || null;
        const snapMs = snapIso ? Date.parse(snapIso) : NaN;
        const isStale = Number.isFinite(snapMs) && (Date.now() - snapMs > 12 * 3600 * 1000);
        ageNoteEl.innerHTML = snapIso
          ? `<span class="${isStale ? 'tnp-stale-note' : 'tnp-fresh-note'}">Recency filters use live UTC clock · News snapshot: <strong>${esc(fmtUtcShort(snapIso))}</strong> (${esc(fmtAge(snapIso))})${isStale ? ' — snapshot is &gt;12h old, so 24h may show fewer stories.' : ''}</span>`
          : '<span class="tnp-stale-note">Recency filters use live UTC clock · Snapshot timestamp unavailable.</span>';

        const cutoffMs = getRecencyCutoffMs(state.recency);
        const q = state.query.toLowerCase().trim();
        const items = (ds.news || []).filter(n => {
          if (state.category === 'reg-cert') {
            const src = String(n.source || '');
            if (/(hkcert|ncsc|cisa|sans isc)/i.test(src)) {
              // always include CERT advisories
            } else if (/(bis|fsi)/i.test(src)) {
              const txt = `${n.title || ''} ${n.summary || ''}`;
              if (!BIS_CYBER_RE.test(txt)) return false;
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
          ? `<div class="tnp-empty">No matching stories found for current filters (${esc(state.recency)}${state.cveOnly ? ' · CVE/KEV Only' : ''}). Clear filters to view all ranked stories.</div>`
          : items.slice(0, 60).map((n, idx) => {
            const cveBadge = isCveOrKev(n) ? '<span class="tnp-cve-badge">CVE / KEV</span>' : '';
            return `
              <article class="tnp-card">
                <div class="tnp-card-top">
                  <span class="tnp-rank">#${idx + 1}</span>
                  <span class="tnp-cat cat-${esc(n.category)}">${esc(n.source)}</span>
                  ${cveBadge}
                  <span class="tnp-date">${esc((n.publishedAt || '').slice(0, 10) || 'undated')}</span>
                  ${n.points ? `<span class="tnp-pts">▲ ${n.points} pts${n.comments ? ` · ${n.comments} comments` : ''}</span>` : ''}
                  <span class="tnp-score">Score ${n.trendScore ?? '—'}</span>
                </div>
                <h4>
                  <a href="${safeHref(n.url)}" target="_blank" rel="noopener noreferrer">${escDecoded(n.title)}</a>
                </h4>
                ${n.summary ? `<p class="tnp-summary">${escDecoded(n.summary)}</p>` : ''}
                <div class="tnp-footer">
                  <div class="tnp-tags">
                    ${(n.linkedTerms || []).map(tid => {
                      const t = termMap.get(tid);
                      const l = layerMap.get(t?.layer);
                      return `<button type="button" class="tnp-term-btn" style="--lc:${esc(l?.colorDark || '#5b9dff')}" data-open-term="${esc(tid)}" title="Click to read 60s first-principles mechanism">
                        ${esc(t?.name?.split('(')[0]?.trim() || tid)} →
                      </button>`;
                    }).join('')}
                  </div>
                  ${n.hnUrl ? `<a class="tnp-hn-link" href="${safeHref(n.hnUrl)}" target="_blank" rel="noopener noreferrer">HN Thread ↗</a>` : ''}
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
          .slice(0, 12);

        const liveSources = ds.feedIntel?.sources || [];
        const liveSourcesHtml = liveSources.length
          ? `<ul class="tnp-live-src-list">
              ${liveSources.map(s => {
                const dotCls = s.status === 'error' ? 'is-error' : (s.httpStatus === 304 ? 'is-cached' : 'is-ok');
                const cnt = s.lastGood?.itemCount;
                return `
                  <li>
                    <span class="tnp-meta-dot ${dotCls}" title="${esc(s.status)}${s.httpStatus ? ` (HTTP ${s.httpStatus})` : ''}" aria-hidden="true"></span>
                    <span class="tnp-live-src-name">${esc(s.name)}</span>
                    <span class="tnp-count">${cnt != null ? fmtNum(cnt) : '—'}</span>
                  </li>
                `;
              }).join('')}
            </ul>`
          : '<p class="tnp-muted">No live feed snapshot bundled. Run <code>npm run sync:feeds</code> to populate source counts.</p>';

        asideEl.innerHTML = `
          <div class="tnp-side-card">
            <h3>Most Talked-About Right Now</h3>
            <p class="tnp-muted">Technologies generating the heaviest news &amp; HN velocity. Filter stories or jump to the mechanism.</p>
            <div class="tnp-hot-list">
              ${hotMentioned.map(h => {
                const l = layerMap.get(h.term.layer);
                return `<div class="tnp-hot-row">
                  <button type="button" class="tnp-hot-filter ${state.termFilter === h.id ? 'is-active' : ''}" data-term-filter="${esc(h.id)}">
                    <span class="tnp-dot" style="background:${esc(l?.colorDark || '#5b9dff')}"></span>
                    <strong>${esc(h.term.name.split('(')[0].trim())}</strong>
                    <span class="tnp-count">${h.count} stories</span>
                  </button>
                  <button type="button" class="tnp-go" data-open-term="${esc(h.id)}" title="Open term in Dictionary" aria-label="Open ${esc(h.term.name)} in Dictionary">↗</button>
                </div>`;
              }).join('')}
            </div>
          </div>

          <div class="tnp-side-card">
            <h3>Live Feed Counts (${fmtNum(liveSources.length)})</h3>
            <p class="tnp-muted">Directly sourced from <code>dataset.feedIntel.sources</code>. Green = HTTP 200, cyan = 304 cached, red = error.</p>
            ${liveSourcesHtml}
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

      renderKpis();
      renderHealthView();
      renderCustomFeeds();
      renderFeedAndControls();
      renderAside();
      selectSubTab('health');

      return {
        update(next) {
          state.dataset = next.dataset;
          renderKpis();
          renderHealthView();
          renderFeedAndControls();
          renderAside();
        },
        dispose() {
          clearTimeout(copyTimer);
          root.remove();
        },
      };
    },
  };
}
