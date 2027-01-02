import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { REPO_ROOT, loadAtlasDataset } from '../kernel/model-loader.mjs';
import { validatePluginManifest } from '../protocol/plugin-contract.mjs';
import { discoverPlugins } from '../host/plugin-manager.mjs';
import {
  FI_ROLES,
  REGULATORY_FRAMEWORKS,
  SHIPPED_FIX_CATALOG,
  matchTermsForRegulator,
  matchTermsForRole,
  collectFiMappedTerms,
  generateBoardBriefMarkdown,
  escapeCsvCell,
  generateAuditCsv,
  summarizePersonaAudit,
  matchFixesForPersona,
  activate,
} from '../plugins/fi-insurance-hub/backend.mjs';
import * as uiMod from '../plugins/fi-insurance-hub/ui.mjs';

const VALID_ATLAS_VIEWS = new Set([
  'trends-radar',
  'fi-insurance-hub',
  'dictionary',
  'news-pulse',
  'bridge',
  'stack-map',
  'export',
  'incident-drill',
  'system-health',
  'daily-quest',
  'security-lab',
  'socratic-dojo',
]);

async function loadPersonaAuditFixture() {
  const p = path.join(REPO_ROOT, 'data', 'snapshots', 'persona-audit-100.json');
  return JSON.parse(await fs.readFile(p, 'utf8'));
}

