/**
 * Local-First Hub Server — Pure Node 22 `node:http` + native `node:sqlite` + Live Plugin Host.
 * Serves:
 *   - GET  /api/health
 *   - GET  /api/snapshot          (enriched model + Google Trends + news + rankings + gate evidence)
 *   - GET  /api/plugins           (all discovered plugins + live status)
 *   - POST /api/plugins/:id/call  (invoke plugin backend RPC method)
 *   - POST /api/plugins/:id/toggle (enable / disable plugin)
 *   - GET  /api/bookmarks         (personal study mastery & notes from SQLite)
 *   - POST /api/bookmarks         (save bookmark/mastery/note)
 *   - DELETE /api/bookmarks/:id   (delete bookmark)
 *   - GET  /api/runs              (recent audit runs)
 *   - GET  /api/events            (SSE live event stream)
 *   - Static files from `_site/` (so `npm run hub` serves the full interactive web app locally!)
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, loadAtlasDataset } from '../kernel/model-loader.mjs';
import { createAtlasStore } from '../kernel/store.mjs';
import { createEventBus } from '../protocol/event-bus.mjs';
import { createPluginRuntime } from './plugin-runtime.mjs';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});

async function readJsonBody(req, maxBytes = 1024 * 512) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error('Request payload too large');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const err = new Error('Invalid JSON payload');
    err.statusCode = 400;
    throw err;
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

export async function startHubServer({
  port = Number(process.env.ATLAS_PORT || 4173),
  host = process.env.ATLAS_HOST || '127.0.0.1',
  repoRoot = REPO_ROOT,
  dataDir = path.join(repoRoot, '.atlas-data'),
  dbPath = path.join(dataDir, 'atlas.db'),
  siteDir = path.join(repoRoot, '_site'),
} = {}) {
  const normalizedSiteDir = path.resolve(siteDir);
  const store = createAtlasStore(dbPath);
  const eventBus = createEventBus({
    onError: (err, entry) => console.error(`[eventBus:${entry.event}]`, err.message),
  });

  let cachedDataset = await loadAtlasDataset(repoRoot);
  store.saveSnapshot({
    generatedAt: cachedDataset.generatedAt,
    terms: cachedDataset.terms,
    news: cachedDataset.news,
  });

  const pluginRuntime = createPluginRuntime({
    pluginDirs: [path.join(repoRoot, 'plugins')],
    dataRoot: dataDir,
    store,
    eventBus,
    getDataset: async () => cachedDataset,
  });

  await pluginRuntime.init();
  await pluginRuntime.activateAll();
  store.recordRun({
    kind: 'hub:start',
    status: 'ok',
    summary: `Hub initialized with ${cachedDataset.terms.length} terms and ${pluginRuntime.listPlugins().length} plugins`,
  });

  const sseClients = new Set();
  eventBus.on('*', entry => {
    const line = `data: ${JSON.stringify(entry)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(line);
      } catch {
        sseClients.delete(res);
      }
    }
  });

  const server = http.createServer(async (req, res) => {
    try {
      const rawUrl = String(req.url || '/');
      if (/(?:^|[\\/])\.\.(?:[\\/?#]|$)|%2e%2e|%5c|\\|%00/i.test(rawUrl)) {
        return sendJson(res, 403, { error: 'Forbidden path' });
      }
      const url = new URL(rawUrl, `http://${req.headers.host || 'localhost'}`);
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        return sendJson(res, 400, { error: 'Malformed URI path' });
      }
      if (pathname.includes('\0') || pathname.split('/').includes('..')) {
        return sendJson(res, 403, { error: 'Forbidden path' });
      }

      // API Routes
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          mode: 'hub',
          terms: cachedDataset.terms.length,
          plugins: pluginRuntime.listPlugins().length,
          generatedAt: cachedDataset.generatedAt,
        });
      }

      if (pathname === '/api/snapshot' && req.method === 'GET') {
        return sendJson(res, 200, cachedDataset);
      }

      if (pathname === '/api/reload' && req.method === 'POST') {
        cachedDataset = await loadAtlasDataset(repoRoot);
        return sendJson(res, 200, { ok: true, generatedAt: cachedDataset.generatedAt, terms: cachedDataset.terms.length });
      }

      if (pathname === '/api/plugins' && req.method === 'GET') {
        return sendJson(res, 200, { plugins: pluginRuntime.listPlugins() });
      }

      const callMatch = pathname.match(/^\/api\/plugins\/([a-z0-9-]+)\/call$/);
      if (callMatch && req.method === 'POST') {
        const pluginId = callMatch[1];
        const body = await readJsonBody(req);
        const result = await pluginRuntime.callPlugin(pluginId, body.method, body.args || {});
        return sendJson(res, 200, { ok: true, result });
      }

      const toggleMatch = pathname.match(/^\/api\/plugins\/([a-z0-9-]+)\/toggle$/);
      if (toggleMatch && req.method === 'POST') {
        const pluginId = toggleMatch[1];
        const body = await readJsonBody(req);
        const summary = await pluginRuntime.setEnabled(pluginId, body.enabled);
        return sendJson(res, 200, { ok: true, plugin: summary });
      }

      if (pathname === '/api/bookmarks' && req.method === 'GET') {
        return sendJson(res, 200, { bookmarks: store.listBookmarks() });
      }

      if (pathname === '/api/bookmarks' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.termId) return sendJson(res, 400, { error: 'termId required' });
        const saved = store.upsertBookmark(body.termId, { mastery: body.mastery, note: body.note });
        return sendJson(res, 200, { ok: true, bookmark: saved });
      }

      const delBmMatch = pathname.match(/^\/api\/bookmarks\/([a-z0-9-]+)$/);
      if (delBmMatch && req.method === 'DELETE') {
        store.removeBookmark(delBmMatch[1]);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/progress' && req.method === 'GET') {
        return sendJson(res, 200, { progress: store.getProgress('daily-quest') });
      }

      if (pathname === '/api/progress' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const saved = store.saveProgress('daily-quest', body.progress || body);
        eventBus.emit('progress:updated', { xp: saved.xp || 0, streak: saved.streak || 0 });
        return sendJson(res, 200, { ok: true, progress: saved });
      }

      if (pathname === '/api/runs' && req.method === 'GET') {
        return sendJson(res, 200, { runs: store.listRuns(30) });
      }

      if (pathname === '/api/events' && req.method === 'GET') {
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(`data: ${JSON.stringify({ event: 'connected', timestamp: new Date().toISOString() })}\n\n`);
        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
        return;
      }

      // Static site delivery from `_site/` (strict separator-guarded path confinement)
      if (req.method === 'GET' || req.method === 'HEAD') {
        const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const resolved = path.resolve(normalizedSiteDir, relPath);
        if (resolved !== normalizedSiteDir && !resolved.startsWith(normalizedSiteDir + path.sep)) {
          return sendJson(res, 403, { error: 'Forbidden' });
        }
        try {
          const stat = await fs.stat(resolved);
          const filePath = stat.isDirectory() ? path.join(resolved, 'index.html') : resolved;
          const content = await fs.readFile(filePath);
          const ext = path.extname(filePath).toLowerCase();
          if (ext === '.html') {
            const injected = content.toString('utf8').replace('</head>', '<script>window.__ATLAS_HUB__=true;</script></head>');
            res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME_TYPES[ext] });
            return res.end(req.method === 'HEAD' ? undefined : injected);
          }
          res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
          return res.end(req.method === 'HEAD' ? undefined : content);
        } catch {
          // SPA fallback to index.html
          try {
            const indexHtml = (await fs.readFile(path.join(normalizedSiteDir, 'index.html'), 'utf8'))
              .replace('</head>', '<script>window.__ATLAS_HUB__=true;</script></head>');
            res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
            return res.end(indexHtml);
          } catch {
            return sendJson(res, 404, { error: 'Static site not built yet. Run `npm run build:site` first.' });
          }
        }
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const code = Number(err?.statusCode) || 500;
      sendJson(res, code, { error: err.message });
    }
  });

  await new Promise(resolve => server.listen(port, host, resolve));
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;

  async function stop() {
    for (const res of sseClients) res.end();
    sseClients.clear();
    await pluginRuntime.disposeAll();
    store.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }

  return {
    server,
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    store,
    pluginRuntime,
    eventBus,
    stop,
  };
}

// Run directly when executed as `node host/server.mjs`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  startHubServer().then(hub => {
    console.log(`IT & Security Atlas Hub listening at ${hub.url}`);
    console.log(`Loaded plugins: ${hub.pluginRuntime.listPlugins().map(p => p.id).join(', ')}`);
    const shutdown = async () => {
      await hub.stop();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }).catch(err => {
    console.error('Failed to start Atlas Hub:', err);
    process.exit(1);
  });
}
