#!/usr/bin/env node
/**
 * Autonomous Continuous-Improvement & Verification Runner (`npm run autoloop`)
 * Modeled after KKKKhazix/agent-autoloop's bounded, deterministic verification harness.
 *
 * Each cycle executes:
 *   1. Intelligence Sync (incremental Google Trends backfill + HN + RSS + GitHub stars)
 *   2. External Link Audit (GitHub repos + authoritative article URLs)
 *   3. LASR Artifact Build (`layers/`, `poster/`, `docs/architecture.svg`, `GLOSSARY.md`) + React 19 Site Build
 *   4. Full Quality Gate (`lint` + `typecheck` + `c8` Node tests + `verify:plugins` + `test:gate`)
 *   5. Playwright Dual-Mode E2E & V8 Browser Coverage Audit (`audit:coverage`)
 *   6. Final `_site/` rebuild so `Health & Audit` embeds the freshest coverage & gate JSON
 *   7. Optional clean commit & push to `main` (`--push`), protected by a No-Progress Circuit Breaker!
 *
 * Usage:
 *   node scripts/autoloop-runner.mjs [--cycles 1] [--max-minutes 45] [--missing-only] [--skip-trends] [--skip-links] [--push]
 */

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO_ROOT, writeJsonAtomic } from '../kernel/model-loader.mjs';
import { createAtlasStore } from '../kernel/store.mjs';

function parseArgs(argv) {
  const args = {
    cycles: 1,
    maxMinutes: 45,
    missingOnly: argv.includes('--missing-only'),
    skipTrends: argv.includes('--skip-trends'),
    skipLinks: argv.includes('--skip-links'),
    push: argv.includes('--push'),
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--cycles' && argv[i + 1]) args.cycles = Math.max(1, Math.min(20, Number(argv[i + 1]) || 1));
    if (argv[i] === '--max-minutes' && argv[i + 1]) args.maxMinutes = Math.max(1, Math.min(300, Number(argv[i + 1]) || 45));
  }
  return args;
}

function runStep(name, cmd, cmdArgs, { allowFailure = false } = {}) {
  const t0 = Date.now();
  console.log(`\n[autoloop] >>> ${name}: ${cmd} ${cmdArgs.join(' ')}`);
  try {
    execFileSync(cmd, cmdArgs, { cwd: REPO_ROOT, stdio: 'inherit' });
    return { name, ok: true, durationMs: Date.now() - t0 };
  } catch (err) {
    const detail = err.message || 'Command failed';
    if (!allowFailure) {
      return { name, ok: false, durationMs: Date.now() - t0, error: detail };
    }
    return { name, ok: false, durationMs: Date.now() - t0, error: detail, soft: true };
  }
}

