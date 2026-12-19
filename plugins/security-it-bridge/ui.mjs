/**
 * Browser UI for `security-it-bridge` plugin (`atlasApi: 1`).
 * Upgraded v3: 6 tracks (incl. Payments/Open Banking + Insurance PAS/Claims/GRC),
 * zero silent truncation on Confused Pairs with live search + Show All (N) toggle.
 */

const DEFAULT_PAIR_LIMIT = 30;

const TRACKS = [
  {
    id: 'sec-analyst-to-infra',
    badge: '🛡️ Security Analyst → IT Infra',
    title: 'Master Modern Cloud & App Mechanisms in 10 Steps',
    desc: 'Built for SOC, AppSec, and IR analysts who need to dissect Kubernetes, OIDC, Envoy, S3, and CI/CD pipelines rapidly during triage.',
    termIds: ['linux-kernel', 'containers-oci', 'kubernetes', 'reverse-proxy-load-balancer', 'oauth2', 'oidc', 'iam-rbac-abac', 'object-storage-s3', 'cicd-pipelines', 'opentelemetry'],
  },
  {
    id: 'engineer-to-security',
    badge: '🔧 IT Engineer → Security Fixes',
    title: 'Eliminate Root-Cause Security Issues in 10 Patterns',
    desc: 'Built for backend, frontend, and DevOps engineers fixing BOLA, SSRF, XSS, SQLi, secrets, and CVE noise using secure-by-default architecture.',
    termIds: ['rest-openapi', 'browser-security-model', 'relational-sql', 'jwt', 'ssrf-egress-control', 'kms-secrets-vault', 'policy-as-code-opa', 'sast-dast-sca', 'sbom-vex-vuln-mgmt', 'devsecops-paved-roads'],
  },
  {
    id: 'securing-ai-mcp',
    badge: '🤖 2026 Frontier: AI & MCP',
    title: 'Defending LLMs, RAG, MCP Servers & Autonomous Agents',
    desc: 'Understand why attention collapses code/data boundaries and how to defeat Indirect Prompt Injection, MCP Tool Poisoning, and Shadow AI.',
    termIds: ['llm-transformer', 'prompt-injection', 'rag', 'vector-database', 'mcp', 'agentic-workflows', 'ai-gateway-guardrails', 'model-supply-chain', 'ai-red-teaming', 'a2a-multi-agent'],
  },
  {
    id: 'zero-trust-supply-chain',
    badge: '🔐 Architect Track: Zero Trust',
    title: 'Phishing-Resistant Auth, eBPF & Verifiable Supply Chains',
    desc: 'Eliminate static secrets and flat networks with Passkeys, SPIFFE mTLS, Cilium eBPF microsegmentation, SBOMs, SLSA, and Sigstore.',
    termIds: ['passkeys-webauthn', 'ztna', 'mtls', 'spiffe-spire', 'non-human-identity', 'ebpf', 'cni-cilium', 'sbom', 'slsa', 'sigstore'],
  },
  {
    id: 'fi-payments-open-banking',
    badge: '🏦 FI Track: Core Banking & APIs',
    title: '🏦 Payments, Open Banking & Core Rails',
    desc: 'Master FAPI 2.0 sender-constrained OAuth (PAR, PKCE, DPoP, mTLS), FIPS HSM key custody, PCI tokenization, zero-downtime key rotation, and RPO=0 PostgreSQL ledger recovery.',
    termIds: ['oauth-pkce-par-hardening', 'oauth-dpop-sender-constrained', 'mtls', 'hsm-fips-key-custody', 'dlp-tokenization', 'postgresql-wal-pitr', 'zero-downtime-key-rotation', 'threshold-signatures-mpc', 'api-gateway', 'event-streaming-kafka'],
  },
  {
    id: 'insurance-pas-claims-grc',
    badge: '🛡️ Insurance & GRC Track',
    title: '🛡️ Insurance PAS, Claims & GRC Compliance',
    desc: 'Secure Policy Administration Systems (PAS), straight-through claims AI pipelines, BOLA/IDOR object authorization, PII discovery, OSCAL compliance-as-code, and air-gapped ransomware recovery.',
    termIds: ['bola-idor-object-authorization', 'saml', 'oidc', 'data-classification-pii-discovery', 'oscal-compliance-as-code', 'backup-airgap-ransomware-recovery', 'prompt-injection', 'siem-soar', 'ai-gateway-guardrails', 'dspm'],
  },
];

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function collectConfusedPairs(terms) {
  const byId = new Map(terms.map(t => [t.id, t]));
  const seen = new Set();
  const pairs = [];
  for (const t of terms) {
    for (const cw of t.confusedWith || []) {
      const other = byId.get(cw.termId);
      if (!other) continue;
      const key = [t.id, other.id].sort().join('::');
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({ left: t, right: other, distinction: cw.distinction });
    }
  }
  return pairs;
}

