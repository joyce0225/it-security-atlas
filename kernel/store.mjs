/**
 * Local-First SQLite Store built on Node 22's native `node:sqlite` (`DatabaseSync`).
 * Zero native C++ build dependencies — directly inspired by Javis603/token-monitor's sqliteStore.
 *
 * Persists:
 *   - intelligence_snapshots (versioned history of synced Google Trends + news)
 *   - bookmarks (personal study mastery, notes, lens preference)
 *   - plugin_state (enabled/disabled flags, user settings, health status)
 *   - runs (audit log of sync/check/plugin executions, inspired by agent-autoloop)
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function createAtlasStore(dbPath) {
  const isMemory = dbPath === ':memory:';
  if (!isMemory) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS intelligence_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      generated_at TEXT NOT NULL,
      term_count INTEGER NOT NULL,
      news_count INTEGER NOT NULL,
      payload TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      term_id TEXT PRIMARY KEY,
      mastery TEXT NOT NULL DEFAULT 'learning',
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plugin_state (
      plugin_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      settings TEXT NOT NULL DEFAULT '{}',
      last_status TEXT NOT NULL DEFAULT 'idle',
      last_error TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS progress_kv (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const stmts = {
    insertSnapshot: db.prepare(`
      INSERT INTO intelligence_snapshots (generated_at, term_count, news_count, payload)
      VALUES (?, ?, ?, ?)
    `),
    latestSnapshot: db.prepare(`
      SELECT id, generated_at, term_count, news_count, payload
      FROM intelligence_snapshots
      ORDER BY id DESC LIMIT 1
    `),
    listSnapshots: db.prepare(`
      SELECT id, generated_at, term_count, news_count
      FROM intelligence_snapshots
      ORDER BY id DESC LIMIT ?
    `),
    upsertBookmark: db.prepare(`
      INSERT INTO bookmarks (term_id, mastery, note, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(term_id) DO UPDATE SET
        mastery = excluded.mastery,
        note = excluded.note,
        updated_at = excluded.updated_at
    `),
    deleteBookmark: db.prepare(`DELETE FROM bookmarks WHERE term_id = ?`),
    allBookmarks: db.prepare(`SELECT term_id, mastery, note, updated_at FROM bookmarks ORDER BY updated_at DESC`),
    upsertPluginState: db.prepare(`
      INSERT INTO plugin_state (plugin_id, enabled, settings, last_status, last_error, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(plugin_id) DO UPDATE SET
        enabled = excluded.enabled,
        settings = excluded.settings,
        last_status = excluded.last_status,
        last_error = excluded.last_error,
        updated_at = excluded.updated_at
    `),
    getPluginState: db.prepare(`SELECT * FROM plugin_state WHERE plugin_id = ?`),
    allPluginStates: db.prepare(`SELECT * FROM plugin_state ORDER BY plugin_id ASC`),
    insertRun: db.prepare(`
      INSERT INTO runs (kind, status, summary, duration_ms, created_at)
      VALUES (?, ?, ?, ?, ?)
    `),
    listRuns: db.prepare(`SELECT * FROM runs ORDER BY id DESC LIMIT ?`),
    getProgress: db.prepare(`SELECT value, updated_at FROM progress_kv WHERE key = ?`),
    upsertProgress: db.prepare(`
      INSERT INTO progress_kv (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = excluded.updated_at
    `),
  };

  function saveSnapshot(snapshot) {
    const now = snapshot.generatedAt || new Date().toISOString();
    const res = stmts.insertSnapshot.run(
      now,
      snapshot.terms?.length ?? 0,
      snapshot.news?.length ?? 0,
      JSON.stringify(snapshot)
    );
    // Retain last 60 snapshots
    db.exec(`
      DELETE FROM intelligence_snapshots
      WHERE id NOT IN (SELECT id FROM intelligence_snapshots ORDER BY id DESC LIMIT 60)
    `);
    return Number(res.lastInsertRowid);
  }

  function getLatestSnapshot() {
    const row = stmts.latestSnapshot.get();
    if (!row) return null;
    return {
      id: row.id,
      generatedAt: row.generated_at,
      termCount: row.term_count,
      newsCount: row.news_count,
      snapshot: JSON.parse(row.payload),
    };
  }

  function listSnapshots(limit = 20) {
    return stmts.listSnapshots.all(limit);
  }

  function upsertBookmark(termId, { mastery = 'learning', note = '' } = {}) {
    const validMastery = ['unread', 'learning', 'mastered'].includes(mastery) ? mastery : 'learning';
    const updatedAt = new Date().toISOString();
    stmts.upsertBookmark.run(termId, validMastery, String(note || ''), updatedAt);
    return { termId, mastery: validMastery, note: String(note || ''), updatedAt };
  }

  function removeBookmark(termId) {
    stmts.deleteBookmark.run(termId);
  }

  function listBookmarks() {
    return stmts.allBookmarks.all().map(r => ({
      termId: r.term_id,
      mastery: r.mastery,
      note: r.note,
      updatedAt: r.updated_at,
    }));
  }

  function setPluginState(pluginId, { enabled = true, settings = {}, lastStatus = 'idle', lastError = null } = {}) {
    const updatedAt = new Date().toISOString();
    stmts.upsertPluginState.run(
      pluginId,
      enabled ? 1 : 0,
      JSON.stringify(settings),
      lastStatus,
      lastError ? String(lastError) : null,
      updatedAt
    );
  }

  function getPluginState(pluginId) {
    const r = stmts.getPluginState.get(pluginId);
    if (!r) return null;
    return {
      pluginId: r.plugin_id,
      enabled: Boolean(r.enabled),
      settings: JSON.parse(r.settings || '{}'),
      lastStatus: r.last_status,
      lastError: r.last_error,
      updatedAt: r.updated_at,
    };
  }

  function listPluginStates() {
    return stmts.allPluginStates.all().map(r => ({
      pluginId: r.plugin_id,
      enabled: Boolean(r.enabled),
      settings: JSON.parse(r.settings || '{}'),
      lastStatus: r.last_status,
      lastError: r.last_error,
      updatedAt: r.updated_at,
    }));
  }

  function recordRun({ kind, status, summary, durationMs = 0 }) {
    const createdAt = new Date().toISOString();
    const res = stmts.insertRun.run(kind, status, summary, Math.round(durationMs), createdAt);
    return Number(res.lastInsertRowid);
  }

  function listRuns(limit = 30) {
    return stmts.listRuns.all(limit).map(r => ({
      id: r.id,
      kind: r.kind,
      status: r.status,
      summary: r.summary,
      durationMs: r.duration_ms,
      createdAt: r.created_at,
    }));
  }

  function getProgress(key = 'daily-quest') {
    const row = stmts.getProgress.get(key);
    if (!row) return null;
    return { ...JSON.parse(row.value), updatedAt: row.updated_at };
  }

  function saveProgress(key = 'daily-quest', payload = {}) {
    const updatedAt = new Date().toISOString();
    stmts.upsertProgress.run(key, JSON.stringify(payload), updatedAt);
    return { ...payload, updatedAt };
  }

  function close() {
    db.close();
  }

  return {
    dbPath,
    saveSnapshot,
    getLatestSnapshot,
    listSnapshots,
    upsertBookmark,
    removeBookmark,
    listBookmarks,
    setPluginState,
    getPluginState,
    listPluginStates,
    recordRun,
    listRuns,
    getProgress,
    saveProgress,
    close,
  };
}