function getGitChanges() {
  const out = execFileSync('git', ['status', '--porcelain'], { cwd: REPO_ROOT, encoding: 'utf8' });
  return out.split('\n').map(l => l.trim()).filter(Boolean);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();
  const deadline = Date.now() + opts.maxMinutes * 60_000;
  const cycleHistory = [];
  let consecutiveFailures = 0;
  let lastErrorSignature = null;
  let status = 'PASS';

  console.log(`[autoloop] Starting bounded autonomous harness: cycles=${opts.cycles}, maxMinutes=${opts.maxMinutes}, push=${opts.push}`);

  for (let cycle = 1; cycle <= opts.cycles; cycle++) {
    if (Date.now() >= deadline) {
      console.log('[autoloop] Time budget reached; halting cleanly.');
      break;
    }

    const cycleStart = Date.now();
    const steps = [];
    let cycleFailed = false;
    let errorSig = '';

    const intelArgs = ['scripts/sync-intelligence.mjs'];
    if (opts.skipTrends) intelArgs.push('--skip-trends');
    else if (opts.missingOnly) intelArgs.push('--missing-only');

    const pipeline = [
      ['sync:intel', 'node', intelArgs],
      ['sync:feeds', 'node', ['scripts/collect-live-feeds.mjs', '--require-success']],
      ['memory:compact', 'node', ['scripts/compact-memory.mjs']],
      ['patrol', 'node', ['scripts/patrol.mjs']],
      ...(opts.skipLinks ? [] : [['sync:links', 'node', ['scripts/verify-links.mjs']]]),
      ['build:model', 'node', ['scripts/build-model-artifacts.mjs']],
      ['build:site', 'node', ['site/build.mjs']],
      ['lint', 'npm', ['run', 'lint']],
      ['typecheck', 'npm', ['run', 'typecheck']],
      ['verify:plugins', 'node', ['scripts/verify-plugins.mjs']],
      ['test:gate', 'node', ['scripts/deterministic-gate.mjs']],
      ['audit:coverage', 'node', ['scripts/audit-coverage.mjs']],
      ['audit:self', 'node', ['scripts/self-improve-audit.mjs']],
      ['build:site:final', 'node', ['site/build.mjs']],
    ];

    for (const [stepName, bin, binArgs] of pipeline) {
      const res = runStep(stepName, bin, binArgs);
      steps.push(res);
      if (!res.ok) {
        cycleFailed = true;
        errorSig = `${stepName}:${res.error}`;
        break;
      }
    }

    const cycleRecord = {
      cycle,
      ok: !cycleFailed,
      durationMs: Date.now() - cycleStart,
      steps,
      pushed: false,
    };

    if (cycleFailed) {
      status = 'FAILED';
      consecutiveFailures = errorSig === lastErrorSignature ? consecutiveFailures + 1 : 1;
      lastErrorSignature = errorSig;
      cycleHistory.push(cycleRecord);
      if (consecutiveFailures >= 2) {
        console.error(`[autoloop] CIRCUIT BREAKER TRIPPED — repeated failure (${errorSig}). Preserving last-known-good state.`);
        status = 'CIRCUIT_BROKEN';
        break;
      }
    } else {
      consecutiveFailures = 0;
      lastErrorSignature = null;
      cycleHistory.push(cycleRecord);

      if (opts.push) {
        const changes = getGitChanges();
        if (changes.length > 0) {
          console.log(`[autoloop] Detected ${changes.length} modified path(s); committing and pushing to main...`);
          execFileSync('git', ['add', 'model/', 'layers/', 'poster/', 'docs/', 'GLOSSARY.md', 'data/snapshots/'], { cwd: REPO_ROOT, stdio: 'inherit' });
          const staged = execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
          if (staged) {
            execFileSync('git', ['commit', '-m', `chore(autoloop): sync intelligence, coverage & LASR artifacts (${new Date().toISOString().slice(0, 10)})`], { cwd: REPO_ROOT, stdio: 'inherit' });
            execFileSync('git', ['push', 'origin', 'main'], { cwd: REPO_ROOT, stdio: 'inherit' });
            cycleRecord.pushed = true;
          }
        } else {
          console.log('[autoloop] Working tree clean; nothing to push.');
        }
      }
    }
  }

  const report = {
    version: 1,
    startedAt,
    finishedAt: new Date().toISOString(),
    status,
    cyclesRequested: opts.cycles,
    cyclesCompleted: cycleHistory.length,
    cycles: cycleHistory,
  };

  const reportPath = path.join(REPO_ROOT, 'data', 'snapshots', 'autoloop-report.json');
  await writeJsonAtomic(reportPath, report);

  try {
    const store = createAtlasStore(path.join(REPO_ROOT, '.atlas-data', 'atlas.db'));
    store.recordRun({
      kind: 'autoloop',
      status: status === 'PASS' ? 'ok' : 'error',
      summary: `cycles=${report.cyclesCompleted} status=${status}`,
      durationMs: cycleHistory.reduce((s, c) => s + (c.durationMs || 0), 0),
    });
    store.close();
  } catch {
    // SQLite run logging is best-effort
  }

  console.log(`\n[autoloop] Finished with status=${status}. Report saved to ${reportPath}`);
  if (status !== 'PASS') process.exit(1);
}

main().catch(err => {
  console.error('[autoloop] Fatal error:', err);
  process.exit(1);
});
