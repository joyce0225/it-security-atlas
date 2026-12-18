import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { PassThrough } from 'node:stream';
import { render } from 'ink';
import { runCli } from '../cli/main.mjs';
import { renderSparkline } from '../cli/tui/sparkline.mjs';
import { AtlasTuiApp } from '../cli/tui/App.mjs';
import { REPO_ROOT, loadAtlasDataset } from '../kernel/model-loader.mjs';
import { discoverPlugins } from '../host/plugin-manager.mjs';
import path from 'node:path';

async function captureCli(argv) {
  const lines = [];
  const orig = console.log;
  console.log = (...args) => lines.push(args.join(' '));
  try {
    await runCli(argv);
    return lines.join('\n');
  } finally {
    console.log = orig;
  }
}

test('renderSparkline handles empty timelines, flat curves, and downsampling', () => {
  assert.equal(renderSparkline(null), '—');
  assert.equal(renderSparkline([{ value: 10 }]), '—');
  const flat = Array.from({ length: 10 }, () => ({ value: 50 }));
  assert.ok(renderSparkline(flat, 10).length >= 8);
  const ramp = Array.from({ length: 52 }, (_, i) => ({ value: i * 2 }));
  const spark = renderSparkline(ramp, 20);
  assert.equal(spark.length, 20);
  assert.equal(spark[0], '▁');
  assert.equal(spark.at(-1), '█');
});

test('CLI commands execute cleanly across help, rank, explain, trends, search, news, plugins, status', async () => {
  const helpOut = await captureCli(['help']);
  assert.match(helpOut, /IT & Security Atlas CLI/);

  const rankOut = await captureCli(['rank', '--layer', 'ai-agents', '--limit', '5']);
  assert.match(rankOut, /Ranked Most Talked-About Technologies/);

  const explainBoth = await captureCli(['explain', 'mcp']);
  assert.match(explainBoth, /For Security Analysts/);
  assert.match(explainBoth, /For IT \/ Software Engineers/);

  const explainSec = await captureCli(['explain', 'kubernetes', '--lens', 'security']);
  assert.match(explainSec, /For Security Analysts/);
  assert.doesNotMatch(explainSec, /For IT \/ Software Engineers/);

  const explainEng = await captureCli(['explain', 'ebpf', '--lens', 'engineer']);
  assert.match(explainEng, /For IT \/ Software Engineers/);

  await assert.rejects(() => captureCli(['explain']));
  await assert.rejects(() => captureCli(['explain', 'zzzz-nonexistent-term-999']));

  const trendsNamed = await captureCli(['trends', 'kubernetes', 'mcp']);
  assert.match(trendsNamed, /Google Trends 52-Week Comparison/);
  const trendsDefault = await captureCli(['trends']);
  assert.match(trendsDefault, /Google Trends 52-Week Comparison/);

  const searchOut = await captureCli(['search', 'oauth']);
  assert.match(searchOut, /Search "oauth"/);

  const newsOut = await captureCli(['news', '--category', 'security', '--limit', '3']);
  assert.match(newsOut, /Live Tech & Security News Pulse/);

  const pluginsOut = await captureCli(['plugins']);
  assert.match(pluginsOut, /Discovered 10 valid plugins/);

  const discoverOut = await captureCli(['discover']);
  assert.match(discoverOut, /Auto-Ingestion Candidate Radar/);

  const statusOut = await captureCli(['status']);
  assert.match(statusOut, /IT & Security Atlas Status/);

  await assert.rejects(() => captureCli(['unknown-subcommand']));
});

test('Ink 8 AtlasTuiApp renders all 4 tabs cleanly in a virtual terminal stream', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const { plugins } = await discoverPlugins(path.join(REPO_ROOT, 'plugins'));
  const stdout = new PassThrough();
  const stdin = new PassThrough();
  stdin.isTTY = true;
  stdin.setRawMode = () => {};
  stdout.columns = 120;
  stdout.rows = 36;

  let output = '';
  stdout.on('data', chunk => { output += chunk.toString('utf8'); });

  const inst = render(React.createElement(AtlasTuiApp, { dataset: ds, plugins }), {
    stdout,
    stdin,
    patchConsole: false,
  });

  // Exercise keyboard navigation across tabs & lens toggle
  await new Promise(r => setTimeout(r, 40));
  stdin.write('j');
  stdin.write('k');
  stdin.write('l');
  stdin.write('l');
  stdin.write('2');
  await new Promise(r => setTimeout(r, 30));
  stdin.write('3');
  await new Promise(r => setTimeout(r, 30));
  stdin.write('4');
  await new Promise(r => setTimeout(r, 30));
  stdin.write('1');
  await new Promise(r => setTimeout(r, 30));
  inst.unmount();

  assert.match(output, /IT & Security Atlas TUI/);
});
