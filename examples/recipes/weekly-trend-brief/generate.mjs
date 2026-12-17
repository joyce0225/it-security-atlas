#!/usr/bin/env node
/**
 * Runnable Automation Recipe: Weekly IT & Security Trend Brief
 */
import { REPO_ROOT, loadAtlasDataset } from '../../../kernel/model-loader.mjs';

const ds = await loadAtlasDataset(REPO_ROOT);
const topHeat = ds.rankings.slice(0, 10);
const topVelocity = [...ds.rankings].sort((a, b) => b.velocityPct - a.velocityPct).slice(0, 5);
const topNews = ds.news.slice(0, 8);

console.log(`# Weekly IT & Security Atlas Brief (${ds.generatedAt.slice(0, 10)})\n`);
console.log('## Top 10 Hottest Technologies (Google Trends + Community Buzz + Bridge Urgency)\n');
for (const r of topHeat) {
  console.log(`- **#${r.rank} ${r.name}** (\`${r.tier}\`, Score ${r.composite}/100, 90d Velocity ${r.velocityPct >= 0 ? '+' : ''}${r.velocityPct}%)`);
}
console.log('\n## Top 5 Fastest-Rising Technologies (90d Google Trends Velocity)\n');
for (const r of topVelocity) {
  console.log(`- **${r.name}**: ${r.velocityPct >= 0 ? '+' : ''}${r.velocityPct}% (Layer: \`${r.layer}\`)`);
}
console.log('\n## Top 8 Tech & Security News Stories Linked to Atlas Mechanisms\n');
for (const n of topNews) {
  console.log(`- [${n.title}](${n.url}) — *${n.source}* (Mechanisms: ${(n.linkedTerms || []).join(', ') || 'general'})`);
}
