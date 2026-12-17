/**
 * Browser UI for `export-studio` plugin (`atlasApi: 1`).
 * Self-contained browser exporter (works offline on GitHub Pages AND via Hub backend) + Plugin SDK starter.
 */

function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildExportClient(ds, { format, layer, lens }) {
  const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));
  const layerMap = new Map(ds.layers.map(l => [l.id, l]));
  const terms = ds.terms
    .filter(t => layer === 'all' || t.layer === layer)
    .sort((a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0));

  if (format === 'glossary-md') {
    const lines = [
      `# IT & Security Atlas — Brief Glossary (${terms.length} Terms)`,
      '',
      `| Rank | Term | Layer | Brief Glossary | Top Repo |`,
      `| ---: | --- | --- | --- | --- |`,
    ];
    for (const t of terms) {
      const r = rankMap.get(t.id);
      const l = layerMap.get(t.layer);
      const repo = t.repos?.[0];
      lines.push(`| #${r?.rank ?? '-'} (${r?.tier ?? ''}) | **${t.name}** | ${l?.shortName || t.layer} | ${t.glossary.replaceAll('|', '\\|')} | ${repo ? `[${repo.name}](${repo.url})` : '—'} |`);
    }
    return { filename: 'IT-SECURITY-GLOSSARY.md', mime: 'text/markdown', content: lines.join('\n') + '\n' };
  }

  if (format === 'anki-tsv') {
    const rows = ['#separator:tab', '#html:false', '#tags column:3'];
    for (const t of terms) {
      const front = `[${layerMap.get(t.layer)?.shortName || t.layer}] ${t.name} — Mechanism, Trust Boundary & Fix?`;
      const parts = [`GLOSSARY: ${t.glossary}`, `TRUST BOUNDARY: ${t.firstPrinciples.trustBoundary}`];
      if (lens !== 'engineer') parts.push(`SEC ANALYST: ${t.forSecurityAnalysts.abuseModes[0]}`);
      if (lens !== 'security') parts.push(`ENGINEER FIX: ${t.forEngineers.securePattern}`);
      rows.push(`${front}\t${parts.join(' || ').replaceAll('\t', ' ')}\t${t.layer}`);
    }
    return { filename: 'it-security-atlas-anki.tsv', mime: 'text/tab-separated-values', content: rows.join('\n') + '\n' };
  }

  if (format === 'llms-txt') {
    const lines = [`# IT & Security Atlas (llms.txt)`, `> Terms: ${terms.length} | Updated: ${ds.generatedAt}`, ''];
    for (const t of terms) {
      const r = rankMap.get(t.id);
      lines.push(`## ${t.name} [#${r?.rank ?? '-'} ${r?.tier ?? ''} | ${t.layer}]`);
      lines.push(`- Glossary: ${t.glossary}`);
      lines.push(`- Mental Model: ${t.firstPrinciples.mentalModel}`);
      lines.push(`- Trust Boundary: ${t.firstPrinciples.trustBoundary}`);
      if (lens !== 'engineer') lines.push(`- Security Attack Surface: ${t.forSecurityAnalysts.attackSurface}`);
      if (lens !== 'security') lines.push(`- Engineer Secure Pattern: ${t.forEngineers.securePattern}`);
      lines.push('');
    }
    return { filename: 'llms.txt', mime: 'text/plain', content: lines.join('\n') };
  }

  if (format === 'obsidian-md') {
    const lines = [`# IT & Security Atlas — Obsidian Wikilink Vault (${terms.length} Notes)`, ''];
    for (const t of terms) {
      lines.push(`## [[${t.id}|${t.name}]]`, `#${t.layer} #${t.difficulty}`, '', t.glossary);
      lines.push(`- **Trust Boundary:** ${t.firstPrinciples.trustBoundary}`);
      lines.push(`- **Prerequisites:** ${(t.prerequisites || []).map(x => `[[${x}]]`).join(', ') || 'None'}`);
      lines.push(`- **Related:** ${(t.related || []).map(x => `[[${x}]]`).join(', ') || 'None'}`, '');
    }
    return { filename: 'atlas-obsidian-vault.md', mime: 'text/markdown', content: lines.join('\n') };
  }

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