test('FI & Insurance Hub: manifest passes atlasApi:1 contract & UI passes browser sandbox checks', async () => {
  const manifestPath = path.join(REPO_ROOT, 'plugins', 'fi-insurance-hub', 'manifest.json');
  const raw = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const res = validatePluginManifest(raw);
  assert.equal(res.ok, true, `Manifest validation errors: ${res.errors.join('; ')}`);
  assert.equal(res.manifest.id, 'fi-insurance-hub');
  assert.equal(res.manifest.order, 2);
  assert.equal(res.manifest.views[0].id, 'fi-insurance-hub');
  assert.equal(res.manifest.views[0].title, 'FI & Insurance');

  const { plugins, invalid } = await discoverPlugins(path.join(REPO_ROOT, 'plugins'));
  assert.equal(invalid.length, 0, `Invalid plugins found: ${JSON.stringify(invalid)}`);
  assert.ok(plugins.some(p => p.id === 'fi-insurance-hub'), 'discoverPlugins must discover fi-insurance-hub');

  // Verify browser UI contract: zero node:*, zero eval, zero new Function, exports activate
  const uiSrc = await fs.readFile(path.join(REPO_ROOT, 'plugins', 'fi-insurance-hub', 'ui.mjs'), 'utf8');
  const backendSrc = await fs.readFile(path.join(REPO_ROOT, 'plugins', 'fi-insurance-hub', 'backend.mjs'), 'utf8');
  assert.doesNotMatch(uiSrc, /from\s+['"]node:/);
  assert.doesNotMatch(backendSrc, /from\s+['"]node:/);
  assert.doesNotMatch(uiSrc, /\beval\s*\(/);
  assert.doesNotMatch(uiSrc, /\bnew\s+Function\s*\(/);
  assert.equal(typeof uiMod.activate, 'function');
});

test('FI & Insurance Hub: all 10 practitioner roles map cleanly to Atlas terms and valid navigation views', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  assert.equal(FI_ROLES.length, 10);

  const ids = new Set();
  const cohorts = new Set();
  for (const role of FI_ROLES) {
    assert.ok(!ids.has(role.id), `Duplicate role id: ${role.id}`);
    ids.add(role.id);
    cohorts.add(role.cohortId);

    assert.ok(role.title.length >= 6);
    assert.ok(role.painSolved.length >= 20);
    assert.ok(role.recommendedTabs.length >= 3);
    assert.ok(role.auditQuestions.length >= 3);
    for (const tab of role.recommendedTabs) {
      assert.ok(VALID_ATLAS_VIEWS.has(tab.viewId), `Invalid nav viewId "${tab.viewId}" in role ${role.id}`);
    }

    const matched = matchTermsForRole(ds, role.id);
    assert.ok(matched.length >= 5, `Role ${role.id} should match >= 5 terms, got ${matched.length}`);
    assert.ok(matched.some(t => t.starter), `Role ${role.id} should match at least one starter term`);
  }

  assert.equal(cohorts.size, 10, 'Roles must cover all 10 unique FI & Insurance cohorts');
  assert.deepEqual(matchTermsForRole(ds, 'nonexistent-role'), []);
  assert.deepEqual(matchTermsForRole(null, FI_ROLES[0].id), []);
});

test('FI & Insurance Hub: all 10 regulatory frameworks carry exact clocks, clauses & Atlas term mappings', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  assert.equal(REGULATORY_FRAMEWORKS.length, 10);

  const expectedClocks = {
    'hkma-craf': /2 hours/i,
    'mas-trm': /1 hour/i,
    'eu-dora': /4h.*72h/i,
    'hkia-gl20': /24h.*72h/i,
    'pci-dss': /immediate|<24h/i,
    'swift-cscf': /immediate|swift isac/i,
    'apra-cps230': /72 hours/i,
    'uk-pra-ss1-21': /immediate|principle 11/i,
    'sr-11-7-ai': /validation|15d/i,
    'sox-privacy': /72h|hipaa|sox/i,
  };

  for (const reg of REGULATORY_FRAMEWORKS) {
    assert.ok(expectedClocks[reg.id], `Unexpected regulator id: ${reg.id}`);
    assert.match(reg.notificationClock, expectedClocks[reg.id]);
    assert.ok(reg.clauses.length >= 3, `Regulator ${reg.id} must declare >= 3 clauses`);
    assert.ok(reg.auditChecks.length >= 3, `Regulator ${reg.id} must declare >= 3 audit checks`);

    const matched = matchTermsForRegulator(ds, reg.id);
    assert.ok(matched.length >= 5, `Regulator ${reg.id} should match >= 5 terms, got ${matched.length}`);
    assert.ok(matched[0].score >= matched[matched.length - 1].score, 'Matches must be deterministically ranked');
  }

  const allMapped = collectFiMappedTerms(ds);
  assert.ok(allMapped.length >= 40, `Expected >= 40 unique FI-mapped terms, got ${allMapped.length}`);
  assert.deepEqual(matchTermsForRegulator(ds, 'unknown-reg'), []);
  assert.deepEqual(matchTermsForRegulator(null, 'hkma-craf'), []);
});

test('FI & Insurance Hub: generateBoardBriefMarkdown produces scoped Board/CISO briefings with readiness metrics', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const bookmarks = {
    'incident-response-forensics': { mastery: 'mastered', note: 'Tested in Q4 tabletop' },
    'siem-soar': { mastery: 'learning', note: 'Migrating KQL rules' },
  };

  const globalMd = generateBoardBriefMarkdown(ds, { bookmarks });
  assert.match(globalMd, /# 90-Second Board & CISO Cyber Risk Brief/);
  assert.match(globalMd, /Statutory Incident Notification Clocks/);
  assert.match(globalMd, /HKMA C-RAF 2\.0/);
  assert.match(globalMd, /Top 5 Questions for Management & Audit Committee/);

  const hkmaMd = generateBoardBriefMarkdown(ds, { regId: 'hkma-craf', bookmarks });
  assert.match(hkmaMd, /HKMA C-RAF 2\.0 \/ TM-G-1/);
  assert.match(hkmaMd, /SPM OR-2/i);
  assert.match(hkmaMd, /TM-E-1/i);
  assert.match(hkmaMd, /Security Architecture Review/i);
  assert.match(hkmaMd, /Penetration Testing/i);
  assert.match(hkmaMd, /\*\*2 hours\*\*/);
  assert.match(hkmaMd, /Key Control Clauses/);
  assert.match(hkmaMd, /1 Mastered · 1 In Progress/);

  const aiMd = generateBoardBriefMarkdown(ds, { regId: 'sr-11-7-ai', bookmarks });
  assert.match(aiMd, /Zero Data Retention/i);
  assert.match(aiMd, /Agent Workflow Sandboxing/i);
  assert.match(aiMd, /Model Safety Reviews/i);

  const payMd = generateBoardBriefMarkdown(ds, { roleId: 'payments-hsm-rails', bookmarks });
  assert.match(payMd, /Payments, HSM & Core Banking Rails/);
  assert.match(payMd, /Priority Technical Mechanisms/);
});

test('FI & Insurance Hub: generateAuditCsv & escapeCsvCell enforce RFC-4180 quoting and OWASP CSV formula-injection defense', async () => {
  // Direct unit tests on escapeCsvCell
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeCsvCell('hello, "world"'), '"hello, ""world"""');
  assert.equal(escapeCsvCell('line1\nline2\r\nline3'), 'line1 line2 line3');
  assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");

  // Check every OWASP formula trigger character
  for (const payload of [
    '=1+1',
    '+2+3',
    '-4-5',
    '@SUM(A1:A10)',
    '\t=IMPORTXML("http://evil.test","/")',
    '  =HYPERLINK("http://evil.test")',
  ]) {
    const escaped = escapeCsvCell(payload);
    // Strip surrounding quotes if present to inspect effective cell text
    const unquoted = escaped.startsWith('"') && escaped.endsWith('"')
      ? escaped.slice(1, -1).replaceAll('""', '"')
      : escaped;
    assert.ok(unquoted.startsWith("'"), `Formula payload must be prefixed with single quote: ${payload} -> ${escaped}`);
  }

  // Test full generateAuditCsv with malicious analyst note + quotes + commas
  const ds = await loadAtlasDataset(REPO_ROOT);
  const hkmaTerms = matchTermsForRegulator(ds, 'hkma-craf');
  const firstId = hkmaTerms[0].id;
  const csv = generateAuditCsv(ds, {
    regId: 'hkma-craf',
    bookmarks: {
      [firstId]: {
        mastery: 'mastered',
        note: '=HYPERLINK("https://evil.example", "Click, ""here""")',
      },
    },
  });

  const lines = csv.trim().split('\n');
  assert.ok(lines.length === hkmaTerms.length + 1, `Expected header + ${hkmaTerms.length} rows, got ${lines.length}`);
  assert.match(lines[0], /^Regulator,Notification Clock,Term ID,Mechanism Name/);
  // Verify the malicious note was neutralized with leading single quote and doubled inner quotes
  assert.ok(
    lines[1].includes(`"'=HYPERLINK(""https://evil.example"", ""Click, """"here"""""")"`),
    `Expected formula-safe RFC-4180 escaped note in CSV row: ${lines[1]}`
  );
  // Ensure NO unescaped raw formula starts any CSV column
  assert.doesNotMatch(csv, /(?:^|,)"?=(?:HYPERLINK|CMD|SUM)/m);

  // Also test array-style bookmarks (Node SQLite store.listBookmarks() format) & global CSV export
  const arrayCsv = generateAuditCsv(ds, {
    regId: 'hkma-craf',
    bookmarks: [{ termId: firstId, mastery: 'learning', note: '+SUM(A1:A2)' }],
  });
  assert.match(arrayCsv, /Learning,'[+]SUM\(A1:A2\)/);

  const allCsv = generateAuditCsv(ds, {});
  assert.ok(allCsv.trim().split('\n').length >= 41);
});

test('FI & Insurance Hub: summarizePersonaAudit & matchFixesForPersona cover all 100 personas (P001–P100) and degrade gracefully on null', async () => {
  // Graceful degradation on missing / empty snapshot
  const empty = summarizePersonaAudit(null);
  assert.equal(empty.available, false);
  assert.equal(empty.totalPersonas, 0);
  assert.deepEqual(empty.cohorts, []);
  assert.equal(summarizePersonaAudit({}).available, false);
  assert.equal(matchFixesForPersona(null).remediated, false);

  // Full 100-persona audit snapshot verification
  const pa = await loadPersonaAuditFixture();
  const summary = summarizePersonaAudit(pa);
  assert.equal(summary.available, true);
  assert.equal(summary.totalPersonas, 100);
  assert.equal(summary.baselineAvgScore, 6.22);
  assert.equal(summary.baselineWouldEnjoy, 62);
  assert.equal(summary.skepticsCount, 38);
  assert.equal(summary.cohorts.length, 10);
  assert.equal(summary.remediatedCount, 100);
  assert.equal(summary.remediationPct, 100);
  assert.ok(summary.topFixThemes.length >= 6);
  assert.ok(SHIPPED_FIX_CATALOG.length >= 8);

  // Every single persona P001..P100 must receive >= 1 grounded shipped v3.2 fix
  for (const p of pa.personas) {
    const match = matchFixesForPersona(p);
    assert.equal(match.remediated, true, `Persona ${p.id} must have a shipped v3.2 fix`);
    assert.ok(match.primaryFix && match.primaryFix.label.length > 5);
  }

  // Spot-check domain accuracy of fix matching on distinct personas
  const byId = new Map(pa.personas.map(p => [p.id, p]));
  const p011 = matchFixesForPersona(byId.get('P011'));
  assert.ok(p011.matchedFixes.some(f => f.id === 'seclab-hardening'), 'P011 (FAPI/Sec Lab) should match seclab-hardening');
  const p051 = matchFixesForPersona(byId.get('P051'));
  assert.ok(p051.matchedFixes.some(f => f.id === 'grc-exec-board'), 'P051 (CISO) should match grc-exec-board');
  const p062 = matchFixesForPersona(byId.get('P062'));
  assert.ok(p062.matchedFixes.some(f => f.id === 'fi-corpus-12'), 'P062 (SWIFT CSP) should match fi-corpus-12');
  const p091 = matchFixesForPersona(byId.get('P091'));
  assert.ok(p091.matchedFixes.some(f => f.id === 'quest-socratic-fixes'), 'P091 (Daily Quest TZ) should match quest-socratic-fixes');
});

test('FI & Insurance Hub: backend activate({ host }) RPC responds cleanly across all 5 methods and rejects unknown methods', async () => {
  const ds = await loadAtlasDataset(REPO_ROOT);
  const pa = await loadPersonaAuditFixture();
  const dsWithAudit = { ...ds, personaAudit: pa };

  const mod = activate({ host: { getDataset: async () => dsWithAudit } });

  const roles = await mod.call('roles');
  assert.equal(roles.length, 10);
  assert.ok(roles.every(r => r.matchedCount >= 5));

  const oneRole = await mod.call('roles', { roleId: 'soc-csirt' });
  assert.equal(oneRole.length, 1);
  assert.ok(Array.isArray(oneRole[0].terms) && oneRole[0].terms.length >= 5);

  const regs = await mod.call('regulators');
  assert.equal(regs.length, 10);
  assert.ok(regs.every(r => r.matchedCount >= 5));

  const oneReg = await mod.call('regulators', { regId: 'eu-dora' });
  assert.equal(oneReg.length, 1);
  assert.ok(Array.isArray(oneReg[0].terms) && oneReg[0].terms.length >= 5);

  const brief = await mod.call('boardBrief', { regId: 'mas-trm' });
  assert.equal(brief.filename, 'fi-board-brief-mas-trm.md');
  assert.match(brief.content, /MAS TRM \/ Notice 127/);
  assert.match(brief.content, /1 hour/i);

  const csvRes = await mod.call('auditCsv', { regId: 'pci-dss' });
  assert.equal(csvRes.filename, 'fi-audit-control-matrix-pci-dss.csv');
  assert.match(csvRes.content, /PCI-DSS v4\.0\.1/);

  const pSum = await mod.call('personaSummary');
  assert.equal(pSum.available, true);
  assert.equal(pSum.totalPersonas, 100);
  assert.equal(pSum.baselineAvgScore, 6.22);

  await assert.rejects(() => mod.call('nonexistentMethod'), /Unknown method/);

  const emptyMod = activate({ host: { getDataset: async () => null } });
  await assert.rejects(() => emptyMod.call('roles'), /dataset unavailable/i);
  mod.dispose();
});
