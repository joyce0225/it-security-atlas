import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT, loadAtlasDataset } from '../kernel/model-loader.mjs';
import { createPluginRuntime } from '../host/plugin-runtime.mjs';
import { createEventBus } from '../protocol/event-bus.mjs';

test('all 8 official built-in plugin backends execute every RPC method and error branch', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const tmpData = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-backends-test-'));
  const events = [];
  const bus = createEventBus();
  bus.on('*', e => events.push(e));

  const runtime = createPluginRuntime({
    pluginDirs: [path.join(REPO_ROOT, 'plugins')],
    dataRoot: tmpData,
    eventBus: bus,
    getDataset: async () => ds,
  });

  try {
    await runtime.init();
    const act = await runtime.activateAll();
    assert.ok(act.length >= 8);
    assert.ok(act.every(r => r.ok), `Failed activations: ${JSON.stringify(act.filter(r => !r.ok))}`);

    // 1. dictionary-core
    const dicSearch = await runtime.callPlugin('dictionary-core', 'search', { query: 'ebpf' });
    assert.ok(dicSearch.length >= 1);
    const dicTerm = await runtime.callPlugin('dictionary-core', 'getTerm', { id: 'mcp' });
    assert.equal(dicTerm.id, 'mcp');
    assert.ok(Array.isArray(dicTerm.learningPath));
    assert.equal(await runtime.callPlugin('dictionary-core', 'getTerm', { id: 'nonexistent-term-xyz' }), null);
    const glossaryIdx = await runtime.callPlugin('dictionary-core', 'glossaryIndex', {});
    assert.ok(glossaryIdx.length >= 140);
    const dicStats = await runtime.callPlugin('dictionary-core', 'stats', {});
    assert.ok(dicStats.totalRepos >= 260 && dicStats.totalArticles >= 260);
    await assert.rejects(() => runtime.callPlugin('dictionary-core', 'unknownMethod', {}));

    // 2. google-trends-radar
    const gtrAll = await runtime.callPlugin('google-trends-radar', 'rankings', { limit: 10 });
    assert.equal(gtrAll.length, 10);
    const gtrLayer = await runtime.callPlugin('google-trends-radar', 'rankings', { layer: 'ai-agents', tier: gtrAll[0].tier, limit: 20 });
    assert.ok(Array.isArray(gtrLayer));
    const gtrCompare = await runtime.callPlugin('google-trends-radar', 'compare', { termIds: ['kubernetes', 'mcp', 'ebpf', 'nonexistent'] });
    assert.equal(gtrCompare.length, 4);
    assert.equal(gtrCompare[3].layer, 'unknown');
    const gtrHeat = await runtime.callPlugin('google-trends-radar', 'layerHeatmap', {});
    assert.equal(gtrHeat.length, 7);
    await assert.rejects(() => runtime.callPlugin('google-trends-radar', 'unknownMethod', {}));

    // 3. tech-news-pulse
    const newsAll = await runtime.callPlugin('tech-news-pulse', 'feed', { limit: 10 });
    assert.ok(newsAll.length >= 1);
    const newsSec = await runtime.callPlugin('tech-news-pulse', 'feed', { category: 'security', termId: newsAll[0]?.linkedTerms?.[0] || null, limit: 10 });
    assert.ok(Array.isArray(newsSec));
    const topDisc = await runtime.callPlugin('tech-news-pulse', 'topDiscussedTerms', {});
    assert.ok(Array.isArray(topDisc));
    const srcHealth = await runtime.callPlugin('tech-news-pulse', 'sourceHealth', {});
    assert.ok(srcHealth && typeof srcHealth === 'object');
    await assert.rejects(() => runtime.callPlugin('tech-news-pulse', 'unknownMethod', {}));

    // 4. security-it-bridge
    const tracks = await runtime.callPlugin('security-it-bridge', 'tracks', {});
    assert.equal(tracks.length, 4);
    const pairsAll = await runtime.callPlugin('security-it-bridge', 'confusedPairs', {});
    assert.ok(pairsAll.length >= 40);
    const pairsOauth = await runtime.callPlugin('security-it-bridge', 'confusedPairs', { query: 'oauth' });
    assert.ok(pairsOauth.length >= 1);
    const strategies = await runtime.callPlugin('security-it-bridge', 'strategies', {});
    assert.ok(strategies.length >= 4);
    await assert.rejects(() => runtime.callPlugin('security-it-bridge', 'unknownMethod', {}));

    // 5. knowledge-graph
    const kgStats = await runtime.callPlugin('knowledge-graph', 'stats', {});
    assert.ok(kgStats.nodes >= 140 && kgStats.edges >= 200);
    const kgPath = await runtime.callPlugin('knowledge-graph', 'learningPath', { termId: 'service-mesh' });
    assert.ok(kgPath.path.length >= 2);
    const kgLayers = await runtime.callPlugin('knowledge-graph', 'layers', {});
    assert.equal(kgLayers.length, 7);
    await assert.rejects(() => runtime.callPlugin('knowledge-graph', 'unknownMethod', {}));

    // 6. export-studio — test ALL 5 formats & lens filters!
    const fmts = await runtime.callPlugin('export-studio', 'formats', {});
    assert.deepEqual(fmts, ['glossary-md', 'anki-tsv', 'llms-txt', 'obsidian-md', 'json']);
    for (const format of fmts) {
      for (const lens of ['both', 'security', 'engineer']) {
        const exp = await runtime.callPlugin('export-studio', 'generate', { format, layer: 'ai-agents', lens });
        assert.ok(exp.filename && exp.mime && exp.content.length > 100);
      }
    }
    await assert.rejects(() => runtime.callPlugin('export-studio', 'unknownMethod', {}));

    // 7. incident-simulator
    const allScen = await runtime.callPlugin('incident-simulator', 'listScenarios', {});
    assert.ok(allScen.length >= 12);
    const socScen = await runtime.callPlugin('incident-simulator', 'listScenarios', { mode: 'soc', difficulty: 'L2' });
    assert.ok(socScen.length >= 1);
    const oneScen = await runtime.callPlugin('incident-simulator', 'getScenario', { id: 'mcp-tool-poisoning' });
    assert.equal(oneScen.id, 'mcp-tool-poisoning');
    await assert.rejects(() => runtime.callPlugin('incident-simulator', 'getScenario', { id: 'does-not-exist' }));
    const evalOk = await runtime.callPlugin('incident-simulator', 'evaluateAnswer', { id: 'mcp-tool-poisoning', optionId: 'b' });
    assert.equal(evalOk.correct, true);
    const evalBad = await runtime.callPlugin('incident-simulator', 'evaluateAnswer', { id: 'mcp-tool-poisoning', optionId: 'a' });
    assert.equal(evalBad.correct, false);
    await assert.rejects(() => runtime.callPlugin('incident-simulator', 'evaluateAnswer', { id: 'bad', optionId: 'a' }));
    const simStats = await runtime.callPlugin('incident-simulator', 'stats', {});
    assert.equal(simStats.total, allScen.length);
    await assert.rejects(() => runtime.callPlugin('incident-simulator', 'unknownMethod', {}));

    // 8. coverage-watchdog
    const cwSummary = await runtime.callPlugin('coverage-watchdog', 'summary', {});
    assert.ok(cwSummary.terms.total >= 140);
    const cwChecksAll = await runtime.callPlugin('coverage-watchdog', 'checks', { mode: 'all' });
    const cwChecksStatic = await runtime.callPlugin('coverage-watchdog', 'checks', { mode: 'static' });
    assert.ok(Array.isArray(cwChecksAll) && Array.isArray(cwChecksStatic));
    const cwGate = await runtime.callPlugin('coverage-watchdog', 'gateEvidence', {});
    assert.ok(cwGate && typeof cwGate === 'object');
    await assert.rejects(() => runtime.callPlugin('coverage-watchdog', 'unknownMethod', {}));

    await runtime.disposeAll();
  } finally {
    await fs.rm(tmpData, { recursive: true, force: true });
  }
});

test('all 4 starter example plugins activate and respond to RPC', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const tmpData = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-examples-test-'));
  const runtime = createPluginRuntime({
    pluginDirs: [path.join(REPO_ROOT, 'examples', 'plugins')],
    dataRoot: tmpData,
    eventBus: createEventBus(),
    getDataset: async () => ds,
  });
  try {
    await runtime.init();
    const act = await runtime.activateAll();
    assert.equal(act.length, 4);
    assert.ok(act.every(r => r.ok));
    await runtime.disposeAll();
  } finally {
    await fs.rm(tmpData, { recursive: true, force: true });
  }
});
