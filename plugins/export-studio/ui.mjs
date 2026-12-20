/**
 * Browser UI for `export-studio` plugin (`atlasApi: 1`).
 * Enterprise FI/Insurance Audit Workpaper CSV & 90-Second Board/CISO Brief first,
 * plus Portable Knowledge Exports and collapsed Developer SDK scaffolding.
 */

import { generateExport } from './backend.mjs';

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const EXPORT_FORMATS = [
  ['audit-csv', '📋 Audit Matrix (.csv)', 'enterprise'],
  ['exec-brief-md', '🏛️ 90s Board Brief (.md)', 'enterprise'],
  ['dora-roi-csv', '🇪🇺 DORA RoI (.csv)', 'enterprise'],
  ['oscal-json', '🧱 OSCAL 1.1.2 (.json)', 'enterprise'],
  ['mrm-checklist-md', '🧠 MRM Validation (.md)', 'enterprise'],
  ['glossary-md', '📖 Brief Glossary (.md)', 'standard'],
  ['anki-tsv', '🧠 Anki Flashcards (.tsv)', 'standard'],
  ['llms-txt', '🤖 AI Context (llms.txt)', 'standard'],
  ['obsidian-md', '💎 Obsidian Vault (.md)', 'standard'],
  ['json', '📦 Full JSON API (.json)', 'standard'],
];

export function activate() {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        lens: initialContext.lens || 'both',
        bookmarks: initialContext.bookmarks || {},
        format: 'audit-csv',
        layer: 'all',
        copyStatus: 'idle', // 'idle' | 'copied' | 'error'
      };

      const root = document.createElement('div');
      root.className = 'exp-root';
      container.append(root);

      function render() {
        const ds = state.dataset;
        if (!ds) return;
        const output = generateExport(ds, {
          format: state.format,
          layer: state.layer,
          lens: state.lens,
          bookmarks: state.bookmarks,
        });

        const copyLabel = state.copyStatus === 'copied'
          ? '✓ Copied!'
          : state.copyStatus === 'error'
            ? 'Copy unavailable'
            : 'Copy Output';

        const bmVals = Object.values(state.bookmarks || {});
        const masteredCount = bmVals.filter(b => b?.mastery === 'mastered').length;
        const notedCount = bmVals.filter(b => (b?.note || '').trim().length > 0).length;

        root.innerHTML = `
          <div class="exp-stack">
            <section class="exp-card">
              <div class="exp-head">
                <div>
                  <h3>Enterprise Audit &amp; Knowledge Export Studio</h3>
                  <p class="exp-muted">Generate formula-safe SOX 404 / IPE Audit Workpaper CSV Control Matrices (${masteredCount} mastery statuses &amp; ${notedCount} analyst notes), EU DORA Register of Information CSV, NIST OSCAL 1.1.2 JSON, printable PDF Board Briefs, or portable flashcards across all ${ds.terms.length} mechanisms.</p>
                </div>
              </div>

              <div class="exp-controls">
                <div class="exp-formats" role="group" aria-label="Export formats">
                  ${EXPORT_FORMATS.map(([id, label, tier]) => `
                    <button
                      type="button"
                      class="exp-pill ${tier === 'enterprise' ? 'is-enterprise' : ''} ${state.format === id ? 'is-active' : ''}"
                      data-format="${id}"
                    >${label}</button>
                  `).join('')}
                </div>
                <div class="exp-actions">
                  <select class="exp-select" aria-label="Filter export by layer">
                    <option value="all">All ${ds.layers.length} Layers (${ds.terms.length})</option>
                    ${ds.layers.map(l => `<option value="${esc(l.id)}" ${state.layer === l.id ? 'selected' : ''}>${esc(l.shortName)}</option>`).join('')}
                  </select>
                  <button type="button" class="exp-btn" data-action="copy">${copyLabel}</button>
                  <button type="button" class="exp-btn" data-action="print">🖨️ Print / Save PDF</button>
                  <button type="button" class="exp-btn primary" data-action="download">Download ${esc(output.filename)}</button>
                </div>
              </div>

              <div class="exp-meta-bar">
                <span>File: <code>${esc(output.filename)}</code></span>
                <span>Size: <code>${(output.content.length / 1024).toFixed(1)} KB</code></span>
                <span>Active Lens: <code>${esc(state.lens)}</code></span>
                <span>Bookmarks Included: <code>${masteredCount} mastered · ${notedCount} notes</code></span>
              </div>
              <pre class="exp-preview"><code>${esc(output.content.slice(0, 8000))}${output.content.length > 8000 ? '\n\n... (preview truncated; click Copy or Download for full output)' : ''}</code></pre>
            </section>

            <details class="es-dev-details">
              <summary>Developer SDK &amp; CLI Scaffolding (<code>atlasApi: 1</code>)</summary>
              <div class="es-dev-body">
                <p class="exp-muted">Every tab in this app is an isolated plugin under <code>plugins/&lt;id&gt;/</code>. Build new sources, CVE enrichers, internal wiki links, or dashboard tabs in 60 seconds:</p>
                <pre class="exp-code"><code># 1. Scaffold a brand-new plugin
npm run create-plugin -- my-cve-radar

# 2. Verify contract, lifecycle &amp; gate
npm run verify:plugins

# 3. Package as shareable .atlasplugin
npm run package:plugin -- plugins/my-cve-radar</code></pre>
                <h4>Plugin Architecture Axes</h4>
                <ul class="exp-list">
                  <li><strong>Source Plugin</strong> — pull custom trends, Jira tickets, KEV CVEs, or internal RSS into snapshots</li>
                  <li><strong>Enricher Plugin</strong> — attach team owners, Slack channels, or runbook links to Atlas terms</li>
                  <li><strong>UI Surface Plugin</strong> — drop a <code>ui.mjs</code> + <code>panel.css</code> panel right into this shell</li>
                  <li><strong>Exporter Plugin</strong> — emit Confluence pages, Slack digests, or Anki decks automatically</li>
                </ul>
                <p class="exp-muted">See <code>docs/plugins.md</code> and starter templates in <code>examples/plugins/</code>.</p>
              </div>
            </details>
          </div>
        `;

        root.querySelectorAll('[data-format]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.format = btn.dataset.format;
            state.copyStatus = 'idle';
            render();
          });
        });

        root.querySelector('.exp-select')?.addEventListener('change', e => {
          state.layer = e.target.value;
          state.copyStatus = 'idle';
          render();
        });

        root.querySelector('[data-action="copy"]')?.addEventListener('click', async () => {
          try {
            if (!navigator.clipboard?.writeText) {
              throw new Error('Clipboard API unavailable');
            }
            await navigator.clipboard.writeText(output.content);
            state.copyStatus = 'copied';
            render();
          } catch {
            state.copyStatus = 'error';
            render();
          }
        });

        root.querySelector('[data-action="print"]')?.addEventListener('click', () => {
          if (typeof window !== 'undefined' && typeof window.print === 'function') {
            window.print();
          }
        });

        root.querySelector('[data-action="download"]')?.addEventListener('click', () => {
          const blob = new Blob([output.content], { type: output.mime });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = output.filename;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
      }

      render();
      return {
        update(next) {
          state.dataset = next.dataset;
          state.lens = next.lens || state.lens;
          state.bookmarks = next.bookmarks || state.bookmarks;
          render();
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
