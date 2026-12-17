/**
 * Browser Plugin Host (`atlasApi: 1`) — mounts, updates, and disposes `plugins/<id>/ui.mjs`
 * cleanly inside any container element, identical to Javis603/token-monitor's UI lifecycle.
 */

export function createBrowserPluginHost({ navigate, callHost }) {
  const activated = new Map(); // pluginId -> activatedModule

  function getActivated(pluginEntry) {
    if (activated.has(pluginEntry.id)) return activated.get(pluginEntry.id);
    const ctx = {
      pluginId: pluginEntry.id,
      manifest: pluginEntry.manifest,
      navigate,
      host: { call: callHost },
      backend: {
        async call(method, args = {}) {
          const res = await fetch(`/api/plugins/${pluginEntry.id}/call`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ method, args }),
          });
          if (!res.ok) throw new Error(`Backend RPC failed (${res.status})`);
          const json = await res.json();
          return json.result;
        },
      },
    };
    const mod = pluginEntry.module.activate(ctx);
    activated.set(pluginEntry.id, mod);
    return mod;
  }

  function mountView(pluginEntry, container, context) {
    const mod = getActivated(pluginEntry);
    if (!mod || typeof mod.mount !== 'function') {
      throw new Error(`Plugin "${pluginEntry.id}" does not provide mount()`);
    }
    return mod.mount(container, context);
  }

  function disposeAll() {
    for (const mod of activated.values()) {
      try {
        mod?.dispose?.();
      } catch {
        // isolate cleanup error
      }
    }
    activated.clear();
  }

  return { mountView, disposeAll };
}
