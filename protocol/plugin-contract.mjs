/**
 * atlasApi: 1 — Plugin Contract & Manifest Validator
 * Inspired by Javis603/token-monitor (manifest.json + ui.mjs + backend.mjs)
 * and KKKKhazix/agent-autoloop (swappable multi-axis plugin interfaces).
 *
 * Zero external dependencies. Safe for Node and Browser.
 */

export const ATLAS_PLUGIN_API_VERSION = 1;

export const PLUGIN_KINDS = Object.freeze([
  'source',
  'enricher',
  'surface',
  'exporter',
  'hybrid',
]);

export const PLUGIN_SURFACES = Object.freeze([
  'page',
  'home',
  'sidebar',
  'toolbar',
  'command',
]);

export const PLUGIN_PERMISSIONS = Object.freeze([
  'data:read',
  'data:write',
  'network:outbound',
  'storage:local',
  'export:files',
  'ui:panel',
  'cli:command',
]);

const ID_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function isSafeRelativePath(p) {
  if (typeof p !== 'string' || p.length === 0) return false;
  if (p.startsWith('/') || p.startsWith('\\') || p.includes('..') || /^[A-Za-z]:/.test(p)) {
    return false;
  }
  return true;
}

/**
 * Validate an atlasApi: 1 plugin manifest.
 * Returns { ok: boolean, errors: string[], manifest?: object }
 */
export function validatePluginManifest(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Manifest must be a JSON object'] };
  }

  if (raw.atlasApi !== ATLAS_PLUGIN_API_VERSION) {
    errors.push(`manifest.atlasApi must be ${ATLAS_PLUGIN_API_VERSION}`);
  }
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) {
    errors.push('manifest.id must be lowercase kebab-case (2-48 chars)');
  }
  if (typeof raw.name !== 'string' || raw.name.trim().length < 2) {
    errors.push('manifest.name must be a non-empty string');
  }
  if (typeof raw.version !== 'string' || !SEMVER_RE.test(raw.version)) {
    errors.push('manifest.version must be valid semver (e.g. 1.0.0)');
  }
  if (typeof raw.description !== 'string' || raw.description.trim().length < 8) {
    errors.push('manifest.description must be at least 8 characters');
  }
  if (!PLUGIN_KINDS.includes(raw.kind)) {
    errors.push(`manifest.kind must be one of: ${PLUGIN_KINDS.join(', ')}`);
  }

  if (!Array.isArray(raw.files) || raw.files.length === 0) {
    errors.push('manifest.files must declare all packaged files');
  } else {
    for (const f of raw.files) {
      if (!isSafeRelativePath(f)) {
        errors.push(`manifest.files contains unsafe path: ${String(f)}`);
      }
    }
  }

  const fileSet = new Set(Array.isArray(raw.files) ? raw.files : []);

  for (const field of ['ui', 'css', 'backend']) {
    if (raw[field] !== undefined) {
      if (!isSafeRelativePath(raw[field])) {
        errors.push(`manifest.${field} must be a safe relative path`);
      } else if (!fileSet.has(raw[field])) {
        errors.push(`manifest.${field} ("${raw[field]}") must also be listed in manifest.files`);
      }
    }
  }

  if (!raw.ui && !raw.backend) {
    errors.push('Plugin must declare at least one of manifest.ui or manifest.backend');
  }

  if (raw.permissions !== undefined) {
    if (!Array.isArray(raw.permissions)) {
      errors.push('manifest.permissions must be an array');
    } else {
      for (const perm of raw.permissions) {
        if (!PLUGIN_PERMISSIONS.includes(perm)) {
          errors.push(`Unknown permission "${String(perm)}"`);
        }
      }
    }
  }

  if (raw.views !== undefined) {
    if (!Array.isArray(raw.views)) {
      errors.push('manifest.views must be an array');
    } else {
      const viewIds = new Set();
      for (const view of raw.views) {
        if (!view || typeof view !== 'object') {
          errors.push('Each entry in manifest.views must be an object');
          continue;
        }
        if (typeof view.id !== 'string' || !ID_RE.test(view.id)) {
          errors.push(`Invalid view.id: ${String(view.id)}`);
        } else if (viewIds.has(view.id)) {
          errors.push(`Duplicate view.id: ${view.id}`);
        } else {
          viewIds.add(view.id);
        }
        if (typeof view.title !== 'string' || view.title.trim().length < 2) {
          errors.push(`View "${view.id}" requires a title`);
        }
        if (!Array.isArray(view.surfaces) || view.surfaces.length === 0) {
          errors.push(`View "${view.id}" must declare at least one surface`);
        } else {
          for (const s of view.surfaces) {
            if (!PLUGIN_SURFACES.includes(s)) {
              errors.push(`View "${view.id}" declares unknown surface "${String(s)}"`);
            }
          }
        }
        if (view.defaultSurfaces !== undefined) {
          if (!Array.isArray(view.defaultSurfaces)) {
            errors.push(`View "${view.id}" defaultSurfaces must be an array`);
          } else {
            for (const ds of view.defaultSurfaces) {
              if (!Array.isArray(view.surfaces) || !view.surfaces.includes(ds)) {
                errors.push(`View "${view.id}" defaultSurface "${ds}" must be in surfaces`);
              }
            }
          }
        }
      }
    }
  }

  if (raw.views && raw.views.length > 0 && !raw.ui) {
    errors.push('manifest.views requires manifest.ui to be declared');
  }

  if (raw.hooks !== undefined && !Array.isArray(raw.hooks)) {
    errors.push('manifest.hooks must be an array of hook names');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: [],
    manifest: {
      atlasApi: ATLAS_PLUGIN_API_VERSION,
      id: raw.id,
      name: raw.name.trim(),
      version: raw.version,
      description: raw.description.trim(),
      kind: raw.kind,
      author: typeof raw.author === 'string' ? raw.author : 'community',
      icon: typeof raw.icon === 'string' ? raw.icon : 'layers',
      order: Number.isFinite(raw.order) ? raw.order : 50,
      files: [...raw.files],
      ui: raw.ui ?? null,
      css: raw.css ?? null,
      backend: raw.backend ?? null,
      views: Array.isArray(raw.views) ? raw.views : [],
      hooks: Array.isArray(raw.hooks) ? raw.hooks : [],
      permissions: Array.isArray(raw.permissions) ? [...new Set(raw.permissions)] : ['data:read'],
      settingsSchema: raw.settingsSchema ?? {},
      defaults: {
        enabled: raw.defaults?.enabled !== false,
        background: Boolean(raw.defaults?.background),
      },
    },
  };
}

/**
 * Derive human-readable capability labels from a validated manifest (token-monitor style).
 */
export function derivePluginLabels(manifest) {
  const labels = [];
  if (manifest.views?.some(v => v.surfaces.includes('page'))) labels.push('Page');
  if (manifest.views?.some(v => v.surfaces.some(s => s === 'home' || s === 'sidebar' || s === 'toolbar'))) {
    labels.push('Widget');
  }
  if (manifest.kind === 'source' || manifest.hooks?.includes('sync')) labels.push('Live Source');
  if (manifest.kind === 'enricher' || manifest.hooks?.includes('enrich')) labels.push('Enricher');
  if (manifest.kind === 'exporter' || manifest.permissions?.includes('export:files')) labels.push('Exporter');
  if (manifest.backend) labels.push('Backend');
  return [...new Set(labels)];
}