export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        bookmarks: initialContext.bookmarks || {},
        pairQuery: '',
        showAllPairs: false,
      };

      const root = document.createElement('div');
      root.className = 'sib-root';
      root.innerHTML = `
        <div class="sib-top-sections"></div>
        <section class="sib-section sib-pairs-card">
          <div class="sib-head">
            <div>
              <h3 class="sib-pairs-title">Commonly Confused Pairs Comparator</h3>
              <p class="sib-muted sib-pairs-sub">Instant disambiguation for the terms engineers and analysts mix up most often (OAuth vs OIDC, WAF vs API Gateway, MCP vs A2A, SBOM vs SLSA...)</p>
            </div>
            <div class="sib-pairs-controls">
              <input type="search" class="sib-search" placeholder="Filter all pairs e.g. OAuth, HSM, WAF, MCP..." aria-label="Search confused pairs" />
              <button type="button" class="sib-toggle-btn" data-toggle-all-pairs="1">Show All</button>
            </div>
          </div>
          <div class="sib-pairs-status"></div>
          <div class="sib-pairs-grid"></div>
          <div class="sib-pairs-footer"></div>
        </section>
      `;
      container.append(root);

      const topEl = root.querySelector('.sib-top-sections');
      const titleEl = root.querySelector('.sib-pairs-title');
      const searchEl = root.querySelector('.sib-search');
      const headerToggleBtn = root.querySelector('[data-toggle-all-pairs]');
      const statusEl = root.querySelector('.sib-pairs-status');
      const pairsGridEl = root.querySelector('.sib-pairs-grid');
      const footerEl = root.querySelector('.sib-pairs-footer');

      searchEl.addEventListener('input', e => {
        state.pairQuery = e.target.value;
        renderPairs();
      });

      headerToggleBtn.addEventListener('click', () => {
        state.showAllPairs = !state.showAllPairs;
        renderPairs();
      });

      function renderTop() {
        const ds = state.dataset;
        if (!ds) return;
        const termMap = new Map(ds.terms.map(t => [t.id, t]));

        topEl.innerHTML = `
          <section class="sib-section">
            <div class="sib-head">
              <div>
                <h3>Role &amp; Sector Fast-Track Bridges (${TRACKS.length} Curated Tracks)</h3>
                <p class="sib-muted">Curated 10-step tracks translating between Security Analysts, Engineers, Payments/Open Banking, and Insurance PAS/GRC teams. Progress tracks against your saved mastery bookmarks.</p>
              </div>
            </div>
            <div class="sib-tracks-grid">
              ${TRACKS.map(track => {
                const doneCount = track.termIds.filter(id => state.bookmarks[id]?.mastery === 'mastered').length;
                const pct = Math.round((doneCount / track.termIds.length) * 100);
                return `<div class="sib-track-card">
                  <div class="sib-track-top">
                    <span class="sib-track-badge">${track.badge}</span>
                    <span class="sib-track-pct">${doneCount}/${track.termIds.length} mastered</span>
                  </div>
                  <h4>${esc(track.title)}</h4>
                  <p class="sib-muted">${esc(track.desc)}</p>
                  <div class="sib-progress"><div style="width:${pct}%"></div></div>
                  <div class="sib-step-pills">
                    ${track.termIds.map((id, idx) => {
                      const t = termMap.get(id);
                      const mastered = state.bookmarks[id]?.mastery === 'mastered';
                      return `<button class="sib-step ${mastered ? 'is-done' : ''}" data-open-term="${esc(id)}">
                        <span>${idx + 1}.</span> ${esc(t?.name?.split('(')[0]?.trim() || id)}
                      </button>`;
                    }).join('')}
                  </div>
                </div>`;
              }).join('')}
            </div>
          </section>

          <section class="sib-section" style="margin-top:18px;">
            <div class="sib-head">
              <div>
                <h3>Six First-Principles Bridge Strategies (LASR-Inspired)</h3>
                <p class="sib-muted">Whenever an incident fires or a new system is designed, walk these 6 questions together across Security and Engineering.</p>
              </div>
            </div>
            <div class="sib-strat-grid">
              ${(ds.strategies || []).map((s, idx) => `
                <div class="sib-strat-card">
                  <span class="sib-strat-num">0${idx + 1}</span>
                  <h4>${esc(s.name)}</h4>
                  <p>${esc(s.prompt)}</p>
                </div>
              `).join('')}
            </div>
          </section>
        `;

        topEl.querySelectorAll('[data-open-term]').forEach(btn => {
          btn.addEventListener('click', () => {
            ctx.navigate?.('dictionary', { termId: btn.dataset.openTerm });
          });
        });
      }

      function renderPairs() {
        const ds = state.dataset;
        if (!ds) return;
        const allPairs = collectConfusedPairs(ds.terms);
        titleEl.textContent = `Commonly Confused Pairs Comparator (${allPairs.length} Curated Contrasts)`;
        const pq = state.pairQuery.toLowerCase().trim();
        const matched = pq
          ? allPairs.filter(p => `${p.left.name} ${p.right.name} ${p.left.id} ${p.right.id} ${p.distinction}`.toLowerCase().includes(pq))
          : allPairs;

        const isSearching = Boolean(pq);
        const visiblePairs = (isSearching || state.showAllPairs)
          ? matched
          : matched.slice(0, DEFAULT_PAIR_LIMIT);

        const hiddenCount = Math.max(0, matched.length - visiblePairs.length);

        headerToggleBtn.style.display = (!isSearching && allPairs.length > DEFAULT_PAIR_LIMIT) ? '' : 'none';
        headerToggleBtn.textContent = state.showAllPairs
          ? `Collapse to ${DEFAULT_PAIR_LIMIT}`
          : `Show All (${allPairs.length})`;
        headerToggleBtn.setAttribute('aria-pressed', String(state.showAllPairs));

        statusEl.textContent = isSearching
          ? `Showing all ${visiblePairs.length} match${visiblePairs.length === 1 ? '' : 'es'} across ${allPairs.length} total confused pairs for "${state.pairQuery.trim()}".`
          : `Showing ${visiblePairs.length} of ${allPairs.length} confused pairs${hiddenCount > 0 ? ` (${hiddenCount} more available — search or click Show All)` : ' (complete list)'}.`;

        if (visiblePairs.length === 0) {
          pairsGridEl.innerHTML = `<div class="sib-empty-pairs">No confused pairs match "<strong>${esc(state.pairQuery.trim())}</strong>". <button type="button" class="sib-inline-clear" data-clear-pair-query="1">Clear filter</button></div>`;
          pairsGridEl.querySelector('[data-clear-pair-query]')?.addEventListener('click', () => {
            state.pairQuery = '';
            searchEl.value = '';
            renderPairs();
          });
        } else {
          pairsGridEl.innerHTML = visiblePairs.map(p => `
            <div class="sib-pair">
              <div class="sib-pair-head">
                <button class="sib-pair-link" data-open-term="${esc(p.left.id)}">${esc(p.left.name.split('(')[0].trim())}</button>
                <span class="sib-vs">vs</span>
                <button class="sib-pair-link" data-open-term="${esc(p.right.id)}">${esc(p.right.name.split('(')[0].trim())}</button>
              </div>
              <p>${esc(p.distinction)}</p>
            </div>
          `).join('');

          pairsGridEl.querySelectorAll('[data-open-term]').forEach(btn => {
            btn.addEventListener('click', () => {
              ctx.navigate?.('dictionary', { termId: btn.dataset.openTerm });
            });
          });
        }

        if (!isSearching && allPairs.length > DEFAULT_PAIR_LIMIT) {
          footerEl.innerHTML = state.showAllPairs
            ? `<button type="button" class="sib-toggle-btn sib-footer-toggle" data-footer-toggle="1">Collapse back to Top ${DEFAULT_PAIR_LIMIT} (${allPairs.length} total)</button>`
            : `<button type="button" class="sib-toggle-btn sib-footer-toggle" data-footer-toggle="1">Show All (${allPairs.length}) Confused Pairs (+${hiddenCount} more)</button>`;
          footerEl.querySelector('[data-footer-toggle]')?.addEventListener('click', () => {
            state.showAllPairs = !state.showAllPairs;
            renderPairs();
          });
        } else {
          footerEl.innerHTML = '';
        }
      }

      renderTop();
      renderPairs();
      return {
        update(next) {
          state.dataset = next.dataset;
          state.bookmarks = next.bookmarks || state.bookmarks;
          renderTop();
          renderPairs();
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
