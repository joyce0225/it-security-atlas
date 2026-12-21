/**
 * Live Tech & Security News + Community Buzz Fetcher.
 * Sources (zero API key required, zero external deps):
 *   1. Hacker News Algolia Search API (30-day mentions & top discussions)
 *   2. Authoritative Security & Cloud Engineering RSS/Atom Feeds
 *      (BleepingComputer, The Hacker News, Krebs on Security, CISA Advisories,
 *       Cloudflare Blog, CNCF Blog, Trail of Bits, AWS Security Blog)
 *   3. Automatic keyword -> Atlas term ID linker
 */

export const RSS_SOURCES = [
  { id: 'bleeping', name: 'BleepingComputer', category: 'security', url: 'https://www.bleepingcomputer.com/feed/' },
  { id: 'thn', name: 'The Hacker News', category: 'security', url: 'https://feeds.feedburner.com/TheHackersNews' },
  { id: 'krebs', name: 'Krebs on Security', category: 'security', url: 'https://krebsonsecurity.com/feed/' },
  { id: 'cisa', name: 'CISA Advisories', category: 'security', url: 'https://www.cisa.gov/cybersecurity-advisories/all.xml' },
  { id: 'hkcert', name: 'HKCERT Bulletins', category: 'security', url: 'https://www.hkcert.org/getrss/security-bulletin' },
  { id: 'ncsc-uk', name: 'UK NCSC Advisories', category: 'security', url: 'https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml' },
  { id: 'sans-isc', name: 'SANS ISC Diary', category: 'security', url: 'https://isc.sans.edu/rssfeed_full.xml' },
  { id: 'bis', name: 'BIS / FSI Supervision', category: 'security', url: 'https://www.bis.org/doclist/bis_fsi_publs.rss' },
  { id: 'cloudflare', name: 'Cloudflare Blog', category: 'engineering', url: 'https://blog.cloudflare.com/rss/' },
  { id: 'cncf', name: 'CNCF Blog', category: 'engineering', url: 'https://www.cncf.io/feed/' },
  { id: 'trailofbits', name: 'Trail of Bits', category: 'security', url: 'https://blog.trailofbits.com/index.xml' },
  { id: 'aws-sec', name: 'AWS Security Blog', category: 'security', url: 'https://aws.amazon.com/blogs/security/feed/' },
];

