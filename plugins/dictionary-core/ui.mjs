/**
 * Browser UI for `dictionary-core` plugin (`atlasApi: 1`).
 * Upgraded v3: full-text framework/RFC/snippet search, FI/Insurance Regulatory Anchor filter,
 * Criticality (FI Urgency) sort, 4th GRC/Exec lens, honest Copy Snippet feedback, and mobile scroll-to-detail.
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

function decodeHtmlEntities(str) {
  let out = String(str ?? '');
  if (!out.includes('&')) return out;
  out = out.replace(/&amp;(#\d+;|#x[0-9a-f]+;|[a-z]+;)/gi, '&$1');
  out = out.replace(/&#(\d+);/g, (_, dec) => {
    const cp = Number.parseInt(dec, 10);
    if (cp >= 0x20 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)) {
      return String.fromCodePoint(cp);
    }
    return '';
  });
  out = out.replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
    const cp = Number.parseInt(hex, 16);
    if (cp >= 0x20 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)) {
      return String.fromCodePoint(cp);
    }
    return '';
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

const FRAMEWORK_ANCHORS = [
  { id: 'all', label: 'All Frameworks' },
  { id: 'hkma-mas', label: 'HKMA / MAS' },
  { id: 'dora-tlpt', label: 'EU DORA / TLPT' },
  { id: 'hkia-insurance', label: 'HKIA GL20 / Insurance' },
  { id: 'pci-swift', label: 'PCI-DSS / SWIFT' },
  { id: 'apra-pra', label: 'APRA / PRA' },
  { id: 'sox-iso-nist', label: 'SOX / ISO / NIST' },
  { id: 'pdpo-hipaa-gdpr', label: 'PDPO / HIPAA / GDPR' },
  { id: 'sr11-7-ai', label: 'SR 11-7 / AI Risk' },
];

function matchesFrameworkAnchor(term, anchorId) {
  if (!anchorId || anchorId === 'all') return true;
  const fw = (term.forSecurityAnalysts?.frameworks || []).join(' ');
  const broad = [
    fw,
    ...(term.tags || []),
    term.name,
    term.glossary,
    ...(term.articles || []).map(a => a.title),
  ].join(' ');
  switch (anchorId) {
    case 'hkma-mas':
      return /\b(hkma|c-raf|icast|mas\s*trm|mas\s*feat|monetary authority of singapore|fapi\s*2\.0)\b/i.test(broad)
        || /\bmas\b/i.test(fw);
    case 'dora-tlpt':
      return /\b(eu\s*dora|dora|tlpt|tiber-eu|ict\s+risk|operational\s+resilience|impact\s+tolerances?|cyber\s+resilience\s+act|\bcra\b)\b/i.test(broad);
    case 'hkia-insurance':
      return /\b(hkia|gl\s*20|insurance|insurer|reinsurance|acord|bordereaux|actuarial|underwriting|policy\s+admin|\bpas\b|claims\s+(?:stp|portal|fraud|processing|admin))\b/i.test(broad);
    case 'pci-swift':
      return /\b(pci[-\s]?dss|pci[-\s]?pts|swift|cscf|iso\s*20022|emv|3ds2?|tr-31|fapi|payment\s+hsm|cardholder|fednow|sepa\s+instant|\bfps\b)\b/i.test(broad);
    case 'apra-pra':
      return /\b(apra|cps\s*234|cps\s*230|uk\s+pra|pra\s+ss\d|ss1\/21|ss2\/21|\bfca\b|sheltered\s+harbor)\b/i.test(broad);
    case 'sox-iso-nist':
      return /\b(sox|itgc|segregation\s+of\s+duties|iso\s*\/?\s*iec|iso\s*27001|iso\s*42001|nist|fips|oscal|cnsa|\bcis\b)\b/i.test(broad);
    case 'pdpo-hipaa-gdpr':
      return /\b(pdpo|hipaa|gdpr|ephi|hl7\s*fhir|\bfhir\b|\bpii\b|privacy|de-identification|anonymization|data\s+minimization|personal\s+data)\b/i.test(broad);
    case 'sr11-7-ai':
      return /\b(sr\s*11-7|model\s+risk|\bmrm\b|mas\s*feat|hkma\s*genai|eu\s+ai\s+act|nist\s+ai\s+rmf|iso\/iec\s*42001|owasp\s+llm|owasp\s+agentic|mitre\s+atlas|ai\s+red\s+team)\b/i.test(broad);
    default:
      return true;
  }
}

function getUrgencyMeta(term, rank) {
  const score = Number(term.bridgeUrgency ?? rank?.breakdown?.bridgeUrgency ?? 80);
  if (score >= 92) return { score, label: 'Critical FI Priority', tone: 'critical' };
  if (score >= 85) return { score, label: 'High FI Priority', tone: 'high' };
  return { score, label: 'Baseline Control', tone: 'standard' };
}

function renderGrcBrief(term, rank, { compact = false } = {}) {
  const urgency = getUrgencyMeta(term, rank);
  const frameworks = term.forSecurityAnalysts?.frameworks || [];
  const telemetry = term.forSecurityAnalysts?.telemetry || [];
  const questions = term.forSecurityAnalysts?.questionsForEngineers || [];
  const hardening = (term.forEngineers?.hardeningRules || []).slice(0, 2);
  const businessRisk = `${term.glossary} Failure at the trust boundary (${term.firstPrinciples?.trustBoundary || 'control boundary'}) exposes: ${term.forSecurityAnalysts?.attackSurface || 'core enterprise systems and regulated data'}.`;
  const trimWord = (txt, max) => { const v = String(txt || ""); if (v.length <= max) return v; const cut = v.slice(0, max); const sp = cut.lastIndexOf(" "); return (sp > max * 0.6 ? cut.slice(0, sp) : cut).trimEnd() + "…"; };
  const firstTelemetry = telemetry[0] || `${term.name} audit log`;
  const firstRule = hardening[0] || term.forEngineers?.securePattern || `Enforce ${term.name} control baseline`;
  const pmImpact = urgency.score >= 92
    ? `Tier-1 customer/settlement SLA & statutory incident-notice exposure (1h–4h regulator clock). Acceptance Criteria: Given ${term.name} is deployed, When ${term.forSecurityAnalysts?.abuseModes?.[0] ? 'an abuse attempt occurs' : 'controls fail'}, Then alert/block via "${trimWord(firstTelemetry, 84)}" before launch.`
    : urgency.score >= 85
      ? `High operational or audit-finding risk if bypassed. Acceptance Criteria: Given ${term.name} handles regulated flows, Then verify "${trimWord(firstRule, 96)}" in pre-release UAT.`
      : `Baseline control hygiene. Acceptance Criteria: Confirm "${trimWord(firstRule, 96)}" via automated CI check prior to quarterly review.`;
  const ipeCheck = `Extract full population from "${trimWord(firstTelemetry, 108)}"; retain query filter, UTC run timestamp, SHA-256 hash, and reconcile row count to source-of-record totals.`;

  if (compact) {
    return `
      <section class="dic-grc-callout" aria-label="Regulatory and Executive Risk Callout">
        <div class="dic-grc-callout-top">
          <span class="dic-sec-label" style="margin:0;">⚖️ Regulatory &amp; Executive Risk Brief</span>
          <span class="dic-grc-urgency tone-${urgency.tone}">FI Urgency ${urgency.score}/100 · ${esc(urgency.label)}</span>
        </div>
        <p class="dic-grc-risk">${esc(businessRisk)}</p>
        ${frameworks.length ? `<div class="dic-grc-fw-row">${frameworks.map(f => `<span class="dic-grc-fw-badge">${esc(f)}</span>`).join('')}</div>` : ''}
      </section>
    `;
  }

  return `
    <div class="dic-lens-card lens-grc">
      <div class="dic-grc-head">
        <div class="dic-lens-title">⚖️ Regulatory, Product &amp; Executive Risk Brief (GRC / PM / Audit / Board)</div>
        <span class="dic-grc-urgency tone-${urgency.tone}">FI Urgency ${urgency.score}/100 · ${esc(urgency.label)}</span>
      </div>

      <div class="dic-grc-risk-box">
        <h4>Plain-English Business Risk</h4>
        <p>${esc(businessRisk)}</p>
        <p style="margin-top:6px;"><strong>Customer / Revenue / SLA Impact:</strong> ${esc(pmImpact)}</p>
      </div>

      <div>
        <h4>Mapped Regulatory &amp; Assurance Frameworks</h4>
        <div class="dic-grc-fw-row">
          ${frameworks.length
            ? frameworks.map(f => `<span class="dic-grc-fw-badge">${esc(f)}</span>`).join('')
            : '<span class="dic-grc-fw-badge">General Security Baseline</span>'}
        </div>
      </div>

      <div class="dic-grc-columns">
        <div>
          <h4>Audit Evidence, Telemetry &amp; IPE Completeness</h4>
          <ul>
            ${telemetry.map(x => `<li><strong>Evidence Log:</strong> ${esc(x)}</li>`).join('')}
            ${hardening.map(x => `<li><strong>Control Assertion:</strong> ${esc(x)}</li>`).join('')}
            <li><strong>SOX 404 IPE &amp; Population Test:</strong> ${esc(ipeCheck)}</li>
          </ul>
        </div>
        <div>
          <h4>Management &amp; Engineer Verification Questions</h4>
          <ul class="dic-qs">
            ${questions.map(x => `<li>${esc(x)}</li>`).join('')}
          </ul>
        </div>
      </div>

      <div class="dic-grc-actions">
        <span class="dic-muted">Need workpaper CSVs, DORA Register of Information, OSCAL JSON, or a printable PDF Board brief?</span>
        <button type="button" class="dic-banner-link" data-open-export>Open Audit Export Studio →</button>
      </div>
    </div>
  `;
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
        framework: 'all',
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
            <input type="search" class="dic-search" placeholder="Search terms, PCI-DSS, HKMA, DORA, FAPI, RFC, FIPS..." aria-label="Search dictionary" />
            <select class="dic-select" data-filter="layer" aria-label="Filter by layer"></select>
            <select class="dic-select" data-filter="framework" aria-label="Filter by regulatory framework">
              ${FRAMEWORK_ANCHORS.map(f => `<option value="${esc(f.id)}">${esc(f.label)}</option>`).join('')}
            </select>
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
              <option value="urgency">Sort: Criticality (FI Urgency)</option>
              <option value="velocity">Sort: 90d Velocity</option>
              <option value="alpha">Sort: A → Z</option>
            </select>
          </div>
          <div class="dic-controls-right">
            <span class="dic-mastery-summary" aria-live="polite"></span>
            <div class="dic-mode-toggle">
              <button type="button" class="is-active" data-mode="explorer">Mechanism Explorer</button>
              <button type="button" data-mode="glossary">Brief A–Z Glossary</button>
            </div>
          </div>
        </div>
        <div class="dic-body"></div>
      `;
      container.append(root);

      const searchEl = root.querySelector('.dic-search');
      const layerSel = root.querySelector('[data-filter="layer"]');
      const frameworkSel = root.querySelector('[data-filter="framework"]');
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

      function syncSelectionToFiltered() {
        const filtered = filterTerms();
        if (filtered.length > 0 && !filtered.some(t => t.id === state.selectedId)) {
          state.selectedId = filtered[0].id;
        }
      }

      searchEl.addEventListener('input', e => {
        state.query = e.target.value;
        syncSelectionToFiltered();
        renderBody();
      });
      layerSel.addEventListener('change', e => { state.layer = e.target.value; syncSelectionToFiltered(); renderBody(); });
      frameworkSel.addEventListener('change', e => { state.framework = e.target.value; syncSelectionToFiltered(); renderBody(); });
      diffSel.addEventListener('change', e => { state.difficulty = e.target.value; syncSelectionToFiltered(); renderBody(); });
      masterySel.addEventListener('change', e => { state.masteryFilter = e.target.value; syncSelectionToFiltered(); renderBody(); });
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
        const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
        const list = ds.terms.filter(t => {
          if (state.layer !== 'all' && t.layer !== state.layer) return false;
          if (state.framework !== 'all' && !matchesFrameworkAnchor(t, state.framework)) return false;
          if (state.difficulty !== 'all' && t.difficulty !== state.difficulty) return false;
          if (state.masteryFilter !== 'all') {
            const tm = state.bookmarks[t.id]?.mastery || 'unread';
            if (tm !== state.masteryFilter) return false;
          }
          if (tokens.length > 0) {
            const hay = [
              t.name,
              t.id,
              ...(t.aliases || []),
              ...(t.tags || []),
              t.glossary,
              t.firstPrinciples?.whyItExists,
              t.firstPrinciples?.howItWorks,
              t.firstPrinciples?.mentalModel,
              t.firstPrinciples?.trustBoundary,
              t.forSecurityAnalysts?.attackSurface,
              ...(t.forSecurityAnalysts?.abuseModes || []),
              ...(t.forSecurityAnalysts?.telemetry || []),
              ...(t.forSecurityAnalysts?.frameworks || []),
              ...(t.forSecurityAnalysts?.questionsForEngineers || []),
              ...(t.forEngineers?.hardeningRules || []),
              t.forEngineers?.antiPattern,
              t.forEngineers?.securePattern,
              t.forEngineers?.snippet,
              ...(t.articles || []).map(a => `${a.title || ''} ${a.source || ''}`),
            ].join(' ').toLowerCase();
            const hayNoHyphen = hay.replaceAll('-', ' ');
            const hit = tokens.every(tok => hay.includes(tok) || hayNoHyphen.includes(tok.replaceAll('-', ' ')));
            if (!hit) return false;
          }
          return true;
        });

        list.sort((a, b) => {
          if (state.sortBy === 'alpha') return a.name.localeCompare(b.name);
          if (state.sortBy === 'urgency') {
            const ub = b.bridgeUrgency ?? rankMap.get(b.id)?.breakdown?.bridgeUrgency ?? 0;
            const ua = a.bridgeUrgency ?? rankMap.get(a.id)?.breakdown?.bridgeUrgency ?? 0;
            return ub - ua || (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0);
          }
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
        const showGrcFull = state.lens === 'grc';
        const relatedNews = (ds.news || []).filter(n => (n.linkedTerms || []).includes(term.id)).slice(0, 3);
        const justUpdated = state.lastAction && state.lastAction.termId === term.id ? state.lastAction : null;
        const xpNote = justUpdated?.xpDelta > 0 ? ` · <strong>+${justUpdated.xpDelta} XP earned!</strong>` : '';

        const masteryBanner = mastery === 'mastered'
          ? `<div class="dic-mastery-banner is-mastered" role="status">
              <span>✓ <strong>Mastered</strong>${xpNote} — counted toward Layer Mastery Rings, Daily Quest badges &amp; Study Tracks.</span>
              <button type="button" class="dic-banner-link" data-open-quest>View Mastery Rings →</button>
            </div>`
          : mastery === 'learning'
            ? `<div class="dic-mastery-banner is-learning" role="status">
                <span>📖 <strong>In Learning Queue</strong>${xpNote} — prioritized in your Daily Quest &amp; Spaced-Repetition Flashcards.</span>
                <button type="button" class="dic-banner-link" data-open-quest>Practice Now →</button>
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
                <div><span>FI Urgency</span><strong>${term.bridgeUrgency ?? rank?.breakdown?.bridgeUrgency ?? 0}/100</strong></div>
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
                  <button type="button" class="dic-copy-btn" data-copy-snippet>Copy Snippet</button>
                </div>
                <pre class="dic-code"><code>${esc(term.forEngineers.snippet)}</code></pre>
              </div>` : ''}

              ${showGrcFull ? renderGrcBrief(term, rank, { compact: false }) : ''}
            </section>

            ${state.lens === 'both' ? renderGrcBrief(term, rank, { compact: true }) : ''}

            <section class="dic-note-box">
              <div class="dic-sec-label">Personal Study &amp; Audit Notes (Saved locally / SQLite)</div>
              <div class="dic-note-row">
                <textarea class="dic-note-input" rows="2" placeholder="Add internal repo links, control evidence notes, or audit questions for ${esc(term.name)}...">${esc(noteText)}</textarea>
                <button type="button" class="dic-note-save">Save Note</button>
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
                ${term.prerequisites.map(id => `<button type="button" class="dic-jump" data-select-term="${esc(id)}">${esc(termMap.get(id)?.name || id)}</button>`).join('')}
              </div>` : ''}
              ${term.related?.length ? `
              <div class="dic-link-row">
                <span class="dic-sec-label">Connected Concepts:</span>
                ${term.related.map(id => `<button type="button" class="dic-jump" data-select-term="${esc(id)}">${esc(termMap.get(id)?.name || id)}</button>`).join('')}
              </div>` : ''}
              ${term.confusedWith?.length ? `
              <div class="dic-confused-list">
                <span class="dic-sec-label">Commonly Confused With:</span>
                ${term.confusedWith.map(cw => `
                  <div class="dic-confused-item">
                    <button type="button" class="dic-jump" data-select-term="${esc(cw.termId)}">vs ${esc(termMap.get(cw.termId)?.name || cw.termId)}</button>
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
                  <strong>${esc(decodeHtmlEntities(n.title))}</strong>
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
                const urgency = t.bridgeUrgency ?? r?.breakdown?.bridgeUrgency ?? 0;
                const indicator = bm?.mastery === 'mastered'
                  ? '<span class="dic-done" title="Mastered">✓</span>'
                  : bm?.mastery === 'learning'
                    ? '<span class="dic-learning" title="Learning">📖</span>'
                    : '';
                return `<button type="button" class="dic-item ${t.id === state.selectedId ? 'is-selected' : ''}" data-select-term="${esc(t.id)}">
                  <div class="dic-item-top">
                    <span class="dic-item-dot" style="background:${l?.colorDark || '#5b9dff'}"></span>
                    <strong>${esc(t.name)}</strong>
                    ${indicator}
                  </div>
                  <div class="dic-item-sub">
                    <span>#${r?.rank ?? '-'} · ${state.sortBy === 'urgency' ? `FI ${urgency}/100` : (r?.tier || '')}</span>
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
            if (typeof window !== 'undefined' && window.innerWidth <= 900) {
              const detailEl = bodyEl.querySelector('.dic-detail-pane') || bodyEl.querySelector('.dic-detail');
              detailEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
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

        bodyEl.querySelectorAll('[data-open-export]').forEach(btn => {
          btn.addEventListener('click', () => ctx.navigate?.('export'));
        });

        const copyBtn = bodyEl.querySelector('[data-copy-snippet]');
        copyBtn?.addEventListener('click', async () => {
          try {
            if (!navigator.clipboard?.writeText) {
              throw new Error('Clipboard API unavailable');
            }
            await navigator.clipboard.writeText(selectedTerm?.forEngineers?.snippet || '');
            copyBtn.textContent = 'Copied ✓';
            setTimeout(() => { copyBtn.textContent = 'Copy Snippet'; }, 1400);
          } catch {
            copyBtn.textContent = 'Copy unavailable';
            setTimeout(() => { copyBtn.textContent = 'Copy Snippet'; }, 1800);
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
