import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PLUGINS } from './generated-plugins.mjs';
import { createBrowserPluginHost } from './pluginHost.mjs';

const STORAGE_BOOKMARKS = 'it-security-atlas:bookmarks:v1';
const STORAGE_PROGRESS = 'it-security-atlas:progress:v1';
const STORAGE_PLUGINS = 'it-security-atlas:disabled-plugins:v1';
const STORAGE_THEME = 'it-security-atlas:theme:v1';
const STORAGE_EXEC_MODE = 'it-security-atlas:exec-mode:v1';
const VALID_LENSES = ['both', 'security', 'engineer', 'grc'];
const VALID_MASTERIES = new Set(['unread', 'learning', 'mastered']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const DEFAULT_VIEW = 'fi-insurance-hub';
const VIEW_ALIASES = { 'socratic-tutor': 'socratic-dojo' };

const NAV_GROUPS = [
  {
    id: 'brief',
    label: 'Command Brief',
    icon: '⚡',
    defaultView: 'fi-insurance-hub',
    views: ['fi-insurance-hub', 'trends-radar'],
    fallbackSub: 'FI Brief & Heat',
  },
  {
    id: 'feeds',
    label: 'Feed Intelligence',
    icon: '📡',
    defaultView: 'news-pulse',
    views: ['news-pulse'],
    fallbackSub: '18 Live Sources',
  },
  {
    id: 'atlas',
    label: 'Controls & Atlas',
    icon: '📚',
    defaultView: 'dictionary',
    views: ['dictionary', 'bridge', 'stack-map', 'export'],
    fallbackSub: '234 Terms & Audit',
  },
  {
    id: 'labs',
    label: 'Labs & Drills',
    icon: '🧪',
    defaultView: 'security-lab',
    views: ['security-lab', 'incident-drill', 'socratic-dojo', 'daily-quest'],
    fallbackSub: 'Sec Lab & Dojo',
  },
];

function normalizeViewId(viewId) {
  if (!viewId) return DEFAULT_VIEW;
  return VIEW_ALIASES[viewId] || viewId;
}

function readJsonLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeWorkspaceImport(rawText, validPluginIds) {
  const parsed = JSON.parse(String(rawText || '').trim());
  if (!isPlainObject(parsed)) {
    throw new Error('Workspace backup must be a JSON object.');
  }
  const hasKnownKey = ['bookmarks', 'progress', 'disabledPlugins', 'theme', 'execMode'].some(
    k => Object.prototype.hasOwnProperty.call(parsed, k)
  );
  if (!hasKnownKey) {
    throw new Error('Missing expected workspace fields (bookmarks, progress, disabledPlugins, theme, execMode).');
  }

  const result = {};

  if (parsed.bookmarks !== undefined) {
    if (!isPlainObject(parsed.bookmarks)) {
      throw new Error('Invalid "bookmarks" field: expected an object keyed by termId.');
    }
    const cleanBookmarks = {};
    for (const [key, rec] of Object.entries(parsed.bookmarks)) {
      if (FORBIDDEN_KEYS.has(key) || !isPlainObject(rec)) continue;
      const termId = typeof rec.termId === 'string' && rec.termId.trim() ? rec.termId.trim() : key;
      if (FORBIDDEN_KEYS.has(termId)) continue;
      const mastery = VALID_MASTERIES.has(rec.mastery) ? rec.mastery : 'learning';
      cleanBookmarks[termId] = {
        termId,
        mastery,
        note: typeof rec.note === 'string' ? rec.note.slice(0, 4000) : '',
        updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
      };
    }
    result.bookmarks = cleanBookmarks;
  }

  if (parsed.progress !== undefined) {
    if (!isPlainObject(parsed.progress)) {
      throw new Error('Invalid "progress" field: expected an object.');
    }
    const cleanProgress = {};
    for (const [k, v] of Object.entries(parsed.progress)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      cleanProgress[k] = v;
    }
    cleanProgress.xp = Number.isFinite(Number(cleanProgress.xp)) ? Math.max(0, Math.round(Number(cleanProgress.xp))) : 0;
    cleanProgress.streak = Number.isFinite(Number(cleanProgress.streak)) ? Math.max(0, Math.round(Number(cleanProgress.streak))) : 0;
    if (cleanProgress.masteredXpIds !== undefined && !Array.isArray(cleanProgress.masteredXpIds)) {
      cleanProgress.masteredXpIds = [];
    }
    if (cleanProgress.learningXpIds !== undefined && !Array.isArray(cleanProgress.learningXpIds)) {
      cleanProgress.learningXpIds = [];
    }
    result.progress = cleanProgress;
  }

  if (parsed.disabledPlugins !== undefined) {
    if (!Array.isArray(parsed.disabledPlugins)) {
      throw new Error('Invalid "disabledPlugins" field: expected an array.');
    }
    const filtered = [...new Set(parsed.disabledPlugins.filter(id => typeof id === 'string' && validPluginIds.has(id)))];
    if (filtered.length < validPluginIds.size) {
      result.disabledPlugins = filtered;
    }
  }

  if (parsed.theme === 'dark' || parsed.theme === 'light') {
    result.theme = parsed.theme;
  }

  if (typeof parsed.execMode === 'boolean') {
    result.execMode = parsed.execMode;
  }

  return result;
}

function parseHashState() {
  try {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw) return { view: DEFAULT_VIEW, termId: null, lens: null };
    const sp = new URLSearchParams(raw);
    return {
      view: normalizeViewId(sp.get('view')),
      termId: sp.get('term') || null,
      lens: VALID_LENSES.includes(sp.get('lens')) ? sp.get('lens') : null,
    };
  } catch {
    return { view: DEFAULT_VIEW, termId: null, lens: null };
  }
}

