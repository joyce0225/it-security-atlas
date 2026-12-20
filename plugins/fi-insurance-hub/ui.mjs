/**
 * Browser UI for Official Mono-Plugin #12: `fi-insurance-hub` ("FI & Insurance").
 *
 * Dedicated Financial Institution & Insurance Security Command Center:
 *   - Hero + Quick Stats + 1-click 90-Second Board Brief (MD) & Audit Control Matrix (CSV)
 *   - Sub-view 1: 10 FI & Insurance Practitioner Role Workspaces
 *   - Sub-view 2: 10 Regulatory Frameworks & Mandatory Incident Notification Clocks
 *   - Sub-view 3: Live 100 FI & Insurance Persona Audit (`P001`–`P100`) with v3.3 Remediation Cards
 *
 * Zero `node:*` imports. Zero XSS via `esc()`. Persistent IME-safe filter inputs.
 */

import {
  FI_ROLES,
  REGULATORY_FRAMEWORKS,
  matchTermsForRegulator,
  matchTermsForRole,
  collectFiMappedTerms,
  generateBoardBriefMarkdown,
  generateAuditCsv,
  summarizePersonaAudit,
  matchFixesForPersona,
} from './backend.mjs';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function scoreTone(score) {
  const n = Number(score) || 0;
  if (n >= 7) return 'high';
  if (n >= 5) return 'mid';
  return 'low';
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyTextHonest(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        bookmarks: initialContext.bookmarks || {},
        lens: initialContext.lens || 'both',
        activeSubTab: 'roles', // 'roles' | 'regulators' | 'personas'
        selectedRoleId: FI_ROLES[0].id,
        selectedRegId: REGULATORY_FRAMEWORKS[0].id,
        personaCohort: 'all',
        personaSentiment: 'all', // 'all' | 'enjoyed' | 'skeptics'
        personaQuery: '',
        toast: '',
        toastTone: 'info',
        briefPreviewMd: '',
        briefPreviewTitle: '',
        showAllRoleTerms: false,
        showAllRegTerms: false,
      };

      const root = document.createElement('div');
      root.className = 'fih-root';

      // Build persistent DOM shell ONCE so search inputs NEVER lose focus or break IME composition!
      root.innerHTML = `
        <div class="fih-hero-slot"></div>
        <div class="fih-toast-slot" aria-live="polite"></div>
        <div class="fih-brief-preview-slot"></div>

        <nav class="fih-subtabs" role="tablist" aria-label="FI & Insurance Hub Views">
          <button type="button" role="tab" class="fih-subtab is-active" data-subtab="roles" aria-selected="true">
            🏦 Role Workspaces (10)
          </button>
          <button type="button" role="tab" class="fih-subtab" data-subtab="regulators" aria-selected="false">
            ⚖️ Regulatory Matrix &amp; Clocks (10)
          </button>
          <button type="button" role="tab" class="fih-subtab" data-subtab="personas" aria-selected="false">
            👥 100-Persona Audit (P001–P100)
          </button>
        </nav>

        <section class="fih-panel fih-view-roles" data-panel="roles"></section>
        <section class="fih-panel fih-view-regulators" data-panel="regulators" hidden></section>
        <section class="fih-panel fih-view-personas" data-panel="personas" hidden>
          <div class="fih-persona-summary-slot"></div>
          <div class="fih-persona-controls">
            <input
              type="search"
              class="fih-search"
              data-persona-search
              placeholder="Search P001–P100 by name, title, institution, regulator, quote, or friction..."
              aria-label="Search 100 FI and Insurance personas"
            />
            <select class="fih-select" data-persona-cohort aria-label="Filter by cohort">
              <option value="all">All 10 Cohorts (100)</option>
            </select>
            <div class="fih-seg" role="group" aria-label="Filter by baseline sentiment">
              <button type="button" class="is-active" data-sentiment="all">All</button>
              <button type="button" data-sentiment="enjoyed">Enjoyed</button>
              <button type="button" data-sentiment="skeptics">Skeptics</button>
            </div>
            <span class="fih-count-pill" data-persona-count aria-live="polite"></span>
          </div>
          <div class="fih-persona-grid-slot"></div>
        </section>
      `;

      container.append(root);

      const heroSlot = root.querySelector('.fih-hero-slot');
      const toastSlot = root.querySelector('.fih-toast-slot');
      const briefPreviewSlot = root.querySelector('.fih-brief-preview-slot');
      const rolesPanel = root.querySelector('.fih-view-roles');
      const regsPanel = root.querySelector('.fih-view-regulators');
      const personasPanel = root.querySelector('.fih-view-personas');
      const personaSummarySlot = root.querySelector('.fih-persona-summary-slot');
      const personaControlsEl = root.querySelector('.fih-persona-controls');
      const personaSearchEl = root.querySelector('[data-persona-search]');
      const personaCohortSel = root.querySelector('[data-persona-cohort]');
      const personaCountEl = root.querySelector('[data-persona-count]');
      const personaGridSlot = root.querySelector('.fih-persona-grid-slot');

      function setToast(message, tone = 'info') {
        state.toast = message;
        state.toastTone = tone;
        renderToast();
      }

      function renderToast() {
        if (!state.toast) {
          toastSlot.innerHTML = '';
          return;
        }
        toastSlot.innerHTML = `
          <div class="fih-toast tone-${esc(state.toastTone)}" role="status">
            <span>${esc(state.toast)}</span>
            <button type="button" class="fih-toast-close" data-close-toast aria-label="Dismiss notice">✕</button>
          </div>
        `;
        toastSlot.querySelector('[data-close-toast]')?.addEventListener('click', () => {
          state.toast = '';
          renderToast();
        });
      }

      function mdToExecHtml(md) {
        const lines = String(md || '').split('\n');
        const out = [];
        let inList = false;
        let inTable = false;
        const fmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
        const closeBlocks = () => {
          if (inList) { out.push('</ul>'); inList = false; }
          if (inTable) { out.push('</tbody></table></div>'); inTable = false; }
        };
        for (const raw of lines) {
          const line = raw.trim();
          if (!line) { closeBlocks(); continue; }
          if (line.startsWith('|') && line.endsWith('|')) {
            if (/^\|[\s\-:|]+\|$/.test(line)) continue;
            const cells = line.slice(1, -1).split('|').map(c => c.trim());
            if (!inTable) {
              closeBlocks();
              out.push('<div class="fih-table-wrap"><table class="fih-exec-table"><thead><tr>' + cells.map(c => `<th>${fmt(c)}</th>`).join('') + '</tr></thead><tbody>');
              inTable = true;
            } else {
              out.push('<tr>' + cells.map(c => `<td>${fmt(c)}</td>`).join('') + '</tr>');
            }
            continue;
          }
          if (inTable) { out.push('</tbody></table></div>'); inTable = false; }
          if (line.startsWith('# ')) { closeBlocks(); out.push(`<h2>${fmt(line.slice(2))}</h2>`); continue; }
          if (line.startsWith('## ')) { closeBlocks(); out.push(`<h3>${fmt(line.slice(3))}</h3>`); continue; }
          if (line.startsWith('### ')) { closeBlocks(); out.push(`<h4>${fmt(line.slice(4))}</h4>`); continue; }
          if (line.startsWith('> ')) { closeBlocks(); out.push(`<blockquote class="fih-exec-quote">${fmt(line.slice(2))}</blockquote>`); continue; }
          if (/^[-*]\s+/.test(line)) {
            if (!inList) { out.push('<ul>'); inList = true; }
            out.push(`<li>${fmt(line.replace(/^[-*]\s+/, ''))}</li>`);
            continue;
          }
          closeBlocks();
          out.push(`<p>${fmt(line)}</p>`);
        }
        closeBlocks();
        return out.join('\n');
      }

      function renderBriefPreview() {
        if (!state.briefPreviewMd) {
          briefPreviewSlot.innerHTML = '';
          return;
        }
        briefPreviewSlot.innerHTML = `
          <section class="fih-card fih-preview-card exec-print-sheet">
            <div class="fih-preview-head">
              <div>
                <strong>${esc(state.briefPreviewTitle || '90-Second Board Brief')}</strong>
                <span class="fih-muted"> · Formatted for Board Risk papers, PDF print &amp; Confluence</span>
              </div>
              <div class="fih-preview-actions">
                <button type="button" class="fih-btn" data-print-preview>🖨️ Print / PDF</button>
                <button type="button" class="fih-btn" data-download-preview>⬇ Download .md</button>
                <button type="button" class="fih-btn" data-close-preview>Close Preview</button>
              </div>
            </div>
            <article class="fih-exec-rendered">${mdToExecHtml(state.briefPreviewMd)}</article>
          </section>
        `;
        briefPreviewSlot.querySelector('[data-print-preview]')?.addEventListener('click', () => {
          if (typeof window !== 'undefined' && typeof window.print === 'function') window.print();
        });
        briefPreviewSlot.querySelector('[data-close-preview]')?.addEventListener('click', () => {
          state.briefPreviewMd = '';
          renderBriefPreview();
        });
        briefPreviewSlot.querySelector('[data-download-preview]')?.addEventListener('click', () => {
          downloadFile('fi-board-brief.md', state.briefPreviewMd, 'text/markdown;charset=utf-8');
          setToast('✓ Downloaded fi-board-brief.md', 'pass');
        });
      }

      async function handleCopyBoardBrief(opts = {}, label = '90-Second Board Brief') {
        const md = generateBoardBriefMarkdown(state.dataset, {
          ...opts,
          bookmarks: state.bookmarks,
        });
        const ok = await copyTextHonest(md);
        state.briefPreviewMd = md;
        state.briefPreviewTitle = label;
        renderBriefPreview();
        if (ok) {
          setToast(`✓ ${label} (Markdown) copied to clipboard & preview opened below.`, 'pass');
        } else {
          setToast(`Clipboard restricted in this browser — ${label} opened below for manual copy or download.`, 'warn');
        }
      }

      function handleDownloadAuditCsv(opts = {}, suffix = '') {
        const csv = generateAuditCsv(state.dataset, {
          ...opts,
          bookmarks: state.bookmarks,
        });
        const cleanSuffix = suffix ? `-${suffix}` : '';
        const filename = `fi-audit-control-matrix${cleanSuffix}.csv`;
        downloadFile(filename, csv, 'text/csv;charset=utf-8');
        setToast(`✓ Downloaded ${filename} (RFC-4180 & formula-injection safe).`, 'pass');
      }

      function renderHero() {
        const ds = state.dataset;
        const mappedTerms = collectFiMappedTerms(ds);
        const totalTerms = ds?.terms?.length || 0;
        const auditSummary = summarizePersonaAudit(ds?.personaAudit);
        const bmVals = Object.values(state.bookmarks || {});
        const mastered = bmVals.filter(b => b?.mastery === 'mastered').length;
        const learning = bmVals.filter(b => b?.mastery === 'learning').length;

        const auditBaseline = auditSummary.available
          ? `${auditSummary.baselineAvgScore}/10 → ${auditSummary.remediationPct}% v3.3`
          : '6.22/10 → v3.3 Ready';
        const auditSub = auditSummary.available
          ? `${auditSummary.totalPersonas} FI/Ins personas (${auditSummary.remediatedCount}/${auditSummary.totalPersonas} addressed)`
          : 'Snapshot audit pack optional';

        heroSlot.innerHTML = `
          <section class="fih-hero">
            <div class="fih-hero-top">
              <div class="fih-hero-copy">
                <div class="fih-eyebrow">OFFICIAL MONO-PLUGIN #12 · FINANCIAL INSTITUTION &amp; INSURANCE COMMAND CENTER</div>
                <h2>FI &amp; Insurance Security &amp; Architecture Hub</h2>
                <p>Built directly from our 100-practitioner banking &amp; insurance audit: role-specific security workspaces, 10 mandatory regulatory notification clocks (HKMA 2h, MAS 1h, DORA 4h/72h, HKIA GL20), instant Board Briefs, and audit-safe CSV control matrices.</p>
              </div>
              <div class="fih-hero-actions">
                <button type="button" class="fih-btn-primary" data-hero-copy-brief>📋 Copy 90-Second Board Brief (MD)</button>
                <button type="button" class="fih-btn" data-hero-print-brief>🖨️ Print / Save PDF</button>
                <button type="button" class="fih-btn" data-hero-download-csv>⬇ Download Audit Control Matrix (CSV)</button>
              </div>
            </div>

            <div class="fih-stats-grid">
              <div class="fih-stat-tile">
                <span class="fih-stat-label">FI &amp; Insurance Mapped Terms</span>
                <strong class="fih-stat-val">${esc(mappedTerms.length)} <small>/ ${esc(totalTerms)}</small></strong>
                <span class="fih-stat-sub">Ranked by FI Urgency &amp; clause match</span>
              </div>
              <div class="fih-stat-tile">
                <span class="fih-stat-label">Regulatory Frameworks</span>
                <strong class="fih-stat-val">${esc(REGULATORY_FRAMEWORKS.length)}</strong>
                <span class="fih-stat-sub">HKMA · MAS · DORA · GL20 · PCI · SWIFT · APRA · PRA · AI · SOX</span>
              </div>
              <div class="fih-stat-tile">
                <span class="fih-stat-label">100-Persona Audit → v3.3</span>
                <strong class="fih-stat-val fih-stat-green">${esc(auditBaseline)}</strong>
                <span class="fih-stat-sub">${esc(auditSub)}</span>
              </div>
              <div class="fih-stat-tile">
                <span class="fih-stat-label">Control Mastery Readiness</span>
                <strong class="fih-stat-val">${esc(mastered)} <small>mastered</small></strong>
                <span class="fih-stat-sub">${esc(learning)} learning · 100% client-side &amp; VDI-safe</span>
              </div>
            </div>
          </section>
        `;

        heroSlot.querySelector('[data-hero-copy-brief]')?.addEventListener('click', () => {
          handleCopyBoardBrief({}, '90-Second Enterprise FI & Insurance Board Brief');
        });
        heroSlot.querySelector('[data-hero-print-brief]')?.addEventListener('click', () => {
          state.briefPreviewMd = generateBoardBriefMarkdown(state.dataset, { bookmarks: state.bookmarks });
          state.briefPreviewTitle = '90-Second Enterprise FI & Insurance Board Brief (Print / PDF)';
          renderBriefPreview();
          if (typeof window !== 'undefined' && typeof window.print === 'function') {
            setTimeout(() => window.print(), 80);
          }
        });
        heroSlot.querySelector('[data-hero-download-csv]')?.addEventListener('click', () => {
          handleDownloadAuditCsv({}, 'enterprise-all');
        });
      }

      function renderTermCard(term, extraBadge = '') {
        const bm = state.bookmarks?.[term.id];
        const masteryBadge = bm?.mastery === 'mastered'
          ? '<span class="fih-pill-ok">✓ Mastered</span>'
          : bm?.mastery === 'learning'
            ? '<span class="fih-pill-info">📖 Learning</span>'
            : '';
        const fws = (term.frameworks || []).slice(0, 3);
        return `
          <button type="button" class="fih-term-card" data-open-term="${esc(term.id)}">
            <div class="fih-term-top">
              <strong>${esc(term.name)}</strong>
              <span class="fih-mono fih-urgency">Urgency ${esc(term.bridgeUrgency)}</span>
            </div>
            <p class="fih-term-desc">${esc((term.trustBoundary || term.glossary || '').slice(0, 155))}${(term.trustBoundary || term.glossary || '').length > 155 ? '…' : ''}</p>
            <div class="fih-term-meta">
              <span class="fih-chip">${esc(term.layer)}</span>
              ${term.rank ? `<span class="fih-chip fih-mono">#${esc(term.rank)}</span>` : ''}
              ${extraBadge}
              ${masteryBadge}
              ${fws.map(fw => `<span class="fih-chip fih-chip-fw">${esc(fw)}</span>`).join('')}
            </div>
          </button>
        `;
      }

      function renderRolesView() {
        const role = FI_ROLES.find(r => r.id === state.selectedRoleId) || FI_ROLES[0];
        const matched = matchTermsForRole(state.dataset, role.id);
        const visibleTerms = state.showAllRoleTerms ? matched : matched.slice(0, 12);
        const linkedRegs = (role.regIds || [])
          .map(id => REGULATORY_FRAMEWORKS.find(r => r.id === id))
          .filter(Boolean);

        rolesPanel.innerHTML = `
          <div class="fih-role-pills" role="list" aria-label="10 FI and Insurance Practitioner Roles">
            ${FI_ROLES.map(r => `
              <button
                type="button"
                class="fih-role-pill ${r.id === role.id ? 'is-active' : ''}"
                data-pick-role="${esc(r.id)}"
              >
                <span class="fih-pill-icon">${esc(r.badge)}</span>
                <span>${esc(r.shortTitle)}</span>
              </button>
            `).join('')}
          </div>

          <div class="fih-card fih-role-detail">
            <div class="fih-detail-head">
              <div>
                <div class="fih-eyebrow">PRACTITIONER WORKSPACE · ${esc(role.cohortId.toUpperCase())}</div>
                <h3>${esc(role.badge)} ${esc(role.title)}</h3>
                <p class="fih-lead">${esc(role.painSolved)}</p>
              </div>
              <div class="fih-detail-actions">
                <button type="button" class="fih-btn" data-role-brief>📋 Copy Role Brief (MD)</button>
              </div>
            </div>

            <div class="fih-split-grid">
              <div class="fih-subcard">
                <h4>Recommended Atlas Tabs (1-Click Launch)</h4>
                <div class="fih-nav-row">
                  ${role.recommendedTabs.map(t => `
                    <button type="button" class="fih-nav-btn" data-nav-view="${esc(t.viewId)}">
                      ${esc(t.label)} →
                    </button>
                  `).join('')}
                </div>
                <h4 class="fih-mt">Primary Regulatory Anchors</h4>
                <div class="fih-nav-row">
                  ${linkedRegs.map(reg => `
                    <button type="button" class="fih-reg-chip" data-jump-reg="${esc(reg.id)}">
                      <strong>${esc(reg.code)}</strong>
                      <span class="fih-clock-mini">${esc(reg.notificationClock)}</span>
                    </button>
                  `).join('')}
                </div>
              </div>

              <div class="fih-subcard">
                <h4>Key Audit &amp; Architecture Review Questions</h4>
                <ul class="fih-bullet-list">
                  ${role.auditQuestions.map(q => `<li>${esc(q)}</li>`).join('')}
                </ul>
              </div>
            </div>

            <div class="fih-section-head">
              <div>
                <h4>Top Tailored Mechanisms (${esc(matched.length)} matched)</h4>
                <span class="fih-muted">Click any mechanism card to inspect Trust Boundary, Abuse Modes &amp; Hardening Rules in Dictionary.</span>
              </div>
              ${matched.length > 12 ? `
                <button type="button" class="fih-btn" data-toggle-role-terms>
                  ${state.showAllRoleTerms ? 'Show Top 12' : `Show All ${matched.length}`}
                </button>
              ` : ''}
            </div>

            <div class="fih-terms-grid">
              ${visibleTerms.map(t =>
                renderTermCard(t, t.starter ? '<span class="fih-pill-star">★ Starter</span>' : '')
              ).join('')}
            </div>
          </div>
        `;

        rolesPanel.querySelectorAll('[data-pick-role]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.selectedRoleId = btn.dataset.pickRole;
            state.showAllRoleTerms = false;
            renderRolesView();
          });
        });

        rolesPanel.querySelector('[data-role-brief]')?.addEventListener('click', () => {
          handleCopyBoardBrief({ roleId: role.id }, `90-Second Board Brief — ${role.shortTitle}`);
        });

        rolesPanel.querySelectorAll('[data-nav-view]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate?.(btn.dataset.navView);
          });
        });

        rolesPanel.querySelectorAll('[data-jump-reg]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.selectedRegId = btn.dataset.jumpReg;
            state.showAllRegTerms = false;
            switchSubTab('regulators');
          });
        });

        rolesPanel.querySelector('[data-toggle-role-terms]')?.addEventListener('click', () => {
          state.showAllRoleTerms = !state.showAllRoleTerms;
          renderRolesView();
        });

        rolesPanel.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate?.('dictionary', { termId: btn.dataset.openTerm });
          });
        });
      }

      function renderRegulatorsView() {
        const reg = REGULATORY_FRAMEWORKS.find(r => r.id === state.selectedRegId) || REGULATORY_FRAMEWORKS[0];
        const matched = matchTermsForRegulator(state.dataset, reg.id);
        const visibleTerms = state.showAllRegTerms ? matched : matched.slice(0, 14);

        regsPanel.innerHTML = `
          <div class="fih-reg-grid" role="list" aria-label="10 FI and Insurance Regulatory Frameworks">
            ${REGULATORY_FRAMEWORKS.map(r => `
              <button
                type="button"
                class="fih-reg-card ${r.id === reg.id ? 'is-active' : ''}"
                data-pick-reg="${esc(r.id)}"
              >
                <div class="fih-reg-card-top">
                  <strong>${esc(r.code)}</strong>
                  <span class="fih-clock-badge sev-${esc(r.clockSeverity)}">⏱ ${esc(r.notificationClock)}</span>
                </div>
                <span class="fih-reg-meta">${esc(r.jurisdiction)} · ${esc(r.sector)}</span>
              </button>
            `).join('')}
          </div>

          <div class="fih-card fih-reg-detail">
            <div class="fih-detail-head">
              <div>
                <div class="fih-eyebrow">${esc(reg.jurisdiction.toUpperCase())} · ${esc(reg.sector.toUpperCase())}</div>
                <h3>${esc(reg.name)}</h3>
              </div>
              <div class="fih-detail-actions">
                <button type="button" class="fih-btn-primary" data-reg-brief>📋 Copy ${esc(reg.code)} Brief (MD)</button>
                <button type="button" class="fih-btn" data-reg-csv>⬇ Download ${esc(reg.code)} CSV</button>
              </div>
            </div>

            <div class="fih-clock-banner sev-${esc(reg.clockSeverity)}">
              <div class="fih-clock-banner-title">
                <span>⏱ Mandatory Incident Notification Clock:</span>
                <strong>${esc(reg.notificationClock)}</strong>
              </div>
              <p>${esc(reg.notificationDetail)}</p>
            </div>

            <div class="fih-split-grid">
              <div class="fih-subcard">
                <h4>Statutory Clauses &amp; Control Domains</h4>
                <div class="fih-clause-list">
                  ${reg.clauses.map(c => `
                    <div class="fih-clause-row">
                      <span class="fih-mono fih-clause-ref">${esc(c.ref)}</span>
                      <div>
                        <strong>${esc(c.title)}</strong>
                        <p>${esc(c.controlFocus)}</p>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>

              <div class="fih-subcard">
                <h4>Audit Evidence &amp; Sampling Checks</h4>
                <ul class="fih-bullet-list">
                  ${reg.auditChecks.map(chk => `<li>${esc(chk)}</li>`).join('')}
                </ul>
              </div>
            </div>

            <div class="fih-section-head">
              <div>
                <h4>Mapped Atlas Mechanisms (${esc(matched.length)} controls)</h4>
                <span class="fih-muted">Click any control to jump directly to its first-principles Dictionary card &amp; hardening snippet.</span>
              </div>
              ${matched.length > 14 ? `
                <button type="button" class="fih-btn" data-toggle-reg-terms>
                  ${state.showAllRegTerms ? 'Show Top 14' : `Show All ${matched.length}`}
                </button>
              ` : ''}
            </div>

            <div class="fih-terms-grid">
              ${visibleTerms.map(t =>
                renderTermCard(t, t.priority ? '<span class="fih-pill-star">★ Core Control</span>' : '')
              ).join('')}
            </div>
          </div>
        `;

        regsPanel.querySelectorAll('[data-pick-reg]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.selectedRegId = btn.dataset.pickReg;
            state.showAllRegTerms = false;
            renderRegulatorsView();
          });
        });

        regsPanel.querySelector('[data-reg-brief]')?.addEventListener('click', () => {
          handleCopyBoardBrief({ regId: reg.id }, `90-Second Board Brief — ${reg.code}`);
        });

        regsPanel.querySelector('[data-reg-csv]')?.addEventListener('click', () => {
          handleDownloadAuditCsv({ regId: reg.id }, reg.id);
        });

        regsPanel.querySelector('[data-toggle-reg-terms]')?.addEventListener('click', () => {
          state.showAllRegTerms = !state.showAllRegTerms;
          renderRegulatorsView();
        });

        regsPanel.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate?.('dictionary', { termId: btn.dataset.openTerm });
          });
        });
      }

      let lastCohortSig = '';
      function populatePersonaCohortSelect(summary) {
        const sig = summary.cohorts.map(c => `${c.cohortId}:${c.count}:${c.avgScore}`).join('|');
        if (sig !== lastCohortSig) {
          lastCohortSig = sig;
          const opts = [
            `<option value="all">All ${summary.cohorts.length} Cohorts (${summary.totalPersonas})</option>`,
            ...summary.cohorts.map(c =>
              `<option value="${esc(c.cohortId)}">${esc(c.cohortName)} (${c.avgScore}/10 · ${c.count})</option>`
            ),
          ];
          personaCohortSel.innerHTML = opts.join('');
        }
        personaCohortSel.value = state.personaCohort;
      }

      function renderPersonaSummary() {
        const pa = state.dataset?.personaAudit;
        const summary = summarizePersonaAudit(pa);

        if (!summary.available) {
          personaControlsEl.hidden = true;
          personaSummarySlot.innerHTML = `
            <div class="fih-card fih-empty-audit">
              <h3>100 FI &amp; Insurance Persona Audit Dataset Not Bundled in This Snapshot</h3>
              <p class="fih-muted">Run <code>npm run build:site</code> (which attaches <code>data/snapshots/persona-audit-100.json</code> as <code>dataset.personaAudit</code>) to inspect all 100 practitioner critiques (P001–P100) live in this panel.</p>
            </div>
          `;
          personaGridSlot.innerHTML = '';
          return;
        }

        personaControlsEl.hidden = false;
        populatePersonaCohortSelect(summary);

        // Sync sentiment button active styles & labels with exact counts
        const segBtns = personaControlsEl.querySelectorAll('[data-sentiment]');
        segBtns.forEach(btn => {
          const s = btn.dataset.sentiment;
          btn.classList.toggle('is-active', s === state.personaSentiment);
          if (s === 'all') btn.textContent = `All (${summary.totalPersonas})`;
          else if (s === 'enjoyed') btn.textContent = `Enjoyed (${summary.baselineWouldEnjoy})`;
          else if (s === 'skeptics') btn.textContent = `Skeptics (${summary.skepticsCount})`;
        });

        personaSummarySlot.innerHTML = `
          <div class="fih-card fih-audit-overview">
            <div class="fih-detail-head">
              <div>
                <div class="fih-eyebrow">INDEPENDENT 100-PRACTITIONER ADVERSARIAL AUDIT · P001–P100</div>
                <h3>Baseline ${esc(summary.baselineAvgScore)}/10 (${esc(summary.baselineWouldEnjoy)}% Enjoyed · ${esc(summary.skepticsCount)} Skeptics) → ${esc(summary.remediationPct)}% Shipped Remediation in v3.3</h3>
                <p class="fih-muted">Click any cohort bar below to filter all 100 real-world banking &amp; insurance practitioner reviews and inspect what shipped in v3.3 for each critique.</p>
              </div>
              ${state.personaCohort !== 'all' ? '<button type="button" class="fih-btn" data-reset-cohort>↺ Show All 10 Cohorts</button>' : ''}
            </div>

            <div class="fih-cohort-bars" role="list" aria-label="Cohort baseline score breakdown">
              ${summary.cohorts.map(c => {
                const pct = Math.max(8, Math.min(100, Math.round((c.avgScore / 10) * 100)));
                const tone = scoreTone(c.avgScore);
                const active = state.personaCohort === c.cohortId;
                return `
                  <button
                    type="button"
                    class="fih-cohort-row ${active ? 'is-active' : ''}"
                    data-cohort-bar="${esc(c.cohortId)}"
                  >
                    <span class="fih-cohort-name">${esc(c.cohortName)}</span>
                    <span class="fih-bar-track">
                      <span class="fih-bar-fill tone-${esc(tone)}" style="width: ${pct}%"></span>
                    </span>
                    <span class="fih-mono fih-cohort-score">${esc(c.avgScore.toFixed(1))}/10 · ${esc(c.wouldEnjoyCount)}/${esc(c.count)}</span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        `;

        personaSummarySlot.querySelector('[data-reset-cohort]')?.addEventListener('click', () => {
          state.personaCohort = 'all';
          personaCohortSel.value = 'all';
          renderPersonaSummary();
          renderPersonaGrid();
        });

        personaSummarySlot.querySelectorAll('[data-cohort-bar]').forEach(btn => {
          btn.addEventListener('click', () => {
            const cid = btn.dataset.cohortBar;
            state.personaCohort = state.personaCohort === cid ? 'all' : cid;
            personaCohortSel.value = state.personaCohort;
            renderPersonaSummary();
            renderPersonaGrid();
          });
        });
      }

      function renderPersonaGrid() {
        const pa = state.dataset?.personaAudit;
        if (!pa || !Array.isArray(pa.personas) || pa.personas.length === 0) {
          personaGridSlot.innerHTML = '';
          personaCountEl.textContent = '';
          return;
        }

        const q = state.personaQuery.trim().toLowerCase();
        const filtered = pa.personas.filter(p => {
          if (state.personaCohort !== 'all' && p.cohortId !== state.personaCohort) return false;
          if (state.personaSentiment === 'enjoyed' && !p.wouldEnjoy) return false;
          if (state.personaSentiment === 'skeptics' && p.wouldEnjoy) return false;
          if (!q) return true;
          const hay = [
            p.id,
            p.name,
            p.title,
            p.institutionType,
            p.jurisdiction,
            p.cohortName,
            p.regulatoryAnchor,
            p.comment,
            p.requestedFix,
            ...(p.frictions || []),
            ...(p.missingTerms || []),
          ].join(' ').toLowerCase();
          return hay.includes(q);
        });

        personaCountEl.textContent = `Showing ${filtered.length} of ${pa.personas.length} personas`;

        if (filtered.length === 0) {
          personaGridSlot.innerHTML = `
            <div class="fih-card fih-empty-audit">
              <strong>No personas match "${esc(state.personaQuery)}".</strong>
              <p class="fih-muted">Try clearing the search query or switching back to All Cohorts / All Sentiment.</p>
            </div>
          `;
          return;
        }

        personaGridSlot.innerHTML = `
          <div class="fih-persona-grid">
            ${filtered.map(p => {
              const fixInfo = matchFixesForPersona(p);
              const tone = scoreTone(p.enjoymentScore);
              const primaryFriction = (p.frictions && p.frictions[0]) || p.requestedFix || '';
              return `
                <article class="fih-persona-card" data-persona-id="${esc(p.id)}">
                  <div class="fih-persona-head">
                    <div class="fih-persona-idblock">
                      <span class="fih-mono fih-pid">${esc(p.id)}</span>
                      <div>
                        <h4>${esc(p.name)}</h4>
                        <div class="fih-persona-title">${esc(p.title)}</div>
                      </div>
                    </div>
                    <div class="fih-persona-scores">
                      <span class="fih-score-pill tone-${esc(tone)}">${esc(p.enjoymentScore)}/10</span>
                      <span class="fih-sent-pill ${p.wouldEnjoy ? 'is-enjoy' : 'is-skeptic'}">${p.wouldEnjoy ? 'Enjoyed' : 'Skeptic'}</span>
                    </div>
                  </div>

                  <div class="fih-persona-meta">
                    <span>🏦 ${esc(p.institutionType)}</span>
                    <span>🌏 ${esc(p.jurisdiction)}</span>
                    ${Number.isFinite(p.yearsExperience) ? `<span>· ${esc(p.yearsExperience)}y exp</span>` : ''}
                  </div>

                  ${p.regulatoryAnchor ? `<div class="fih-persona-reg">⚖️ ${esc(p.regulatoryAnchor)}</div>` : ''}

                  <blockquote class="fih-persona-quote">“${esc(p.comment)}”</blockquote>

                  ${primaryFriction ? `
                    <div class="fih-persona-friction">
                      <strong>Top Friction:</strong> ${esc(primaryFriction)}
                    </div>
                  ` : ''}

                  <div class="fih-shipped-box">
                    <div class="fih-shipped-head">✓ Shipped in v3.3 · ${esc(fixInfo.primaryFix?.category || 'Remediation')}</div>
                    <div class="fih-shipped-label">${esc(fixInfo.primaryFix?.label || '')}</div>
                    <p>${esc(fixInfo.primaryFix?.summary || '')}</p>
                    ${fixInfo.matchedFixes.length > 1 ? `
                      <div class="fih-shipped-also">
                        Also shipped: ${fixInfo.matchedFixes.slice(1).map(f => `<span class="fih-chip">${esc(f.category)}</span>`).join(' ')}
                      </div>
                    ` : ''}
                  </div>
                </article>
              `;
            }).join('')}
          </div>
        `;
      }

      function switchSubTab(tabId) {
        state.activeSubTab = tabId;
        root.querySelectorAll('[data-subtab]').forEach(btn => {
          const active = btn.dataset.subtab === tabId;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        rolesPanel.hidden = tabId !== 'roles';
        regsPanel.hidden = tabId !== 'regulators';
        personasPanel.hidden = tabId !== 'personas';

        if (tabId === 'roles') renderRolesView();
        else if (tabId === 'regulators') renderRegulatorsView();
        else if (tabId === 'personas') {
          renderPersonaSummary();
          renderPersonaGrid();
        }
      }

      // Wire persistent controls ONCE (never destroyed on typing!)
      root.querySelectorAll('[data-subtab]').forEach(btn => {
        btn.addEventListener('click', () => switchSubTab(btn.dataset.subtab));
      });

      personaSearchEl.addEventListener('input', e => {
        state.personaQuery = e.target.value;
        renderPersonaGrid();
      });

      personaCohortSel.addEventListener('change', e => {
        state.personaCohort = e.target.value;
        renderPersonaSummary();
        renderPersonaGrid();
      });

      personaControlsEl.querySelectorAll('[data-sentiment]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.personaSentiment = btn.dataset.sentiment;
          personaControlsEl.querySelectorAll('[data-sentiment]').forEach(b =>
            b.classList.toggle('is-active', b.dataset.sentiment === state.personaSentiment)
          );
          renderPersonaGrid();
        });
      });

      // Initial render
      renderHero();
      renderRolesView();

      return {
        update(next) {
          state.dataset = next.dataset || state.dataset;
          state.bookmarks = next.bookmarks || state.bookmarks;
          state.lens = next.lens || state.lens;
          renderHero();
          if (state.activeSubTab === 'roles') renderRolesView();
          else if (state.activeSubTab === 'regulators') renderRegulatorsView();
          else if (state.activeSubTab === 'personas') {
            renderPersonaSummary();
            renderPersonaGrid();
          }
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
