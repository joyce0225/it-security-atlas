/**
 * Plugin Manager — discovers, validates, enables/disables, and inspects `atlasApi: 1` plugins.
 * Supports built-in `plugins/` directory plus optional user plugin directories.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { validatePluginManifest, derivePluginLabels } from '../protocol/plugin-contract.mjs';

export async function discoverPlugins(pluginDirs) {
  const dirs = Array.isArray(pluginDirs) ? pluginDirs : [pluginDirs];
  const discovered = [];
  const invalid = [];

  for (const rootDir of dirs) {
    let entries;
    try {
      entries = await fs.readdir(rootDir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const pluginDir = path.join(rootDir, entry.name);
      const manifestPath = path.join(pluginDir, 'manifest.json');
      try {
        const rawText = await fs.readFile(manifestPath, 'utf8');
        const rawJson = JSON.parse(rawText);
        const validation = validatePluginManifest(rawJson);
        if (!validation.ok) {
          invalid.push({ dir: pluginDir, id: entry.name, errors: validation.errors });
          continue;
        }
        const manifest = validation.manifest;
        // Verify declared files exist on disk
        const missingFiles = [];
        for (const rel of manifest.files) {
          try {
            await fs.access(path.join(pluginDir, rel));
          } catch {
            missingFiles.push(rel);
          }
        }
        if (missingFiles.length > 0) {
          invalid.push({
            dir: pluginDir,
            id: manifest.id,
            errors: [`Missing declared files: ${missingFiles.join(', ')}`],
          });
          continue;
        }
        discovered.push({
          id: manifest.id,
          dir: pluginDir,
          manifest,
          labels: derivePluginLabels(manifest),
        });
      } catch (err) {
        invalid.push({ dir: pluginDir, id: entry.name, errors: [err.message] });
      }
    }
  }

  discovered.sort((a, b) => a.manifest.order - b.manifest.order || a.id.localeCompare(b.id));
  return { plugins: discovered, invalid };
}
