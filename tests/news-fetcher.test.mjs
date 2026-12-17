import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRssOrAtom, buildTermMatcher } from '../plugins/tech-news-pulse/fetcher.mjs';

test('parseRssOrAtom extracts RSS items and decodes XML entities', () => {
  const xml = `<?xml version="1.0"?>
  <rss><channel>
    <item>
      <title><![CDATA[Critical Kubernetes &amp; eBPF Zero-Day Patched]]></title>
      <link>https://example.com/k8s-ebpf</link>
      <pubDate>Thu, 17 Dec 2026 12:00:00 GMT</pubDate>
      <description>Affected clusters running Cilium and containerd should patch.</description>
    </item>
  </channel></rss>`;
  const items = parseRssOrAtom(xml, { id: 'test', name: 'TestFeed', category: 'security' });
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Critical Kubernetes & eBPF Zero-Day Patched');
  assert.equal(items[0].category, 'security');

  const matcher = buildTermMatcher([
    { id: 'kubernetes', name: 'Kubernetes Control Plane', trendKeyword: 'Kubernetes', aliases: ['K8s'] },
    { id: 'ebpf', name: 'eBPF', trendKeyword: 'eBPF', aliases: ['XDP'] },
  ]);
  const linked = matcher(`${items[0].title} ${items[0].summary}`);
  assert.deepEqual(linked.sort(), ['ebpf', 'kubernetes']);
});
