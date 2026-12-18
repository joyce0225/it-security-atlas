#!/usr/bin/env node
/**
 * Live URL & GitHub Repository Verifier (`npm run sync:links`).
 * Audits EVERY GitHub repo AND EVERY authoritative article URL across all terms so zero 404 links ship.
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
    'User-Agent': 'IT-Security-Atlas-LinkCheck/2.0',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const repoEntries = [];
  const seenRepos = new Set();
  const articleEntries = [];
  const seenArticles = new Set();

  for (const t of model.terms) {
    for (const r of t.repos || []) {
      if (!seenRepos.has(r.url)) {
        seenRepos.add(r.url);
        repoEntries.push({ termId: t.id, name: r.name, url: r.url });
      }
    }
    for (const a of t.articles || []) {
      if (!seenArticles.has(a.url)) {
        seenArticles.add(a.url);
        articleEntries.push({ termId: t.id, title: a.title, url: a.url });
      }
    }
  }

  const brokenRepos = [];
  const repoQueue = [...repoEntries];
  async function repoWorker() {
    while (repoQueue.length > 0) {
      const entry = repoQueue.shift();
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
        if (res.status === 404) brokenRepos.push({ ...entry, status: 404 });
      } catch (err) {
        brokenRepos.push({ ...entry, error: err.message });
      }
    }
  }

  const brokenArticles = [];
  const artQueue = [...articleEntries];
  async function articleWorker() {
    while (artQueue.length > 0) {
      const entry = artQueue.shift();
      try {
        let res = await fetch(entry.url, {
          method: 'HEAD',
          redirect: 'follow',
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(10000),
        });
        if (res.status === 405 || res.status === 403 || res.status === 404) {
          res = await fetch(entry.url, {
            method: 'GET',
            redirect: 'follow',
            headers: { 'User-Agent': 'Mozilla/5.0' },
            signal: AbortSignal.timeout(12000),
          });
          res.body?.cancel?.().catch(() => {});
        }
        if (res.status === 404 || res.status === 410) {
          brokenArticles.push({ ...entry, status: res.status });
        }
      } catch (err) {
        brokenArticles.push({ ...entry, error: err.message });
      }
    }
  }

  await Promise.all([
    ...Array.from({ length: 8 }, () => repoWorker()),
    ...Array.from({ length: 12 }, () => articleWorker()),
  ]);

  console.log(`[verify-links] GitHub repos: ${repoEntries.length} checked, ${brokenRepos.length} broken`);
  console.log(`[verify-links] Article URLs: ${articleEntries.length} checked, ${brokenArticles.length} broken`);
  if (brokenRepos.length > 0 || brokenArticles.length > 0) {
    for (const b of brokenRepos) console.error('  BROKEN REPO:', b);
    for (const b of brokenArticles) console.error('  BROKEN ARTICLE:', b);
    process.exit(1);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
