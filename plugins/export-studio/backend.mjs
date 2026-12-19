/**
 * Backend for `export-studio` plugin (`atlasApi: 1`).
 * Generates FI/Insurance Audit Workpaper CSV Control Matrix, 90-Second Board/CISO Executive Brief,
 * Markdown Glossary, Anki TSV flashcards, Obsidian notes, JSON API, and llms.txt.
 */

const REGULATORY_HOTSPOT_BUCKETS = [
  { id: 'hkma-mas', label: 'HKMA C-RAF / MAS TRM', re: /\b(hkma|c-raf|icast|mas\s*trm|mas\s*feat|fapi\s*2\.0)\b/i },
  { id: 'dora-tlpt', label: 'EU DORA / TLPT & Operational Resilience', re: /\b(eu\s*dora|dora|tlpt|tiber-eu|operational\s+resilience|cyber\s+resilience\s+act)\b/i },
  { id: 'pci-swift', label: 'PCI-DSS v4.0.1 / SWIFT CSCF / Payments', re: /\b(pci[-\s]?dss|pci[-\s]?pts|swift|cscf|iso\s*20022|emv|3ds2?|tr-31|payment\s+hsm)\b/i },
  { id: 'hkia-ins', label: 'HKIA GL20 / Insurance & Reinsurance', re: /\b(hkia|gl\s*20|insurance|insurer|reinsurance|acord|bordereaux|actuarial|policy\s+admin)\b/i },
  { id: 'apra-pra', label: 'APRA CPS 234 / UK PRA SS1/21', re: /\b(apra|cps\s*234|cps\s*230|uk\s+pra|pra\s+ss\d|ss1\/21|sheltered\s+harbor)\b/i },
  { id: 'sox-iso-nist', label: 'SOX ITGC / ISO 27001 / NIST CSF & FIPS', re: /\b(sox|itgc|iso\s*\/?\s*iec|iso\s*27001|nist|fips|oscal|cnsa)\b/i },
  { id: 'privacy', label: 'HK PDPO / HIPAA / GDPR Privacy', re: /\b(pdpo|hipaa|gdpr|ephi|fhir|\bpii\b|de-identification|privacy)\b/i },
  { id: 'ai-mrm', label: 'SR 11-7 / AI Model Risk & OWASP LLM', re: /\b(sr\s*11-7|model\s+risk|\bmrm\b|eu\s+ai\s+act|nist\s+ai\s+rmf|iso\/iec\s*42001|owasp\s+llm|owasp\s+agentic|mitre\s+atlas)\b/i },
];

function normalizeBookmarks(bookmarks) {
  if (!bookmarks) return {};
  if (Array.isArray(bookmarks)) {
    const map = {};
    for (const b of bookmarks) {
      if (b?.termId) map[b.termId] = b;
    }
    return map;
  }
  return bookmarks;
}

/**
 * RFC-4180 CSV field serializer with OWASP CSV/Formula-Injection neutralization
 * for leading `=`, `+`, `-`, or `@` characters.
 */
