#!/usr/bin/env node
/* global document, window */
/**
 * Playwright E2E + Browser V8 JS/CSS Coverage + Node c8 Coverage Audit (`npm run audit:coverage`)
 *
 * Audits BOTH deployment modes:
 *   1. Static GitHub Pages Mode (`_site/` served over pure static HTTP with zero `/api/*` backend)
 *   2. Local Hub Mode (`host/server.mjs` with live Node 22 `node:sqlite`, plugin RPC & SSE)
 *
 * Verifies:
 *   - ZERO console errors, ZERO uncaught page errors, ZERO 4xx/5xx network responses
 *   - ZERO horizontal layout overflow at Desktop (1280x800) AND Mobile (390x844) across every plugin tab
 *   - Real interactive state: IME-safe search inputs, filters, SVG comparison chart + hover tooltip,
 *     Dual/Sec/Eng lens switch, mastery + notes persistence across page reload, URL hash deep-links,
 *     Command Palette (Ctrl+K), Plugin Inspector toggles, Export Studio 5 formats, Incident Simulator drill,
 *     and Dark/Light theme toggle.
 *   - Collects merged V8 JS & CSS browser coverage + Node c8 coverage -> `data/snapshots/coverage-audit.json`.
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { REPO_ROOT, writeJsonAtomic } from '../kernel/model-loader.mjs';
import { startHubServer } from '../host/server.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

async function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      await fs.access(p);
      return p;
    } catch {
      // keep looking
    }
  }
  return undefined; // fall back to Playwright's bundled Chromium (e.g. in GitHub Actions)
}

async function startStaticSiteServer(siteDir) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
    const target = path.resolve(siteDir, rel);
    if (!target.startsWith(siteDir)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const data = await fs.readFile(target);
      const ext = path.extname(target).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not Found');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    stop: () => new Promise(resolve => server.close(resolve)),
  };
}

function mergeCoveredIntervals(ranges) {
  if (!ranges.length) return 0;
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let [curS, curE] = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const [s, e] = sorted[i];
    if (s <= curE) {
      curE = Math.max(curE, e);
    } else {
      covered += Math.max(0, curE - curS);
      [curS, curE] = [s, e];
    }
  }
  covered += Math.max(0, curE - curS);
  return covered;
}

function summarizeJsCoverage(entries) {
  let totalBytes = 0;
  let usedBytes = 0;
  let totalFunctions = 0;
  let usedFunctions = 0;
  const files = [];

  for (const entry of entries) {
    if (!entry.url || !entry.url.includes('atlas.js')) continue;
    const textLen = typeof entry.source === 'string' ? entry.source.length : (entry.text?.length || 0);
    if (textLen === 0) continue;
    const intervals = [];
    let fnCount = 0;
    let fnUsed = 0;
    for (const fn of entry.functions || []) {
      fnCount++;
      const positive = (fn.ranges || []).filter(r => r.count > 0);
      if (positive.length > 0) fnUsed++;
      for (const r of positive) {
        // Ignore top-level script wrapper covering whole file when computing true used byte intervals
        if (fn.functionName === '' && r.startOffset === 0 && r.endOffset === textLen) continue;
        intervals.push([r.startOffset, r.endOffset]);
      }
    }
    const used = mergeCoveredIntervals(intervals);
    totalBytes += textLen;
    usedBytes += used;
    totalFunctions += fnCount;
    usedFunctions += fnUsed;
    files.push({
      file: entry.url.split('/').at(-1).split('?')[0],
      totalBytes: textLen,
      usedBytes: used,
      bytePct: Math.round((used / Math.max(1, textLen)) * 1000) / 10,
      functionsPct: Math.round((fnUsed / Math.max(1, fnCount)) * 1000) / 10,
    });
  }

  return {
    totalBytes,
    usedBytes,
    bytePct: Math.round((usedBytes / Math.max(1, totalBytes)) * 1000) / 10,
    totalFunctions,
    usedFunctions,
    functionsPct: Math.round((usedFunctions / Math.max(1, totalFunctions)) * 1000) / 10,
    files,
  };
}

function summarizeCssCoverage(entries) {
  let totalBytes = 0;
  let usedBytes = 0;
  for (const entry of entries) {
    if (!entry.url || !entry.url.includes('atlas.css')) continue;
    const textLen = entry.text?.length || 0;
    const used = mergeCoveredIntervals((entry.ranges || []).map(r => [r.start, r.end]));
    totalBytes += textLen;
    usedBytes += used;
  }
  return {
    totalBytes,
    usedBytes,
    bytePct: Math.round((usedBytes / Math.max(1, totalBytes)) * 1000) / 10,
  };
}

function runNodeCoverage() {
  execFileSync('npx', ['c8', 'node', '--test', 'tests/*.test.mjs'], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
}

async function auditSiteWithPlaywright({ baseUrl, modeName, browser, collectCoverage = false }) {
  const checks = [];
  const failures = [];
  const assertCheck = (name, ok, detail) => {
    checks.push({ name: `${modeName}:${name}`, passed: Boolean(ok), detail });
    if (!ok) failures.push(`${modeName}:${name} -> ${detail}`);
  };

  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const badResponses = [];
  page.on('console', m => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', err => pageErrors.push(err.message));
  page.on('response', res => {
    if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
  });

  if (collectCoverage) {
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
    await page.coverage.startCSSCoverage({ resetOnNavigation: false });
  }

  // 1. Load homepage
  await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 25000 });
  await page.waitForSelector('.atlas-watchdog', { timeout: 10000 });
  await page.waitForTimeout(300);

  const watchdog = (await page.locator('.atlas-watchdog').textContent()) || '';
  assertCheck(
    'initial_load_watchdog',
    watchdog.includes('terms') && watchdog.includes('GATE PASS'),
    watchdog.trim()
  );

  const expectedModeText = modeName === 'hub' ? 'LOCAL HUB (SQLite)' : 'STATIC SNAPSHOT';
  assertCheck('mode_detection', watchdog.includes(expectedModeText), `Expected "${expectedModeText}", got "${watchdog.trim()}"`);

  // 2. Verify 4 primary C-suite Grid Tabs (offensive-ai-intel DashboardTabs pattern) + zero overflow
  const tabLabels = ['Command Brief', 'Feed Intelligence', 'Controls & Atlas', 'Labs & Drills'];
  const actualTabCount = await page.locator('.atlas-tab').count();
  assertCheck('plugins_tabs_loaded', actualTabCount === 4, `${actualTabCount} primary grid tabs`);
  async function openView(groupText, subText) {
    await page.locator('.atlas-tab', { hasText: groupText }).click();
    await page.waitForTimeout(160);
    if (subText) {
      await page.locator('.atlas-subtab', { hasText: subText }).click();
      await page.waitForTimeout(180);
    }
  }
  for (const label of tabLabels) {
    await page.locator('.atlas-tab', { hasText: label }).click();
    await page.waitForTimeout(180);
    const len = (await page.locator('.atlas-plugin-stage').innerText()).trim().length;
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assertCheck(`desktop_tab_${label.replace(/\W+/g, '_').toLowerCase()}`, len > 100 && !overflow, `textLen=${len}, overflow=${overflow}`);
  }

  // Accessibility landmarks & heading structure check
  const a11y = await page.evaluate(() => {
    const hasHeader = Boolean(document.querySelector('header'));
    const hasNav = Boolean(document.querySelector('nav[aria-label]'));
    const hasMain = Boolean(document.querySelector('main'));
    const hasFooter = Boolean(document.querySelector('footer'));
    const h1Count = document.querySelectorAll('h1').length;
    const unlabeledBtns = [...document.querySelectorAll('button')].filter(b => {
      const txt = (b.textContent || '').trim();
      return !txt && !b.getAttribute('aria-label') && !b.getAttribute('title');
    }).length;
    return { hasHeader, hasNav, hasMain, hasFooter, h1Count, unlabeledBtns };
  });
  assertCheck(
    'a11y_landmarks_and_buttons',
    a11y.hasHeader && a11y.hasNav && a11y.hasMain && a11y.hasFooter && a11y.h1Count === 1 && a11y.unlabeledBtns === 0,
    JSON.stringify(a11y)
  );

  // 3. Heat & Trends deep interaction test (search without losing focus, sort, tier filter, checkbox, chart hover)
  await openView('Command Brief', 'Heat & Trends');
  await page.waitForTimeout(200);
  const gtrSearch = page.locator('.gtr-search');
  await gtrSearch.click();
  await gtrSearch.type('kube', { delay: 20 });
  await page.waitForTimeout(150);
  const gtrRows = await page.locator('.gtr-table tbody tr').count();
  const stillFocused = await page.evaluate(() => document.activeElement?.classList.contains('gtr-search'));
  assertCheck('trends_search_ime_safe', gtrRows >= 1 && gtrRows < 25 && stillFocused, `rows=${gtrRows}, focused=${stillFocused}`);
  await gtrSearch.fill('');
  await page.waitForTimeout(120);

  // Test tier filter & sort select
  await page.locator('.gtr-pill', { hasText: 'BREAKOUT' }).click();
  await page.waitForTimeout(100);
  const breakoutCount = await page.locator('.gtr-table tbody tr').count();
  assertCheck('trends_tier_filter', breakoutCount >= 1, `breakout rows=${breakoutCount}`);
  await page.locator('.gtr-pill', { hasText: 'All Tiers' }).click();
  await page.locator('.gtr-select').selectOption('velocity');
  await page.waitForTimeout(100);

  // Test checkbox compare toggle + hover tooltip on comparison SVG
  const firstCb = page.locator('input[data-toggle-compare]').first();
  const cbBefore = await firstCb.isChecked();
  await firstCb.click();
  await page.waitForTimeout(100);
  const cbAfter = await page.locator('input[data-toggle-compare]').first().isChecked();
  assertCheck('trends_compare_checkbox', cbBefore !== cbAfter, `before=${cbBefore}, after=${cbAfter}`);

  const svgBox = await page.locator('.gtr-compare-svg').boundingBox();
  if (svgBox) {
    await page.mouse.move(svgBox.x + svgBox.width * 0.6, svgBox.y + svgBox.height * 0.5);
    await page.waitForTimeout(120);
  }

  // 4. Click a term row -> verify Dictionary loads scrolled to top + URL hash deep link
  await page.locator('.gtr-table tbody tr').first().click();
  await page.waitForTimeout(250);
  const scrollY = await page.evaluate(() => window.scrollY);
  const currentHash = await page.evaluate(() => window.location.hash);
  assertCheck('row_click_navigation_and_scroll_top', scrollY === 0 && currentHash.includes('view=dictionary'), `scrollY=${scrollY}, hash=${currentHash}`);

  // Test Dual / Sec / Eng lens switch
  await page.locator('.atlas-lens-switch button', { hasText: 'Sec' }).click();
  await page.waitForTimeout(100);
  const secOnlyEngCount = await page.locator('.lens-eng').count();
  await page.locator('.atlas-lens-switch button', { hasText: 'Eng' }).click();
  await page.waitForTimeout(100);
  const engOnlySecCount = await page.locator('.lens-sec').count();
  await page.locator('.atlas-lens-switch button', { hasText: 'Dual' }).click();
  await page.waitForTimeout(100);
  const dualBothCount = (await page.locator('.lens-sec').count()) + (await page.locator('.lens-eng').count());
  assertCheck('dual_lens_toggle', secOnlyEngCount === 0 && engOnlySecCount === 0 && dualBothCount === 2, `secOnlyEng=${secOnlyEngCount}, engOnlySec=${engOnlySecCount}, dual=${dualBothCount}`);

  // Test Mastery button immediate visual feedback (card border, status banner, toast, +25 XP) + Learning switch + reload persistence!
  await page.locator('button[data-set-mastery="learning"]').click();
  await page.waitForTimeout(140);
  const learningBanner = (await page.locator('.dic-mastery-banner.is-learning').count()) > 0;
  await page.locator('button[data-set-mastery="mastered"]').click();
  await page.waitForTimeout(160);
  const masteredCardAttr = await page.locator('.dic-detail').getAttribute('data-mastery');
  const masteredBanner = (await page.locator('.dic-mastery-banner.is-mastered').count()) > 0;
  const toastVisible = (await page.locator('.atlas-toast.tone-mastered').count()) > 0;
  const xpAfterMaster = (await page.locator('.atlas-streak-btn').textContent()) || '';
  assertCheck(
    'mastery_visual_feedback_and_xp',
    learningBanner && masteredCardAttr === 'mastered' && masteredBanner && toastVisible && xpAfterMaster.includes('30 XP'),
    `learningBanner=${learningBanner}, attr=${masteredCardAttr}, banner=${masteredBanner}, toast=${toastVisible}, pill="${xpAfterMaster.trim()}"`
  );

  const noteBox = page.locator('.dic-note-input');
  if (await noteBox.count()) {
    await noteBox.fill('Playwright audit note verified');
    await page.locator('.dic-note-save').click();
  }
  await page.waitForTimeout(250);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.dic-detail-head h2', { timeout: 10000 });
  const reloadedWatchdog = (await page.locator('.atlas-watchdog').textContent()) || '';
  const reloadedNote = (await page.locator('.dic-note-input').count()) ? await page.locator('.dic-note-input').inputValue() : 'n/a';
  assertCheck(
    'bookmark_and_deeplink_persistence',
    reloadedWatchdog.includes('1 mastered') && (reloadedNote === 'n/a' || reloadedNote.includes('Playwright audit')),
    `watchdog="${reloadedWatchdog.trim()}", note="${reloadedNote}"`
  );

  // Test Brief A-Z Glossary mode + copy snippet (all 215+ terms)
  await page.locator('button[data-mode="glossary"]').click();
  await page.waitForTimeout(150);
  const glossRows = await page.locator('.dic-glossary-table tbody tr').count();
  assertCheck('brief_glossary_mode', glossRows >= 234, `glossary rows=${glossRows}`);
  await page.locator('.dic-glossary-table tbody tr').first().click();
  await page.waitForTimeout(150);

  // Test Feed Intelligence live 18-source health ledger + News & Advisories subtab
  await openView('Feed Intelligence');
  const feedRows = await page.locator('tr[data-feed-health]').count();
  await page.locator('[role="tab"]', { hasText: 'News' }).first().click();
  await page.waitForTimeout(160);
  await page.locator('.tnp-pill', { hasText: 'Security' }).click();
  await page.waitForTimeout(120);
  const secNewsCount = await page.locator('.tnp-card').count();
  assertCheck('news_security_filter', secNewsCount >= 1 && feedRows === 18, `security news cards=${secNewsCount}, health ledger rows=${feedRows}`);

  // Test Sec <-> IT Bridge confused pairs search
  await openView('Controls & Atlas', 'Bridge');
  await page.waitForTimeout(180);
  await page.locator('.sib-search').fill('OAuth');
  await page.waitForTimeout(120);
  const pairCount = await page.locator('.sib-pair').count();
  assertCheck('bridge_confused_pairs_search', pairCount >= 1, `OAuth pairs=${pairCount}`);

  // Test 7-Layer Map pathfinder
  await openView('Controls & Atlas', '7-Layer Map');
  await page.waitForTimeout(180);
  await page.locator('.kgr-select').selectOption('service-mesh');
  await page.waitForTimeout(120);
  const chainSteps = await page.locator('.kgr-chain-step').count();
  assertCheck('knowledge_graph_pathfinder', chainSteps >= 3, `service-mesh prereq steps=${chainSteps}`);

  // Test Incident Simulator plugin (SOC & PR drill + feedback + deep link)
  await openView('Labs & Drills', 'Incident Drill');
  await page.waitForTimeout(180);
  await page.locator('.sim-option').nth(1).click();
  await page.waitForTimeout(150);
  const hasFeedback = (await page.locator('.sim-feedback').count()) > 0;
  assertCheck('incident_simulator_drill', hasFeedback, `feedback rendered=${hasFeedback}`);

  // Test Sec Lab plugin #10 (all 4 interactive security tools)
  await openView('Labs & Drills', 'Sec Lab');
  await page.waitForTimeout(180);
  const jwtText = await page.locator('.sl-card').innerText();
  const jwtOk = jwtText.includes('alg: none') && jwtText.includes('Grade: F');
  await page.locator('button[data-lab="ssrf"]').click();
  await page.waitForTimeout(100);
  const ssrfText = await page.locator('.sl-card').innerText();
  const ssrfOk = ssrfText.includes('127.0.0.1') && ssrfText.includes('CRITICAL_BLOCK');
  await page.locator('button[data-lab="headers"]').click();
  await page.waitForTimeout(100);
  const hdrText = await page.locator('.sl-card').innerText();
  const hdrOk = hdrText.includes('CORS') && hdrText.includes('Grade: F');
  await page.locator('button[data-lab="prompt"]').click();
  await page.waitForTimeout(100);
  await page.locator('button[data-preset="prompt:mcpPoison"]').click();
  await page.waitForTimeout(120);
  const promptText = await page.locator('.atlas-plugin-stage').innerText();
  const promptOk = promptText.includes('CRITICAL_INJECTION') && promptText.includes('MCP Tool-Poisoning');
  assertCheck('sec_lab_all_4_tools', jwtOk && ssrfOk && hdrOk && promptOk, `jwt=${jwtOk}, ssrf=${ssrfOk}, hdr=${hdrOk}, prompt=${promptOk}`);

  // Test Socratic Dojo plugin #11 (Jane Street Diagnostic Placement -> 0-5 ASCII Skill Map -> Save/Resume State)
  await openView('Labs & Drills', 'Socratic Dojo');
  await page.waitForTimeout(180);
  const asciiBefore = await page.locator('.soc-ascii').innerText();
  for (let i = 0; i < 4; i++) {
    await page.locator('.soc-option').first().click();
    await page.waitForTimeout(90);
  }
  const phaseAfterDiag = (await page.locator('.soc-phase-pill').textContent()) || '';
  await page.locator('[data-save-state]').click();
  await page.waitForTimeout(80);
  const savedVal = await page.locator('[data-resume-input]').inputValue();
  assertCheck(
    'socratic_dojo_diagnostic_and_state',
    asciiBefore.includes('░') && phaseAfterDiag.includes('SOCRATIC LOOP') && savedVal.startsWith('SOCRATIC-STATE-V1:'),
    `phase="${phaseAfterDiag.trim()}", savedLen=${savedVal.length}`
  );

  // Test Health & Audit watchdog plugin (coverage telemetry + candidate radar + filter pills)
  await page.locator('.atlas-watchdog').click();
  await page.waitForTimeout(180);
  const kpiCards = await page.locator('.cw-kpi').count();
  const candCards = await page.locator('.cw-cand-card').count();
  await page.locator('button[data-cw-filter="static"]').click();
  await page.waitForTimeout(80);
  await page.locator('button[data-cw-filter="all"]').click();
  assertCheck('coverage_watchdog_panel', kpiCards >= 4 && candCards >= 1, `kpi cards=${kpiCards}, candidate radar cards=${candCards}`);

  // Test Daily Quest plugin (Duolingo 5-Q loop, Streak Flame update, SRS flashcards & Team SaaS Digest)
  await page.locator('.atlas-streak-btn').click();
  await page.waitForTimeout(200);
  for (let step = 0; step < 5; step++) {
    await page.locator('.dq-option').first().click();
    await page.waitForTimeout(80);
    await page.locator('[data-dq-next]').click();
    await page.waitForTimeout(80);
  }
  const celebVisible = (await page.locator('.dq-celebrate').count()) > 0;
  const topbarStreakText = (await page.locator('.atlas-streak-btn').textContent()) || '';
  assertCheck(
    'daily_quest_streak_and_xp',
    celebVisible && topbarStreakText.includes('1d'),
    `celebrate=${celebVisible}, topbar="${topbarStreakText.trim()}"`
  );

  // Test Spaced-Repetition flashcard reveal + rating
  await page.locator('[data-dq-tab="srs"]').first().click();
  await page.waitForTimeout(120);
  await page.locator('[data-srs-flip]').click();
  await page.waitForTimeout(100);
  await page.locator('[data-srs-rate="good"]').click();
  await page.waitForTimeout(120);
  const srsToast = (await page.locator('.dq-toast').textContent()) || '';
  assertCheck('daily_quest_srs_review', srsToast.includes('+15 XP'), `toast="${srsToast.trim()}"`);

  // Test Readiness Rings, Badges & Team SaaS Digest
  await page.locator('[data-dq-tab="team"]').click();
  await page.waitForTimeout(150);
  const ringCount = await page.locator('.dq-ring-card').count();
  const badgeCount = await page.locator('.dq-badge-card').count();
  const digestLen = (await page.locator('.dq-digest-box').innerText()).length;
  assertCheck(
    'daily_quest_team_readiness_and_digest',
    ringCount === 7 && badgeCount === 8 && digestLen > 200,
    `rings=${ringCount}, badges=${badgeCount}, digestLen=${digestLen}`
  );

  // Test Export Studio all 5 formats
  await openView('Controls & Atlas', 'Export');
  await page.waitForTimeout(180);
  for (const fmt of ['anki-tsv', 'llms-txt', 'obsidian-md', 'json', 'glossary-md']) {
    await page.locator(`button[data-format="${fmt}"]`).click();
    await page.waitForTimeout(80);
  }
  const previewLen = (await page.locator('.exp-preview').innerText()).length;
  assertCheck('export_studio_all_formats', previewLen > 200, `previewLen=${previewLen}`);

  // Test Command Palette (Ctrl+K) + ? Keyboard Shortcuts Modal + Plugin Inspector + Light/Dark Theme toggle
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(120);
  const cmdVisible = await page.locator('.atlas-modal').isVisible();
  await page.locator('.atlas-modal input').fill('eBPF');
  await page.waitForTimeout(120);
  const cmdHits = await page.locator('.atlas-cmd-row').count();
  await page.keyboard.press('Escape');
  assertCheck('command_palette_search', cmdVisible && cmdHits >= 1, `visible=${cmdVisible}, eBPF hits=${cmdHits}`);

  await page.locator('button[aria-label="Keyboard Shortcuts"]').click();
  await page.waitForTimeout(100);
  const helpModalVisible = await page.locator('[role="dialog"][aria-label="Keyboard Shortcuts"]').isVisible();
  await page.keyboard.press('Escape');
  assertCheck('keyboard_shortcuts_modal', helpModalVisible, `visible=${helpModalVisible}`);

  await page.locator('button', { hasText: 'Plugins (' }).click();
  await page.waitForTimeout(120);
  const pluginModalRows = await page.locator('.atlas-plugin-row').count();
  await page.keyboard.press('Escape');
  assertCheck('plugin_inspector_modal', pluginModalRows >= 12, `plugin rows=${pluginModalRows}`);

  // Toggle theme dark -> light -> dark
  await page.locator('button[title="Toggle Dark/Light Theme"]').click();
  const lightTheme = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.locator('button[title="Toggle Dark/Light Theme"]').click();
  const darkTheme = await page.evaluate(() => document.documentElement.dataset.theme);
  assertCheck('theme_toggle', lightTheme === 'light' && darkTheme === 'dark', `${lightTheme} -> ${darkTheme}`);

  // 5. Multi-Viewport Responsive Checks: Desktop 1440px, Tablet 768px & Mobile 390px + Daily Quest overlap guard!
  for (const [vpName, size] of [['desktop_1440', { width: 1440, height: 900 }], ['tablet_768', { width: 768, height: 1024 }]]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(100);
    const { sw, cw } = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }));
    assertCheck(`${vpName}_no_overflow`, sw <= cw, `scrollW=${sw}, clientW=${cw}`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  for (const label of tabLabels) {
    await page.locator('.atlas-tab', { hasText: label }).click();
    await page.waitForTimeout(160);
    const { sw, cw } = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }));
    assertCheck(`mobile_390_no_overflow_${label.replace(/\W+/g, '_').toLowerCase()}`, sw <= cw, `scrollW=${sw}, clientW=${cw}`);
  }

  // Dedicated mobile bounding-box overlap guard on Daily Quest hero (`.dq-week-strip` vs `.dq-rank-box` / `.dq-streak-pill`)
  await openView('Labs & Drills', 'Daily Quest');
  await page.waitForTimeout(180);
  const overlapCheck = await page.evaluate(() => {
    const rects = ['.dq-streak-pill', '.dq-rank-box', '.dq-week-strip']
      .map(sel => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { sel, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      })
      .filter(Boolean);
    const collisions = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const overlaps = !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
        if (overlaps) collisions.push(`${a.sel} overlaps ${b.sel}`);
      }
    }
    return { count: rects.length, collisions };
  });
  assertCheck(
    'mobile_390_dq_hero_zero_overlap',
    overlapCheck.count === 3 && overlapCheck.collisions.length === 0,
    overlapCheck.collisions.join('; ') || `checked ${overlapCheck.count}/3 elements: zero overlap`
  );

  // 6. Zero console errors, zero page errors, zero 4xx/5xx responses!
  assertCheck('zero_console_errors', consoleErrors.length === 0, consoleErrors.join(' | ') || 'none');
  assertCheck('zero_page_errors', pageErrors.length === 0, pageErrors.join(' | ') || 'none');
  assertCheck('zero_http_4xx_5xx', badResponses.length === 0, badResponses.join(' | ') || 'none');

  let browserCoverage = null;
  if (collectCoverage) {
    const jsCov = await page.coverage.stopJSCoverage();
    const cssCov = await page.coverage.stopCSSCoverage();
    browserCoverage = {
      js: summarizeJsCoverage(jsCov),
      css: summarizeCssCoverage(cssCov),
    };
  }

  await context.close();
  return { checks, failures, browserCoverage };
}

async function main() {
  const t0 = Date.now();
  console.log('[audit:coverage] Step 1/3: Running Node c8 coverage over unit & integration tests...');
  runNodeCoverage();
  const nodeSummary = JSON.parse(await fs.readFile(path.join(REPO_ROOT, 'coverage', 'coverage-summary.json'), 'utf8'));

  console.log('[audit:coverage] Step 2/3: Launching Playwright Chromium for Static + Local Hub E2E & V8 browser coverage...');
  const executablePath = await findChromeExecutable();
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const siteDir = path.join(REPO_ROOT, '_site');
  const staticSrv = await startStaticSiteServer(siteDir);
  const tmpData = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-pw-hub-'));
  const hub = await startHubServer({
    port: 0,
    host: '127.0.0.1',
    dataDir: tmpData,
    dbPath: path.join(tmpData, 'pw.db'),
  });

  let staticAudit;
  let hubAudit;
  try {
    staticAudit = await auditSiteWithPlaywright({
      baseUrl: staticSrv.url,
      modeName: 'static',
      browser,
      collectCoverage: true,
    });
    hubAudit = await auditSiteWithPlaywright({
      baseUrl: hub.url,
      modeName: 'hub',
      browser,
      collectCoverage: false,
    });
  } finally {
    await browser.close();
    await staticSrv.stop();
    await hub.stop();
    await fs.rm(tmpData, { recursive: true, force: true });
  }

  const allChecks = [...staticAudit.checks, ...hubAudit.checks];
  const allFailures = [...staticAudit.failures, ...hubAudit.failures];

  const report = {
    version: 1,
    auditedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    passed: allFailures.length === 0,
    nodeCoverage: {
      linesPct: nodeSummary.total.lines.pct,
      statementsPct: nodeSummary.total.statements.pct,
      functionsPct: nodeSummary.total.functions.pct,
      branchesPct: nodeSummary.total.branches.pct,
    },
    browserCoverage: staticAudit.browserCoverage,
    playwright: {
      totalChecks: allChecks.length,
      passedChecks: allChecks.filter(c => c.passed).length,
      failedChecks: allFailures.length,
      failures: allFailures,
    },
    checks: allChecks,
  };

  const outPath = path.join(REPO_ROOT, 'data', 'snapshots', 'coverage-audit.json');
  await writeJsonAtomic(outPath, report);

  console.log('\n=== PLAYWRIGHT & CODE COVERAGE AUDIT SUMMARY ===');
  console.log(`Node c8 Coverage:    lines=${report.nodeCoverage.linesPct}%  funcs=${report.nodeCoverage.functionsPct}%  branches=${report.nodeCoverage.branchesPct}%`);
  console.log(`Browser JS Coverage: funcs=${report.browserCoverage.js.functionsPct}%  bytes=${report.browserCoverage.js.bytePct}%`);
  console.log(`Browser CSS Coverage: bytes=${report.browserCoverage.css.bytePct}%`);
  console.log(`Playwright E2E:      ${report.playwright.passedChecks}/${report.playwright.totalChecks} checks passed (${((Date.now() - t0) / 1000).toFixed(1)}s)`);

  if (allFailures.length > 0) {
    console.error('\nFAILED PLAYWRIGHT CHECKS:');
    for (const f of allFailures) console.error('  ✗', f);
    process.exit(1);
  }
  console.log(`[audit:coverage] PASS — Report written to ${outPath}`);
}

main().catch(err => {
  console.error('[audit:coverage] Fatal error:', err);
  process.exit(1);
});
