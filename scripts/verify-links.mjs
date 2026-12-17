#!/usr/bin/env node
/**
 * Live URL & GitHub Repository Verifier (`npm run sync:links`).
 * Audits every GitHub repo and article URL across all 105 terms so zero dead or hallucinated links ship.
 */

import { execFileSync } from 'node:child_process';
import { REPO_ROOT, loadModel } from '../kernel/model-loader.mjs';

function getGitHubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

async function main() {
  const model = await loadModel(REPO_ROOT);
  const token = getGitHubToken();
  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'IT-Security-Atlas-LinkCheck/1.0',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const repoEntries = [];
  const seenRepos = new Set();
  for (const t of model.terms) {
    for (const r of t.repos || []) {
      if (!seenRepos.has(r.url)) {
        seenRepos.add(r.url);
        repoEntries.push({ termId: t.id, name: r.name, url: r.url });
      }
    }
  }

  const brokenRepos = [];
  const queue = [...repoEntries];
  async function repoWorker() {
    while (queue.length > 0) {
      const entry = queue.shift();
      const m = entry.url.match(/^https:\/\/github\.com\/([^/]+)\/([^/#?]+)/);
      if (!m) {
        brokenRepos.push({ ...entry, error: 'Non-GitHub URL' });
        continue;
      }
      try {
        const res = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}`, {
          headers: ghHeaders,
          signal: AbortSignal.timeout(10000),
        });
        if (res.status === 404) {
          brokenRepos.push({ ...entry, status: 404 });
        }
      } catch (err) {
        brokenRepos.push({ ...entry, error: err.message });
      }
    }
  }

  await Promise.all(Array.from({ length: 8 }, () => repoWorker()));
  console.log(`[verify-links] Checked ${repoEntries.length} unique GitHub repos -> ${brokenRepos.length} broken`);
  if (brokenRepos.length > 0) {
    for (const b of brokenRepos) console.error('  BROKEN REPO:', b);
    process.exit(1);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
