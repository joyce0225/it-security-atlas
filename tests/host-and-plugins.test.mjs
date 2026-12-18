import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAtlasStore } from '../kernel/store.mjs';
import { validatePluginManifest } from '../protocol/plugin-contract.mjs';
import { createEventBus } from '../protocol/event-bus.mjs';
import { createPluginRuntime } from '../host/plugin-runtime.mjs';
import { packagePlugin } from '../host/plugin-packager.mjs';
import { startHubServer } from '../host/server.mjs';
import { REPO_ROOT } from '../kernel/model-loader.mjs';

test('node:sqlite store persists snapshots, bookmarks, plugin state, and run audit log', () => {
  const store = createAtlasStore(':memory:');
  try {
    const snapId = store.saveSnapshot({ generatedAt: '2026-12-17T00:00:00Z', terms: [{ id: 'mcp' }], news: [] });
    assert.ok(snapId >= 1);
    assert.equal(store.getLatestSnapshot().termCount, 1);

    store.upsertBookmark('mcp', { mastery: 'mastered', note: 'Pinned schemas!' });
    const bms = store.listBookmarks();
    assert.equal(bms.length, 1);
    assert.equal(bms[0].mastery, 'mastered');

    store.setPluginState('google-trends-radar', { enabled: false, settings: { geo: 'HK' }, lastStatus: 'disabled' });
    assert.equal(store.getPluginState('google-trends-radar').enabled, false);
    assert.equal(store.getPluginState('google-trends-radar').settings.geo, 'HK');

    store.recordRun({ kind: 'verify', status: 'ok', summary: 'All green', durationMs: 42 });
    assert.equal(store.listRuns(5)[0].kind, 'verify');
  } finally {
    store.close();
  }
});