export function activate() {
  return {
    mount(container, initialContext) {
      const state = {
        dataset: initialContext.dataset,
        lens: initialContext.lens || 'both',
        format: 'glossary-md',
        layer: 'all',
        copied: false,
      };

      const root = document.createElement('div');
      root.className = 'exp-root';
      container.append(root);

      function render() {
        const ds = state.dataset;
        if (!ds) return;
        const output = buildExportClient(ds, state);

        root.innerHTML = `
          <div class="exp-grid">
            <section class="exp-card">
              <div class="exp-head">
                <div>
                  <h3>Portable Knowledge Export Studio</h3>
                  <p class="exp-muted">Export all ${ds.terms.length} terms (or a single layer) into Markdown glossaries, Anki flashcards, Obsidian notes, JSON APIs, or an AI-ready <code>llms.txt</code>.</p>
                </div>
              </div>

              <div class="exp-controls">
                <div class="exp-formats">
                  ${[
                    ['glossary-md', '📖 Brief Glossary (.md)'],
                    ['anki-tsv', '🧠 Anki Flashcards (.tsv)'],
                    ['llms-txt', '🤖 AI Context (llms.txt)'],
                    ['obsidian-md', '💎 Obsidian Vault (.md)'],
                    ['json', '📦 Full JSON API (.json)'],
                  ].map(([id, label]) => `
                    <button class="exp-pill ${state.format === id ? 'is-active' : ''}" data-format="${id}">${label}</button>
                  `).join('')}
                </div>
                <div class="exp-actions">
                  <select class="exp-select">
                    <option value="all">All 7 Layers</option>
                    ${ds.layers.map(l => `<option value="${esc(l.id)}" ${state.layer === l.id ? 'selected' : ''}>${esc(l.shortName)}</option>`).join('')}
                  </select>
                  <button class="exp-btn" data-action="copy">${state.copied ? '✓ Copied!' : 'Copy Output'}</button>
                  <button class="exp-btn primary" data-action="download">Download ${esc(output.filename)}</button>
                </div>
              </div>

              <div class="exp-meta-bar">
                <span>File: <code>${esc(output.filename)}</code></span>
                <span>Size: <code>${(output.content.length / 1024).toFixed(1)} KB</code></span>
                <span>Active Lens: <code>${esc(state.lens)}</code></span>
              </div>
              <pre class="exp-preview"><code>${esc(output.content.slice(0, 8000))}${output.content.length > 8000 ? '\n\n... (preview truncated; click Copy or Download for full output)' : ''}</code></pre>
            </section>

            <aside class="exp-card exp-sdk">
              <h3>Extend With Your Own Plugin (<code>atlasApi: 1</code>)</h3>
              <p class="exp-muted">Every tab in this app is an isolated plugin under <code>plugins/&lt;id&gt;/</code>. Build new sources, CVE enrichers, internal wiki links, or dashboard tabs in 60 seconds:</p>
              <pre class="exp-code"><code># 1. Scaffold a brand-new plugin
npm run create-plugin -- my-cve-radar

# 2. Verify contract, lifecycle & gate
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
            </aside>
          </div>
        `;

        root.querySelectorAll('[data-format]').forEach(btn => {
          btn.addEventListener('click', () => {
            state.format = btn.dataset.format;
            state.copied = false;
            render();
          });
        });

        root.querySelector('.exp-select')?.addEventListener('change', e => {
          state.layer = e.target.value;
          render();
        });

        root.querySelector('[data-action="copy"]')?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(output.content);
            state.copied = true;
            render();
          } catch {
            // fallback ignored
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
          render();
        },
        dispose() {
          root.remove();
        },
      };
    },
  };
}
