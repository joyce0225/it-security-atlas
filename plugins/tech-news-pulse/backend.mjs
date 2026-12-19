/**
 * Backend for `tech-news-pulse` plugin (`atlasApi: 1`).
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

export function decodeHtmlEntities(str) {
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

export function isCveOrKevItem(item) {
  if (!item) return false;
  if (/cisa/i.test(String(item.source || ''))) return true;
  const text = decodeHtmlEntities(`${item.title || ''} ${item.summary || ''}`);
  return CVE_KEV_RE.test(text);
}

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');

      if (method === 'feed') {
        const { category = 'all', termId = null, recency = 'all', cveOnly = false, limit = 50 } = args;
        let items = (ds.news || []).map(n => ({
          ...n,
          title: decodeHtmlEntities(n.title),
          summary: decodeHtmlEntities(n.summary),
        }));
        if (category !== 'all') items = items.filter(n => n.category === category);
        if (termId) items = items.filter(n => (n.linkedTerms || []).includes(termId));
        if (cveOnly) items = items.filter(isCveOrKevItem);
        if (recency === '24h' || recency === '7d') {
          const hours = recency === '24h' ? 24 : 24 * 7;
          const nowMs = Date.now();
          const snapMs = ds.generatedAt ? Date.parse(ds.generatedAt) : NaN;
          const anchorMs = Number.isFinite(snapMs) && (nowMs - snapMs > 24 * 3600 * 1000) ? snapMs : nowMs;
          const cutoff = anchorMs - hours * 3600 * 1000;
          items = items.filter(n => {
            const ts = Date.parse(n.publishedAt || '');
            return Number.isFinite(ts) && ts >= cutoff;
          });
        }
        return items.slice(0, limit);
      }

      if (method === 'topDiscussedTerms') {
        const counts = new Map();
        for (const item of ds.news || []) {
          for (const tid of item.linkedTerms || []) {
            counts.set(tid, (counts.get(tid) || 0) + 1);
          }
        }
        return [...counts.entries()]
          .map(([termId, mentions]) => {
            const term = ds.terms.find(t => t.id === termId);
            const buzz = ds.buzz?.[termId] || {};
            return {
              termId,
              name: term?.name || termId,
              layer: term?.layer || '',
              mentions,
              hnHits30d: buzz.hnHits30d || 0,
              hnPoints30d: buzz.hnPoints30d || 0,
            };
          })
          .sort((a, b) => b.mentions - a.mentions || b.hnPoints30d - a.hnPoints30d)
          .slice(0, 15);
      }

      if (method === 'sourceHealth') {
        return ds.sources || {};
      }

      throw new Error(`Unknown method on tech-news-pulse: ${method}`);
    },
    dispose() {},
  };
}
