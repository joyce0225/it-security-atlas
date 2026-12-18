#!/usr/bin/env node
/**
 * LASR-Inspired Model Artifact Generator (`npm run build:model`)
 * Directly inspired by Nextron-Labs/LASR's `tools/build.py`.
 *
 * Reads single-source-of-truth `model/atlas.json` + `model/terms/*.json` (+ optional `data/snapshots/v1.json`)
 * and deterministically generates:
 *   1. `layers/<layer>/banner-dark.svg` & `banner-light.svg` (7 layers × 2 themes)
 *   2. `layers/<layer>/README.md` (browsable GitHub pages per layer with live rank, brief glossary & repos)
 *   3. `poster/atlas-poster-dark.svg` & `poster/atlas-poster-light.svg` (visual 7-layer × 105-term architecture posters!)
 *   4. `docs/architecture.svg` (clean vector architecture diagram matching agent-autoloop's visual style!)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { REPO_ROOT, loadAtlasDataset } from '../kernel/model-loader.mjs';

function escXml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function renderLayerBannerSvg(layer, count, theme) {
  const isDark = theme === 'dark';
  const bg = isDark ? '#0b0e14' : '#f8fafc';
  const card = isDark ? '#141923' : '#ffffff';
  const stroke = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)';
  const fg = isDark ? '#f4f8ff' : '#0f172a';
  const muted = isDark ? '#9aa7b8' : '#475569';
  const accent = isDark ? layer.colorDark : layer.colorLight;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="220" viewBox="0 0 1200 220" role="img" aria-label="${escXml(layer.name)}">
  <defs>
    <linearGradient id="g-${layer.id}-${theme}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${bg}" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="220" rx="16" fill="${bg}"/>
  <rect x="1" y="1" width="1198" height="218" rx="15" fill="url(#g-${layer.id}-${theme})" stroke="${stroke}"/>
  <rect x="0" y="0" width="8" height="220" rx="4" fill="${accent}"/>
  <rect x="44" y="34" width="122" height="28" rx="7" fill="${card}" stroke="${accent}" stroke-opacity="0.5"/>
  <text x="105" y="52" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" font-weight="700" fill="${accent}">LAYER 0${layer.order} · ${count} TERMS</text>
  <text x="44" y="106" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="34" font-weight="800" fill="${fg}">${escXml(layer.name)}</text>
  <text x="44" y="142" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="16" fill="${muted}">${escXml(layer.coreQuestion)}</text>
  <text x="44" y="178" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="13" fill="${accent}">Primary failure mode: ${escXml(layer.primaryFailureMode)}</text>
</svg>
`;
}

function renderPosterSvg(ds, theme) {
  const isDark = theme === 'dark';
  const bg = isDark ? '#07080b' : '#f8fafc';
  const panel = isDark ? '#12161f' : '#ffffff';
  const border = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)';
  const fg = isDark ? '#f4f8ff' : '#0f172a';
  const muted = isDark ? '#9aa7b8' : '#475569';
  const pillBg = isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9';

  const W = 1600;
  const headerH = 148;
  const maxLayerTerms = Math.max(
    30,
    ...ds.layers.map(l => ds.terms.filter(t => t.layer === l.id).length)
  );
  const rowsPerBand = Math.ceil(maxLayerTerms / 5);
  const bandH = 34 + rowsPerBand * 38;
  const gap = 14;
  const footerH = 74;
  const H = headerH + ds.layers.length * (bandH + gap) + footerH;
  const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));

  const bands = ds.layers.map((layer, idx) => {
    const y = headerH + idx * (bandH + gap);
    const accent = isDark ? layer.colorDark : layer.colorLight;
    const terms = ds.terms
      .filter(t => t.layer === layer.id)
      .sort((a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0));

    // Render auto-sized rows x 5 columns of crisp term chips so every promoted mechanism appears
    const chips = terms.map((t, i) => {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const cx = 390 + col * 234;
      const cy = y + 18 + row * 38;
      const label = t.name.split('(')[0].trim().slice(0, 24);
      const r = rankMap.get(t.id);
      return `<g>
        <rect x="${cx}" y="${cy}" width="224" height="30" rx="7" fill="${pillBg}" stroke="${accent}" stroke-opacity="0.35"/>
        <text x="${cx + 10}" y="${cy + 19}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="12" font-weight="600" fill="${fg}">${escXml(label)}</text>
        <text x="${cx + 214}" y="${cy + 19}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, monospace" font-size="10.5" fill="${accent}">#${r?.rank ?? '-'}</text>
      </g>`;
    }).join('\n');

    return `<g>
      <rect x="40" y="${y}" width="${W - 80}" height="${bandH}" rx="14" fill="${panel}" stroke="${border}"/>
      <rect x="40" y="${y}" width="8" height="${bandH}" rx="4" fill="${accent}"/>
      <text x="66" y="${y + 34}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11.5" font-weight="700" fill="${accent}">LAYER 0${layer.order} · ${terms.length} TERMS</text>
      <text x="66" y="${y + 62}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="19" font-weight="800" fill="${fg}">${escXml(layer.shortName)}</text>
      <text x="66" y="${y + 92}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="12" fill="${muted}">${escXml(layer.covers.slice(0, 48))}</text>
      <text x="66" y="${y + 110}" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="12" fill="${muted}">${escXml(layer.covers.slice(48, 96))}</text>
      <text x="66" y="${y + 146}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="11" fill="${accent}">Fails: ${escXml(layer.primaryFailureMode.slice(0, 44))}...</text>
      ${chips}
    </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="IT &amp; Security Atlas Poster">
  <rect width="${W}" height="${H}" fill="${bg}"/>
  <text x="44" y="58" font-family="ui-monospace, SFMono-Regular, monospace" font-size="13" font-weight="700" fill="${isDark ? '#22d3ee' : '#0369a1'}">FIRST-PRINCIPLES IT &amp; SECURITY KNOWLEDGE ATLAS · ${ds.terms.length} MECHANISMS · 7 LAYERS</text>
  <text x="44" y="102" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="36" font-weight="800" fill="${fg}">Bridging Security Analysts &amp; Software Engineers</text>
  <text x="44" y="128" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="15" fill="${muted}">Every security breach is a broken assumption inside an IT mechanism. Numbers (#1–#${ds.terms.length}) show live Google Trends + Community Heat Rank.</text>
  ${bands}
  <text x="44" y="${H - 28}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12" fill="${muted}">Generated deterministically from model/atlas.json · github.com/joyce0225/it-security-atlas · MIT License</text>
</svg>
`;
}

function renderArchitectureSvg(termCount = 215) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="572" viewBox="0 0 1200 572" role="img" aria-label="IT &amp; Security Atlas Mono-Plugin Architecture">
  <defs>
    <linearGradient id="accentGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#22d3ee"/>
      <stop offset="100%" stop-color="#5b9dff"/>
    </linearGradient>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#5b9dff"/>
    </marker>
  </defs>
  <rect width="1200" height="572" rx="18" fill="#07080b"/>
  <rect x="1" y="1" width="1198" height="570" rx="17" fill="none" stroke="rgba(255,255,255,0.12)"/>

  <text x="40" y="46" font-family="ui-monospace, SFMono-Regular, monospace" font-size="12" font-weight="700" fill="#22d3ee">MONO-PLUGIN HARNESS ARCHITECTURE (atlasApi: 1 · v3.1)</text>
  <text x="40" y="76" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif" font-size="24" font-weight="800" fill="#f4f8ff">Single-Source Model + Zero-Dep Kernel + 11 Swappable Plugins + Socratic Mind</text>

  <!-- Column 1: Single Source & Live Sources -->
  <rect x="40" y="110" width="245" height="192" rx="12" fill="#12161f" stroke="#a78bfa" stroke-opacity="0.55"/>
  <text x="58" y="138" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#a78bfa">1. DECLARATIVE MODEL (LASR)</text>
  <text x="58" y="164" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#f4f8ff">model/atlas.json</text>
  <text x="58" y="186" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• 7 First-Principles Layers</text>
  <text x="58" y="206" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• ${termCount} Dual-Lens Terms</text>
  <text x="58" y="226" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• 336+ Verified GitHub Repos</text>
  <text x="58" y="246" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• 393+ Verified Articles</text>
  <text x="58" y="266" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• Generates layers/ &amp; poster/</text>

  <rect x="40" y="324" width="245" height="202" rx="12" fill="#12161f" stroke="#fb923c" stroke-opacity="0.55"/>
  <text x="58" y="352" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#fb923c">2. SCALABLE SYNC &amp; INGEST</text>
  <text x="58" y="378" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#f4f8ff">6h Rolling + Open Discovery</text>
  <text x="58" y="400" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• Google Trends (Budget Queue)</text>
  <text x="58" y="420" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• 48h GitHub / 12h HN TTL Cache</text>
  <text x="58" y="440" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• Open-World Term Auto-Ingest</text>
  <text x="58" y="460" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• workflow_run Pages Auto-Deploy</text>
  <text x="58" y="480" font-family="system-ui, sans-serif" font-size="12" fill="#9aa7b8">• scripts/autoloop-runner.mjs</text>

  <!-- Column 2: Zero-Dep Kernel & Protocol -->
  <rect x="345" y="110" width="250" height="416" rx="12" fill="#12161f" stroke="url(#accentGrad)" stroke-width="1.6"/>
  <text x="365" y="138" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#22d3ee">3. ZERO-DEP KERNEL &amp; HOST</text>
  <text x="365" y="166" font-family="system-ui, sans-serif" font-size="14" font-weight="700" fill="#f4f8ff">kernel/ + protocol/ + host/</text>
  <rect x="365" y="182" width="210" height="48" rx="8" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
  <text x="377" y="203" font-family="ui-monospace, monospace" font-size="11.5" fill="#f4f8ff">schema · ranking · graph</text>
  <text x="377" y="220" font-family="system-ui, sans-serif" font-size="11" fill="#9aa7b8">Benchmark-Detrended Heat Engine</text>

  <rect x="365" y="242" width="210" height="48" rx="8" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
  <text x="377" y="263" font-family="ui-monospace, monospace" font-size="11.5" fill="#f4f8ff">node:sqlite (DatabaseSync)</text>
  <text x="377" y="280" font-family="system-ui, sans-serif" font-size="11" fill="#9aa7b8">Bookmarks, Notes &amp; Quest XP</text>

  <rect x="365" y="302" width="210" height="48" rx="8" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
  <text x="377" y="323" font-family="ui-monospace, monospace" font-size="11.5" fill="#f4f8ff">protocol/plugin-contract</text>
  <text x="377" y="340" font-family="system-ui, sans-serif" font-size="11" fill="#9aa7b8">atlasApi: 1 Validator &amp; Bus</text>

  <rect x="365" y="362" width="210" height="48" rx="8" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
  <text x="377" y="383" font-family="ui-monospace, monospace" font-size="11.5" fill="#f4f8ff">host/server.mjs (HTTP+SSE)</text>
  <text x="377" y="400" font-family="system-ui, sans-serif" font-size="11" fill="#9aa7b8">Hardened Headers + Local RPC</text>

  <rect x="365" y="424" width="210" height="82" rx="8" fill="rgba(52,211,153,0.1)" stroke="rgba(52,211,153,0.4)"/>
  <text x="377" y="446" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#34d399">Deterministic Gate + Self-Audit</text>
  <text x="377" y="465" font-family="system-ui, sans-serif" font-size="11" fill="#9aa7b8">lint · tsc · c8 · security · edge</text>
  <text x="377" y="483" font-family="system-ui, sans-serif" font-size="11" fill="#9aa7b8">Playwright 4-Viewport + A11y</text>

  <!-- Column 3: 11 Swappable Plugins -->
  <rect x="655" y="110" width="245" height="416" rx="12" fill="#12161f" stroke="#34d399" stroke-opacity="0.55"/>
  <text x="673" y="136" font-family="ui-monospace, monospace" font-size="11.5" font-weight="700" fill="#34d399">4. MONO-PLUGINS (11 + SDK)</text>
  <text x="673" y="156" font-family="system-ui, sans-serif" font-size="11" fill="#9aa7b8">manifest.json + backend + ui + css</text>
  <g font-family="ui-monospace, monospace" font-size="11" fill="#f4f8ff">
    <rect x="673" y="166" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="183">🔥 google-trends-radar</text>
    <rect x="673" y="196" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="213">🎯 daily-quest (Streak/SM-2)</text>
    <rect x="673" y="226" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="243">📖 dictionary-core (Dual-Lens)</text>
    <rect x="673" y="256" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="273">📡 tech-news-pulse</text>
    <rect x="673" y="286" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="303">🌉 security-it-bridge</text>
    <rect x="673" y="316" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="333">🕸️ knowledge-graph</text>
    <rect x="673" y="346" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="363">🚨 incident-simulator</text>
    <rect x="673" y="376" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="393">🧪 security-playground (Lab)</text>
    <rect x="673" y="406" width="209" height="26" rx="6" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.1)"/>
    <text x="683" y="423">🩺 coverage-watchdog</text>
    <rect x="673" y="436" width="209" height="26" rx="6" fill="rgba(167,139,250,0.14)" stroke="rgba(167,139,250,0.45)"/>
    <text x="683" y="453">🧠 socratic-tutor (Dojo)</text>
    <rect x="673" y="466" width="209" height="44" rx="6" fill="rgba(34,211,238,0.1)" stroke="rgba(34,211,238,0.4)"/>
    <text x="683" y="484">📦 export-studio + YOURS</text>
    <text x="683" y="500" font-size="10" fill="#22d3ee">npm run create-plugin</text>
  </g>

  <!-- Column 4: Delivery Surfaces -->
  <rect x="950" y="110" width="210" height="126" rx="12" fill="#12161f" stroke="#38bdf8" stroke-opacity="0.55"/>
  <text x="968" y="138" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#38bdf8">WEB APP (React 19)</text>
  <text x="968" y="162" font-family="system-ui, sans-serif" font-size="12" fill="#f4f8ff">site/ → _site/</text>
  <text x="968" y="182" font-family="system-ui, sans-serif" font-size="11.5" fill="#9aa7b8">GitHub Pages + Local Hub</text>
  <text x="968" y="200" font-family="system-ui, sans-serif" font-size="11.5" fill="#9aa7b8">Live Browser Plugin Host</text>

  <rect x="950" y="252" width="210" height="126" rx="12" fill="#12161f" stroke="#fbbf24" stroke-opacity="0.55"/>
  <text x="968" y="280" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#fbbf24">CLI &amp; INK 8 TUI</text>
  <text x="968" y="304" font-family="system-ui, sans-serif" font-size="12" fill="#f4f8ff">bin/atlas.mjs + cli/</text>
  <text x="968" y="324" font-family="system-ui, sans-serif" font-size="11.5" fill="#9aa7b8">explain · rank · trends</text>
  <text x="968" y="342" font-family="system-ui, sans-serif" font-size="11.5" fill="#9aa7b8">Interactive Terminal UI</text>

  <rect x="950" y="394" width="210" height="132" rx="12" fill="#12161f" stroke="#f472b6" stroke-opacity="0.55"/>
  <text x="968" y="422" font-family="ui-monospace, monospace" font-size="11" font-weight="700" fill="#f472b6">AI AGENTS &amp; EXPORTS</text>
  <text x="968" y="446" font-family="system-ui, sans-serif" font-size="12" fill="#f4f8ff">skills/ + examples/recipes/</text>
  <text x="968" y="466" font-family="system-ui, sans-serif" font-size="11.5" fill="#9aa7b8">socratic-tutor · SKILL.md</text>
  <text x="968" y="484" font-family="system-ui, sans-serif" font-size="11.5" fill="#9aa7b8">llms.txt · Anki · Obsidian</text>

  <!-- Connectors -->
  <line x1="285" y1="206" x2="342" y2="242" stroke="#5b9dff" stroke-width="1.8" marker-end="url(#arrow)"/>
  <line x1="285" y1="424" x2="342" y2="372" stroke="#5b9dff" stroke-width="1.8" marker-end="url(#arrow)"/>
  <line x1="595" y1="318" x2="652" y2="318" stroke="#5b9dff" stroke-width="1.8" marker-end="url(#arrow)"/>
  <line x1="900" y1="230" x2="947" y2="174" stroke="#5b9dff" stroke-width="1.8" marker-end="url(#arrow)"/>
  <line x1="900" y1="318" x2="947" y2="318" stroke="#5b9dff" stroke-width="1.8" marker-end="url(#arrow)"/>
  <line x1="900" y1="406" x2="947" y2="460" stroke="#5b9dff" stroke-width="1.8" marker-end="url(#arrow)"/>
</svg>
`;
}

async function main() {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));

  // 1. Generate per-layer README.md + dark/light banners (LASR pattern!)
  for (const layer of ds.layers) {
    const dir = path.join(REPO_ROOT, 'layers', layer.id);
    await fs.mkdir(dir, { recursive: true });
    const layerTerms = ds.terms
      .filter(t => t.layer === layer.id)
      .sort((a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0));

    await fs.writeFile(path.join(dir, 'banner-dark.svg'), renderLayerBannerSvg(layer, layerTerms.length, 'dark'), 'utf8');
    await fs.writeFile(path.join(dir, 'banner-light.svg'), renderLayerBannerSvg(layer, layerTerms.length, 'light'), 'utf8');

    const md = [
      `<picture>`,
      `  <source media="(prefers-color-scheme: dark)" srcset="./banner-dark.svg">`,
      `  <source media="(prefers-color-scheme: light)" srcset="./banner-light.svg">`,
      `  <img alt="${layer.name}" src="./banner-dark.svg">`,
      `</picture>`,
      '',
      `# Layer 0${layer.order}: ${layer.name}`,
      '',
      `> **Core Question:** ${layer.coreQuestion}  `,
      `> **Primary Failure Mode:** ${layer.primaryFailureMode}`,
      '',
      `## Brief Glossary & Ranked Mechanisms (${layerTerms.length} Terms)`,
      '',
      '| Rank | Term | Tier | Brief Glossary | Trust Boundary | Top Repo |',
      '| ---: | --- | --- | --- | --- | --- |',
      ...layerTerms.map(t => {
        const r = rankMap.get(t.id);
        const repo = t.repos?.[0];
        return `| #${r?.rank ?? '-'} | **${t.name}** | \`${r?.tier ?? '-'}\` | ${t.glossary.replaceAll('|', '\\|')} | ${t.firstPrinciples.trustBoundary.replaceAll('|', '\\|')} | ${repo ? `[${repo.name}](${repo.url})` : '—'} |`;
      }),
      '',
      '---',
      '',
      '*Generated deterministically from [`model/terms/' + layer.id + '.json`](../../model/terms/' + layer.id + '.json) via `npm run build:model`.*',
      '',
    ].join('\n');

    await fs.writeFile(path.join(dir, 'README.md'), md, 'utf8');
  }

  // 2. Generate Dark & Light Posters (LASR pattern!)
  const posterDir = path.join(REPO_ROOT, 'poster');
  await fs.mkdir(posterDir, { recursive: true });
  await fs.writeFile(path.join(posterDir, 'atlas-poster-dark.svg'), renderPosterSvg(ds, 'dark'), 'utf8');
  await fs.writeFile(path.join(posterDir, 'atlas-poster-light.svg'), renderPosterSvg(ds, 'light'), 'utf8');

  // 3. Generate Architecture Diagram SVG (agent-autoloop pattern!)
  const docsDir = path.join(REPO_ROOT, 'docs');
  await fs.mkdir(docsDir, { recursive: true });
  await fs.writeFile(path.join(docsDir, 'architecture.svg'), renderArchitectureSvg(ds.terms.length), 'utf8');

  // 4. Generate root GLOSSARY.md brief reference table!
  const allSorted = [...ds.terms].sort((a, b) => a.name.localeCompare(b.name));
  const glossaryMd = [
    `# IT & Security Atlas — Complete Brief Glossary (A–Z, ${allSorted.length} Terms)`,
    '',
    `> Auto-generated from \`model/terms/*.json\` and live Google Trends rankings (\`${ds.generatedAt.slice(0, 10)}\`).`,
    '',
    '| Term | Layer | Heat Rank | Brief Glossary | Example Repo |',
    '| --- | --- | ---: | --- | --- |',
    ...allSorted.map(t => {
      const r = rankMap.get(t.id);
      const repo = t.repos?.[0];
      return `| **${t.name}** | \`${t.layer}\` | #${r?.rank ?? '-'} (${r?.tier ?? '-'}) | ${t.glossary.replaceAll('|', '\\|')} | ${repo ? `[${repo.name}](${repo.url})` : '—'} |`;
    }),
    '',
  ].join('\n');
  await fs.writeFile(path.join(REPO_ROOT, 'GLOSSARY.md'), glossaryMd, 'utf8');

  console.log(`[build:model] Generated ${ds.layers.length} layer pages + 14 SVG banners + 2 SVG posters + docs/architecture.svg + GLOSSARY.md`);
}

main().catch(err => {
  console.error('[build:model] Failed:', err);
  process.exit(1);
});