function writeHashState(view, termId, lens) {
  const sp = new URLSearchParams();
  if (view) sp.set('view', view);
  if (termId) sp.set('term', termId);
  if (lens && lens !== 'both' && VALID_LENSES.includes(lens)) sp.set('lens', lens);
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
  const [execMode, setExecMode] = useState(() => readJsonLocal(STORAGE_EXEC_MODE, false) === true);
  const [disabledPlugins, setDisabledPlugins] = useState(() => readJsonLocal(STORAGE_PLUGINS, []));
  const [bookmarks, setBookmarks] = useState(() => readJsonLocal(STORAGE_BOOKMARKS, {}));
  const [progress, setProgress] = useState(() => readJsonLocal(STORAGE_PROGRESS, { xp: 0, streak: 0 }));
  const [activeView, setActiveView] = useState(() => initialHash.view || DEFAULT_VIEW);
  const [viewParams, setViewParams] = useState(() => (initialHash.termId ? { termId: initialHash.termId } : {}));
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdActiveIdx, setCmdActiveIdx] = useState(0);
  const [pluginsOpen, setPluginsOpen] = useState(false);
  const [vdiPasteOpen, setVdiPasteOpen] = useState(false);
  const [vdiPasteText, setVdiPasteText] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const tabsRef = useRef(null);
  const cmdActiveRowRef = useRef(null);
  const vdiFileInputRef = useRef(null);

  const showToast = (message, tone = 'info') => {
    setToast({ message, tone, id: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  };

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(STORAGE_THEME, theme);
    } catch {
      // ignore storage restrictions
    }
  }, [theme]);

  // Sync Executive / Audit Focus Mode to storage & document root
  useEffect(() => {
    document.documentElement.dataset.execMode = execMode ? 'true' : 'false';
    try {
      localStorage.setItem(STORAGE_EXEC_MODE, JSON.stringify(execMode));
    } catch {
      // ignore storage restrictions
    }
  }, [execMode]);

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
      setLens(parsed.lens || 'both');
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

  const enabledPlugins = useMemo(
    () => PLUGINS.filter(p => !disabledPlugins.includes(p.id)),
    [disabledPlugins]
  );

  // Keep latest callbacks in refs so `pluginHost` stays a true singleton without stale closures
  const latestRef = useRef({ hubMode, bookmarks, lens, progress, dataset, execMode });
  latestRef.current = { hubMode, bookmarks, lens, progress, dataset, execMode };

  const navigate = (viewId, params = {}, { scrollTop = true } = {}) => {
    setActiveView(normalizeViewId(viewId));
    setViewParams(params);
    setCmdOpen(false);
    setHelpOpen(false);
    if (scrollTop) window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const callHost = async (method, args = {}) => {
    if (method === 'setBookmark') {
      const prevMap = latestRef.current.bookmarks || {};
      const existing = prevMap[args.termId] || {};
      const nextMastery = args.mastery ?? existing.mastery ?? 'learning';
      const record = {
        termId: args.termId,
        mastery: nextMastery,
        note: args.note !== undefined ? args.note : (existing.note || ''),
        updatedAt: new Date().toISOString(),
      };
      const next = { ...prevMap, [args.termId]: record };
      setBookmarks(next);
      localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify(next));

      // Award one-time XP when marking a term Learning (+5 XP) or Mastered (+25 XP)
      let xpDelta = 0;
      if (args.mastery) {
        const curProg = latestRef.current.progress || { xp: 0, streak: 0 };
        const masteredXpIds = Array.isArray(curProg.masteredXpIds) ? curProg.masteredXpIds : [];
        const learningXpIds = Array.isArray(curProg.learningXpIds) ? curProg.learningXpIds : [];
        let nextProg = null;
        if (nextMastery === 'mastered' && !masteredXpIds.includes(args.termId)) {
          xpDelta = 25;
          nextProg = {
            ...curProg,
            xp: (Number(curProg.xp) || 0) + xpDelta,
            masteredXpIds: [...masteredXpIds, args.termId],
            updatedAt: new Date().toISOString(),
          };
        } else if (nextMastery === 'learning' && !learningXpIds.includes(args.termId)) {
          xpDelta = 5;
          nextProg = {
            ...curProg,
            xp: (Number(curProg.xp) || 0) + xpDelta,
            learningXpIds: [...learningXpIds, args.termId],
            updatedAt: new Date().toISOString(),
          };
        }
        if (nextProg) {
          setProgress(nextProg);
          localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(nextProg));
          if (latestRef.current.hubMode === 'hub') {
            fetch('./api/progress', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ progress: nextProg }),
            }).catch(() => {});
          }
        }
        const totalMastered = Object.values(next).filter(b => b.mastery === 'mastered').length;
        const totalTerms = latestRef.current.dataset?.terms?.length || 234;
        const label = args.termName ? args.termName.split('(')[0].trim() : args.termId;
        const xpSuffix = xpDelta && !latestRef.current.execMode ? ` (+${xpDelta} XP)` : '';
        if (nextMastery === 'mastered') {
          showToast(`✓ ${label} marked Mastered${xpSuffix} · ${totalMastered}/${totalTerms} mastered`, 'mastered');
        } else if (nextMastery === 'learning') {
          showToast(`📖 ${label} added to Learning Queue${xpSuffix}`, 'learning');
        } else {
          showToast(`○ ${label} reset to Unread`, 'info');
        }
      }

      if (latestRef.current.hubMode === 'hub') {
        await fetch('./api/bookmarks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record),
        }).catch(() => {});
      }
      return { ...record, xpDelta };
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

  const toggleExecMode = () => {
    const next = !execMode;
    setExecMode(next);
    showToast(
      next
        ? '🏢 Executive Focus Mode enabled — XP hidden & compact header active'
        : 'Standard Workspace Mode restored',
      'info'
    );
  };

  const exportWorkspaceJson = async () => {
    const payload = {
      schema: 'it-security-atlas:workspace:v1',
      exportedAt: new Date().toISOString(),
      bookmarks,
      progress,
      disabledPlugins,
      theme,
      execMode,
    };
    const json = JSON.stringify(payload, null, 2);
    const stamp = payload.exportedAt.slice(0, 10);
    let downloaded = false;
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `it-security-atlas-workspace-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      downloaded = true;
    } catch {
      // ignore blocked downloads in locked-down VDI browsers
    }
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
        copied = true;
      }
    } catch {
      // clipboard API may be restricted in strict VDI frames
    }
    if (downloaded && copied) {
      showToast('✓ Workspace JSON exported (downloaded & copied)', 'mastered');
    } else if (downloaded) {
      showToast('✓ Workspace JSON exported (.json downloaded)', 'mastered');
    } else if (copied) {
      showToast('✓ Workspace JSON copied to clipboard', 'mastered');
    } else {
      setVdiPasteText(json);
      setVdiPasteOpen(true);
      showToast('Workspace JSON ready in box below — copy manually', 'info');
    }
  };

  const applyWorkspaceImport = async rawText => {
    try {
      const validIds = new Set(PLUGINS.map(p => p.id));
      const imported = sanitizeWorkspaceImport(rawText, validIds);
      const restoredParts = [];

      if (imported.bookmarks !== undefined) {
        setBookmarks(imported.bookmarks);
        localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify(imported.bookmarks));
        restoredParts.push(`${Object.keys(imported.bookmarks).length} bookmarks`);
        if (latestRef.current.hubMode === 'hub') {
          for (const rec of Object.values(imported.bookmarks)) {
            fetch('./api/bookmarks', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(rec),
            }).catch(() => {});
          }
        }
      }

      if (imported.progress !== undefined) {
        setProgress(imported.progress);
        localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(imported.progress));
        restoredParts.push(`${imported.progress.xp || 0} XP`);
        if (latestRef.current.hubMode === 'hub') {
          fetch('./api/progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ progress: imported.progress }),
          }).catch(() => {});
        }
      }

      if (imported.disabledPlugins !== undefined) {
        setDisabledPlugins(imported.disabledPlugins);
        localStorage.setItem(STORAGE_PLUGINS, JSON.stringify(imported.disabledPlugins));
        restoredParts.push('plugin layout');
      }

      if (imported.theme !== undefined) {
        setTheme(imported.theme);
      }

      if (imported.execMode !== undefined) {
        setExecMode(imported.execMode);
      }

      setVdiPasteText('');
      setVdiPasteOpen(false);
      showToast(
        `✓ Workspace restored (${restoredParts.length ? restoredParts.join(', ') : 'preferences updated'})`,
        'mastered'
      );
    } catch (err) {
      showToast(`✗ Import failed: ${err?.message || 'Invalid JSON backup'}`, 'error');
    }
  };

  const onImportWorkspaceFile = e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      applyWorkspaceImport(String(reader.result || ''));
    };
    reader.onerror = () => {
      showToast('✗ Could not read selected JSON file', 'error');
    };
    reader.readAsText(file);
  };

  const cmdMatches = useMemo(() => {
    if (!dataset) return [];
    const q = cmdQuery.toLowerCase().trim();
    const rankMap = new Map(dataset.rankings.map(r => [r.termId, r]));
    const list = q
      ? dataset.terms.filter(t => {
          const searchable = [
            t.name,
            t.id,
            (t.aliases || []).join(' '),
            t.glossary || '',
            (t.forSecurityAnalysts?.frameworks || []).join(' '),
            (t.tags || []).join(' '),
            t.forSecurityAnalysts?.attackSurface || '',
            (t.forSecurityAnalysts?.telemetry || []).join(' '),
            (t.articles || []).map(a => a.title || '').join(' '),
          ].join(' ').toLowerCase();
          return searchable.includes(q);
        })
      : [...dataset.terms];
    return list
      .sort((a, b) => (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0))
      .slice(0, 14)
      .map(t => ({ term: t, rank: rankMap.get(t.id) }));
  }, [dataset, cmdQuery]);

  const safeCmdIdx = cmdMatches.length > 0 ? Math.min(cmdActiveIdx, cmdMatches.length - 1) : 0;

  useEffect(() => {
    setCmdActiveIdx(0);
  }, [cmdQuery, cmdOpen]);

  useEffect(() => {
    if (cmdOpen && cmdActiveRowRef.current) {
      cmdActiveRowRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [cmdOpen, safeCmdIdx]);

  const cmdStateRef = useRef({ cmdOpen, cmdMatches, safeCmdIdx });
  cmdStateRef.current = { cmdOpen, cmdMatches, safeCmdIdx };

  // Global Cmd+K / Ctrl+K Command Palette, Arrow/Enter palette nav & ? Keyboard Shortcut Cheat-Sheet
  useEffect(() => {
    function onKey(e) {
      const tag = (e.target?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
      const cmdState = cmdStateRef.current;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(v => !v);
        setCmdQuery('');
        setCmdActiveIdx(0);
        return;
      }

      if (e.key === 'Escape') {
        setCmdOpen(false);
        setPluginsOpen(false);
        setHelpOpen(false);
        return;
      }

      if (cmdState.cmdOpen) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (cmdState.cmdMatches.length > 0) {
            setCmdActiveIdx(prev => (prev + 1) % cmdState.cmdMatches.length);
          }
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (cmdState.cmdMatches.length > 0) {
            setCmdActiveIdx(prev => (prev - 1 + cmdState.cmdMatches.length) % cmdState.cmdMatches.length);
          }
          return;
        }
        if (e.key === 'Enter' && !e.isComposing) {
          const picked = cmdState.cmdMatches[cmdState.safeCmdIdx] || cmdState.cmdMatches[0];
          if (picked) {
            e.preventDefault();
            callbacksRef.current.navigate('dictionary', { termId: picked.term.id });
          }
          return;
        }
      }

      if (!typing && e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setHelpOpen(v => !v);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const viewRegistry = useMemo(() => {
    const map = new Map();
    for (const plugin of enabledPlugins) {
      for (const view of plugin.manifest.views || []) {
        if (view?.id && !map.has(view.id)) {
          map.set(view.id, { plugin, view });
        }
      }
    }
    return map;
  }, [enabledPlugins]);

  const feedSourceSummary = dataset?.feedIntel?.summary;
  const termsCount = dataset?.terms?.length || 234;

  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map(group => {
      const resolvedViews = group.views
        .map(id => viewRegistry.get(id))
        .filter(Boolean);
      if (resolvedViews.length === 0) return null;
      const targetView = viewRegistry.has(group.defaultView)
        ? group.defaultView
        : resolvedViews[0].view.id;
      let subtitle = group.fallbackSub;
      if (group.id === 'feeds' && Number(feedSourceSummary?.totalSources) > 0) {
        const total = Number(feedSourceSummary.totalSources);
        const ok = feedSourceSummary.okCount;
        subtitle = typeof ok === 'number' && ok < total
          ? `${ok}/${total} Live Sources`
          : `${total} Live Sources`;
      } else if (group.id === 'atlas') {
        subtitle = `${termsCount} Terms & Audit`;
      }
      return { ...group, resolvedViews, targetView, subtitle };
    }).filter(Boolean);
  }, [viewRegistry, feedSourceSummary, termsCount]);

  const normalizedActiveView = normalizeViewId(activeView);
  const isHealthView = normalizedActiveView === 'system-health' && viewRegistry.has('system-health');

  const activeGroup = useMemo(() => {
    if (isHealthView) return null;
    return (
      visibleGroups.find(g => g.resolvedViews.some(rv => rv.view.id === normalizedActiveView)) ||
      visibleGroups[0] ||
      null
    );
  }, [visibleGroups, normalizedActiveView, isHealthView]);

  const handleRovingKeyDown = e => {
    const container = e.currentTarget;
    const buttons = Array.from(container.querySelectorAll('button:not(:disabled)'));
    const index = buttons.indexOf(document.activeElement);
    if (index < 0 || buttons.length === 0) return;
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const target =
      e.key === 'Home'
        ? buttons[0]
        : e.key === 'End'
          ? buttons[buttons.length - 1]
          : step
            ? buttons[(index + step + buttons.length) % buttons.length]
            : null;
    if (!target) return;
    e.preventDefault();
    target.focus();
  };

  const masteredCount = useMemo(
    () => Object.values(bookmarks).filter(b => b.mastery === 'mastered').length,
    [bookmarks]
  );

  // Strictly fail-closed: only green GATE PASS when dataset.gate.passed === true
  const gateOk = dataset?.gate?.passed === true;
  const gateLabel = !dataset ? 'CHECKING...' : gateOk ? 'GATE PASS' : 'GATE WARN';
  const healthAvailable = viewRegistry.has('system-health');

  return (
    <div className={`atlas-shell ${execMode ? 'is-exec-mode' : ''}`}>
      <header className="atlas-topbar">
        <div className="atlas-topbar-inner">
          <button type="button" className="atlas-brand" onClick={() => navigate(DEFAULT_VIEW)}>
            <span className="atlas-logo">A1</span>
            <span className="atlas-brand-text">
              <strong>IT &amp; Security Atlas</strong>
              <span>First-Principles · Mono-Plugin v3</span>
            </span>
          </button>

          <div className="atlas-actions">
            {!execMode && (
              <button
                type="button"
                className={`atlas-streak-btn ${(progress?.streak || 0) > 0 ? 'is-lit' : ''}`}
                onClick={() => navigate('daily-quest')}
                title="Open Daily 3-Min Security & IT Quest"
              >
                🔥 {progress?.streak || 0}d · ⚡ {progress?.xp || 0} XP
              </button>
            )}
            <div className="atlas-lens-switch" title="Switch primary explanation perspective" role="group" aria-label="Explanation lens">
              <button type="button" className={lens === 'both' ? 'is-active' : ''} onClick={() => setLens('both')}>Dual</button>
              <button type="button" className={lens === 'security' ? 'is-active' : ''} onClick={() => setLens('security')}>🛡️ Sec</button>
              <button type="button" className={lens === 'engineer' ? 'is-active' : ''} onClick={() => setLens('engineer')}>🔧 Eng</button>
              <button type="button" className={lens === 'grc' ? 'is-active' : ''} onClick={() => setLens('grc')}>⚖️ GRC</button>
            </div>
            <button
              type="button"
              className={`atlas-icon-btn atlas-exec-btn ${execMode ? 'is-active' : ''}`}
              onClick={toggleExecMode}
              aria-pressed={execMode}
              title="Executive / Audit Focus Mode (hides XP gamification & collapses hero)"
            >
              {execMode ? '🏢 Exec ✓' : '🏢 Exec'}
            </button>
            <button type="button" className="atlas-icon-btn" onClick={() => { setCmdOpen(true); setCmdQuery(''); setCmdActiveIdx(0); }}>
              Search <span className="atlas-kbd">⌘K</span>
            </button>
            <button type="button" className="atlas-icon-btn" onClick={() => setPluginsOpen(true)}>
              Plugins ({enabledPlugins.length}/{PLUGINS.length})
            </button>
            <button
              type="button"
              className="atlas-icon-btn"
              onClick={() => setHelpOpen(true)}
              title="Keyboard Shortcuts (?)"
              aria-label="Keyboard Shortcuts"
            >
              ?
            </button>
            <button
              type="button"
              className="atlas-icon-btn"
              onClick={() => setTheme(t => (t === 'dark' ? 'light' : 'dark'))}
              title="Toggle Dark/Light Theme"
              aria-label="Toggle Dark or Light Theme"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
          </div>
        </div>
      </header>

      <section className={`atlas-hero-strip ${execMode ? 'is-compact' : ''}`}>
        <div className="atlas-hero-copy">
          <h1>
            {execMode
              ? 'IT & Security Atlas — Executive & Audit Focus Mode'
              : 'Every security issue is a broken assumption inside an IT mechanism.'}
          </h1>
          {!execMode && (
            <p>
              {termsCount} first-principles mechanisms across 7 layers · Live 3-tier anchored Google Trends heat ·
              Real-time Security &amp; Regulatory buzz · Multi-lens translator for Security Analysts, Engineers, GRC &amp; Product.
            </p>
          )}
        </div>
        <button
          type="button"
          className={`atlas-watchdog ${isHealthView ? 'is-active' : ''}`}
          aria-current={isHealthView ? 'page' : undefined}
          disabled={!healthAvailable}
          onClick={() => navigate('system-health')}
          title={healthAvailable ? 'Open System Health & Deterministic Quality Gate' : 'System Health plugin disabled'}
        >
          <span className={`atlas-status-dot ${!dataset ? 'loading' : gateOk ? '' : 'warn'}`} aria-hidden="true" />
          <span>
            {hubMode === 'hub' ? 'LOCAL HUB (SQLite)' : 'STATIC SNAPSHOT'} ·{' '}
            {dataset
              ? execMode
                ? `${dataset.terms.length} terms`
                : `${dataset.terms.length} terms · ${masteredCount} mastered`
              : 'Loading...'}{' '}
            · {gateLabel}
          </span>
        </button>
      </section>

      {!execMode && (
        <div className="atlas-role-strip" aria-label="Quick role navigation">
          <span className="atlas-role-label">Start by role:</span>
          <button type="button" className="atlas-role-chip" onClick={() => { setLens('security'); navigate('incident-drill'); }}>🛡️ SOC / DFIR</button>
          <button type="button" className="atlas-role-chip" onClick={() => { setLens('engineer'); navigate('security-lab'); }}>🔐 AppSec / Dev</button>
          <button type="button" className="atlas-role-chip" onClick={() => { setLens('grc'); navigate('fi-insurance-hub'); }}>⚖️ GRC / Audit</button>
          <button type="button" className="atlas-role-chip" onClick={() => { setLens('grc'); navigate('export'); }}>🧠 MRM / DORA</button>
          <button type="button" className="atlas-role-chip" onClick={() => { setLens('grc'); setExecMode(true); navigate('fi-insurance-hub'); }}>🏢 Exec / Board</button>
          <button type="button" className="atlas-role-chip" onClick={() => { setLens('grc'); navigate('dictionary'); }}>📋 PM / Business</button>
        </div>
      )}

      {visibleGroups.length > 0 && (
        <nav
          ref={tabsRef}
          className={`atlas-tabs cols-${Math.min(visibleGroups.length, 4)}`}
          aria-label="Dashboard workspaces"
          onKeyDown={handleRovingKeyDown}
        >
          {visibleGroups.map(group => {
            const isActive = activeGroup?.id === group.id;
            return (
              <button
                key={group.id}
                type="button"
                className={`atlas-tab ${isActive ? 'is-active' : ''}`}
                data-group={group.id}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => navigate(group.targetView)}
              >
                <span className="atlas-tab-icon" aria-hidden="true">{group.icon}</span>
                <span className="atlas-tab-copy">
                  <span className="atlas-tab-label">{group.label}</span>
                  <span className="atlas-tab-sub">{group.subtitle}</span>
                </span>
              </button>
            );
          })}
        </nav>
      )}

      <main className="atlas-main">
        {isHealthView ? (
          <nav className="atlas-subtabs" aria-label="System Health navigation">
            <span className="atlas-subtabs-crumb">🛡️ System Health &amp; Deterministic Quality Gate</span>
            <button
              type="button"
              className="atlas-subtab atlas-subtabs-back"
              onClick={() => navigate(DEFAULT_VIEW)}
            >
              ← Back to Command Brief
            </button>
          </nav>
        ) : activeGroup && activeGroup.resolvedViews.length >= 2 ? (
          <nav
            className="atlas-subtabs"
            aria-label={`${activeGroup.label} views`}
            onKeyDown={handleRovingKeyDown}
          >
            {activeGroup.resolvedViews.map(({ view }) => {
              const isSubActive = normalizedActiveView === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  className={`atlas-subtab ${isSubActive ? 'is-active' : ''}`}
                  data-view={view.id}
                  aria-current={isSubActive ? 'page' : undefined}
                  onClick={() => navigate(view.id)}
                >
                  {view.title}
                </button>
              );
            })}
          </nav>
        ) : null}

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

      {toast && (
        <div className={`atlas-toast tone-${toast.tone}`} role="status" aria-live="polite" key={toast.id}>
          {toast.message}
        </div>
      )}

      {cmdOpen && (
        <div className="atlas-modal-backdrop" onClick={() => setCmdOpen(false)}>
          <div className="atlas-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Quick Jump Command Palette">
            <div className="atlas-modal-head">
              <input
                autoFocus
                placeholder="Search terms, frameworks, RFCs or telemetry (e.g., HKMA, DORA, PCI-DSS, FAPI, eBPF, RFC)..."
                value={cmdQuery}
                onChange={e => setCmdQuery(e.target.value)}
              />
              <button className="atlas-icon-btn" onClick={() => setCmdOpen(false)}>ESC</button>
            </div>
            <div className="atlas-modal-body">
              {cmdMatches.length === 0 ? (
                <div className="atlas-cmd-empty">
                  No terms match &ldquo;{cmdQuery}&rdquo;. Try a regulator (HKMA, DORA, PCI-DSS, FAPI), protocol, or RFC.
                </div>
              ) : (
                cmdMatches.map(({ term, rank }, idx) => {
                  const isSelected = idx === safeCmdIdx;
                  const fws = (term.forSecurityAnalysts?.frameworks || []).slice(0, 4);
                  return (
                    <button
                      key={term.id}
                      ref={isSelected ? cmdActiveRowRef : null}
                      className={`atlas-cmd-row ${isSelected ? 'is-selected' : ''}`}
                      aria-selected={isSelected}
                      onMouseEnter={() => setCmdActiveIdx(idx)}
                      onClick={() => navigate('dictionary', { termId: term.id })}
                    >
                      <div className="atlas-cmd-copy">
                        <strong>{term.name}</strong>
                        <span>{term.glossary.slice(0, 115)}...</span>
                        {fws.length > 0 && (
                          <div className="atlas-cmd-meta">
                            {fws.map(fw => <span key={fw} className="atlas-cmd-fw">{fw}</span>)}
                          </div>
                        )}
                      </div>
                      <span className="atlas-kbd">#{rank?.rank ?? '-'} {rank?.tier || ''}</span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="atlas-modal-foot">
              <span><span className="atlas-kbd">↑</span> <span className="atlas-kbd">↓</span> navigate</span>
              <span><span className="atlas-kbd">↵</span> open term</span>
              <span><span className="atlas-kbd">ESC</span> close</span>
            </div>
          </div>
        </div>
      )}

      {helpOpen && (
        <div className="atlas-modal-backdrop" onClick={() => setHelpOpen(false)}>
          <div className="atlas-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Keyboard Shortcuts">
            <div className="atlas-modal-head">
              <strong>Keyboard Shortcuts &amp; Power Navigation</strong>
              <button className="atlas-icon-btn" onClick={() => setHelpOpen(false)}>ESC</button>
            </div>
            <div className="atlas-modal-body">
              <div className="atlas-shortcut-row"><strong>Quick-jump any of {termsCount} terms, frameworks &amp; RFCs</strong><span className="atlas-kbd">⌘K / Ctrl+K</span></div>
              <div className="atlas-shortcut-row"><strong>Navigate &amp; jump directly inside Command Palette</strong><span className="atlas-kbd">↑ ↓ · ↵</span></div>
              <div className="atlas-shortcut-row"><strong>Navigate across the 4 workspace tabs &amp; sub-tabs</strong><span className="atlas-kbd">← → · Home / End</span></div>
              <div className="atlas-shortcut-row"><strong>Open or close this shortcuts cheat-sheet</strong><span className="atlas-kbd">?</span></div>
              <div className="atlas-shortcut-row"><strong>Close active modal / search overlay</strong><span className="atlas-kbd">ESC</span></div>
              <div className="atlas-shortcut-row"><strong>Command Brief (FI &amp; Insurance Hub + Heat &amp; Trends)</strong><span>Command Brief tab</span></div>
              <div className="atlas-shortcut-row"><strong>Feed Intelligence (Live threat &amp; regulatory feeds)</strong><span>Feed Intelligence tab</span></div>
              <div className="atlas-shortcut-row"><strong>System Health &amp; Deterministic Quality Gate</strong><span>Header → GATE PASS / WARN</span></div>
              <div className="atlas-shortcut-row"><strong>⚖️ GRC Lens (Regulatory risk, frameworks &amp; audit evidence)</strong><span>Topbar → ⚖️ GRC</span></div>
              <div className="atlas-shortcut-row"><strong>🏢 Exec Mode (Hide XP gamification, role strip &amp; compact hero)</strong><span>Topbar → 🏢 Exec</span></div>
              <div className="atlas-shortcut-row"><strong>VDI Workspace Backup &amp; Restore (Export / Import JSON)</strong><span>Plugins modal</span></div>
              <div className="atlas-shortcut-row"><strong>Mark term Learning (+5 XP) or Mastered (+25 XP)</strong><span>Controls &amp; Atlas → Dictionary</span></div>
              <div className="atlas-shortcut-row"><strong>Test JWT/JWE, SSRF, CSP &amp; Prompt Injection payloads</strong><span>Labs &amp; Drills → Sec Lab</span></div>
              <div className="atlas-shortcut-row"><strong>Jane Street Socratic mastery + Devil&apos;s Advocate</strong><span>Labs &amp; Drills → Socratic Dojo</span></div>
              <div className="atlas-shortcut-row"><strong>Keep streak alive &amp; practice flashcards</strong><span>Labs &amp; Drills → Daily Quest</span></div>
            </div>
          </div>
        </div>
      )}

      {pluginsOpen && (
        <div className="atlas-modal-backdrop" onClick={() => setPluginsOpen(false)}>
          <div className="atlas-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Plugins and Workspace Portability">
            <div className="atlas-modal-head">
              <strong>Loaded Mono-Plugins (atlasApi: 1)</strong>
              <button className="atlas-icon-btn" onClick={() => setPluginsOpen(false)}>Close</button>
            </div>
            <div className="atlas-modal-body">
              <div className="atlas-vdi-card">
                <div className="atlas-vdi-head">
                  <div>
                    <h4>Workspace Portability (Non-Persistent VDI Backup &amp; Restore)</h4>
                    <p>
                      Save bookmarks, analyst notes, mastery progress, plugin layout &amp; Exec Mode before VDI logoff, or restore on a fresh session.
                    </p>
                  </div>
                </div>
                <div className="atlas-vdi-actions">
                  <button type="button" className="atlas-icon-btn atlas-vdi-primary" onClick={exportWorkspaceJson}>
                    ⬇ Export Workspace JSON
                  </button>
                  <button
                    type="button"
                    className="atlas-icon-btn"
                    onClick={() => vdiFileInputRef.current?.click()}
                  >
                    ⬆ Import Workspace JSON
                  </button>
                  <button
                    type="button"
                    className="atlas-icon-btn"
                    onClick={() => setVdiPasteOpen(v => !v)}
                    aria-expanded={vdiPasteOpen}
                  >
                    {vdiPasteOpen ? 'Hide Paste Box' : '📋 Paste JSON'}
                  </button>
                  <input
                    ref={vdiFileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={onImportWorkspaceFile}
                    style={{ display: 'none' }}
                    aria-label="Import Workspace JSON file"
                  />
                </div>
                {vdiPasteOpen && (
                  <div className="atlas-vdi-paste">
                    <textarea
                      rows={4}
                      placeholder='Paste exported workspace JSON here (e.g. {"bookmarks": {...}, "progress": {...}})...'
                      value={vdiPasteText}
                      onChange={e => setVdiPasteText(e.target.value)}
                    />
                    <div className="atlas-vdi-paste-bar">
                      <button
                        type="button"
                        className="atlas-icon-btn atlas-vdi-primary"
                        onClick={() => applyWorkspaceImport(vdiPasteText)}
                        disabled={!vdiPasteText.trim()}
                      >
                        Restore From Pasted JSON
                      </button>
                    </div>
                  </div>
                )}
              </div>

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
