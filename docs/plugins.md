# Plugin Development Guide (`atlasApi: 1`)

Every major view, live data source, enricher, and exporter in **IT & Security Atlas** is a self-contained plugin under `plugins/<id>/`. You can add new capabilities without modifying the core kernel or React shell.

## 60-Second Quickstart

Scaffold a complete working plugin immediately:
```bash
npm run create-plugin -- my-cve-radar --kind hybrid
npm run verify:plugins
npm run build:site
```
Your new tab appears automatically in the Web Dashboard (`site/build.mjs` auto-discovers `plugins/*/manifest.json`), Local Hub (`host/server.mjs`), and CLI (`bin/atlas.mjs plugins`).

## Directory Contract

```text
plugins/my-plugin/
├── manifest.json   # Required: atlasApi: 1 declaration, files, views, permissions
├── backend.mjs     # Optional (Node 22): activate({ dataDirectory, publish, host, log })
├── ui.mjs          # Optional (Browser ESM, ZERO node:* imports): activate(ctx) -> { mount }
└── panel.css       # Optional: scoped styles consuming design tokens from tokens.css
```

## Manifest Schema (`atlasApi: 1`)

```json
{
  "atlasApi": 1,
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "description": "What this plugin adds to the Atlas.",
  "kind": "hybrid",
  "order": 40,
  "ui": "ui.mjs",
  "css": "panel.css",
  "backend": "backend.mjs",
  "files": ["ui.mjs", "panel.css", "backend.mjs"],
  "permissions": ["data:read", "ui:panel"],
  "views": [
    {
      "id": "my-view",
      "title": "My Tab",
      "surfaces": ["page"],
      "defaultSurfaces": ["page"]
    }
  ]
}
```

## Lifecycle Contracts

### Browser UI (`ui.mjs`)
```js
export function activate(ctx) {
  return {
    mount(container, context) {
      const root = document.createElement('div');
      container.append(root);
      function render(ds) { /* render using context.dataset, context.lens, context.bookmarks */ }
      render(context.dataset);
      return {
        update(nextContext) { render(nextContext.dataset); },
        dispose() { root.remove(); },
      };
    },
  };
}
```
- `ctx.navigate(viewId, params)` jumps directly to another plugin view (e.g., `ctx.navigate('dictionary', { termId: 'mcp' })`).
- `ctx.backend.call(method, args)` invokes the plugin's Node backend over `/api/plugins/<id>/call` when connected to the Local Hub.
- `ctx.host.call('setBookmark', { termId, mastery, note })` saves mastery progress into SQLite / localStorage.

### Local Node Backend (`backend.mjs`)
```js
export async function activate({ dataDirectory, publish, host, log }) {
  return {
    async call(method, args) {
      const dataset = await host.getDataset();
      if (method === 'summary') return { count: dataset.terms.length };
      throw new Error(`Unknown method: ${method}`);
    },
    dispose() { /* stop timers / flush files */ },
  };
}
```

## Packaging & Distribution

Bundle any plugin with SHA-256 checksums into a `.atlasplugin` artifact:
```bash
npm run package:plugin -- plugins/google-trends-radar dist/google-trends-radar.atlasplugin
```