export function escapeCsvCell(value) {
  let s = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[\t\n ]*[=+\-@]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

/**
 * Audit Workpaper CSV Control Matrix (RFC-4180 + formula-injection neutralized).
 */
export function generateAuditMatrixCsv(ds, bookmarks = {}, { layer = 'all' } = {}) {
  const bmMap = normalizeBookmarks(bookmarks);
  const rankMap = new Map((ds.rankings || []).map(r => [r.termId, r]));
  const layerMap = new Map((ds.layers || []).map(l => [l.id, l]));
  const terms = (ds.terms || [])
    .filter(t => layer === 'all' || t.layer === layer)
    .sort((a, b) => {
      const ub = b.bridgeUrgency ?? rankMap.get(b.id)?.breakdown?.bridgeUrgency ?? 0;
      const ua = a.bridgeUrgency ?? rankMap.get(a.id)?.breakdown?.bridgeUrgency ?? 0;
      return ub - ua || (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0);
    });

  const headers = [
    'Term ID',
    'Name',
    'Layer',
    'Heat Rank',
    'FI Urgency',
    'Regulatory Frameworks',
    'Trust Boundary',
    'Key Audit Questions',
    'Telemetry Evidence',
    'Mastery Status',
    'Analyst Notes',
    'Snapshot UTC',
  ];

  const rows = [headers.map(escapeCsvCell).join(',')];
  for (const t of terms) {
    const r = rankMap.get(t.id);
    const l = layerMap.get(t.layer);
    const bm = bmMap[t.id];
    const urgency = t.bridgeUrgency ?? r?.breakdown?.bridgeUrgency ?? '';
    const cols = [
      t.id,
      t.name,
      l?.shortName || t.layer,
      r?.rank ?? '',
      urgency,
      (t.forSecurityAnalysts?.frameworks || []).join('; '),
      t.firstPrinciples?.trustBoundary || '',
      (t.forSecurityAnalysts?.questionsForEngineers || []).join(' | '),
      (t.forSecurityAnalysts?.telemetry || []).join(' | '),
      bm?.mastery || 'unread',
      bm?.note || '',
      ds.generatedAt || '',
    ];
    rows.push(cols.map(escapeCsvCell).join(','));
  }

  return {
    filename: 'it-security-atlas-audit-matrix.csv',
    mime: 'text/csv;charset=utf-8',
    content: rows.join('\n') + '\n',
  };
}

/**
 * 90-Second Board / CISO Executive Brief (Markdown).
 */
export function generateExecutiveBriefMd(ds, bookmarks = {}, { layer = 'all' } = {}) {
  const bmMap = normalizeBookmarks(bookmarks);
  const rankMap = new Map((ds.rankings || []).map(r => [r.termId, r]));
  const layerMap = new Map((ds.layers || []).map(l => [l.id, l]));
  const terms = (ds.terms || [])
    .filter(t => layer === 'all' || t.layer === layer);

  const byUrgency = [...terms].sort((a, b) => {
    const ub = b.bridgeUrgency ?? rankMap.get(b.id)?.breakdown?.bridgeUrgency ?? 0;
    const ua = a.bridgeUrgency ?? rankMap.get(a.id)?.breakdown?.bridgeUrgency ?? 0;
    return ub - ua || (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0);
  });

  const byHeat = [...terms].sort(
    (a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0)
  );

  const breakoutTerms = byHeat.filter(t => ['BREAKOUT', 'SURGING'].includes(rankMap.get(t.id)?.tier));
  const topRisks = (breakoutTerms.length >= 5 ? breakoutTerms : byUrgency).slice(0, 5);

  const masteredCount = terms.filter(t => bmMap[t.id]?.mastery === 'mastered').length;
  const learningCount = terms.filter(t => bmMap[t.id]?.mastery === 'learning').length;
  const unreadCount = Math.max(0, terms.length - masteredCount - learningCount);
  const readinessPct = terms.length ? Math.round((masteredCount / terms.length) * 100) : 0;
  const topUnmastered = byUrgency.filter(t => bmMap[t.id]?.mastery !== 'mastered').slice(0, 3);

  const lines = [
    '# 90-Second Board & CISO Executive Brief — IT & Security Atlas',
    '',
    `> **Snapshot UTC:** ${ds.generatedAt || 'N/A'} | **Scope:** ${layer === 'all' ? 'All 7 Enterprise Layers' : (layerMap.get(layer)?.name || layer)} (${terms.length} Controls)`,
    '',
    '## 1. Executive Mastery & Assurance Readiness',
    `- **Mastered Controls:** ${masteredCount}/${terms.length} (${readinessPct}%)`,
    `- **Active Learning Queue:** ${learningCount} | **Unreviewed:** ${unreadCount}`,
    `- **Breakout / Surging Threats Tracked:** ${breakoutTerms.length}`,
    ...(topUnmastered.length
      ? [`- **Next Priority Reviews (Highest FI Urgency):** ${topUnmastered.map(t => `${t.name} (Urgency ${t.bridgeUrgency ?? rankMap.get(t.id)?.breakdown?.bridgeUrgency ?? '-'}/100)`).join('; ')}`]
      : ['- **Status:** All tracked mechanisms in scope are marked mastered.']),
    '',
    '## 2. Top Breakout & FI-Critical Risks',
    '| Priority | Mechanism | Layer | FI Urgency | Heat / Velocity | Trust Boundary Risk |',
    '| ---: | --- | --- | ---: | --- | --- |',
  ];

  topRisks.forEach((t, idx) => {
    const r = rankMap.get(t.id);
    const l = layerMap.get(t.layer);
    const urgency = t.bridgeUrgency ?? r?.breakdown?.bridgeUrgency ?? '-';
    const vel = r?.velocityPct !== undefined ? `${r.velocityPct >= 0 ? '+' : ''}${r.velocityPct}%` : '—';
    const safeName = String(t.name || '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
    const safeTb = String(t.firstPrinciples?.trustBoundary || t.glossary || '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
    lines.push(`| ${idx + 1} | **${safeName}** | ${l?.shortName || t.layer} | ${urgency}/100 | #${r?.rank ?? '-'} ${r?.tier || ''} (${vel}) | ${safeTb} |`);
  });

  lines.push('', '## 3. Regulatory Hotspots (FI & Insurance Coverage)', '| Regulatory Anchor | Mapped Controls | Leading High-Urgency Mechanisms |', '| --- | ---: | --- |');
  for (const bucket of REGULATORY_HOTSPOT_BUCKETS) {
    const hits = byUrgency.filter(t => {
      const text = [
        ...(t.forSecurityAnalysts?.frameworks || []),
        ...(t.tags || []),
        t.name,
        t.glossary,
      ].join(' ');
      return bucket.re.test(text);
    });
    const sample = hits.slice(0, 3).map(t => t.name.split('(')[0].trim()).join(', ') || '—';
    lines.push(`| **${bucket.label}** | ${hits.length} | ${sample.replaceAll('|', '\\|')} |`);
  }

  lines.push('', '## 4. Top 5 Board & Audit Committee Questions');
  const boardSource = [];
  const seenIds = new Set();
  for (const t of [...topRisks, ...byUrgency]) {
    if (seenIds.has(t.id)) continue;
    const q = t.forSecurityAnalysts?.questionsForEngineers?.[0];
    if (!q) continue;
    seenIds.add(t.id);
    boardSource.push({ term: t, question: q });
    if (boardSource.length >= 5) break;
  }

  boardSource.forEach(({ term, question }, idx) => {
    const fw = (term.forSecurityAnalysts?.frameworks || []).slice(0, 2).join(', ') || term.layer;
    lines.push(`${idx + 1}. **${term.name.split('(')[0].trim()}** _(${fw})_: ${question}`);
  });

  return {
    filename: 'CISO-BOARD-EXECUTIVE-BRIEF.md',
    mime: 'text/markdown;charset=utf-8',
    content: lines.join('\n') + '\n',
  };
}

export function generateExport(ds, { format = 'glossary-md', layer = 'all', lens = 'both', bookmarks = {} } = {}) {
  if (format === 'audit-csv') {
    return generateAuditMatrixCsv(ds, bookmarks, { layer });
  }
  if (format === 'exec-brief-md') {
    return generateExecutiveBriefMd(ds, bookmarks, { layer });
  }

  const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));
  const layerMap = new Map(ds.layers.map(l => [l.id, l]));
  const terms = ds.terms
    .filter(t => layer === 'all' || t.layer === layer)
    .sort((a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0));

  if (format === 'glossary-md') {
    const lines = [
      `# IT & Security Atlas — Brief Glossary (${terms.length} Terms)`,
      '',
      `> Generated: ${ds.generatedAt} | Filter: ${layer}`,
      '',
      '| Rank | Term | Layer | Brief Glossary | Top Repo |',
      '| ---: | --- | --- | --- | --- |',
    ];
    for (const t of terms) {
      const r = rankMap.get(t.id);
      const l = layerMap.get(t.layer);
      const repo = t.repos?.[0];
      const safeName = String(t.name || '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
      const safeGloss = String(t.glossary || '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
      lines.push(`| #${r?.rank ?? '-'} (${r?.tier ?? ''}) | **${safeName}** | ${l?.shortName || t.layer} | ${safeGloss} | ${repo ? `[${repo.name}](${repo.url})` : '—'} |`);
    }
    return { filename: 'IT-SECURITY-GLOSSARY.md', mime: 'text/markdown', content: lines.join('\n') + '\n' };
  }

  if (format === 'anki-tsv') {
    const cleanTsv = s => String(s ?? '').replace(/[\t\r\n]+/g, ' ').trim();
    const rows = ['#separator:tab', '#html:false', '#tags column:3'];
    for (const t of terms) {
      const front = `[${layerMap.get(t.layer)?.shortName || t.layer}] ${t.name} — What is it, where is its trust boundary, and how do Security & Engineers handle it?`;
      const parts = [
        `GLOSSARY: ${t.glossary}`,
        `TRUST BOUNDARY: ${t.firstPrinciples.trustBoundary}`,
      ];
      if (lens === 'grc') {
        const fws = (t.forSecurityAnalysts?.frameworks || []).join(', ');
        if (fws) parts.push(`FRAMEWORKS: ${fws}`);
        if (t.forSecurityAnalysts?.questionsForEngineers?.[0]) {
          parts.push(`AUDIT QUESTION: ${t.forSecurityAnalysts.questionsForEngineers[0]}`);
        }
      } else {
        if (lens !== 'engineer') parts.push(`SECURITY ANALYST: ${t.forSecurityAnalysts.abuseModes[0]}`);
        if (lens !== 'security') parts.push(`ENGINEER FIX: ${t.forEngineers.securePattern}`);
      }
      const back = cleanTsv(parts.join(' || '));
      const tags = cleanTsv(`${t.layer} ${(t.tags || []).slice(0, 3).join(' ')}`);
      rows.push(`${cleanTsv(front)}\t${back}\t${tags}`);
    }
    return { filename: 'it-security-atlas-anki.tsv', mime: 'text/tab-separated-values', content: rows.join('\n') + '\n' };
  }

  if (format === 'llms-txt') {
    const lines = [
      '# IT & Security Atlas (llms.txt)',
      `> ${ds.meta?.subtitle || 'First-principles IT & Security Knowledge Atlas'}`,
      `> Terms: ${terms.length} | Updated: ${ds.generatedAt}`,
      '',
    ];
    for (const t of terms) {
      const r = rankMap.get(t.id);
      lines.push(`## ${t.name} [rank=#${r?.rank ?? '-'}, score=${r?.composite ?? '-'}, layer=${t.layer}]`);
      lines.push(`- Glossary: ${t.glossary}`);
      lines.push(`- Mental Model: ${t.firstPrinciples.mentalModel}`);
      lines.push(`- Trust Boundary: ${t.firstPrinciples.trustBoundary}`);
      if (lens === 'grc') {
        lines.push(`- Regulatory Frameworks: ${(t.forSecurityAnalysts?.frameworks || []).join(', ') || 'Baseline'}`);
        lines.push(`- Audit Evidence: ${(t.forSecurityAnalysts?.telemetry || []).join('; ')}`);
      } else {
        if (lens !== 'engineer') lines.push(`- Security Lens: ${t.forSecurityAnalysts.attackSurface}`);
        if (lens !== 'security') lines.push(`- Engineer Fix: ${t.forEngineers.securePattern}`);
      }
      lines.push(`- Repos: ${(t.repos || []).map(x => x.url).join(', ')}`);
      lines.push('');
    }
    return { filename: 'llms.txt', mime: 'text/plain', content: lines.join('\n') };
  }

  if (format === 'obsidian-md') {
    const lines = [`# IT & Security Atlas Vault Export (${terms.length} Notes)`, ''];
    for (const t of terms) {
      const prereqs = (t.prerequisites || []).map(id => `[[${id}]]`).join(', ') || 'None';
      const rel = (t.related || []).map(id => `[[${id}]]`).join(', ') || 'None';
      lines.push(`---`, `## [[${t.id}|${t.name}]]`, `#${t.layer} #${t.difficulty}`, '', t.glossary, '');
      lines.push(`- **Trust Boundary:** ${t.firstPrinciples.trustBoundary}`);
      lines.push(`- **Prerequisites:** ${prereqs}`);
      lines.push(`- **Related:** ${rel}`, '');
    }
    return { filename: 'atlas-obsidian-vault.md', mime: 'text/markdown', content: lines.join('\n') };
  }

  // json
  return {
    filename: 'it-security-atlas.json',
    mime: 'application/json',
    content: JSON.stringify({
      generatedAt: ds.generatedAt,
      count: terms.length,
      terms: terms.map(t => ({ ...t, rank: rankMap.get(t.id), trend: ds.trends?.[t.id] || null })),
    }, null, 2),
  };
}

export async function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');
      if (method === 'generate') return generateExport(ds, args);
      if (method === 'auditMatrixCsv') return generateAuditMatrixCsv(ds, args.bookmarks, args);
      if (method === 'executiveBriefMd') return generateExecutiveBriefMd(ds, args.bookmarks, args);
      if (method === 'formats') {
        if (args.includeEnterprise) {
          return ['audit-csv', 'exec-brief-md', 'glossary-md', 'anki-tsv', 'llms-txt', 'obsidian-md', 'json'];
        }
        return ['glossary-md', 'anki-tsv', 'llms-txt', 'obsidian-md', 'json'];
      }
      throw new Error(`Unknown method on export-studio: ${method}`);
    },
    dispose() {},
  };
}
