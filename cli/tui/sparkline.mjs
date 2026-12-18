/**
 * Unicode Terminal Sparkline Renderer for 52-week Google Trends curves.
 */

const BLOCKS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

export function renderSparkline(timeline, maxChars = 26) {
  if (!Array.isArray(timeline) || timeline.length < 2) return '—';
  const complete = timeline.slice(0, -1);
  const buckets = Math.min(complete.length, Math.max(1, maxChars));
  const sampled = [];
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor((b * complete.length) / buckets);
    const end = Math.max(start + 1, Math.floor(((b + 1) * complete.length) / buckets));
    const slice = complete.slice(start, end);
    const avg = slice.reduce((s, p) => s + (Number(p.value) || 0), 0) / slice.length;
    sampled.push(avg);
  }
  const min = Math.min(...sampled);
  const max = Math.max(...sampled);
  const span = Math.max(1, max - min);
  return sampled
    .map(v => BLOCKS[Math.min(BLOCKS.length - 1, Math.floor(((v - min) / span) * (BLOCKS.length - 1)))])
    .join('');
}
