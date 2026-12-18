import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PLUGINS } from './generated-plugins.mjs';
import { createBrowserPluginHost } from './pluginHost.mjs';

const STORAGE_BOOKMARKS = 'it-security-atlas:bookmarks:v1';
const STORAGE_PROGRESS = 'it-security-atlas:progress:v1';
const STORAGE_PLUGINS = 'it-security-atlas:disabled-plugins:v1';
const STORAGE_THEME = 'it-security-atlas:theme:v1';

function readJsonLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function parseHashState() {
  try {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw) return { view: 'trends-radar', termId: null, lens: null };
    const sp = new URLSearchParams(raw);
    return {
      view: sp.get('view') || 'trends-radar',
      termId: sp.get('term') || null,
      lens: ['both', 'security', 'engineer'].includes(sp.get('lens')) ? sp.get('lens') : null,
    };
  } catch {
    return { view: 'trends-radar', termId: null, lens: null };
  }
}

function writeHashState(view, termId, lens) {
  const sp = new URLSearchParams();
  if (view) sp.set('view', view);
  if (termId) sp.set('term', termId);
  if (lens && lens !== 'both') sp.set('lens', lens);
  const nextHash = `#${sp.toString()}`;
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, '', nextHash);
  }
}

function PluginSurface({ pluginEntry, host, dataset, lens, bookmarks, progress, params }) {
  const containerRef = useRef(null);
  const instanceRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !pluginEntry || !dataset) return undefined;
    el.innerHTML = '';
    const mounted = host.mountView(pluginEntry, el, {
      viewId: pluginEntry.manifest.views?.[0]?.id || pluginEntry.id,
      surface: 'page',
      dataset,
      lens,
      bookmarks,
      progress,
      params,
    });
    instanceRef.current = mounted;
    return () => {
      try {
        mounted?.dispose?.();
      } catch {
        // ignore plugin cleanup errors
      }
      instanceRef.current = null;
      el.innerHTML = '';
    };
  }, [pluginEntry?.id, host]);

  useEffect(() => {
    if (!instanceRef.current?.update || !dataset) return;
    instanceRef.current.update({ dataset, lens, bookmarks, progress, params });
  }, [dataset, lens, bookmarks, progress, params]);

  return <div ref={containerRef} className="atlas-plugin-stage" />;
}

