/**
 * Backend for `export-studio` plugin (`atlasApi: 1`).
 * Generates Markdown Glossary, Anki TSV flashcards, Obsidian notes, JSON API, and llms.txt.
 */

export function generateExport(ds, { format = 'glossary-md', layer = 'all', lens = 'both' } = {}) {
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
      if (lens !== 'engineer') parts.push(`SECURITY ANALYST: ${t.forSecurityAnalysts.abuseModes[0]}`);
      if (lens !== 'security') parts.push(`ENGINEER FIX: ${t.forEngineers.securePattern}`);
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
      if (lens !== 'engineer') lines.push(`- Security Lens: ${t.forSecurityAnalysts.attackSurface}`);
      if (lens !== 'security') lines.push(`- Engineer Fix: ${t.forEngineers.securePattern}`);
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
      if (method === 'formats') {
        return ['glossary-md', 'anki-tsv', 'llms-txt', 'obsidian-md', 'json'];
      }
      throw new Error(`Unknown method on export-studio: ${method}`);
    },
    dispose() {},
  };
}
