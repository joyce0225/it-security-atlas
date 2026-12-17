/**
 * Interactive Terminal Dashboard built with Ink 8 + React 19
 * (directly referencing Javis603/token-monitor's `src/agent/tui/` stack).
 * Uses React.createElement so Node 22 runs it directly with zero build step!
 */

import React, { useState } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import { renderSparkline } from './sparkline.mjs';

const h = React.createElement;

export function AtlasTuiApp({ dataset, plugins }) {
  const { exit } = useApp();
  const [tab, setTab] = useState(0); // 0=Rankings, 1=Explain, 2=News, 3=Plugins
  const [cursor, setCursor] = useState(0);
  const [lens, setLens] = useState('both'); // both | security | engineer

  const rankings = dataset.rankings.slice(0, 35);
  const termMap = new Map(dataset.terms.map(t => [t.id, t]));
  const selectedRank = rankings[cursor] || rankings[0];
  const selectedTerm = termMap.get(selectedRank?.termId);

  useInput((input, key) => {
    if (input === 'q' || (key.ctrl && input === 'c')) exit();
    if (input === '1') setTab(0);
    if (input === '2') setTab(1);
    if (input === '3') setTab(2);
    if (input === '4') setTab(3);
    if (input === 'l') {
      setLens(prev => (prev === 'both' ? 'security' : prev === 'security' ? 'engineer' : 'both'));
    }
    if (key.downArrow || input === 'j') {
      setCursor(c => Math.min(rankings.length - 1, c + 1));
    }
    if (key.upArrow || input === 'k') {
      setCursor(c => Math.max(0, c - 1));
    }
    if (key.return && tab === 0) {
      setTab(1);
    }
  });

  const tabs = ['[1] Heat Rank', '[2] 60s Mechanism', '[3] Live News', '[4] Plugins'];

  return h(Box, { flexDirection: 'column', padding: 1 },
    // Header
    h(Box, { justifyContent: 'space-between', borderStyle: 'round', borderColor: 'cyan', paddingX: 1, marginBottom: 1 },
      h(Text, { bold: true, color: 'cyan' }, `IT & Security Atlas TUI · ${dataset.terms.length} Terms · 7 Layers`),
      h(Text, { color: 'gray' }, `Lens [l]: ${lens.toUpperCase()} | ↑/↓ Move | Enter Detail | q Quit`),
    ),

    // Tab bar
    h(Box, { gap: 2, marginBottom: 1 },
      ...tabs.map((label, idx) =>
        h(Text, { key: label, bold: tab === idx, color: tab === idx ? 'black' : 'cyan', backgroundColor: tab === idx ? 'cyan' : undefined }, ` ${label} `)
      )
    ),

    // Tab 0: Live Heat Rankings
    tab === 0 && h(Box, { flexDirection: 'column' },
      h(Box, { marginBottom: 1 },
        h(Text, { bold: true, color: 'yellow' }, 'RANK  TECHNOLOGY                      TIER       52w TREND            VEL     SCORE'),
      ),
      ...rankings.slice(Math.max(0, cursor - 8), Math.max(18, cursor + 10)).map(r => {
        const isSel = r.termId === selectedRank?.termId;
        const spark = renderSparkline(dataset.trends?.[r.termId]?.timeline, 18);
        const name = r.name.split('(')[0].trim().slice(0, 30).padEnd(31);
        const tier = r.tier.padEnd(10);
        const vel = `${r.velocityPct >= 0 ? '+' : ''}${r.velocityPct}%`.padStart(7);
        const line = `${String('#' + r.rank).padEnd(5)} ${name} ${tier} ${spark.padEnd(20)} ${vel}   ${String(r.composite).padStart(5)}`;
        return h(Text, { key: r.termId, color: isSel ? 'black' : 'white', backgroundColor: isSel ? 'cyan' : undefined, bold: isSel }, line);
      })
    ),

    // Tab 1: 60-Second First-Principles Mechanism Card
    tab === 1 && selectedTerm && h(Box, { flexDirection: 'column', gap: 1, borderStyle: 'single', borderColor: 'blue', padding: 1 },
      h(Text, { bold: true, color: 'cyan' }, `#${selectedRank.rank} ${selectedTerm.name} [${selectedRank.tier} · ${selectedRank.composite}/100]`),
      h(Text, { color: 'white' }, `Glossary: ${selectedTerm.glossary}`),
      h(Text, { color: 'yellow' }, `Mental Model: ${selectedTerm.firstPrinciples.mentalModel}`),
      h(Text, { color: 'magenta' }, `Trust Boundary: ${selectedTerm.firstPrinciples.trustBoundary}`),
      (lens === 'both' || lens === 'security') && h(Box, { flexDirection: 'column' },
        h(Text, { bold: true, color: 'red' }, '🛡 Security Analyst Lens:'),
        h(Text, null, `  • Attack Surface: ${selectedTerm.forSecurityAnalysts.attackSurface}`),
        h(Text, null, `  • Top Abuse: ${selectedTerm.forSecurityAnalysts.abuseModes[0]}`),
      ),
      (lens === 'both' || lens === 'engineer') && h(Box, { flexDirection: 'column' },
        h(Text, { bold: true, color: 'green' }, '🔧 Engineer Fix Lens:'),
        h(Text, null, `  • Secure Pattern: ${selectedTerm.forEngineers.securePattern}`),
        h(Text, null, `  • Top Repo: ${selectedTerm.repos?.[0]?.url || '—'}`),
      ),
    ),

    // Tab 2: Live Ranked News
    tab === 2 && h(Box, { flexDirection: 'column', gap: 0 },
      h(Text, { bold: true, color: 'yellow' }, `Top Live Tech & Security News (${dataset.news.length} tracked)`),
      ...dataset.news.slice(0, 14).map((n, i) =>
        h(Text, { key: n.id || i, color: 'white' },
          `${String(i + 1).padStart(2)}. [${n.source}] ${n.title.slice(0, 74)} (${(n.linkedTerms || []).slice(0, 2).join(', ') || 'general'})`
        )
      )
    ),

    // Tab 3: Installed Plugins
    tab === 3 && h(Box, { flexDirection: 'column', gap: 0 },
      h(Text, { bold: true, color: 'green' }, `Loaded Mono-Plugins (atlasApi: 1)`),
      ...plugins.map(p =>
        h(Text, { key: p.id, color: 'white' },
          `  • ${p.id.padEnd(22)} v${p.manifest.version}  [${p.manifest.kind.padEnd(8)}]  ${p.manifest.name}`
        )
      )
    )
  );
}
