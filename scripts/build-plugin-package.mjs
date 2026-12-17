#!/usr/bin/env node
/**
 * Package any valid plugin folder into a SHA-256 verified `.atlasplugin` archive.
 * Usage: npm run package:plugin -- plugins/google-trends-radar [dist/google-trends-radar.atlasplugin]
 */

import path from 'node:path';
import { REPO_ROOT } from '../kernel/model-loader.mjs';
import { packagePlugin } from '../host/plugin-packager.mjs';

async function main() {
  const [srcArg, outArg] = process.argv.slice(2);
  if (!srcArg) {
    console.error('Usage: node scripts/build-plugin-package.mjs <plugin-dir> [output.atlasplugin]');
    process.exit(1);
  }
  const pluginDir = path.resolve(REPO_ROOT, srcArg);
  const pluginName = path.basename(pluginDir);
  const outputPath = outArg
    ? path.resolve(REPO_ROOT, outArg)
    : path.join(REPO_ROOT, 'dist', `${pluginName}.atlasplugin`);

  const res = await packagePlugin(pluginDir, outputPath);
  console.log(`Packaged ${res.id}@${res.version} (${res.fileCount} files) -> ${res.outputPath}`);
}

main().catch(err => {
  console.error('package:plugin error:', err.message);
  process.exit(1);
});
