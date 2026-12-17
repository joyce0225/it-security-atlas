/**
 * Deterministic, error-isolated typed Event Bus for the Atlas kernel & plugin host.
 * Zero external dependencies.
 */

export const ATLAS_EVENTS = Object.freeze({
  MODEL_LOADED: 'model:loaded',
  SNAPSHOT_UPDATED: 'snapshot:updated',
  TRENDS_SYNCED: 'trends:synced',
  NEWS_SYNCED: 'news:synced',
  RANKING_COMPUTED: 'ranking:computed',
  PLUGIN_ACTIVATED: 'plugin:activated',
  PLUGIN_DISPOSED: 'plugin:disposed',
  PLUGIN_ERROR: 'plugin:error',
  BOOKMARK_CHANGED: 'bookmark:changed',
  GATE_VERIFIED: 'gate:verified',
});

export function createEventBus({ maxHistory = 100, onError = null } = {}) {
  const listeners = new Map();
  const history = [];

  function on(event, handler) {
    if (typeof event !== 'string' || typeof handler !== 'function') {
      throw new TypeError('Event name must be string and handler must be function');
    }
    if (!listeners.has(event)) listeners.set(event, new Set());
    const set = listeners.get(event);
    set.add(handler);
    return () => {
      set.delete(handler);
      if (set.size === 0) listeners.delete(event);
    };
  }

  async function emit(event, payload = {}) {
    const entry = {
      event,
      timestamp: new Date().toISOString(),
      payload,
    };
    history.push(entry);
    if (history.length > maxHistory) history.shift();

    const targets = [
      ...(listeners.get(event) ?? []),
      ...(listeners.get('*') ?? []),
    ];

    const results = [];
    for (const fn of targets) {
      try {
        results.push(await fn(entry));
      } catch (err) {
        if (typeof onError === 'function') {
          onError(err, entry);
        }
      }
    }
    return results;
  }

  function getHistory(limit = 25) {
    return history.slice(-limit);
  }

  function clear() {
    listeners.clear();
    history.length = 0;
  }

  return { on, emit, getHistory, clear };
}