function AtlasApp() {
  const initialHash = useMemo(() => parseHashState(), []);
  const [dataset, setDataset] = useState(null);
  const [hubMode, setHubMode] = useState(() => (window.__ATLAS_HUB__ ? 'hub' : 'static'));
  const [error, setError] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem(STORAGE_THEME) || 'dark');
  const [lens, setLens] = useState(() => initialHash.lens || 'both');
  const [disabledPlugins, setDisabledPlugins] = useState(() => readJsonLocal(STORAGE_PLUGINS, []));
  const [bookmarks, setBookmarks] = useState(() => readJsonLocal(STORAGE_BOOKMARKS, {}));
  const [progress, setProgress] = useState(() => readJsonLocal(STORAGE_PROGRESS, { xp: 0, streak: 0 }));
  const [activeView, setActiveView] = useState(() => initialHash.view || 'trends-radar');
  const [viewParams, setViewParams] = useState(() => (initialHash.termId ? { termId: initialHash.termId } : {}));
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [pluginsOpen, setPluginsOpen] = useState(false);

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORAGE_THEME, theme);
  }, [theme]);

  // Sync URL hash for shareable deep links & reload persistence
  useEffect(() => {
    writeHashState(activeView, activeView === 'dictionary' ? viewParams?.termId : null, lens);
  }, [activeView, viewParams?.termId, lens]);

  // Support browser back/forward navigation via hashchange
  useEffect(() => {
    function onHashChange() {
      const parsed = parseHashState();
      setActiveView(parsed.view);
      setViewParams(parsed.termId ? { termId: parsed.termId } : {});
      if (parsed.lens) setLens(parsed.lens);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Zero-404 data loader: only queries `/api/snapshot` when served by Local Hub (`window.__ATLAS_HUB__`)
  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (window.__ATLAS_HUB__) {
        try {
          const hubRes = await fetch('./api/snapshot', { cache: 'no-store' });
          if (hubRes.ok) {
            const data = await hubRes.json();
            if (!cancelled) {
              setDataset(data);
              setHubMode('hub');
              const [bmRes, progRes] = await Promise.all([
                fetch('./api/bookmarks', { cache: 'no-store' }).catch(() => null),
                fetch('./api/progress', { cache: 'no-store' }).catch(() => null),
              ]);
              if (bmRes?.ok) {
                const bmJson = await bmRes.json();
                const map = {};
                for (const b of bmJson.bookmarks || []) map[b.termId] = b;
                setBookmarks(map);
              }
              if (progRes?.ok) {
                const progJson = await progRes.json();
                if (progJson.progress) setProgress(progJson.progress);
              }
              return;
            }
          }
        } catch {
          // fall back cleanly to static bundle
        }
      }
      try {
        const res = await fetch('./data/atlas.json', { cache: 'no-store' });
        if (!res.ok) throw new Error(`Failed to load dataset (HTTP ${res.status})`);
        const data = await res.json();
        if (!cancelled) {
          setDataset(data);
          setHubMode('static');
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(v => !v);
        setCmdQuery('');
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setPluginsOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const enabledPlugins = useMemo(
    () => PLUGINS.filter(p => !disabledPlugins.includes(p.id)),
    [disabledPlugins]
  );

  // Keep latest callbacks in refs so `pluginHost` stays a true singleton without stale closures
  const latestRef = useRef({ hubMode, bookmarks, lens, progress });
  latestRef.current = { hubMode, bookmarks, lens, progress };

  const navigate = (viewId, params = {}, { scrollTop = true } = {}) => {
    setActiveView(viewId);
    setViewParams(params);
    setCmdOpen(false);
    if (scrollTop) window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const callHost = async (method, args = {}) => {
    if (method === 'setBookmark') {
      const prevMap = latestRef.current.bookmarks || {};
      const existing = prevMap[args.termId] || {};
      const record = {
        termId: args.termId,
        mastery: args.mastery ?? existing.mastery ?? 'learning',
        note: args.note !== undefined ? args.note : (existing.note || ''),
        updatedAt: new Date().toISOString(),
      };
      const next = { ...prevMap, [args.termId]: record };
      setBookmarks(next);
      localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify(next));
      if (latestRef.current.hubMode === 'hub') {
        await fetch('./api/bookmarks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record),
        }).catch(() => {});
      }
      return record;
    }
    if (method === 'saveProgress') {
      const next = { ...args, updatedAt: new Date().toISOString() };
      setProgress(next);
      localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(next));
      if (latestRef.current.hubMode === 'hub') {
        await fetch('./api/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ progress: next }),
        }).catch(() => {});
      }
      return next;
    }
    return null;
  };

  const callbacksRef = useRef({ navigate, callHost });
  callbacksRef.current = { navigate, callHost };

  const pluginHost = useMemo(
    () => createBrowserPluginHost({
      navigate: (...args) => callbacksRef.current.navigate(...args),
      callHost: (...args) => callbacksRef.current.callHost(...args),
    }),
    []
  );

  const activePlugin = useMemo(() => {
    return (
      enabledPlugins.find(p => p.manifest.views?.some(v => v.id === activeView)) ||
      enabledPlugins[0] ||
      null
    );
  }, [enabledPlugins, activeView]);

  const togglePlugin = pluginId => {
    setDisabledPlugins(prev => {
      const next = prev.includes(pluginId)
        ? prev.filter(id => id !== pluginId)
        : [...prev, pluginId];
      if (next.length >= PLUGINS.length) return prev;
      localStorage.setItem(STORAGE_PLUGINS, JSON.stringify(next));
      return next;
    });
  };

  const cmdMatches = useMemo(() => {
    if (!dataset) return [];
    const q = cmdQuery.toLowerCase().trim();
    const rankMap = new Map(dataset.rankings.map(r => [r.termId, r]));
    const list = q
      ? dataset.terms.filter(t => `${t.name} ${t.id} ${(t.aliases || []).join(' ')} ${t.glossary}`.toLowerCase().includes(q))
      : dataset.terms.slice(0, 12);
    return list
      .sort((a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0))
      .slice(0, 14)
      .map(t => ({ term: t, rank: rankMap.get(t.id) }));
  }, [dataset, cmdQuery]);

  const masteredCount = useMemo(
    () => Object.values(bookmarks).filter(b => b.mastery === 'mastered').length,
    [bookmarks]
  );

  const gateOk = dataset?.gate?.passed !== false;

  return (
    <div className="atlas-shell">
      <header className="atlas-topbar">
        <div className="atlas-topbar-inner">
          <button className="atlas-brand" onClick={() => navigate('trends-radar')}>
            <span className="atlas-logo">A1</span>
            <span className="atlas-brand-text">
              <strong>IT &amp; Security Atlas</strong>
              <span>First-Principles · Mono-Plugin v2</span>
            </span>
          </button>

          <nav className="atlas-tabs" aria-label="Plugins">
            {enabledPlugins.map(p => {
              const view = p.manifest.views?.[0];
              if (!view) return null;
              const isActive = activePlugin?.id === p.id;
              return (
                <button
                  key={p.id}
                  className={`atlas-tab ${isActive ? 'is-active' : ''}`}
                  onClick={() => navigate(view.id)}
                >
                  {view.title}
                </button>
              );
            })}
          </nav>

          <div className="atlas-actions">
            <button
              className={`atlas-streak-btn ${(progress?.streak || 0) > 0 ? 'is-lit' : ''}`}
              onClick={() => navigate('daily-quest')}
              title="Open Daily 3-Min Security & IT Quest"
            >
              🔥 {progress?.streak || 0}d · ⚡ {progress?.xp || 0} XP
            </button>
            <div className="atlas-lens-switch" title="Switch primary explanation perspective">
              <button className={lens === 'both' ? 'is-active' : ''} onClick={() => setLens('both')}>Dual</button>
              <button className={lens === 'security' ? 'is-active' : ''} onClick={() => setLens('security')}>🛡️ Sec</button>
              <button className={lens === 'engineer' ? 'is-active' : ''} onClick={() => setLens('engineer')}>🔧 Eng</button>
            </div>
            <button className="atlas-icon-btn" onClick={() => { setCmdOpen(true); setCmdQuery(''); }}>
              Search <span className="atlas-kbd">⌘K</span>
            </button>
            <button className="atlas-icon-btn" onClick={() => setPluginsOpen(true)}>
              Plugins ({enabledPlugins.length}/{PLUGINS.length})
            </button>
            <button
              className="atlas-icon-btn"
              onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
              title="Toggle Dark/Light Theme"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
          </div>
        </div>
      </header>

      <section className="atlas-hero-strip">
        <div>
          <h1>Every security issue is a broken assumption inside an IT mechanism.</h1>
          <p>
            {dataset?.terms?.length || 140} first-principles mechanisms across 7 layers · Live 3-tier anchored Google Trends heat ·
            Real-time Security &amp; Hacker News buzz · Dual-lens translator for Security Analysts &amp; Engineers.
          </p>
        </div>
        <div className="atlas-watchdog" title="Deterministic Quality Gate & Runtime Mode">
          <span className={`atlas-status-dot ${gateOk ? '' : 'warn'}`} />
          <span>
            {hubMode === 'hub' ? 'LOCAL HUB (SQLite)' : 'STATIC SNAPSHOT'} ·{' '}
            {dataset ? `${dataset.terms.length} terms · ${masteredCount} mastered` : 'Loading...'} ·{' '}
            {gateOk ? 'GATE PASS' : 'GATE WARN'}
          </span>
        </div>
      </section>

      <main className="atlas-main">
        {error ? (
          <div className="gtr-empty">Error loading Atlas data: {error}</div>
        ) : !dataset ? (
          <div className="gtr-empty">Loading live IT &amp; Security Atlas intelligence snapshot...</div>
        ) : activePlugin ? (
          <PluginSurface
            pluginEntry={activePlugin}
            host={pluginHost}
            dataset={dataset}
            lens={lens}
            bookmarks={bookmarks}
            progress={progress}
            params={viewParams}
          />
        ) : (
          <div className="gtr-empty">No enabled UI plugins.</div>
        )}
      </main>

      <footer className="atlas-footer">
        <div className="atlas-footer-inner">
          <span>
            <strong>IT &amp; Security Atlas</strong> · Snapshot: {dataset?.generatedAt?.slice(0, 16)?.replace('T', ' ') || '—'} UTC ·
            Plugin API: <code>atlasApi: 1</code>
          </span>
          <span>
            <a href="https://github.com/joyce0225/it-security-atlas" target="_blank" rel="noopener noreferrer">
              GitHub Repository
            </a>{' '}
            · Inspired by token-monitor, LASR &amp; agent-autoloop
          </span>
        </div>
      </footer>

      {cmdOpen && (
        <div className="atlas-modal-backdrop" onClick={() => setCmdOpen(false)}>
          <div className="atlas-modal" onClick={e => e.stopPropagation()}>
            <div className="atlas-modal-head">
              <input
                autoFocus
                placeholder="Jump to any IT & Security term (e.g., MCP, eBPF, BOLA, OAuth, SPIFFE)..."
                value={cmdQuery}
                onChange={e => setCmdQuery(e.target.value)}
              />
              <button className="atlas-icon-btn" onClick={() => setCmdOpen(false)}>ESC</button>
            </div>
            <div className="atlas-modal-body">
              {cmdMatches.map(({ term, rank }) => (
                <button
                  key={term.id}
                  className="atlas-cmd-row"
                  onClick={() => navigate('dictionary', { termId: term.id })}
                >
                  <div>
                    <strong>{term.name}</strong>
                    <span>{term.glossary.slice(0, 115)}...</span>
                  </div>
                  <span className="atlas-kbd">#{rank?.rank ?? '-'} {rank?.tier || ''}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {pluginsOpen && (
        <div className="atlas-modal-backdrop" onClick={() => setPluginsOpen(false)}>
          <div className="atlas-modal" onClick={e => e.stopPropagation()}>
            <div className="atlas-modal-head">
              <strong>Loaded Mono-Plugins (atlasApi: 1)</strong>
              <button className="atlas-icon-btn" onClick={() => setPluginsOpen(false)}>Close</button>
            </div>
            <div className="atlas-modal-body">
              {PLUGINS.map(p => {
                const isOn = !disabledPlugins.includes(p.id);
                return (
                  <div key={p.id} className="atlas-plugin-row">
                    <div>
                      <h4>{p.manifest.name} <small style={{ color: 'var(--muted)' }}>v{p.manifest.version}</small></h4>
                      <p>{p.manifest.description}</p>
                      <div className="atlas-plugin-badges">
                        <span>{p.manifest.kind}</span>
                        {(p.manifest.permissions || []).map(perm => <span key={perm}>{perm}</span>)}
                      </div>
                    </div>
                    <button className="atlas-icon-btn" onClick={() => togglePlugin(p.id)}>
                      {isOn ? 'Enabled ✓' : 'Disabled'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<AtlasApp />);
