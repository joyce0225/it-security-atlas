/**
 * Backend for `google-trends-radar` plugin (`atlasApi: 1`).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { syncAllGoogleTrends } from './fetcher.mjs';

export async function activate({ dataDirectory, host, publish, log }) {
  const cacheFile = path.join(dataDirectory, 'trends-cache.json');

  async function saveCache(data) {
    const tmp = `${cacheFile}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data), 'utf8');
    await fs.rename(tmp, cacheFile);
  }

  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');

      if (method === 'rankings') {
        const { layer = 'all', tier = 'all', limit = 105 } = args;
        let rows = ds.rankings;
        if (layer !== 'all') rows = rows.filter(r => r.layer === layer);
        if (tier !== 'all') rows = rows.filter(r => r.tier === tier);
        return rows.slice(0, limit).map(r => ({
          ...r,
          trend: ds.trends[r.termId] || null,
          buzz: ds.buzz[r.termId] || null,
        }));
      }

      if (method === 'compare') {
        const ids = Array.isArray(args.termIds) ? args.termIds.slice(0, 5) : [];
        return ids.map(id => {
          const term = ds.terms.find(t => t.id === id);
          const rank = ds.rankings.find(r => r.termId === id);
          return {
            termId: id,
            name: term?.name || id,
            layer: term?.layer || 'unknown',
            rank: rank || null,
            trend: ds.trends[id] || null,
          };
        });
      }

      if (method === 'layerHeatmap') {
        return ds.layers.map(l => {
          const items = ds.rankings.filter(r => r.layer === l.id);
          const avgHeat = items.length ? Math.round((items.reduce((s, x) => s + x.composite, 0) / items.length) * 10) / 10 : 0;
          const avgVel = items.length ? Math.round((items.reduce((s, x) => s + x.velocityPct, 0) / items.length) * 10) / 10 : 0;
          const top = items[0] || null;
          return {
            layerId: l.id,
            name: l.shortName,
            color: l.colorDark,
            count: items.length,
            avgHeat,
            avgVel,
            topTerm: top ? { id: top.termId, name: top.name, composite: top.composite } : null,
          };
        }).sort((a, b) => b.avgHeat - a.avgHeat);
      }

      if (method === 'sync') {
        log.info('Starting live Google Trends refresh...');
        const subset = Array.isArray(args.termIds) && args.termIds.length
          ? ds.terms.filter(t => args.termIds.includes(t.id))
          : ds.terms;
        const result = await syncAllGoogleTrends(subset, { existingTrends: ds.trends });
        await saveCache({ updatedAt: new Date().toISOString(), ...result });
        publish({ updatedAt: new Date().toISOString(), stats: result.stats });
        return result.stats;
      }

      throw new Error(`Unknown method on google-trends-radar: ${method}`);
    },
    dispose() {},
  };
}
