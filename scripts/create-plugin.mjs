#!/usr/bin/env node
/**
 * Mono-Plugin Scaffolder (`npm run create-plugin -- <plugin-id> [--kind hybrid|source|enricher|surface|exporter]`)
 * Interactive via `@clack/prompts` when TTY is available, or flag-driven in scripts/CI.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import * as p from '@clack/prompts';
import { REPO_ROOT } from '../kernel/model-loader.mjs';
import { PLUGIN_KINDS, validatePluginManifest } from '../protocol/plugin-contract.mjs';

function parseArgs(argv) {
  const out = { id: '', kind: '', name: '', description: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--kind') out.kind = argv[++i] || '';
    else if (a === '--name') out.name = argv[++i] || '';
    else if (a === '--description') out.description = argv[++i] || '';
    else if (!a.startsWith('--') && !out.id) out.id = a;
  }
  return out;
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  let { id, kind, name, description } = parsed;

  if (!id && process.stdin.isTTY) {
    p.intro('Create a new IT & Security Atlas Plugin (atlasApi: 1)');
    id = String(await p.text({
      message: 'Plugin ID (kebab-case):',
      placeholder: 'my-cve-radar',
      validate: v => (/^[a-z0-9][a-z0-9-]{1,47}$/.test(v) ? undefined : 'Use lowercase kebab-case (2-48 chars)'),
    }));
    name = String(await p.text({ message: 'Display Name:', placeholder: 'My CVE Radar' }));
    kind = String(await p.select({
      message: 'Plugin archetype:',
      options: PLUGIN_KINDS.map(k => ({ value: k, label: k })),
    }));
    description = String(await p.text({
      message: 'Short description:',
      placeholder: 'Tracks custom CVEs and links them to Atlas mechanisms.',
    }));
  }

  if (!id) {
    console.error('Usage: npm run create-plugin -- <plugin-id> [--kind hybrid|source|enricher|surface|exporter]');
    process.exit(1);
  }

  kind = PLUGIN_KINDS.includes(kind) ? kind : 'hybrid';
  name = name || id.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join(' ');
  description = description || `Custom ${kind} plugin extending IT & Security Atlas.`;

  const targetDir = path.join(REPO_ROOT, 'plugins', id);
  try {
    await fs.access(targetDir);
    throw new Error(`Plugin directory already exists: ${targetDir}`);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const manifest = {
    atlasApi: 1,
    id,
    name,
    version: '0.1.0',
    description,
    kind,
    author: 'custom',
    icon: 'sparkles',
    order: 50,
    ui: 'ui.mjs',
    css: 'panel.css',
    backend: 'backend.mjs',
    files: ['ui.mjs', 'panel.css', 'backend.mjs'],
    hooks: [kind],
    permissions: ['data:read', 'ui:panel'],
    views: [
      {
        id: `${id}-view`,
        title: name,
        surfaces: ['page'],
        defaultSurfaces: ['page'],
      },
    ],
    defaults: { enabled: true, background: false },
  };

  const check = validatePluginManifest(manifest);
  if (!check.ok) throw new Error(`Invalid generated manifest: ${check.errors.join('; ')}`);

  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  await fs.writeFile(path.join(targetDir, 'backend.mjs'), `/**
 * Backend for ${id} plugin (atlasApi: 1).
 */
export async function activate({ host }) {
  return {
    async call(method) {
      const ds = await host.getDataset();
      if (method === 'ping') {
        return { ok: true, plugin: '${id}', termCount: ds?.terms?.length ?? 0 };
      }
      throw new Error(\`Unknown method on ${id}: \${method}\`);
    },
    dispose() {},
  };
}
`, 'utf8');

  await fs.writeFile(path.join(targetDir, 'ui.mjs'), `/**
 * Browser UI for ${id} plugin (atlasApi: 1).
 */
export function activate(ctx) {
  return {
    mount(container, initialContext) {
      const root = document.createElement('div');
      root.className = '${id}-root';
      container.append(root);

      function render(ds) {
        const top = (ds?.rankings || []).slice(0, 5);
        root.innerHTML = \`
          <section class="${id}-card">
            <h3>${name}</h3>
            <p>${description}</p>
            <ul>
              \${top.map(r => \`<li>#\${r.rank} <strong>\${r.name}</strong> (Heat \${r.composite})</li>\`).join('')}
            </ul>
          </section>
        \`;
      }

      render(initialContext.dataset);
      return {
        update(next) { render(next.dataset); },
        dispose() { root.remove(); },
      };
    },
  };
}
`, 'utf8');

  await fs.writeFile(path.join(targetDir, 'panel.css'), `.${id}-card {
  background: var(--surface);
  border: 1px solid var(--surface-border);
  border-radius: var(--r-md);
  padding: 16px;
}
.${id}-card h3 { margin: 0 0 6px; color: var(--text-strong); }
.${id}-card p { margin: 0 0 12px; color: var(--muted); font-size: 13px; }
`, 'utf8');

  console.log(`Created plugin "${id}" at ${targetDir}`);
  console.log('Next steps:\n  1. npm run verify:plugins\n  2. npm run build:site');
}

main().catch(err => {
  console.error('create-plugin error:', err.message);
  process.exit(1);
});
