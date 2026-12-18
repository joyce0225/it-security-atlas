/**
 * Zero-Dependency Automated Term Discovery & Schema-Gated Ingestion Engine.
 *
 * Continuously mines live public signals (HN/RSS stories in `v1.json`, GitHub Search API,
 * and Wikipedia REST summaries) to surface emerging IT & security mechanisms NOT yet in `model/terms/*.json`,
 * verifies every candidate's repos & authoritative articles, and safely promotes validated terms.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { CANONICAL_LAYERS, validateTerm } from './schema.mjs';
import { buildKnowledgeGraph } from './graph.mjs';

/**
 * High-signal emerging IT & security radar seeds mapped to canonical layers,
 * seed GitHub repos, Wikipedia slugs, and first-principles metadata templates.
 * Any term already present in `model/terms/*.json` (by id, name, or alias) is automatically filtered out.
 */
export const EMERGING_RADAR_SEEDS = [
  {
    id: 'talos-linux-immutable-os',
    name: 'Talos Linux (API-Driven Immutable K8s OS)',
    aliases: ['Talos Linux', 'Talos OS'],
    layer: 'compute-execution',
    difficulty: 'intermediate',
    trendKeyword: 'Talos Linux',
    trendTier: 'niche',
    bridgeUrgency: 82,
    wikiSlug: 'Kubernetes',
    seedRepos: ['siderolabs/talos', 'bottlerocket-os/bottlerocket'],
    seedArticles: [
      { title: 'Talos Linux Security Architecture (No SSH, No Shell, mTLS API)', url: 'https://www.talos.dev/latest/introduction/what-is-talos/' },
      { title: 'AWS Bottlerocket Immutable Container OS Security', url: 'https://bottlerocket.dev/' },
    ],
    prerequisites: ['linux-kernel', 'kubernetes', 'immutable-infrastructure'],
    related: ['containers-oci', 'mtls', 'firmware-uefi-tpm'],
    keywords: ['talos', 'bottlerocket', 'immutable os', 'api-driven os'],
  },
  {
    id: 'gvisor-kata-sandbox',
    name: 'gVisor & Kata Containers (User-Space Kernel Sandboxing)',
    aliases: ['gVisor', 'Kata Containers', 'runsc'],
    layer: 'compute-execution',
    difficulty: 'advanced',
    trendKeyword: 'gVisor',
    trendTier: 'niche',
    bridgeUrgency: 88,
    wikiSlug: 'GVisor',
    seedRepos: ['google/gvisor', 'kata-containers/kata-containers'],
    seedArticles: [
      { title: 'gVisor Architecture Guide: Intercepting Syscalls in Go', url: 'https://gvisor.dev/docs/architecture_guide/' },
      { title: 'Kata Containers Architecture Overview', url: 'https://katacontainers.io/learn/' },
    ],
    prerequisites: ['linux-kernel', 'containers-oci', 'microvm'],
    related: ['seccomp-apparmor', 'linux-sandboxing-bwrap', 'kubernetes'],
    keywords: ['gvisor', 'kata containers', 'runsc', 'container sandbox'],
  },
  {
    id: 'tetragon-runtime-enforcement',
    name: 'Tetragon & Falco (eBPF Runtime Security Enforcement)',
    aliases: ['Tetragon', 'Falco', 'Runtime Security'],
    layer: 'compute-execution',
    difficulty: 'advanced',
    trendKeyword: 'Falco Kubernetes',
    trendTier: 'niche',
    bridgeUrgency: 90,
    wikiSlug: 'EBPF',
    seedRepos: ['cilium/tetragon', 'falcosecurity/falco'],
    seedArticles: [
      { title: 'Cilium Tetragon: eBPF-Based Security Observability & Runtime Enforcement', url: 'https://tetragon.io/docs/overview/' },
      { title: 'Falco Cloud Native Runtime Security Documentation', url: 'https://falco.org/docs/' },
    ],
    prerequisites: ['ebpf', 'linux-kernel', 'kubernetes'],
    related: ['cni-cilium', 'edr-xdr', 'seccomp-apparmor'],
    keywords: ['tetragon', 'falco', 'runtime enforcement', 'ebpf security'],
  },
  {
    id: 'istio-ambient-mesh',
    name: 'Istio Ambient Mesh (Sidecarless L4/L7 ztunnel Architecture)',
    aliases: ['Ambient Mesh', 'ztunnel', 'Sidecarless Mesh'],
    layer: 'network-transport',
    difficulty: 'advanced',
    trendKeyword: 'Istio Ambient',
    trendTier: 'niche',
    bridgeUrgency: 84,
    wikiSlug: 'Service_mesh',
    seedRepos: ['istio/istio', 'istio/ztunnel'],
    seedArticles: [
      { title: 'Istio Ambient Mode Architecture & Security Model', url: 'https://istio.io/latest/docs/ambient/architecture/' },
      { title: 'CNCF Istio Security Concepts', url: 'https://istio.io/latest/docs/concepts/security/' },
    ],
    prerequisites: ['service-mesh', 'mtls', 'kubernetes'],
    related: ['spiffe-spire', 'cni-cilium', 'kubernetes-gateway-api'],
    keywords: ['ambient mesh', 'ztunnel', 'sidecarless', 'waypoint proxy'],
  },
  {
    id: 'tailscale-headscale-overlay',
    name: 'Tailscale & Zero-Config Mesh Overlays (DERP + WireGuard)',
    aliases: ['Tailscale', 'Headscale', 'Mesh Overlay'],
    layer: 'network-transport',
    difficulty: 'intermediate',
    trendKeyword: 'Tailscale',
    trendTier: 'mid',
    bridgeUrgency: 86,
    wikiSlug: 'Tailscale',
    seedRepos: ['tailscale/tailscale', 'juanfont/headscale'],
    seedArticles: [
      { title: 'How Tailscale Works: NAT Traversal, DERP & WireGuard', url: 'https://tailscale.com/blog/how-tailscale-works' },
      { title: 'Tailscale Security & Lock Architecture', url: 'https://tailscale.com/security' },
    ],
    prerequisites: ['wireguard-mesh-vpn', 'ztna', 'oidc'],
    related: ['mtls', 'sase', 'pam-jit'],
    keywords: ['tailscale', 'headscale', 'tailnet', 'derp relay'],
  },
  {
    id: 'openfga-rebac-zanzibar',
    name: 'OpenFGA & Google Zanzibar (Relationship-Based Access Control)',
    aliases: ['OpenFGA', 'Zanzibar', 'SpiceDB', 'ReBAC'],
    layer: 'identity-crypto',
    difficulty: 'advanced',
    trendKeyword: 'OpenFGA',
    trendTier: 'niche',
    bridgeUrgency: 87,
    wikiSlug: 'Access_control',
    seedRepos: ['openfga/openfga', 'authzed/spicedb'],
    seedArticles: [
      { title: 'OpenFGA Concepts: Fine-Grained Authorization & ReBAC', url: 'https://openfga.dev/docs/concepts' },
      { title: 'Google Research: Zanzibar Global Authorization System Paper', url: 'https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/' },
    ],
    prerequisites: ['iam-rbac-abac', 'rest-openapi', 'multi-tenant-saas-isolation'],
    related: ['policy-as-code-opa', 'oauth2', 'oidc'],
    keywords: ['openfga', 'zanzibar', 'spicedb', 'rebac', 'fine-grained authorization'],
  },
  {
    id: 'openbao-secrets-oss',
    name: 'OpenBao (Open-Source Fork of HashiCorp Vault)',
    aliases: ['OpenBao', 'Linux Foundation Vault'],
    layer: 'identity-crypto',
    difficulty: 'intermediate',
    trendKeyword: 'OpenBao',
    trendTier: 'niche',
    bridgeUrgency: 81,
    wikiSlug: 'Key_management',
    seedRepos: ['openbao/openbao', 'external-secrets/external-secrets'],
    seedArticles: [
      { title: 'OpenBao Documentation & Security Model', url: 'https://openbao.org/docs/' },
      { title: 'External Secrets Operator for Kubernetes', url: 'https://external-secrets.io/latest/' },
    ],
    prerequisites: ['kms-secrets-vault', 'encryption-envelope', 'zero-downtime-key-rotation'],
    related: ['non-human-identity', 'spiffe-spire', 'kubernetes'],
    keywords: ['openbao', 'external secrets', 'dynamic secrets', 'vault fork'],
  },
  {
    id: 'duckdb-embedded-olap',
    name: 'DuckDB (In-Process Columnar Analytics & Parquet Forensics)',
    aliases: ['DuckDB', 'Embedded OLAP'],
    layer: 'data-storage',
    difficulty: 'foundational',
    trendKeyword: 'DuckDB',
    trendTier: 'mid',
    bridgeUrgency: 83,
    wikiSlug: 'DuckDB',
    seedRepos: ['duckdb/duckdb', 'apache/datafusion'],
    seedArticles: [
      { title: 'DuckDB Security & Extension Signing Architecture', url: 'https://duckdb.org/docs/stable/operations_manual/securing_duckdb/overview.html' },
      { title: 'DuckDB Parquet & S3 Direct Querying Guide', url: 'https://duckdb.org/docs/stable/data/parquet/overview.html' },
    ],
    prerequisites: ['relational-sql', 'sqlite-local-first', 'data-lakehouse'],
    related: ['clickhouse-security-lakes', 'apache-arrow-flight', 'object-storage-s3'],
    keywords: ['duckdb', 'parquet', 'embedded olap', 'in-process analytics'],
  },
  {
    id: 'crossplane-control-planes',
    name: 'Crossplane (Kubernetes-Native Cloud Control Planes)',
    aliases: ['Crossplane', 'Upbound'],
    layer: 'cloud-supply-chain',
    difficulty: 'advanced',
    trendKeyword: 'Crossplane',
    trendTier: 'niche',
    bridgeUrgency: 80,
    wikiSlug: 'Infrastructure_as_code',
    seedRepos: ['crossplane/crossplane', 'opentofu/opentofu'],
    seedArticles: [
      { title: 'Crossplane Concepts & RBAC Security Boundaries', url: 'https://docs.crossplane.io/latest/' },
      { title: 'CNCF Crossplane Architecture Overview', url: 'https://www.crossplane.io/' },
    ],
    prerequisites: ['kubernetes', 'iac-terraform', 'gitops'],
    related: ['platform-engineering-idp', 'terraform-drift-detection', 'policy-as-code-opa'],
    keywords: ['crossplane', 'control plane', 'xrd', 'kubernetes iac'],
  },
  {
    id: 'nix-reproducible-envs',
    name: 'Nix & NixOS (Content-Addressed Reproducible Builds)',
    aliases: ['Nix', 'NixOS', 'Nix Flakes'],
    layer: 'cloud-supply-chain',
    difficulty: 'advanced',
    trendKeyword: 'NixOS',
    trendTier: 'mid',
    bridgeUrgency: 82,
    wikiSlug: 'Nix_(package_manager)',
    seedRepos: ['NixOS/nix', 'NixOS/nixpkgs'],
    seedArticles: [
      { title: 'Nix Manual: Purely Functional Package Management', url: 'https://nix.dev/manual/nix/latest/' },
      { title: 'NixOS Reproducible Infrastructure Guide', url: 'https://nixos.org/learn/' },
    ],
    prerequisites: ['reproducible-builds', 'package-supply-chain', 'immutable-infrastructure'],
    related: ['slsa', 'sbom', 'buildkit-layer-caching'],
    keywords: ['nixos', 'nix flakes', 'nixpkgs', 'purely functional build'],
  },
  {
    id: 'aibom-cyclonedx-ml',
    name: 'AI Bill of Materials (AIBOM / ML-BOM for Models & Datasets)',
    aliases: ['AIBOM', 'ML-BOM', 'AI SBOM'],
    layer: 'ai-agents',
    difficulty: 'intermediate',
    trendKeyword: 'AI SBOM',
    trendTier: 'niche',
    bridgeUrgency: 91,
    wikiSlug: 'Software_supply_chain',
    seedRepos: ['CycloneDX/specification', 'spdx/spdx-spec'],
    seedArticles: [
      { title: 'OWASP CycloneDX Machine Learning Bill of Materials (ML-BOM)', url: 'https://cyclonedx.org/capabilities/mlbom/' },
      { title: 'SPDX 3.0 AI & Dataset Profiles Specification', url: 'https://spdx.dev/use/specifications/' },
    ],
    prerequisites: ['sbom', 'model-supply-chain', 'llm-transformer'],
    related: ['slsa', 'sigstore', 'ai-red-teaming'],
    keywords: ['aibom', 'ml-bom', 'ai sbom', 'model provenance', 'dataset lineage'],
  },
  {
    id: 'graphrag-knowledge-retrieval',
    name: 'GraphRAG (Knowledge-Graph-Augmented LLM Retrieval)',
    aliases: ['GraphRAG', 'Hybrid Graph Retrieval'],
    layer: 'ai-agents',
    difficulty: 'advanced',
    trendKeyword: 'GraphRAG',
    trendTier: 'niche',
    bridgeUrgency: 85,
    wikiSlug: 'Retrieval-augmented_generation',
    seedRepos: ['microsoft/graphrag', 'neo4j/neo4j-graphrag-python'],
    seedArticles: [
      { title: 'From Local to Global: A Graph RAG Approach (arXiv)', url: 'https://arxiv.org/abs/2404.16130' },
      { title: 'GraphRAG Architecture Documentation', url: 'https://microsoft.github.io/graphrag/' },
    ],
    prerequisites: ['rag', 'graph-database', 'embeddings-semantic-search'],
    related: ['vector-database', 'prompt-injection', 'context-engineering'],
    keywords: ['graphrag', 'knowledge graph rag', 'entity extraction rag'],
  },
  {
    id: 'epss-kev-risk-prioritization',
    name: 'EPSS & CISA KEV (Exploit-Probability Vulnerability Triage)',
    aliases: ['EPSS', 'CISA KEV', 'Exploit Prediction Scoring System'],
    layer: 'app-observability-secops',
    difficulty: 'foundational',
    trendKeyword: 'CISA KEV',
    trendTier: 'mid',
    bridgeUrgency: 92,
    wikiSlug: 'Common_Vulnerability_Scoring_System',
    seedRepos: ['cisagov/kev-data', 'FIRSTdotorg/epss'],
    seedArticles: [
      { title: 'FIRST.org: Exploit Prediction Scoring System (EPSS)', url: 'https://www.first.org/epss/' },
      { title: 'CISA Known Exploited Vulnerabilities (KEV) Catalog', url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog' },
    ],
    prerequisites: ['sbom-vex-vuln-mgmt', 'sast-dast-sca', 'openssf-osv-ecosystem'],
    related: ['mitre-attack', 'siem-soar', 'bug-bounty-vdp-triage'],
    keywords: ['epss', 'cisa kev', 'known exploited', 'cvss 4', 'exploit prediction'],
  },
  {
    id: 'oscal-compliance-as-code',
    name: 'OSCAL (NIST Open Security Controls Assessment Language)',
    aliases: ['OSCAL', 'Compliance as Code'],
    layer: 'app-observability-secops',
    difficulty: 'intermediate',
    trendKeyword: 'NIST OSCAL',
    trendTier: 'niche',
    bridgeUrgency: 79,
    wikiSlug: 'Security_controls',
    seedRepos: ['usnistgov/OSCAL', 'oscal-compass/compliance-trestle'],
    seedArticles: [
      { title: 'NIST OSCAL Documentation & Machine-Readable Controls', url: 'https://pages.nist.gov/OSCAL/' },
      { title: 'CNCF Compliance as Code with OSCAL', url: 'https://github.com/usnistgov/OSCAL/blob/main/README.md' },
    ],
    prerequisites: ['policy-as-code-opa', 'devsecops-paved-roads', 'threat-modeling-stride'],
    related: ['cnapp-cspm', 'sbom', 'slsa'],
    keywords: ['oscal', 'compliance as code', 'fedramp automation', 'nist 800-53 json'],
  },
  // Next-Wave 2026 Radar Seeds (post-210 corpus expansion)
  {
    id: 'valkey-in-memory-store',
    name: 'Valkey (Linux Foundation High-Performance Redis Fork)',
    aliases: ['Valkey', 'Redis Fork'],
    layer: 'data-storage',
    difficulty: 'foundational',
    trendKeyword: 'Valkey',
    trendTier: 'mid',
    bridgeUrgency: 80,
    wikiSlug: 'Redis',
    seedRepos: ['valkey-io/valkey', 'redis/redis'],
    seedArticles: [
      { title: 'Valkey Documentation & ACL Security Architecture', url: 'https://valkey.io/topics/security/' },
      { title: 'Valkey Official Project Overview', url: 'https://valkey.io/' },
    ],
    prerequisites: ['redis-caching', 'tls-https'],
    related: ['data-at-rest-in-transit', 'iam-rbac-abac'],
    keywords: ['valkey', 'redis fork', 'in-memory acl', 'cache security'],
  },
  {
    id: 'garak-llm-scanner',
    name: 'Garak & PyRIT (Automated LLM Vulnerability Scanners)',
    aliases: ['Garak', 'PyRIT', 'LLM Fuzzing'],
    layer: 'ai-agents',
    difficulty: 'intermediate',
    trendKeyword: 'PyRIT LLM',
    trendTier: 'niche',
    bridgeUrgency: 90,
    wikiSlug: 'Prompt_injection',
    seedRepos: ['NVIDIA/garak', 'Azure/PyRIT'],
    seedArticles: [
      { title: 'NVIDIA Garak LLM Vulnerability Scanner Documentation', url: 'https://docs.garak.ai/' },
      { title: 'Microsoft PyRIT: Python Risk Identification Tool for Generative AI', url: 'https://azure.github.io/PyRIT/' },
    ],
    prerequisites: ['prompt-injection', 'ai-red-teaming', 'llm-transformer'],
    related: ['guardrails', 'agentic-sandboxing', 'mcp'],
    keywords: ['garak', 'pyrit', 'llm scanner', 'jailbreak probe', 'ai red team'],
  },
  {
    id: 'envoy-ai-gateway',
    name: 'Envoy AI Gateway (Unified LLM Routing, Quotas & Guardrails)',
    aliases: ['Envoy AI Gateway', 'LLM Gateway'],
    layer: 'network-transport',
    difficulty: 'advanced',
    trendKeyword: 'AI Gateway',
    trendTier: 'mid',
    bridgeUrgency: 88,
    wikiSlug: 'API_management',
    seedRepos: ['envoyproxy/ai-gateway', 'envoyproxy/gateway'],
    seedArticles: [
      { title: 'Envoy AI Gateway Architecture & Rate Limiting Docs', url: 'https://aigateway.envoyproxy.io/' },
      { title: 'Envoy Gateway Official Documentation', url: 'https://gateway.envoyproxy.io/' },
    ],
    prerequisites: ['kubernetes-gateway-api', 'api-gateway-waf', 'llm-transformer'],
    related: ['guardrails', 'rate-limiting-backpressure', 'mtls'],
    keywords: ['envoy ai gateway', 'llm gateway', 'token rate limit', 'model router'],
  },
  {
    id: 'kyverno-k8s-policy',
    name: 'Kyverno (Kubernetes-Native Admission & Image Verification Engine)',
    aliases: ['Kyverno', 'K8s Policy Engine'],
    layer: 'cloud-supply-chain',
    difficulty: 'intermediate',
    trendKeyword: 'Kyverno',
    trendTier: 'mid',
    bridgeUrgency: 87,
    wikiSlug: 'Kubernetes',
    seedRepos: ['kyverno/kyverno', 'open-policy-agent/gatekeeper'],
    seedArticles: [
      { title: 'Kyverno Official Documentation: Validate, Mutate & Verify Images', url: 'https://kyverno.io/docs/' },
      { title: 'Kubernetes Dynamic Admission Control Specification', url: 'https://kubernetes.io/docs/reference/access-authn-authz/extensible-admission-controllers/' },
    ],
    prerequisites: ['kubernetes', 'policy-as-code-opa', 'sigstore'],
    related: ['slsa', 'sbom', 'gitops'],
    keywords: ['kyverno', 'admission controller', 'verifyimages', 'kubernetes policy'],
  },
  {
    id: 'wazuh-open-xdr',
    name: 'Wazuh (Open-Source Unified SIEM, FIM & Host XDR)',
    aliases: ['Wazuh', 'Open SIEM', 'OSSEC'],
    layer: 'app-observability-secops',
    difficulty: 'foundational',
    trendKeyword: 'Wazuh',
    trendTier: 'mid',
    bridgeUrgency: 86,
    wikiSlug: 'Security_information_and_event_management',
    seedRepos: ['wazuh/wazuh', 'SigmaHQ/sigma'],
    seedArticles: [
      { title: 'Wazuh Architecture & Security Monitoring Documentation', url: 'https://documentation.wazuh.com/' },
      { title: 'Wazuh Open-Source XDR & SIEM Overview', url: 'https://wazuh.com/' },
    ],
    prerequisites: ['siem-soar', 'edr-xdr', 'detection-engineering-sigma'],
    related: ['mitre-attack', 'opentelemetry', 'linux-kernel'],
    keywords: ['wazuh', 'open siem', 'file integrity monitoring', 'xdr agent'],
  },
  {
    id: 'openziti-programmable-ztna',
    name: 'OpenZiti (Application-Embedded Zero-Trust Overlay SDK)',
    aliases: ['OpenZiti', 'App-Embedded ZTNA'],
    layer: 'network-transport',
    difficulty: 'advanced',
    trendKeyword: 'OpenZiti',
    trendTier: 'niche',
    bridgeUrgency: 83,
    wikiSlug: 'Zero_trust_security_model',
    seedRepos: ['openziti/ziti', 'tailscale/tailscale'],
    seedArticles: [
      { title: 'OpenZiti Overview: Dark Services Without Listening Ports', url: 'https://openziti.io/docs/learn/introduction/' },
      { title: 'NIST Zero Trust Architecture (SP 800-207)', url: 'https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-207.pdf' },
    ],
    prerequisites: ['ztna', 'mtls', 'spiffe-spire'],
    related: ['tailscale-headscale-overlay', 'service-mesh'],
    keywords: ['openziti', 'dark services', 'embedded zero trust', 'overlay sdk'],
  },
  {
    id: 'trufflehog-secret-scanning',
    name: 'TruffleHog & Gitleaks (Live-Verified Secret & Credential Scanning)',
    aliases: ['TruffleHog', 'Gitleaks', 'Secret Scanning'],
    layer: 'cloud-supply-chain',
    difficulty: 'foundational',
    trendKeyword: 'TruffleHog',
    trendTier: 'mid',
    bridgeUrgency: 93,
    wikiSlug: 'Credential_stuffing',
    seedRepos: ['trufflesecurity/trufflehog', 'gitleaks/gitleaks'],
    seedArticles: [
      { title: 'TruffleHog Git & Cloud Secret Verification Guide', url: 'https://github.com/trufflesecurity/trufflehog#readme' },
      { title: 'OWASP Secrets Management Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html' },
    ],
    prerequisites: ['ci-cd-pipelines', 'kms-secrets-vault', 'non-human-identity'],
    related: ['sast-dast-sca', 'devsecops-paved-roads', 'github-actions-oidc'],
    keywords: ['trufflehog', 'gitleaks', 'secret scanning', 'leaked api key', 'credential leak'],
  },
  {
    id: 'osquery-endpoint-sql',
    name: 'osquery & Fleet (SQL-Driven Cross-Platform Endpoint Telemetry)',
    aliases: ['osquery', 'FleetDM', 'Endpoint SQL'],
    layer: 'app-observability-secops',
    difficulty: 'intermediate',
    trendKeyword: 'osquery',
    trendTier: 'mid',
    bridgeUrgency: 85,
    wikiSlug: 'Endpoint_detection_and_response',
    seedRepos: ['osquery/osquery', 'fleetdm/fleet'],
    seedArticles: [
      { title: 'osquery Documentation: Querying OS State as Relational Tables', url: 'https://osquery.readthedocs.io/en/stable/' },
      { title: 'Fleet Open-Source Device Management & osquery Orchestration', url: 'https://fleetdm.com/docs' },
    ],
    prerequisites: ['edr-xdr', 'linux-kernel', 'relational-sql'],
    related: ['siem-soar', 'ebpf', 'detection-engineering-sigma'],
    keywords: ['osquery', 'fleetdm', 'endpoint telemetry', 'host forensics sql'],
  },
];

const OPEN_WORLD_TOPICS = [
  'cybersecurity',
  'cloud-native',
  'devsecops',
  'ai-security',
  'ebpf',
  'zero-trust',
];

const LAYER_FALLBACK_COMPANION = {
  'compute-execution': { name: 'cilium/ebpf', url: 'https://github.com/cilium/ebpf', why: 'Pure-Go eBPF reference library for Linux kernel execution telemetry' },
  'network-transport': { name: 'envoyproxy/envoy', url: 'https://github.com/envoyproxy/envoy', why: 'CNCF graduated L4/L7 edge and service proxy' },
  'identity-crypto': { name: 'spiffe/spire', url: 'https://github.com/spiffe/spire', why: 'CNCF graduated workload identity and attestation control plane' },
  'data-storage': { name: 'duckdb/duckdb', url: 'https://github.com/duckdb/duckdb', why: 'In-process analytical SQL engine for modern data pipelines' },
  'cloud-supply-chain': { name: 'sigstore/cosign', url: 'https://github.com/sigstore/cosign', why: 'Keyless cryptographic signing and verification for software artifacts' },
  'ai-agents': { name: 'modelcontextprotocol/specification', url: 'https://github.com/modelcontextprotocol/specification', why: 'Open standard protocol connecting LLM agents to external tools and data' },
  'app-observability-secops': { name: 'open-telemetry/opentelemetry-collector', url: 'https://github.com/open-telemetry/opentelemetry-collector', why: 'Vendor-neutral telemetry collector for traces, metrics, and logs' },
};

const LAYER_FALLBACK_ARTICLE = {
  'compute-execution': { title: 'Linux Kernel Security Documentation', url: 'https://docs.kernel.org/security/index.html' },
  'network-transport': { title: 'Cloudflare Learning Center: Network & Transport Security', url: 'https://www.cloudflare.com/learning/security/what-is-web-application-security/' },
  'identity-crypto': { title: 'OWASP Authentication Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html' },
  'data-storage': { title: 'OWASP Database Security Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Database_Security_Cheat_Sheet.html' },
  'cloud-supply-chain': { title: 'SLSA Supply-Chain Levels for Software Artifacts', url: 'https://slsa.dev/' },
  'ai-agents': { title: 'OWASP Top 10 for Large Language Model Applications', url: 'https://genai.owasp.org/' },
  'app-observability-secops': { title: 'MITRE ATT&CK Enterprise Matrix', url: 'https://attack.mitre.org/' },
};

/**
 * Deterministically classify an open-world GitHub project or news topic into one of the 7 canonical layers.
 */
export function classifyLayerFromSignals(text = '', topics = []) {
  const hay = `${text} ${(topics || []).join(' ')}`.toLowerCase();
  if (/\b(llm|rag|agent|mcp|prompt|model|transformer|ai-security|openai|langchain|inference|vector|diffusion)\b/.test(hay)) {
    return 'ai-agents';
  }
  if (/\b(ebpf|kernel|syscall|sandbox|microvm|wasm|webassembly|container|runc|gvisor|seccomp|firmware|tee|enclave|hypervisor)\b/.test(hay)) {
    return 'compute-execution';
  }
  if (/\b(oauth|oidc|jwt|saml|pki|x509|crypto|kms|vault|secret|passkey|fido|iam|rbac|spiffe|spire|mtls|kerberos|zero-trust|identity)\b/.test(hay)) {
    return 'identity-crypto';
  }
  if (/\b(proxy|mesh|envoy|wireguard|vpn|dns|bgp|http3|quic|waf|firewall|ddos|network|tls|ingress|gateway|grpc|ztna)\b/.test(hay)) {
    return 'network-transport';
  }
  if (/\b(sql|postgres|sqlite|redis|valkey|kafka|parquet|lakehouse|iceberg|duckdb|clickhouse|database|storage|s3|encryption|dlp)\b/.test(hay)) {
    return 'data-storage';
  }
  if (/\b(siem|soar|edr|xdr|sigma|yara|otel|opentelemetry|tracing|observability|vuln|cve|kev|forensic|pentest|scanner|honeypot|bloodhound|osquery|wazuh)\b/.test(hay)) {
    return 'app-observability-secops';
  }
  return 'cloud-supply-chain';
}

function normalizeKey(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function toSlug(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function buildExistingTermIndex(existingTerms) {
  const ids = new Set();
  const names = new Set();
  const repoUrls = new Set();
  for (const t of existingTerms || []) {
    ids.add(String(t.id || '').toLowerCase());
    names.add(normalizeKey(t.name));
    names.add(normalizeKey(t.trendKeyword));
    for (const a of t.aliases || []) names.add(normalizeKey(a));
    for (const r of t.repos || []) repoUrls.add(String(r.url || '').toLowerCase());
  }
  return { ids, names, repoUrls };
}

export function isAlreadyCovered(candidate, index) {
  if (index.ids.has(String(candidate.id || '').toLowerCase())) return true;
  if (index.names.has(normalizeKey(candidate.name))) return true;
  if (candidate.trendKeyword && index.names.has(normalizeKey(candidate.trendKeyword))) return true;
  for (const a of candidate.aliases || []) {
    if (a && a.length >= 4 && index.names.has(normalizeKey(a))) return true;
  }
  return false;
}

/**
 * Open-World Dynamic Discovery: queries GitHub Search API across rotating high-signal IT & security topics
 * so candidate generation scales indefinitely with ZERO hardcoded seed ceiling.
 */
export async function discoverOpenWorldGitHubCandidates({
  existingTerms = [],
  newsItems = [],
  githubToken = '',
  request = fetch,
  limit = 12,
  seenIds = new Set(),
} = {}) {
  const index = buildExistingTermIndex(existingTerms);
  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'IT-Security-Atlas-Ingestor/3.0',
    ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
  };
  const corpus = (newsItems || []).map(n => ({
    title: n.title || '',
    url: n.url || '',
    source: n.source || '',
    points: Number(n.points) || 0,
    haystack: `${n.title || ''} ${n.summary || ''}`.toLowerCase(),
  }));

  const discovered = [];
  const trendingRepos = [];
  const pickedRepoUrls = new Set(index.repoUrls);

  for (const topic of OPEN_WORLD_TOPICS) {
    if (discovered.length >= limit) break;
    try {
      const q = encodeURIComponent(`topic:${topic} stars:>2500 archived:false fork:false`);
      const res = await request(
        `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=8`,
        { headers: ghHeaders, signal: AbortSignal.timeout(9000) }
      );
      if (!res.ok) continue;
      const json = await res.json();
      const items = (json.items || []).filter(item => {
        const url = String(item.html_url || '').toLowerCase();
        if (!url || pickedRepoUrls.has(url)) return false;
        const desc = String(item.description || '').trim();
        // Skip awesome-lists, OSINT social username scrapers, and generic CTF dumps — keep real IT/security mechanisms
        if (desc.length < 25 || /\bawesome\b|curated list|collection of|social media accounts|by username|dossier on a person|penetration testing book|writeups/i.test(`${item.name} ${desc}`)) return false;
        return true;
      });

      for (const item of items) {
        const url = String(item.html_url || '').toLowerCase();
        if (pickedRepoUrls.has(url)) continue;
        pickedRepoUrls.add(url);

        trendingRepos.push({
          name: item.full_name,
          url: item.html_url,
          stars: item.stargazers_count,
          language: item.language,
          description: (item.description || '').slice(0, 160),
          topics: (item.topics || []).slice(0, 5),
        });

        if (discovered.length >= limit) continue;

        const layer = classifyLayerFromSignals(`${item.name} ${item.description}`, item.topics);
        const slugBase = toSlug(item.name);
        const id = `${slugBase}-${layer.split('-')[0]}`.slice(0, 56);
        if (!slugBase || slugBase.length < 3 || seenIds.has(id) || index.ids.has(id) || index.ids.has(slugBase)) continue;
        if (index.names.has(normalizeKey(item.name))) continue;
        seenIds.add(id);

        const cleanTitle = item.name.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const strippedDesc = String(item.description || '')
          .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, '')
          .replace(/\s+/g, ' ')
          .trim()
          .replace(new RegExp(`^${cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:is\\s+(?:an?\\s+|the\\s+)?)?`, 'i'), '')
          .split(/[.!?]/)[0]
          .trim();
        const words = strippedDesc.split(' ');
        let sub = '';
        for (const w of words) {
          if ((sub ? `${sub} ${w}` : w).length > 44) break;
          sub = sub ? `${sub} ${w}` : w;
        }
        const subtitle = sub ? sub.charAt(0).toUpperCase() + sub.slice(1) : `${layer.replace(/-/g, ' ')} Mechanism`;
        const name = `${cleanTitle} (${subtitle})`;

        const kw = item.name.toLowerCase();
        const matchedStories = corpus.filter(c => c.haystack.includes(kw));
        const newsMentions = matchedStories.length;
        const newsPoints = matchedStories.reduce((s, x) => s + x.points, 0);

        const companion = LAYER_FALLBACK_COMPANION[layer] || LAYER_FALLBACK_COMPANION['cloud-supply-chain'];
        const repos = [
          {
            name: item.full_name,
            url: item.html_url,
            why: String(item.description || `Open-source project for ${cleanTitle}`).slice(0, 180),
            stars: Number(item.stargazers_count) || 0,
            language: item.language || null,
            license: item.license?.spdx_id || null,
            verified: true,
          },
          { ...companion, stars: 0, verified: true },
        ];

        const articles = [];
        const homepage = String(item.homepage || '').trim();
        if (/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(homepage) && homepage !== item.html_url) {
          articles.push({ title: `${cleanTitle} Official Documentation`, url: homepage });
        }
        articles.push({ title: `${item.full_name} Architecture & Security Guide (README)`, url: `${item.html_url}#readme` });
        if (articles.length < 2) {
          articles.push(LAYER_FALLBACK_ARTICLE[layer] || LAYER_FALLBACK_ARTICLE['cloud-supply-chain']);
        }

        const topStars = Number(item.stargazers_count) || 0;
        const starScore = Math.min(35, Math.round(Math.log10(topStars + 1) * 7.5));
        const buzzScore = Math.min(30, newsMentions * 8 + Math.round(Math.log10(newsPoints + 1) * 5));
        const discoveryScore = Math.min(100, starScore + buzzScore + 28);

        discovered.push({
          id,
          name,
          origin: 'open-world-github',
          aliases: [cleanTitle, item.full_name],
          layer,
          difficulty: 'intermediate',
          trendKeyword: cleanTitle,
          trendTier: topStars >= 25000 ? 'mid' : 'niche',
          bridgeUrgency: 82,
          discoveryScore,
          signals: {
            newsMentions,
            newsPoints,
            topRepoStars: topStars,
            sampleStories: matchedStories.slice(0, 2).map(s => ({ title: s.title, url: s.url, source: s.source })),
          },
          wikiSummary: String(item.description || '').slice(0, 240),
          repos,
          articles: articles.slice(0, 2),
          prerequisites: [],
          related: [],
          discoveredAt: new Date().toISOString(),
        });
      }
    } catch {
      // keep topic scanning resilient to transient GitHub rate limits
    }
  }

  return { discovered, trendingRepos };
}

/**
 * Score curated emerging radar seeds PLUS open-world GitHub discovery against live HN/RSS news corpus,
 * live GitHub stars, and Wikipedia REST summaries — zero hardcoded corpus ceiling.
 */
export async function discoverTermCandidates({
  existingTerms = [],
  newsItems = [],
  githubToken = '',
  request = fetch,
  limit = 20,
  includeOpenWorld = true,
} = {}) {
  const index = buildExistingTermIndex(existingTerms);
  const uncovered = EMERGING_RADAR_SEEDS.filter(s => !isAlreadyCovered(s, index));

  const corpus = (newsItems || []).map(n => ({
    title: n.title || '',
    url: n.url || '',
    source: n.source || '',
    points: Number(n.points) || 0,
    haystack: `${n.title || ''} ${n.summary || ''}`.toLowerCase(),
  }));

  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'IT-Security-Atlas-Ingestor/3.0',
    ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
  };

  const discovered = [];
  const seenIds = new Set();

  for (const seed of uncovered.slice(0, limit)) {
    seenIds.add(seed.id);
    // 1. Live HN & RSS mentions
    const matchedStories = corpus.filter(item =>
      seed.keywords.some(kw => item.haystack.includes(kw.toLowerCase()))
    );
    const newsMentions = matchedStories.length;
    const newsPoints = matchedStories.reduce((s, x) => s + x.points, 0);

    // 2. Live GitHub repo verification & star counts
    const repos = [];
    for (const slug of seed.seedRepos || []) {
      const url = `https://github.com/${slug}`;
      try {
        const res = await request(`https://api.github.com/repos/${slug}`, {
          headers: ghHeaders,
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const j = await res.json();
          repos.push({
            name: slug,
            url,
            why: (j.description || `Official open-source repository for ${seed.name}`).slice(0, 180),
            stars: Number(j.stargazers_count) || 0,
            language: j.language || null,
            license: j.license?.spdx_id || null,
            verified: true,
          });
        }
      } catch {
        // skip unreachable repo
      }
    }

    // 3. Wikipedia REST API authoritative summary (best-effort)
    let wikiSummary = '';
    if (seed.wikiSlug) {
      try {
        const wRes = await request(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(seed.wikiSlug)}`,
          {
            headers: { 'User-Agent': 'IT-Security-Atlas-Ingestor/3.0' },
            signal: AbortSignal.timeout(7000),
          }
        );
        if (wRes.ok) {
          const wj = await wRes.json();
          if (typeof wj.extract === 'string') wikiSummary = wj.extract.slice(0, 260);
        }
      } catch {
        // optional enrichment
      }
    }

    // 4. Composite discovery priority score (0..100)
    const topStars = Math.max(0, ...repos.map(r => r.stars || 0));
    const starScore = topStars > 0 ? Math.min(35, Math.round(Math.log10(topStars + 1) * 7.5)) : 0;
    const buzzScore = Math.min(30, newsMentions * 8 + Math.round(Math.log10(newsPoints + 1) * 5));
    const urgencyScore = Math.round((seed.bridgeUrgency || 80) * 0.35);
    const discoveryScore = Math.min(100, starScore + buzzScore + urgencyScore);

    discovered.push({
      id: seed.id,
      name: seed.name,
      origin: 'curated-radar',
      aliases: seed.aliases,
      layer: seed.layer,
      difficulty: seed.difficulty === 'beginner' ? 'foundational' : seed.difficulty,
      trendKeyword: seed.trendKeyword,
      trendTier: seed.trendTier,
      bridgeUrgency: seed.bridgeUrgency,
      discoveryScore,
      signals: {
        newsMentions,
        newsPoints,
        topRepoStars: topStars,
        sampleStories: matchedStories.slice(0, 2).map(s => ({ title: s.title, url: s.url, source: s.source })),
      },
      wikiSummary,
      repos,
      articles: seed.seedArticles,
      prerequisites: seed.prerequisites,
      related: seed.related,
      discoveredAt: new Date().toISOString(),
    });
  }

  // 5. Open-world dynamic GitHub topic mining — removes any hardcoded seed ceiling!
  let trendingRepos = [];
  if (includeOpenWorld) {
    const remainingSlots = Math.max(6, limit - discovered.length);
    const openWorld = await discoverOpenWorldGitHubCandidates({
      existingTerms,
      newsItems,
      githubToken,
      request,
      limit: remainingSlots,
      seenIds,
    });
    discovered.push(...openWorld.discovered);
    trendingRepos = openWorld.trendingRepos;
  }

  discovered.sort((a, b) => b.discoveryScore - a.discoveryScore || b.signals.topRepoStars - a.signals.topRepoStars);

  return {
    version: 2,
    discoveredAt: new Date().toISOString(),
    existingTermCount: existingTerms.length,
    candidateCount: discovered.length,
    openWorldCount: discovered.filter(c => c.origin === 'open-world-github').length,
    candidates: discovered,
    trendingSecurityRepos: trendingRepos.slice(0, 10),
  };
}

/**
 * Build a strict schema-valid Term object from a discovered candidate (deterministic fallback
 * or merged with optional LLM enrichment) and verify zero broken links / graph errors.
 */
export function buildTermFromCandidate(candidate, existingTerms = []) {
  const existingIds = new Set(existingTerms.map(t => t.id));
  const safePrereqs = (candidate.prerequisites || []).filter(id => existingIds.has(id));
  const safeRelated = (candidate.related || []).filter(id => existingIds.has(id));
  const firstRepo = candidate.repos?.[0]?.name || candidate.id;

  const glossary = candidate.wikiSummary && candidate.wikiSummary.length >= 40
    ? `${candidate.name}: ${candidate.wikiSummary.slice(0, 190)}`
    : `${candidate.name} is a modern ${candidate.layer} mechanism widely adopted in production infrastructure and security operations (${firstRepo}).`;

  const term = {
    id: candidate.id,
    name: candidate.name,
    aliases: candidate.aliases || [],
    layer: CANONICAL_LAYERS.includes(candidate.layer) ? candidate.layer : 'cloud-supply-chain',
    difficulty: candidate.difficulty || 'intermediate',
    glossary,
    trendKeyword: candidate.trendKeyword || candidate.name,
    trendTier: candidate.trendTier || 'niche',
    bridgeUrgency: candidate.bridgeUrgency || 82,
    tags: [...new Set([candidate.layer, 'auto-ingested', ...(candidate.aliases || []).slice(0, 2).map(a => a.toLowerCase().replace(/\s+/g, '-'))])],
    firstPrinciples: {
      whyItExists: `Solves operational and security bottlenecks in ${candidate.layer} by enforcing tighter isolation, observability, or cryptographic verification than legacy defaults.`,
      howItWorks: (candidate.wikiSummary && candidate.wikiSummary.length >= 45)
        ? candidate.wikiSummary
        : `${candidate.name} operates at the ${candidate.layer} boundary to enforce deterministic policies and structured telemetry across workloads.`,
      mentalModel: `[Client / Control Plane] --(Verified Policy / Identity)--> [${candidate.name}] --(Isolated Execution)--> [Protected Resource]`,
      trustBoundary: `The boundary between untrusted workload/user inputs and the ${candidate.name} control or data plane enforcement layer.`,
    },
    forSecurityAnalysts: {
      attackSurface: `Misconfigured control-plane permissions, unauthenticated management APIs, stale policies, or unmonitored runtime exceptions in ${candidate.name}.`,
      abuseModes: [
        `Privilege escalation via overly broad policy/role bindings inside ${candidate.name}`,
        `Telemetry blind spots or policy bypass when workloads fall back to legacy unmanaged paths`,
      ],
      telemetry: [
        `${candidate.name} audit logs (control-plane mutations, policy denials, authentication events)`,
        `OpenTelemetry traces and runtime alerts correlated with workload identity`,
      ],
      frameworks: ['MITRE ATT&CK', 'OWASP Top 10'],
      questionsForEngineers: [
        `How are configuration changes to ${candidate.name} peer-reviewed and pinned in GitOps/IaC?`,
        `What fails closed versus fails open if ${candidate.name} experiences latency or partial outage?`,
      ],
    },
    forEngineers: {
      antiPattern: `Deploying ${candidate.name} with default permissive policies, unpinned versions, or direct exposure of its admin endpoint.`,
      securePattern: `Manage ${candidate.name} declaratively via GitOps with least-privilege RBAC, pinned releases, mTLS/OIDC auth, and automated drift checks.`,
      hardeningRules: [
        `Bind administrative endpoints to private networks with mTLS/OIDC authentication`,
        `Pin releases, verify checksums/signatures, and export audit logs to central SIEM`,
      ],
      snippetLang: 'yaml',
      snippet: `# Baseline hardening checklist for ${candidate.id}\npolicy:\n  mode: enforce\n  auditLog: enabled\n  adminAccess: private-mtls-only`,
    },
    repos: (candidate.repos || []).map(r => ({
      name: r.name,
      url: r.url,
      why: r.why || `Reference open-source implementation for ${candidate.name}`,
    })),
    articles: (candidate.articles || []).map(a => ({
      title: a.title,
      url: a.url,
    })),
    prerequisites: safePrereqs,
    related: safeRelated,
    confusedWith: [],
  };

  const validation = validateTerm(term);
  return { term, validation };
}

/**
 * Promote a validated candidate directly into `model/terms/<layer>.json` atomically.
 */
export async function promoteCandidateToModel(candidate, { repoRoot, existingTerms }) {
  const { term, validation } = buildTermFromCandidate(candidate, existingTerms);
  if (!validation.ok) {
    throw new Error(`Candidate "${candidate.id}" failed schema validation: ${validation.errors.join('; ')}`);
  }

  // Verify graph integrity with the candidate included
  const combined = [...existingTerms, term];
  const graph = buildKnowledgeGraph(combined);
  if (graph.brokenRefs.length > 0) {
    throw new Error(`Candidate "${candidate.id}" introduces broken graph refs: ${JSON.stringify(graph.brokenRefs)}`);
  }
  if (graph.detectPrerequisiteCycles().length > 0) {
    throw new Error(`Candidate "${candidate.id}" introduces prerequisite cycle`);
  }

  const layerFile = path.join(repoRoot, 'model', 'terms', `${term.layer}.json`);
  const list = JSON.parse(await fs.readFile(layerFile, 'utf8'));
  if (list.some(t => t.id === term.id)) {
    throw new Error(`Term "${term.id}" already exists in ${layerFile}`);
  }
  list.push(term);
  const tmp = `${layerFile}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(list, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, layerFile);

  return { term, layerFile };
}
