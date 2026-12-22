/**
 * Single-Source Model & Snapshot Loader.
 * Loads `model/atlas.json` + `model/terms/<layer>.json` + `data/snapshots/v1.json`.
 * Zero external dependencies.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANONICAL_LAYERS } from './schema.mjs';
import { rankTerms, rankNewsItems, detrendTrendsAgainstBenchmark } from './ranking.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');

export async function loadModel(repoRoot = REPO_ROOT) {
  const atlasPath = path.join(repoRoot, 'model', 'atlas.json');
  const atlas = JSON.parse(await fs.readFile(atlasPath, 'utf8'));
  const terms = [];

  for (const layerId of CANONICAL_LAYERS) {
    const filePath = path.join(repoRoot, 'model', 'terms', `${layerId}.json`);
    const list = JSON.parse(await fs.readFile(filePath, 'utf8'));
    for (const term of list) {
      terms.push({ ...term, layer: term.layer || layerId });
    }
  }

  return {
    meta: atlas.meta,
    perspectives: atlas.perspectives || [],
    strategies: atlas.strategies || [],
    layers: atlas.layers || [],
    weights: atlas.weights,
    terms,
  };
}

export async function loadSnapshot(repoRoot = REPO_ROOT) {
  const snapshotPath = path.join(repoRoot, 'data', 'snapshots', 'v1.json');
  try {
    const raw = await fs.readFile(snapshotPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function loadGateEvidence(repoRoot = REPO_ROOT) {
  const gatePath = path.join(repoRoot, 'data', 'snapshots', 'gate-evidence.json');
  try {
    return JSON.parse(await fs.readFile(gatePath, 'utf8'));
  } catch {
    return null;
  }
}

export async function loadCoverageAudit(repoRoot = REPO_ROOT) {
  const covPath = path.join(repoRoot, 'data', 'snapshots', 'coverage-audit.json');
  try {
    return JSON.parse(await fs.readFile(covPath, 'utf8'));
  } catch {
    return null;
  }
}

export async function loadAutoloopReport(repoRoot = REPO_ROOT) {
  const reportPath = path.join(repoRoot, 'data', 'snapshots', 'autoloop-report.json');
  try {
    return JSON.parse(await fs.readFile(reportPath, 'utf8'));
  } catch {
    return null;
  }
}

export async function loadCandidates(repoRoot = REPO_ROOT) {
  const candPath = path.join(repoRoot, 'data', 'snapshots', 'candidates.json');
  try {
    return JSON.parse(await fs.readFile(candPath, 'utf8'));
  } catch {
    return null;
  }
}

export async function loadBenchmarkScorecard(repoRoot = REPO_ROOT) {
  const scorePath = path.join(repoRoot, 'data', 'snapshots', 'benchmark-scorecard.json');
  try {
    return JSON.parse(await fs.readFile(scorePath, 'utf8'));
  } catch {
    return null;
  }
}

export async function loadFeedIntel(repoRoot = REPO_ROOT) {
  const feedsPath = path.join(repoRoot, 'data', 'snapshots', 'feeds-snapshot.json');
  try {
    return JSON.parse(await fs.readFile(feedsPath, 'utf8'));
  } catch {
    return null;
  }
}

export async function loadPatrolState(repoRoot = REPO_ROOT) {
  const patrolPath = path.join(repoRoot, 'data', 'snapshots', 'patrol-report.json');
  const ledgerPath = path.join(repoRoot, 'data', 'state', 'RUN-LEDGER.jsonl');
  const lessonsPath = path.join(repoRoot, 'memory', 'LESSONS.md');
  let patrol;
  let runLedger;
  let lessons;
  try {
    patrol = JSON.parse(await fs.readFile(patrolPath, 'utf8'));
  } catch {
    patrol = null;
  }
  try {
    const raw = await fs.readFile(ledgerPath, 'utf8');
    runLedger = raw
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-12)
      .map(line => {
        try { return JSON.parse(line); } catch { return null; }
      })
      .filter(Boolean)
      .reverse();
  } catch {
    runLedger = [];
  }
  try {
    const { parseLessonsMarkdown } = await import('./patrol-rules.mjs');
    lessons = parseLessonsMarkdown(await fs.readFile(lessonsPath, 'utf8'));
  } catch {
    lessons = [];
  }
  return { patrol, runLedger, lessons };
}

/**
 * Assemble a complete, enriched Atlas dataset combining `model/` and `data/snapshots/v1.json`.
 */
export async function loadAtlasDataset(repoRoot = REPO_ROOT) {
  const model = await loadModel(repoRoot);
  const snapshot = await loadSnapshot(repoRoot);
  const gate = await loadGateEvidence(repoRoot);
  const coverage = await loadCoverageAudit(repoRoot);
  const autoloop = await loadAutoloopReport(repoRoot);
  const candidates = await loadCandidates(repoRoot);
  const scorecard = await loadBenchmarkScorecard(repoRoot);
  const feedIntel = await loadFeedIntel(repoRoot);
  const { patrol, runLedger, lessons } = await loadPatrolState(repoRoot);

  const trends = detrendTrendsAgainstBenchmark(snapshot?.trends || {});
  const buzz = snapshot?.buzz || {};
  const repoMeta = snapshot?.repoMeta || {};
  const rawNews = snapshot?.news || [];

  // Enrich each term's repos with live GitHub metadata (stars, language, license, verified)
  const terms = model.terms.map(t => ({
    ...t,
    repos: (t.repos || []).map(r => {
      const m = repoMeta[r.url];
      return m ? { ...r, ...m } : r;
    }),
  }));

  const rankings = rankTerms(terms, trends, buzz, model.weights);
  const rankMap = new Map(rankings.map(r => [r.termId, r]));
  const news = rankNewsItems(rawNews, rankMap);

  return {
    version: 1,
    generatedAt: snapshot?.generatedAt || new Date().toISOString(),
    sources: snapshot?.sources || { googleTrends: 'pending', hn: 'pending', rss: 'pending', github: 'pending' },
    meta: model.meta,
    perspectives: model.perspectives,
    strategies: model.strategies,
    layers: model.layers,
    weights: model.weights,
    terms,
    trends,
    buzz,
    rankings,
    news,
    gate,
    coverage,
    autoloop,
    candidates,
    scorecard,
    feedIntel,
    patrol,
    runLedger,
    lessons,
  };
}

export async function writeJsonAtomic(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, filePath);
}
