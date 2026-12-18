import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  EMERGING_RADAR_SEEDS,
  buildExistingTermIndex,
  isAlreadyCovered,
  discoverTermCandidates,
  buildTermFromCandidate,
  promoteCandidateToModel,
} from '../kernel/ingest.mjs';
import { loadModel } from '../kernel/model-loader.mjs';

test('buildExistingTermIndex deduplicates covered terms by id, name, and aliases', () => {
  const idx = buildExistingTermIndex([
    { id: 'kubernetes', name: 'Kubernetes (K8s)', trendKeyword: 'Kubernetes', aliases: ['K8s', 'Kube'] },
  ]);
  assert.equal(isAlreadyCovered({ id: 'kubernetes', name: 'Other' }, idx), true);
  assert.equal(isAlreadyCovered({ id: 'new-id', name: 'K8s' }, idx), true);
  assert.equal(isAlreadyCovered({ id: 'graphrag-knowledge-retrieval', name: 'GraphRAG' }, idx), false);
});

test('discoverTermCandidates mines news buzz, GitHub metadata, and Wikipedia summaries cleanly', async () => {
  const mockRequest = async url => {
    if (url.includes('api.github.com/repos/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          stargazers_count: 15000,
          language: 'Go',
          license: { spdx_id: 'Apache-2.0' },
          description: 'Mock OSS security repo',
        }),
      };
    }
    if (url.includes('en.wikipedia.org/api/rest_v1/page/summary/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          extract: 'Authoritative mock technical explanation covering runtime enforcement and architecture.',
        }),
      };
    }
    if (url.includes('api.github.com/search/repositories')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            {
              full_name: 'org/new-sec-tool',
              html_url: 'https://github.com/org/new-sec-tool',
              stargazers_count: 8500,
              language: 'Rust',
              description: 'Fast new security analyzer',
              topics: ['security', 'rust'],
            },
          ],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const report = await discoverTermCandidates({
    existingTerms: [{ id: 'kubernetes', name: 'Kubernetes', aliases: [] }],
    newsItems: [
      { title: 'Deep dive into GraphRAG and Tetragon eBPF security', summary: 'GraphRAG production lessons', url: 'https://example.com/1', source: 'HN', points: 250 },
    ],
    request: mockRequest,
    limit: 3,
  });

  assert.equal(report.candidateCount, 3);
  assert.equal(report.trendingSecurityRepos.length, 1);
  assert.ok(report.candidates[0].discoveryScore >= report.candidates[1].discoveryScore);
  assert.ok(report.candidates[0].repos.length >= 1);
});

test('buildTermFromCandidate and promoteCandidateToModel produce schema-valid terms and write atomically', async () => {
  const model = await loadModel();
  const seed = EMERGING_RADAR_SEEDS.find(s => s.id === 'graphrag-knowledge-retrieval');
  const candidate = {
    ...seed,
    wikiSummary: 'GraphRAG combines structured entity knowledge graphs with vector retrieval to improve multi-hop reasoning.',
    repos: [
      { name: 'microsoft/graphrag', url: 'https://github.com/microsoft/graphrag', why: 'Official GraphRAG framework' },
      { name: 'neo4j/neo4j-graphrag-python', url: 'https://github.com/neo4j/neo4j-graphrag-python', why: 'Neo4j GraphRAG library' },
    ],
    articles: seed.seedArticles,
  };

  const { term, validation } = buildTermFromCandidate(candidate, model.terms);
  assert.equal(validation.ok, true, `Validation errors: ${validation.errors.join('; ')}`);
  assert.equal(term.layer, 'ai-agents');

  // Test atomic promotion into an isolated temp model copy
  const tmpRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'atlas-ingest-promo-'));
  try {
    const termsDir = path.join(tmpRepo, 'model', 'terms');
    await fs.mkdir(termsDir, { recursive: true });
    await fs.writeFile(path.join(termsDir, 'ai-agents.json'), '[]\n', 'utf8');

    const promoted = await promoteCandidateToModel(candidate, { repoRoot: tmpRepo, existingTerms: model.terms });
    assert.equal(promoted.term.id, 'graphrag-knowledge-retrieval');
    const written = JSON.parse(await fs.readFile(path.join(termsDir, 'ai-agents.json'), 'utf8'));
    assert.equal(written.length, 1);

    // Duplicate promotion must be rejected
    await assert.rejects(() => promoteCandidateToModel(candidate, { repoRoot: tmpRepo, existingTerms: model.terms }));
  } finally {
    await fs.rm(tmpRepo, { recursive: true, force: true });
  }
});
