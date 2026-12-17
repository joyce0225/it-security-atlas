/**
 * Plugin Runtime Host — manages backend lifecycle (`activate`, `call`, `update`, `dispose`)
 * with finite call deadlines, cooperative teardown, event publication, and SQLite state persistence.
 *
 * Directly modeled on Javis603/token-monitor's plugin runtime + KKKKhazix/agent-autoloop's error isolation.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { discoverPlugins } from './plugin-manager.mjs';
import { ATLAS_EVENTS } from '../protocol/event-bus.mjs';

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Plugin timeout (${ms}ms): ${label}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createPluginRuntime({
  pluginDirs,
  dataRoot,
  store = null,
  eventBus = null,
  getDataset = async () => null,
  callTimeoutMs = 15000,
}) {
  const registry = new Map(); // id -> { record, enabled, status, error, instance, lastPublished }

  async function init() {
    const { plugins, invalid } = await discoverPlugins(pluginDirs);
    for (const record of plugins) {
      const saved = store?.getPluginState(record.id);
      const enabled = saved ? saved.enabled : record.manifest.defaults.enabled;
      registry.set(record.id, {
        record,
        enabled,
        settings: saved?.settings || {},
        status: 'registered',
        error: null,
        instance: null,
        lastPublished: null,
      });
      if (store && !saved) {
        store.setPluginState(record.id, { enabled, settings: {}, lastStatus: 'registered' });
      }
    }
    return { count: plugins.length, invalid };
  }

  async function activatePlugin(pluginId) {
    const entry = registry.get(pluginId);
    if (!entry) throw new Error(`Unknown plugin: ${pluginId}`);
    if (!entry.enabled) return null;
    if (entry.instance) return entry.instance;
    if (!entry.record.manifest.backend) {
      entry.status = 'ui-only';
      return null;
    }

    const pluginDataDir = path.join(dataRoot, 'plugins', pluginId);
    await fs.mkdir(pluginDataDir, { recursive: true });

    const backendPath = path.join(entry.record.dir, entry.record.manifest.backend);
    const mod = await import(`${pathToFileURL(backendPath).href}?t=${Date.now()}`);
    if (typeof mod.activate !== 'function') {
      throw new Error(`Plugin "${pluginId}" backend must export activate(ctx)`);
    }

    const ctx = {
      pluginId,
      manifest: entry.record.manifest,
      dataDirectory: pluginDataDir,
      settings: entry.settings,
      publish(value) {
        entry.lastPublished = { timestamp: new Date().toISOString(), value };
        eventBus?.emit(ATLAS_EVENTS.SNAPSHOT_UPDATED, { pluginId, value });
      },
      host: {
        getDataset,
        call: (targetPluginId, method, args) => callPlugin(targetPluginId, method, args),
      },
      log: {
        info: (...args) => console.log(`[plugin:${pluginId}]`, ...args),
        warn: (...args) => console.warn(`[plugin:${pluginId}]`, ...args),
        error: (...args) => console.error(`[plugin:${pluginId}]`, ...args),
      },
    };

    try {
      const instance = await withTimeout(mod.activate(ctx), callTimeoutMs, `${pluginId}.activate`);
      entry.instance = instance;
      entry.status = 'active';
      entry.error = null;
      store?.setPluginState(pluginId, {
        enabled: true,
        settings: entry.settings,
        lastStatus: 'active',
        lastError: null,
      });
      await eventBus?.emit(ATLAS_EVENTS.PLUGIN_ACTIVATED, { pluginId });
      return instance;
    } catch (err) {
      entry.status = 'error';
      entry.error = err.message;
      store?.setPluginState(pluginId, {
        enabled: true,
        settings: entry.settings,
        lastStatus: 'error',
        lastError: err.message,
      });
      await eventBus?.emit(ATLAS_EVENTS.PLUGIN_ERROR, { pluginId, error: err.message });
      throw err;
    }
  }

  async function activateAll() {
    const results = [];
    for (const [id, entry] of registry) {
      if (!entry.enabled) continue;
      try {
        await activatePlugin(id);
        results.push({ id, ok: true, status: entry.status });
      } catch (err) {
        results.push({ id, ok: false, status: 'error', error: err.message });
      }
    }
    return results;
  }

  async function callPlugin(pluginId, method, args = {}) {
    const entry = registry.get(pluginId);
    if (!entry) throw new Error(`Unknown plugin: ${pluginId}`);
    if (!entry.enabled) throw new Error(`Plugin "${pluginId}" is disabled`);
    if (!entry.instance) await activatePlugin(pluginId);
    if (!entry.instance || typeof entry.instance.call !== 'function') {
      throw new Error(`Plugin "${pluginId}" does not expose backend.call()`);
    }
    return withTimeout(
      Promise.resolve(entry.instance.call(method, args)),
      callTimeoutMs,
      `${pluginId}.call(${method})`
    );
  }

  async function setEnabled(pluginId, enabled) {
    const entry = registry.get(pluginId);
    if (!entry) throw new Error(`Unknown plugin: ${pluginId}`);
    entry.enabled = Boolean(enabled);
    if (!entry.enabled && entry.instance) {
      await disposePlugin(pluginId);
    } else if (entry.enabled) {
      await activatePlugin(pluginId);
    }
    store?.setPluginState(pluginId, {
      enabled: entry.enabled,
      settings: entry.settings,
      lastStatus: entry.enabled ? entry.status : 'disabled',
      lastError: entry.error,
    });
    return getPluginSummary(pluginId);
  }

  async function disposePlugin(pluginId) {
    const entry = registry.get(pluginId);
    if (!entry?.instance) return;
    try {
      if (typeof entry.instance.dispose === 'function') {
        await withTimeout(Promise.resolve(entry.instance.dispose()), 5000, `${pluginId}.dispose`);
      }
    } finally {
      entry.instance = null;
      entry.status = entry.enabled ? 'stopped' : 'disabled';
      await eventBus?.emit(ATLAS_EVENTS.PLUGIN_DISPOSED, { pluginId });
    }
  }

  async function disposeAll() {
    for (const id of registry.keys()) {
      await disposePlugin(id);
    }
  }

  function getPluginSummary(pluginId) {
    const entry = registry.get(pluginId);
    if (!entry) return null;
    return {
      id: entry.record.id,
      name: entry.record.manifest.name,
      version: entry.record.manifest.version,
      kind: entry.record.manifest.kind,
      description: entry.record.manifest.description,
      author: entry.record.manifest.author,
      icon: entry.record.manifest.icon,
      order: entry.record.manifest.order,
      labels: entry.record.labels,
      permissions: entry.record.manifest.permissions,
      views: entry.record.manifest.views,
      hooks: entry.record.manifest.hooks,
      hasUi: Boolean(entry.record.manifest.ui),
      hasBackend: Boolean(entry.record.manifest.backend),
      enabled: entry.enabled,
      status: entry.status,
      error: entry.error,
    };
  }

  function listPlugins() {
    return [...registry.keys()].map(getPluginSummary);
  }

  return {
    init,
    activatePlugin,
    activateAll,
    callPlugin,
    setEnabled,
    disposePlugin,
    disposeAll,
    getPluginSummary,
    listPlugins,
  };
}