const NAMED_XML_ENTITIES = {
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

function decodeXmlEntities(s) {
  let out = String(s || '')
    .replaceAll('<![CDATA[', '')
    .replaceAll(']]>', '');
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
  out = out.replace(/&([a-z]+);/gi, (m, name) => NAMED_XML_ENTITIES[name.toLowerCase()] ?? m);
  return out
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractAtomLink(block) {
  const m = block.match(/<link[^>]+href=["']([^"']+)["']/i);
  if (m) return m[1];
  return extractTag(block, 'link');
}

export function parseRssOrAtom(xmlText, sourceMeta) {
  const items = [];
  const rssBlocks = [...xmlText.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];
  const atomBlocks = rssBlocks.length === 0
    ? [...xmlText.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)]
    : [];
  const blocks = rssBlocks.length ? rssBlocks : atomBlocks;

  for (const match of blocks.slice(0, 15)) {
    const body = match[1];
    const title = extractTag(body, 'title');
    const url = rssBlocks.length ? extractTag(body, 'link') : extractAtomLink(body);
    const pubRaw = extractTag(body, 'pubDate') || extractTag(body, 'published') || extractTag(body, 'updated') || extractTag(body, 'dc:date');
    const desc = extractTag(body, 'description') || extractTag(body, 'summary');
    if (!title || !url || !/^https?:\/\//i.test(url)) continue;

    const parsedDate = Date.parse(pubRaw);
    const publishedAt = Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null;

    items.push({
      id: `${sourceMeta.id}:${Buffer.from(url).toString('base64url').slice(0, 16)}`,
      title: title.slice(0, 180),
      url,
      source: sourceMeta.name,
      category: sourceMeta.category,
      publishedAt,
      points: 0,
      summary: desc.slice(0, 240),
    });
  }
  return items;
}

/**
 * Link any news title/summary against our 105 Atlas terms using curated exact/alias matchers.
 */
export function buildTermMatcher(terms) {
  const patterns = terms.map(t => {
    const phrases = new Set([
      t.trendKeyword,
      t.name.split('(')[0].trim(),
      ...(t.aliases || []),
    ]);
    const regexes = [];
    for (const raw of phrases) {
      const p = String(raw || '').trim();
      if (p.length < 3) continue;
      // Avoid generic single words that cause false matches
      if (['api', 'app', 'data', 'logs', 'cloud', 'web', 'edge', 'mesh', 'keys', 'bots', 'auth', 'rust', 'go', 'sql'].includes(p.toLowerCase())) {
        continue;
      }
      const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      regexes.push(new RegExp(`\\b${escaped}\\b`, 'i'));
    }
    return { termId: t.id, regexes };
  });

  return function matchTerms(text) {
    const hits = [];
    for (const entry of patterns) {
      if (entry.regexes.some(re => re.test(text))) {
        hits.push(entry.termId);
      }
    }
    return hits.slice(0, 5);
  };
}

/**
 * Fetch 30-day Hacker News mention counts & top discussions for every Atlas term
 * plus top security/IT front-page stories.
 */
export async function fetchHackerNewsSignals(terms, { request = fetch } = {}) {
  const cutoffSec = Math.floor((Date.now() - 30 * 86400 * 1000) / 1000);
  const buzzByTerm = {};
  const storiesMap = new Map();

  // Concurrency-limited HN Algolia queries (polite batch of 6)
  const queue = [...terms];
  async function worker() {
    while (queue.length > 0) {
      const term = queue.shift();
      const q = term.trendKeyword;
      try {
        const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(`"${q}"`)}&tags=story&numericFilters=created_at_i>${cutoffSec}&hitsPerPage=5`;
        const res = await request(url, { signal: AbortSignal.timeout(10000) });
        if (!res.ok) continue;
        const json = await res.json();
        const hits = json.hits || [];
        const totalPoints = hits.reduce((s, h) => s + (Number(h.points) || 0), 0);
        buzzByTerm[term.id] = {
          hnHits30d: Number(json.nbHits) || hits.length,
          hnPoints30d: totalPoints,
        };
        for (const h of hits) {
          if ((Number(h.points) || 0) < 35) continue;
          const storyUrl = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
          const key = `hn:${h.objectID}`;
          if (!storiesMap.has(key)) {
            storiesMap.set(key, {
              id: key,
              title: String(h.title || '').slice(0, 180),
              url: storyUrl,
              hnUrl: `https://news.ycombinator.com/item?id=${h.objectID}`,
              source: 'Hacker News',
              category: 'hn',
              publishedAt: h.created_at || new Date().toISOString(),
              points: Number(h.points) || 0,
              comments: Number(h.num_comments) || 0,
              summary: `${h.points || 0} points · ${h.num_comments || 0} comments on HN`,
              linkedTerms: [term.id],
            });
          } else {
            const existing = storiesMap.get(key);
            if (!existing.linkedTerms.includes(term.id)) existing.linkedTerms.push(term.id);
          }
        }
      } catch {
        // Keep graceful degradation
      }
    }
  }

  await Promise.all(Array.from({ length: 6 }, () => worker()));
  return { buzzByTerm, hnStories: [...storiesMap.values()] };
}

/**
 * Fetch all Security & Engineering RSS feeds and link stories to Atlas terms.
 */
export async function fetchRssNews(terms, { request = fetch } = {}) {
  const matcher = buildTermMatcher(terms);
  const allItems = [];
  const sourceStatus = [];

  await Promise.all(RSS_SOURCES.map(async src => {
    try {
      const res = await request(src.url, {
        headers: { 'User-Agent': 'IT-Security-Atlas/1.0 (+https://github.com/joyce0225/it-security-atlas)' },
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      const parsed = parseRssOrAtom(xml, src);
      for (const item of parsed) {
        item.linkedTerms = matcher(`${item.title} ${item.summary}`);
        allItems.push(item);
      }
      sourceStatus.push({ id: src.id, name: src.name, ok: true, count: parsed.length });
    } catch (err) {
      sourceStatus.push({ id: src.id, name: src.name, ok: false, count: 0, error: err.message });
    }
  }));

  return { rssItems: allItems, sourceStatus };
}
