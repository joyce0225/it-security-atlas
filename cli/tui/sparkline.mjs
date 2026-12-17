/**
 * Unicode Terminal Sparkline Renderer for 52-week Google Trends curves.
 */

const BLOCKS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

export function renderSparkline(timeline, maxChars = 26) {
  if (!Array.isArray(timeline) || timeline.length < 2) return '—';
  const complete = timeline.slice(0, -1);
  // Downsample cleanly to maxChars buckets
  const step = Math.max(1, complete.length / maxChars);
  const sampled = [];
  for (let i = 0; i < complete.length; i += step) {
    const slice = complete.slice(Math.floor(i), Math.max(Math.floor(i) + 1, Math.floor(i + step)));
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
