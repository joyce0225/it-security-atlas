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
    'Control Objective',
    'Trust Boundary',
    'Key Audit Questions',
    'Telemetry Evidence',
    'SOX 404 IPE & Population Test',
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
    const controlObj = t.forEngineers?.securePattern || t.glossary || '';
    const ipeGuidance = `Extract full population from source-of-record (${(t.forSecurityAnalysts?.telemetry?.[0] || 'system audit log').slice(0, 90)}); retain query criteria, run timestamp UTC, SHA-256 hash, and reconcile row count to control total.`;
    const cols = [
      t.id,
      t.name,
      l?.shortName || t.layer,
      r?.rank ?? '',
      urgency,
      (t.forSecurityAnalysts?.frameworks || []).join('; '),
      controlObj,
      t.firstPrinciples?.trustBoundary || '',
      (t.forSecurityAnalysts?.questionsForEngineers || []).join(' | '),
      (t.forSecurityAnalysts?.telemetry || []).join(' | '),
      ipeGuidance,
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

function deterministicUuid(seed, namespace = 'atlas') {
  const str = `${namespace}:${seed}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  let h4 = 0xc2b2ae35;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (c * 31 + i), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (c * 17 + i), 0x27d4eb2f) >>> 0;
  }
  const hex = [h1, h2, h3, h4].map(n => n.toString(16).padStart(8, '0')).join('');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * EU DORA Register of Information (RoI) starter CSV template aligned with ESA ITS B_01–B_07 fields.
 */
export function generateDoraRoiCsv(ds, { layer = 'all' } = {}) {
  const rankMap = new Map((ds.rankings || []).map(r => [r.termId, r]));
  const terms = (ds.terms || [])
    .filter(t => layer === 'all' || t.layer === layer)
    .filter(t => {
      const txt = [t.name, t.glossary, ...(t.tags || []), ...(t.forSecurityAnalysts?.frameworks || [])].join(' ');
      return /\b(dora|tlpt|hkma|mas|apra|pra|sox|swift|pci|mainframe|mft|reinsurance|bordereaux|mqtt|telematics|iot|fix|trading|batch|dfir|forensics|saas|cloud|kms|hsm|dr|backup|third-party)\b/i.test(txt);
    })
    .sort((a, b) => (b.bridgeUrgency ?? 0) - (a.bridgeUrgency ?? 0));

  const headers = [
    'B_01.01_ROI_REF',
    'B_02.01_ICT_CONTROL_OR_SERVICE',
    'B_02.02_ATLAS_LAYER',
    'B_06.01_CRITICAL_OR_IMPORTANT_FUNCTION',
    'FI_URGENCY_SCORE',
    'B_07.01_REGULATORY_CLAUSES',
    'B_05.01_SUBSTITUTABILITY_EXIT_PLAN',
    'B_04.01_AUDIT_RIGHTS_CLAUSE',
    'B_07.02_TLPT_IN_SCOPE',
    'SNAPSHOT_UTC',
  ];

  const rows = [headers.map(escapeCsvCell).join(',')];
  terms.forEach((t, idx) => {
    const urgency = t.bridgeUrgency ?? rankMap.get(t.id)?.breakdown?.bridgeUrgency ?? 80;
    const isCritical = urgency >= 90 ? 'CIF (YES)' : 'ASSESS';
    const fws = (t.forSecurityAnalysts?.frameworks || []).join('; ');
    const exitHint = t.layer === 'compute-execution' ? 'Strangler-Fig / Alternate Region' : t.layer === 'data-storage' ? 'Immutable WORM / PITR Restore' : 'Multi-Vendor Abstraction / Portability';
    const cols = [
      `ROI-${String(idx + 1).padStart(3, '0')}`,
      t.name,
      t.layer,
      isCritical,
      urgency,
      fws || 'EU DORA General ICT Risk',
      `Exit Pattern: ${exitHint}`,
      'Art. 30 Mandatory — Confirm Contract Clause Y/N',
      urgency >= 90 ? 'YES' : 'CONDITIONAL',
      ds.generatedAt || '',
    ];
    rows.push(cols.map(escapeCsvCell).join(','));
  });

  return {
    filename: 'eu-dora-register-of-information-template.csv',
    mime: 'text/csv;charset=utf-8',
    content: rows.join('\n') + '\n',
  };
}

/**
 * NIST OSCAL 1.1.2 Component Definition JSON with valid RFC 4122 hex UUIDs.
 */
export function generateOscalJson(ds, { layer = 'all' } = {}) {
  const terms = (ds.terms || []).filter(t => layer === 'all' || t.layer === layer);
  const byLayer = new Map();
  for (const t of terms) {
    if (!byLayer.has(t.layer)) byLayer.set(t.layer, []);
    byLayer.get(t.layer).push(t);
  }

  const components = [...byLayer.entries()].map(([layerId, list]) => ({
    uuid: deterministicUuid(layerId, 'component'),
    type: 'software',
    title: `IT & Security Atlas — Layer: ${layerId}`,
    description: `${list.length} dual-lens security and engineering mechanisms mapped to FI/Insurance regulatory frameworks.`,
    'control-implementations': [
      {
        uuid: deterministicUuid(layerId, 'control-impl'),
        source: 'https://joyce0225.github.io/it-security-atlas/',
        description: 'Mapped controls referencing HKMA C-RAF 2.0, MAS TRM, EU DORA, HKIA GL20, PCI-DSS v4.0.1, SOX ITGC, SR 11-7 & NIST CSF 2.0.',
        'implemented-requirements': list.map(t => ({
          uuid: deterministicUuid(t.id, 'impl-req'),
          'control-id': t.id,
          description: `${t.name} — ${t.forEngineers?.securePattern || t.glossary}`,
          props: [
            { name: 'fi-urgency', value: String(t.bridgeUrgency ?? 80) },
            { name: 'frameworks', value: (t.forSecurityAnalysts?.frameworks || []).join('; ') },
          ],
          remarks: `Trust boundary: ${t.firstPrinciples?.trustBoundary || ''} | Telemetry: ${(t.forSecurityAnalysts?.telemetry || []).join('; ')}`,
        })),
      },
    ],
  }));

  const doc = {
    'component-definition': {
      uuid: deterministicUuid('it-security-atlas-v3.3', 'component-def'),
      metadata: {
        title: 'IT & Security Atlas — FI & Insurance Control Component Definition',
        'last-modified': ds.generatedAt || new Date().toISOString(),
        version: '3.3.0',
        'oscal-version': '1.1.2',
      },
      components,
    },
  };

  return {
    filename: 'it-security-atlas-oscal-component-def.json',
    mime: 'application/json;charset=utf-8',
    content: JSON.stringify(doc, null, 2) + '\n',
  };
}

/**
 * Independent Model Risk Management (MRM) Validation Checklist (SR 11-7 / UK PRA SS1/23 / MAS FEAT).
 */
export function generateMrmChecklistMd(ds, bookmarks = {}) {
  const bmMap = normalizeBookmarks(bookmarks);
  const aiTerms = (ds.terms || [])
    .filter(t => t.layer === 'ai-agents' || /sr\s*11-7|model\s+risk|\bmrm\b|ifrs\s*17|solvency/i.test(JSON.stringify(t)))
    .sort((a, b) => (b.bridgeUrgency ?? 0) - (a.bridgeUrgency ?? 0))
    .slice(0, 12);

  const lines = [
    '# Independent Model Risk Validation Checklist (SR 11-7 · UK PRA SS1/23 · MAS FEAT)',
    '',
    `> **Snapshot UTC:** ${ds.generatedAt || 'N/A'} | **Controls in Scope:** ${aiTerms.length} High-Urgency AI / Actuarial / MRM Mechanisms`,
    '',
    '## Stage 1 — Model Inventory, Tiering & Conceptual Soundness',
    '- [ ] Model registered in Enterprise Model Inventory with owner, materiality tier (High/Medium/Low), and regulatory scope (SR 11-7 / PRA SS1/23 / EU AI Act).',
    '- [ ] Alternative challenger model / non-AI fallback documented with clear business assumptions and known limitations.',
    '',
    '## Stage 2 — Data Contracts, Lineage & Privacy (IFRS 17 / Solvency II / PDPO / PDPA)',
    '- [ ] Versioned data contracts (schema, range, freshness SLAs) pass CI/CD and quarantine anomalies to DLQ.',
    '- [ ] Training / RAG data verified free of unauthorized PII leakage (k-anonymity / dynamic masking / document-ACL filtering BEFORE LLM context).',
    '',
    '## Stage 3 — Independent Testing, Fairness & Adversarial Red-Teaming',
    '- [ ] Out-of-sample accuracy, calibration, and MAS FEAT bias/fairness tests pass independent 2nd-line validation.',
    '- [ ] Bilingual EN/ZH prompt-injection, indirect tool-poisoning, and quantization regression evals passed (zero unguarded write tools).',
    '',
    '## Stage 4 — Ongoing Monitoring, Drift & Kill-Switch SLA',
    '- [ ] Automated PSI/drift, hallucination, and latency alerts route to on-call + 2nd-line MRM with documented kill-switch authority.',
    '- [ ] Signed AIBOM (model weight SHA-256 + dataset provenance) archived with immutable SOX 404 IPE evidence.',
    '',
    '## Mapped Atlas Control Evidence Queue',
    '| Mechanism | FI Urgency | Status | Validation Question |',
    '| --- | ---: | --- | --- |',
  ];
  for (const t of aiTerms) {
    const q = (t.forSecurityAnalysts?.questionsForEngineers?.[0] || t.firstPrinciples?.trustBoundary || '').replaceAll('|', '\\|').slice(0, 140);
    const st = bmMap[t.id]?.mastery || 'unread';
    lines.push(`| **${t.name.split('(')[0].trim()}** | ${t.bridgeUrgency ?? '-'}/100 | ${st} | ${q} |`);
  }
  return {
    filename: 'MRM-INDEPENDENT-VALIDATION-CHECKLIST.md',
    mime: 'text/markdown;charset=utf-8',
    content: lines.join('\n') + '\n',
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
  if (format === 'dora-roi-csv') {
    return generateDoraRoiCsv(ds, { layer });
  }
  if (format === 'oscal-json') {
    return generateOscalJson(ds, { layer });
  }
  if (format === 'mrm-checklist-md') {
    return generateMrmChecklistMd(ds, bookmarks);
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
      if (method === 'doraRoiCsv') return generateDoraRoiCsv(ds, args);
      if (method === 'oscalJson') return generateOscalJson(ds, args);
      if (method === 'mrmChecklistMd') return generateMrmChecklistMd(ds, args.bookmarks);
      if (method === 'formats') {
        if (args.includeEnterprise) {
          return ['audit-csv', 'exec-brief-md', 'dora-roi-csv', 'oscal-json', 'mrm-checklist-md', 'glossary-md', 'anki-tsv', 'llms-txt', 'obsidian-md', 'json'];
        }
        return ['glossary-md', 'anki-tsv', 'llms-txt', 'obsidian-md', 'json'];
      }
      throw new Error(`Unknown method on export-studio: ${method}`);
    },
    dispose() {},
  };
}
