/**
 * Modular CLI Router (`bin/atlas.mjs`) — inspired by KKKKhazix/agent-autoloop's `cli/` subcommands.
 *
 * Commands:
 *   atlas rank [--layer <id>] [--tier <tier>] [--limit <n>]
 *   atlas explain <term-id-or-query> [--lens both|security|engineer]
 *   atlas trends <term1> [term2...]
 *   atlas search <query>
 *   atlas news [--category all|security|hn|engineering] [--limit <n>]
 *   atlas status
 *   atlas plugins
 *   atlas hub [--port 4173]
 *   atlas tui
 */

import path from 'node:path';
import React from 'react';
import { render } from 'ink';
import { REPO_ROOT, loadAtlasDataset } from '../kernel/model-loader.mjs';
import { searchTerms } from '../kernel/search.mjs';
import { buildKnowledgeGraph } from '../kernel/graph.mjs';
import { discoverPlugins } from '../host/plugin-manager.mjs';
import { startHubServer } from '../host/server.mjs';
import { renderSparkline } from './tui/sparkline.mjs';
import { AtlasTuiApp } from './tui/App.mjs';

function parseFlags(argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

function printHelp() {
  console.log(`IT & Security Atlas CLI (atlasApi: 1)

Usage:
  atlas rank [--layer <id>] [--tier BREAKOUT|SURGING|HOT] [--limit 20]
  atlas explain <term> [--lens both|security|engineer]
  atlas trends <term1> [term2...]
  atlas search <query>
  atlas news [--category all|security|hn|engineering] [--limit 15]
  atlas status
  atlas plugins
  atlas hub [--port 4173]
  atlas tui

Shortcuts via npm:
  npm run tui               Launch interactive Ink 8 terminal dashboard
  npm run hub               Start local-first HTTP + SQLite Hub server
  npm run create-plugin     Scaffold a new atlasApi:1 plugin
  npm run sync:intel        Refresh live Google Trends, HN, RSS & GitHub data
  npm run verify            Run lint + typecheck + tests + plugins + gate`);
}

export async function runCli(argv) {
  const [cmd = 'help', ...rest] = argv;
  const { flags, positionals } = parseFlags(rest);

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (cmd === 'hub') {
    const port = Number(flags.port || process.env.ATLAS_PORT || 4173);
    const hub = await startHubServer({ port });
    console.log(`IT & Security Atlas Hub listening at ${hub.url}`);
    return;
  }

  const ds = await loadAtlasDataset(REPO_ROOT);
  const rankMap = new Map(ds.rankings.map(r => [r.termId, r]));

  if (cmd === 'tui') {
    const { plugins } = await discoverPlugins(path.join(REPO_ROOT, 'plugins'));
    render(React.createElement(AtlasTuiApp, { dataset: ds, plugins }));
    return;
  }

  if (cmd === 'rank') {
    const limit = Number(flags.limit || 20);
    let list = ds.rankings;
    if (flags.layer) list = list.filter(r => r.layer === flags.layer);
    if (flags.tier) list = list.filter(r => r.tier === String(flags.tier).toUpperCase());
    console.log(`\nIT & Security Atlas — Ranked Most Talked-About Technologies (Top ${Math.min(limit, list.length)})\n`);
    console.log('RANK  TECHNOLOGY                       LAYER                 TIER      52w GOOGLE TREND     90d VEL  SCORE');
    console.log('─'.repeat(108));
    for (const r of list.slice(0, limit)) {
      const spark = renderSparkline(ds.trends?.[r.termId]?.timeline, 18);
      const vel = `${r.velocityPct >= 0 ? '+' : ''}${r.velocityPct}%`.padStart(7);
      console.log(
        `${String('#' + r.rank).padEnd(5)} ${r.name.split('(')[0].trim().slice(0, 31).padEnd(32)} ${r.layer.slice(0, 20).padEnd(21)} ${r.tier.padEnd(9)} ${spark.padEnd(20)} ${vel}  ${String(r.composite).padStart(5)}`
      );
    }
    return;
  }

  if (cmd === 'explain') {
    const q = positionals.join(' ');
    if (!q) throw new Error('Specify a term ID or keyword (e.g. `atlas explain mcp`)');
    const exact = ds.terms.find(t => t.id === q.toLowerCase());
    const term = exact || searchTerms(ds.terms, { query: q }, rankMap)[0];
    if (!term) throw new Error(`No term matched "${q}"`);

    const lens = String(flags.lens || 'both');
    const r = rankMap.get(term.id);
    const trend = ds.trends?.[term.id];
    const graph = buildKnowledgeGraph(ds.terms);
    const learningPath = graph.getLearningPath(term.id);

    console.log(`\n=== ${term.name} ===`);
    console.log(`Layer: ${term.layer} | Difficulty: ${term.difficulty} | Heat Rank: #${r?.rank ?? '-'} (${r?.tier ?? '-'}, ${r?.composite ?? '-'}/100)`);
    if (trend) {
      console.log(`Google Trends (52w): ${renderSparkline(trend.timeline, 26)}  vel=${r?.velocityPct >= 0 ? '+' : ''}${r?.velocityPct}%  vol=${r?.relativeVolume}`);
    }
    console.log(`\n[Brief Glossary]\n${term.glossary}`);
    console.log(`\n[First-Principles Mechanism]\n• Why it exists:  ${term.firstPrinciples.whyItExists}\n• How it works:   ${term.firstPrinciples.howItWorks}\n• Mental model:   ${term.firstPrinciples.mentalModel}\n• Trust boundary: ${term.firstPrinciples.trustBoundary}`);

    if (lens === 'both' || lens === 'security') {
      console.log(`\n[🛡️ For Security Analysts]\n• Attack surface: ${term.forSecurityAnalysts.attackSurface}`);
      for (const a of term.forSecurityAnalysts.abuseModes) console.log(`  - Abuse: ${a}`);
      for (const t of term.forSecurityAnalysts.telemetry) console.log(`  - Log:   ${t}`);
      for (const qItem of term.forSecurityAnalysts.questionsForEngineers) console.log(`  - Ask:   ${qItem}`);
    }
    if (lens === 'both' || lens === 'engineer') {
      console.log(`\n[🔧 For IT / Software Engineers]\n• Anti-pattern:   ${term.forEngineers.antiPattern}\n• Secure pattern: ${term.forEngineers.securePattern}`);
      for (const hRule of term.forEngineers.hardeningRules) console.log(`  - Fix: ${hRule}`);
      console.log(`\nSnippet:\n${term.forEngineers.snippet}`);
    }

    console.log(`\n[Verified Repos & Articles]`);
    for (const repo of term.repos) console.log(`  ★ ${repo.name} (${repo.stars ? repo.stars.toLocaleString() + ' stars' : 'GitHub'}) -> ${repo.url}`);
    for (const art of term.articles) console.log(`  📄 ${art.title} -> ${art.url}`);
    console.log(`\n[Prerequisite Path] ${learningPath.map(n => n.id).join(' -> ')}\n`);
    return;
  }

  if (cmd === 'trends') {
    const targets = positionals.length
      ? positionals.map(q => ds.terms.find(t => t.id === q) || searchTerms(ds.terms, { query: q }, rankMap)[0]).filter(Boolean)
      : ds.rankings.slice(0, 10).map(r => ds.terms.find(t => t.id === r.termId));
    console.log('\nGoogle Trends 52-Week Comparison (3-Tier Anchored)\n');
    for (const t of targets) {
      const r = rankMap.get(t.id);
      const tr = ds.trends?.[t.id];
      const spark = renderSparkline(tr?.timeline, 30);
      console.log(`${t.id.padEnd(28)} ${spark}  vel=${String((r?.velocityPct >= 0 ? '+' : '') + r?.velocityPct + '%').padStart(7)}  vol=${String(r?.relativeVolume ?? 0).padStart(5)}  score=${r?.composite}`);
    }
    return;
  }

  if (cmd === 'search') {
    const q = positionals.join(' ');
    const matches = searchTerms(ds.terms, { query: q }, rankMap).slice(0, 15);
    console.log(`\nSearch "${q}" — ${matches.length} results:\n`);
    for (const t of matches) {
      const r = rankMap.get(t.id);
      console.log(`• ${t.id.padEnd(28)} #${String(r?.rank ?? '-').padEnd(3)} [${t.layer}] ${t.name}`);
      console.log(`  ${t.glossary.slice(0, 120)}...`);
    }
    return;
  }

  if (cmd === 'news') {
    const limit = Number(flags.limit || 15);
    const cat = flags.category || 'all';
    const items = (cat === 'all' ? ds.news : ds.news.filter(n => n.category === cat)).slice(0, limit);
    console.log(`\nLive Tech & Security News Pulse (${items.length} shown):\n`);
    items.forEach((n, idx) => {
      console.log(`${String(idx + 1).padStart(2)}. [${n.source}] ${n.title}`);
      console.log(`    ${n.url}  |  terms: ${(n.linkedTerms || []).join(', ') || 'general'}`);
    });
    return;
  }

  if (cmd === 'plugins') {
    const { plugins, invalid } = await discoverPlugins(path.join(REPO_ROOT, 'plugins'));
    console.log(`\nDiscovered ${plugins.length} valid plugins (${invalid.length} invalid):\n`);
    for (const p of plugins) {
      console.log(`• ${p.id.padEnd(24)} v${p.manifest.version}  kind=${p.manifest.kind.padEnd(8)}  labels=[${p.labels.join(', ')}]`);
      console.log(`  ${p.manifest.description}`);
    }
    return;
  }

  if (cmd === 'discover') {
    const cands = ds.candidates?.candidates || [];
    console.log(`\nAuto-Ingestion Candidate Radar (${cands.length} uncovered emerging terms):\n`);
    for (const c of cands) {
      console.log(`• [${String(c.discoveryScore).padStart(3)}] ${c.id.padEnd(30)} (${c.layer}) ★${(c.signals?.topRepoStars || 0).toLocaleString()} — ${c.name}`);
      console.log(`         Promote: npm run ingest:promote -- ${c.id}`);
    }
    return;
  }

  if (cmd === 'status') {
    const { plugins, invalid } = await discoverPlugins(path.join(REPO_ROOT, 'plugins'));
    const liveTrends = Object.values(ds.trends || {}).filter(t => t.source === 'google-trends-live').length;
    console.log(`\nIT & Security Atlas Status`);
    console.log(`  Terms / Layers:       ${ds.terms.length} terms across ${ds.layers.length} layers`);
    console.log(`  Google Trends Live:   ${liveTrends} / ${ds.terms.length} terms`);
    console.log(`  News Items Tracked:   ${ds.news.length}`);
    console.log(`  Ingest Candidates:    ${ds.candidates?.candidateCount ?? 0} queued`);
    console.log(`  Valid Plugins:        ${plugins.length} (${invalid.length} invalid)`);
    console.log(`  Snapshot Timestamp:   ${ds.generatedAt}`);
    console.log(`  Deterministic Gate:   ${ds.gate ? (ds.gate.passed ? 'PASS' : 'FAIL') : 'Not yet run (run npm run test:gate)'}\n`);
    return;
  }

  throw new Error(`Unknown command "${cmd}". Run \`atlas help\`.`);
}