test('validatePluginManifest blocks path traversal and enforces files declaration', () => {
  const bad = validatePluginManifest({
    atlasApi: 1,
    id: 'bad-plugin',
    name: 'Bad Plugin',
    version: '1.0.0',
    description: 'Attempts path traversal',
    kind: 'surface',
    ui: '../secret.mjs',
    files: ['../secret.mjs'],
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(e => e.includes('unsafe path')));
});

test('event bus isolates listener errors without crashing dispatch', async () => {
  const caught = [];
  const bus = createEventBus({ onError: err => caught.push(err.message) });
  let secondRan = false;
  bus.on('test:evt', () => { throw new Error('boom'); });
  bus.on('test:evt', () => { secondRan = true; });
  await bus.emit('test:evt', { x: 1 });
  assert.equal(secondRan, true);
  assert.deepEqual(caught, ['boom']);
});

test('plugin runtime + packager + local HTTP hub work end-to-end', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-hub-test-'));
  let hub;
  try {
    // Test packager
    const pkgOut = path.join(tmpDir, 'export-studio.atlasplugin');
    const pkg = await packagePlugin(path.join(REPO_ROOT, 'plugins', 'export-studio'), pkgOut);
    assert.equal(pkg.id, 'export-studio');
    const bundle = JSON.parse(await fs.readFile(pkgOut, 'utf8'));
    assert.equal(bundle.format, 'atlasplugin-v1');
    assert.ok(bundle.checksums['manifest.json']);

    // Test local Hub server on ephemeral port 0 with self-contained static fixture
    const tmpSite = path.join(tmpDir, 'site');
    await fs.mkdir(tmpSite, { recursive: true });
    await fs.writeFile(path.join(tmpSite, 'index.html'), '<!doctype html><html><head><title>Atlas</title></head><body></body></html>', 'utf8');
    hub = await startHubServer({
      port: 0,
      host: '127.0.0.1',
      dataDir: tmpDir,
      dbPath: path.join(tmpDir, 'test.db'),
      siteDir: tmpSite,
    });

    const health = await (await fetch(`${hub.url}/api/health`)).json();
    assert.equal(health.ok, true);
    assert.ok(health.terms >= 100);
    assert.ok(health.plugins >= 6);

    const rpc = await (await fetch(`${hub.url}/api/plugins/dictionary-core/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'stats' }),
    })).json();
    assert.equal(rpc.ok, true);
    assert.ok(rpc.result.totalTerms >= 100);

    const bmPost = await (await fetch(`${hub.url}/api/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ termId: 'ebpf', mastery: 'mastered', note: 'Verified in test' }),
    })).json();
    assert.equal(bmPost.ok, true);

    const bmList = await (await fetch(`${hub.url}/api/bookmarks`)).json();
    assert.equal(bmList.bookmarks.length, 1);
    assert.equal(bmList.bookmarks[0].termId, 'ebpf');

    // Exercise additional Hub endpoints: snapshot, reload, plugins list, plugin toggle, runs, delete bookmark, bad POST, 404
    const snap = await (await fetch(`${hub.url}/api/snapshot`)).json();
    assert.ok(snap.terms.length >= 140);

    const reload = await (await fetch(`${hub.url}/api/reload`, { method: 'POST' })).json();
    assert.equal(reload.ok, true);

    const plugs = await (await fetch(`${hub.url}/api/plugins`)).json();
    assert.ok(plugs.plugins.length >= 8);

    const togOff = await (await fetch(`${hub.url}/api/plugins/export-studio/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false }),
    })).json();
    assert.equal(togOff.ok, true);
    assert.equal(togOff.plugin.enabled, false);

    const togOn = await (await fetch(`${hub.url}/api/plugins/export-studio/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    })).json();
    assert.equal(togOn.plugin.enabled, true);

    const runs = await (await fetch(`${hub.url}/api/runs`)).json();
    assert.ok(Array.isArray(runs.runs) && runs.runs.length >= 1);

    const badBm = await fetch(`${hub.url}/api/bookmarks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badBm.status, 400);

    const delBm = await (await fetch(`${hub.url}/api/bookmarks/ebpf`, { method: 'DELETE' })).json();
    assert.equal(delBm.ok, true);
    const bmAfterDel = await (await fetch(`${hub.url}/api/bookmarks`)).json();
    assert.equal(bmAfterDel.bookmarks.length, 0);

    const progSave = await (await fetch(`${hub.url}/api/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ progress: { xp: 155, streak: 2 } }),
    })).json();
    assert.equal(progSave.ok, true);
    const progRead = await (await fetch(`${hub.url}/api/progress`)).json();
    assert.equal(progRead.progress.xp, 155);
    assert.equal(progRead.progress.streak, 2);

    // Test SSE endpoint connects and streams event
    const sseAbort = new AbortController();
    const sseRes = await fetch(`${hub.url}/api/events`, { signal: sseAbort.signal });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const firstChunk = await reader.read();
    assert.match(new TextDecoder().decode(firstChunk.value), /connected/);
    sseAbort.abort();

    // Test static HTML serves __ATLAS_HUB__ injection + unknown POST returns 404
    const htmlRes = await fetch(`${hub.url}/`);
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.match(htmlText, /window\.__ATLAS_HUB__=true/);

    const post404 = await fetch(`${hub.url}/api/nonexistent`, { method: 'POST' });
    assert.equal(post404.status, 404);
  } finally {
    if (hub) await hub.stop();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('plugin runtime toggles disable/enable cleanly and store lists plugin states', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-rt-test-'));
  const store = createAtlasStore(':memory:');
  try {
    store.setPluginState('export-studio', { enabled: true, settings: { fmt: 'json' }, lastStatus: 'active' });
    assert.equal(store.listPluginStates().length, 1);
    store.upsertBookmark('mcp', { mastery: 'learning', note: 'test' });
    store.removeBookmark('mcp');
    assert.equal(store.listBookmarks().length, 0);

    const rt = createPluginRuntime({
      pluginDirs: [path.join(REPO_ROOT, 'plugins')],
      dataRoot: tmpDir,
      store,
      getDataset: async () => ({ terms: [], layers: [], rankings: [], trends: {}, buzz: {}, news: [] }),
    });
    await rt.init();
    await rt.activatePlugin('export-studio');
    const disabled = await rt.setEnabled('export-studio', false);
    assert.equal(disabled.enabled, false);
    await assert.rejects(() => rt.callPlugin('export-studio', 'formats'));
    const reenabled = await rt.setEnabled('export-studio', true);
    assert.equal(reenabled.enabled, true);
    await rt.disposeAll();
  } finally {
    store.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

