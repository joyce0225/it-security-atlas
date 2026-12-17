/**
 * Plugin Packager — creates self-contained, integrity-hashed `.atlasplugin` JSON bundles
 * (inspired by Javis603/token-monitor's `.tmplugin` packaging workflow).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { validatePluginManifest } from '../protocol/plugin-contract.mjs';

export async function packagePlugin(pluginDir, outputPath) {
  const manifestPath = path.join(pluginDir, 'manifest.json');
  const raw = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const check = validatePluginManifest(raw);
  if (!check.ok) {
    throw new Error(`Invalid manifest in ${pluginDir}: ${check.errors.join('; ')}`);
  }

  // Ensure output does not silently clobber an existing release bundle
  try {
    await fs.access(outputPath);
    throw new Error(`Output file already exists: ${outputPath}`);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const manifest = check.manifest;
  const files = {};
  const checksums = {};

  for (const rel of ['manifest.json', ...manifest.files]) {
    const abs = path.join(pluginDir, rel);
    const buf = await fs.readFile(abs);
    files[rel] = buf.toString('base64');
    checksums[rel] = createHash('sha256').update(buf).digest('hex');
  }

  const bundle = {
    format: 'atlasplugin-v1',
    createdAt: new Date().toISOString(),
    id: manifest.id,
    version: manifest.version,
    manifest,
    checksums,
    files,
  };

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, JSON.stringify(bundle, null, 2) + '\n', 'utf8');
  return { outputPath, id: manifest.id, version: manifest.version, fileCount: Object.keys(files).length };
}
