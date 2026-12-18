#!/usr/bin/env node
/**
 * Automated Term Discovery & Schema-Gated Ingestion CLI (`npm run ingest:discover` / `npm run ingest:promote`)
 *
 * Usage:
 *   node scripts/ingest-terms.mjs --discover                 # Mine HN/RSS + GitHub + Wikipedia -> data/snapshots/candidates.json
 *   node scripts/ingest-terms.mjs --promote <candidate-id>   # Validate & promote one candidate into model/terms/<layer>.json
 *   node scripts/ingest-terms.mjs --auto-promote --max 2     # Promote top N verified candidates (all links HTTP 200 + valid schema)
 */

import path from 'node:path';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { REPO_ROOT, loadModel, loadSnapshot, writeJsonAtomic } from '../kernel/model-loader.mjs';
import { discoverTermCandidates, promoteCandidateToModel } from '../kernel/ingest.mjs';

function getGitHubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  try {
    return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

async function verifyCandidateUrls(candidate) {
  const urls = [
    ...(candidate.repos || []).map(r => r.url),
    ...(candidate.articles || []).map(a => a.url),
  ];
  for (const url of urls) {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'IT-Security-Atlas-Ingestor/2.0' },
    }).catch(() => ({ ok: false, status: 0 }));
    if (res.ok || res.status === 405 || res.status === 403) continue;
    const gRes = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'IT-Security-Atlas-Ingestor/2.0' },
    }).catch(() => ({ ok: false, status: 0 }));
    if (!gRes.ok) return { ok: false, failedUrl: url, status: gRes.status };
  }
  return { ok: true };
}

async function main() {
  const argv = process.argv.slice(2);
  const doDiscover = argv.includes('--discover') || argv.length === 0;
  const promoteIdx = argv.indexOf('--promote');
  const promoteId = promoteIdx >= 0 ? argv[promoteIdx + 1] : null;
  const autoPromote = argv.includes('--auto-promote');
  const maxIdx = argv.indexOf('--max');
  const maxPromote = maxIdx >= 0 ? Math.max(1, Math.min(5, Number(argv[maxIdx + 1]) || 1)) : 1;

  const model = await loadModel(REPO_ROOT);
  const snapshot = await loadSnapshot(REPO_ROOT);
  const candidatesPath = path.join(REPO_ROOT, 'data', 'snapshots', 'candidates.json');

  let report;
  if (doDiscover) {
    console.log(`[ingest:discover] Mining live HN/RSS signals, GitHub API & Wikipedia against ${model.terms.length} existing terms...`);
    report = await discoverTermCandidates({
      existingTerms: model.terms,
      newsItems: snapshot?.news || [],
      githubToken: getGitHubToken(),
    });
    await writeJsonAtomic(candidatesPath, report);
    console.log(`[ingest:discover] Found ${report.candidateCount} uncovered candidates + ${report.trendingSecurityRepos.length} trending security repos -> ${candidatesPath}`);
    for (const c of report.candidates.slice(0, 8)) {
      console.log(`  • [${String(c.discoveryScore).padStart(3)}] ${c.id.padEnd(30)} (${c.layer}) stars=${c.signals.topRepoStars.toLocaleString()} buzz=${c.signals.newsMentions}`);
    }
  } else {
    report = JSON.parse(await fs.readFile(candidatesPath, 'utf8'));
  }

  if (promoteId) {
    const candidate = (report.candidates || []).find(c => c.id === promoteId);
    if (!candidate) throw new Error(`Candidate "${promoteId}" not found in candidates.json. Run \`npm run ingest:discover\` first.`);
    const urlCheck = await verifyCandidateUrls(candidate);
    if (!urlCheck.ok) throw new Error(`URL check failed for ${urlCheck.failedUrl} (HTTP ${urlCheck.status})`);
    const { term, layerFile } = await promoteCandidateToModel(candidate, { repoRoot: REPO_ROOT, existingTerms: model.terms });
    console.log(`[ingest:promote] Promoted "${term.name}" into ${layerFile}. Next run: npm run sync:missing && npm run build && npm run verify`);
    return;
  }

  if (autoPromote) {
    let promoted = 0;
    const currentTerms = [...model.terms];
    for (const candidate of report.candidates || []) {
      if (promoted >= maxPromote) break;
      if ((candidate.repos || []).length < 2 || (candidate.articles || []).length < 2) continue;
      const urlCheck = await verifyCandidateUrls(candidate);
      if (!urlCheck.ok) {
        console.warn(`[ingest:auto] Skipping ${candidate.id} — dead link ${urlCheck.failedUrl}`);
        continue;
      }
      const { term } = await promoteCandidateToModel(candidate, { repoRoot: REPO_ROOT, existingTerms: currentTerms });
      currentTerms.push(term);
      promoted++;
      console.log(`[ingest:auto] Auto-promoted "${term.name}" (${term.layer})`);
    }
    console.log(`[ingest:auto] Promoted ${promoted} new validated term(s).`);
  }
}

main().catch(err => {
  console.error('[ingest] Error:', err.message);
  process.exit(1);
});
