/**
 * Browser UI for `security-it-bridge` plugin (`atlasApi: 1`).
 * Upgraded v2: IME-safe persistent search input for Confused Pairs comparator.
 */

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
      };

      const root = document.createElement('div');
      root.className = 'sib-root';
      root.innerHTML = `
        <div class="sib-top-sections"></div>
        <section class="sib-section sib-pairs-card">
          <div class="sib-head">
            <div>
              <h3 class="sib-pairs-title">Commonly Confused Pairs Comparator</h3>
              <p class="sib-muted">Instant disambiguation for the terms engineers and analysts mix up most often (OAuth vs OIDC, WAF vs API Gateway, MCP vs A2A, SBOM vs SLSA...)</p>
            </div>
            <input type="search" class="sib-search" placeholder="Search e.g. OAuth, WAF, MCP, Docker..." aria-label="Search confused pairs" />
          </div>
          <div class="sib-pairs-grid"></div>
        </section>
      `;
      container.append(root);

      const topEl = root.querySelector('.sib-top-sections');
      const titleEl = root.querySelector('.sib-pairs-title');
      const searchEl = root.querySelector('.sib-search');
      const pairsGridEl = root.querySelector('.sib-pairs-grid');

      searchEl.addEventListener('input', e => {
        state.pairQuery = e.target.value;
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
                <h3>Role-Based Fast-Track Bridges</h3>
                <p class="sib-muted">Curated 10-step tracks translating between Security Analysts and Software/Infra Engineers. Progress tracks against your saved mastery bookmarks.</p>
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
        const pairs = pq
          ? allPairs.filter(p => `${p.left.name} ${p.right.name} ${p.distinction}`.toLowerCase().includes(pq))
          : allPairs;

        pairsGridEl.innerHTML = pairs.slice(0, 48).map(p => `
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
