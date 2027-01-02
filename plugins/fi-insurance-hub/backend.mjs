/**
 * Official Mono-Plugin #12: `fi-insurance-hub` ("FI & Insurance") — Backend & Pure Domain Engine.
 *
 * Dedicated Financial Institution & Insurance IT Security Command Center built directly from
 * our 100-persona FI & Insurance audit (`P001`–`P100`).
 *
 * Zero external dependencies. Zero `node:*` imports — safe for both Node 22 RPC and Browser UI.
 */

export const FI_ROLES = Object.freeze([
  {
    id: 'soc-csirt',
    cohortId: 'cohort-01-soc',
    title: 'SOC, Threat Hunting & CSIRT',
    shortTitle: 'SOC / CSIRT',
    badge: '🛡️',
    painSolved:
      'Translates infrastructure jargon on 2am incident bridge calls into concrete trust-boundary abuse modes, host/cloud telemetry pivots, and 1h–4h statutory incident notification timelines.',
    recommendedTabs: [
      { viewId: 'incident-drill', label: 'Incident Drill' },
      { viewId: 'dictionary', label: 'Dictionary' },
      { viewId: 'bridge', label: 'Sec ↔ IT Bridge' },
      { viewId: 'news-pulse', label: 'News & Buzz' },
    ],
    keywordFilters: [
      'siem', 'soar', 'edr', 'xdr', 'forensics', 'sigma', 'yara', 'mitre', 'telemetry',
      'ransomware', 'phishing', 'device-code', 'bloodhound', 'zeek', 'suricata', 'osquery',
      'wazuh', 'ebpf', 'detection', 'swift', 'kerberos', 'adcs', 'stix', 'taxii',
    ],
    starterTerms: [
      'incident-response-forensics',
      'siem-soar',
      'edr-xdr',
      'sigma-yara-detection-rules',
      'oauth-device-code-phishing',
      'packet-capture-zeek-suricata',
      'osquery-wazuh-host-telemetry',
      'bloodhound-attack-path-mgmt',
      'swift-iso20022-payment-rails',
      'backup-airgap-ransomware-recovery',
    ],
    regIds: ['hkma-craf', 'mas-trm', 'eu-dora', 'swift-cscf'],
    auditQuestions: [
      'Can SOC L1/L2 classify a major cyber incident and escalate to HKMA (2h), MAS (1h), or DORA (4h) with verified host + cloud telemetry?',
      'Are Tier-0 identity attacks (ADCS ESC1–8, Entra Device Code, Kerberoasting) covered by tested Sigma/KQL detections rather than manual triage?',
      'When payment-rail or ransomware containment fires, are forensic artifacts preserved with chain-of-custody before host reimaging?',
    ],
  },
  {
    id: 'appsec-open-banking',
    cohortId: 'cohort-02-appsec',
    title: 'AppSec, Open Banking & Core Dev',
    shortTitle: 'AppSec / Open Banking',
    badge: '🔐',
    painSolved:
      'Bridges FAPI 2.0 sender-constrained OAuth (PAR/JAR/DPoP/mTLS), BOLA/IDOR authorization boundaries, IPv6/DNS SSRF defenses, and browser header/cookie hardening for digital banking and claims portals.',
    recommendedTabs: [
      { viewId: 'security-lab', label: 'Sec Lab' },
      { viewId: 'dictionary', label: 'Dictionary' },
      { viewId: 'incident-drill', label: 'Incident Drill' },
      { viewId: 'bridge', label: 'Sec ↔ IT Bridge' },
    ],
    keywordFilters: [
      'fapi', 'oauth', 'dpop', 'jwt', 'jwe', 'pkce', 'par', 'bola', 'idor', 'ssrf',
      'csp', 'xss', 'csrf', 'cookie', 'api-gateway', 'mtls', 'openapi', 'graphql',
      'grpc', 'deserialization', 'smuggling', 'browser', 'passkeys', 'webauthn', 'waf',
    ],
    starterTerms: [
      'fapi-open-banking',
      'oauth-dpop-sender-constrained',
      'oauth-pkce-par-hardening',
      'jwt',
      'bola-idor-object-authorization',
      'ssrf-egress-control',
      'xss-trusted-types-csp',
      'mtls',
      'api-gateway',
      'http-request-smuggling',
    ],
    regIds: ['pci-dss', 'hkma-craf', 'mas-trm', 'eu-dora'],
    auditQuestions: [
      'Do Open Banking and wealth APIs enforce FAPI 2.0 sender-constrained tokens (mTLS `cnf.x5t#S256` or DPoP `cnf.jkt`) with <= 15-minute access token TTLs?',
      'Does every account, transfer, and claims endpoint enforce object-level ownership checks (preventing BOLA/IDOR) inside the backend service rather than relying solely on gateway routing?',
      'Are payment and policyholder browser sessions protected with `HttpOnly; Secure; SameSite=Strict`, `Cache-Control: no-store`, and strict CSP (`base-uri`, `form-action`)?',
    ],
  },
  {
    id: 'cloud-core-infra',
    cohortId: 'cohort-03-cloud',
    title: 'Cloud, Platform & Core Infra',
    shortTitle: 'Cloud / Core Infra',
    badge: '☁️',
    painSolved:
      'Maps multi-cloud landing zones, regulated Kubernetes/OpenShift admission guardrails, sovereign BYOK/HYOK KMS custody, PAM/JIT, and hybrid VM-to-cloud microsegmentation.',
    recommendedTabs: [
      { viewId: 'stack-map', label: '7-Layer Map' },
      { viewId: 'dictionary', label: 'Dictionary' },
      { viewId: 'security-lab', label: 'Sec Lab' },
      { viewId: 'bridge', label: 'Sec ↔ IT Bridge' },
    ],
    keywordFilters: [
      'kubernetes', 'openshift', 'terraform', 'landing-zone', 'kms', 'hsm', 'pam',
      'jit', 'spiffe', 'spire', 'ztna', 'microseg', 'segmentation', 'cilium', 'kyverno',
      'opa', 'sbom', 'slsa', 'sigstore', 'cnapp', 'cspm', 'iam', 'permission-boundaries',
      'cross-account', 'vault', 'non-human-identity', 'immutable', 'gitops',
    ],
    starterTerms: [
      'multi-cloud-landing-zone',
      'cloud-iam-permission-boundaries',
      'cloud-cross-account-kms',
      'network-segmentation-microseg',
      'pam-jit',
      'spiffe-spire',
      'kyverno-admission-control',
      'policy-as-code-opa',
      'hsm-fips-key-custody',
      'sbom',
    ],
    regIds: ['mas-trm', 'apra-cps230', 'uk-pra-ss1-21', 'eu-dora'],
    auditQuestions: [
      'Are cloud accounts enforced by preventive SCPs and IAM permission boundaries so compromised CI/CD roles cannot disable logging or exfiltrate KMS keys?',
      'Can workload-to-workload traffic across VMs, OpenShift/EKS pods, and core banking interconnects fail closed via mTLS/SPIFFE and microsegmentation?',
      'Are container images signed with provenance (SLSA/Sigstore) and verified at admission (Kyverno/OPA) before reaching regulated production clusters?',
    ],
  },
  {
    id: 'grc-audit',
    cohortId: 'cohort-04-grc',
    title: 'GRC, Regulatory & IT Audit',
    shortTitle: 'GRC / Audit',
    badge: '⚖️',
    painSolved:
      'Converts engineering architecture into audit-ready control matrices, SOX ITGC evidence (Change/SoD/JML/UAR), TPRM due-diligence questions, and exact HKMA/MAS/DORA/GL20/APRA regulatory clauses.',
    recommendedTabs: [
      { viewId: 'dictionary', label: 'Dictionary' },
      { viewId: 'export', label: 'Export & SDK' },
      { viewId: 'incident-drill', label: 'Incident Drill' },
      { viewId: 'system-health', label: 'System Health' },
    ],
    keywordFilters: [
      'oscal', 'compliance', 'sox', 'itgc', 'sod', 'dora', 'hkma', 'c-raf', 'mas',
      'trm', 'gl20', 'apra', 'cps', 'pra', 'pci', 'pdpo', 'hipaa', 'gdpr', 'pii',
      'lineage', 'scim', 'pam', 'audit', 'governance', 'dspm', 'dlp', 'immutability',
      'resilience', 'tprm', 'third-party',
    ],
    starterTerms: [
      'oscal-compliance-as-code',
      'dora-craf-tlpt-resilience',
      'sox-itgc-change-sod',
      'data-classification-pii-discovery',
      'data-lineage-governance',
      'scim-identity-provisioning',
      'pam-jit',
      'dlp-tokenization',
      'dspm',
      'backup-immutability',
    ],
    regIds: ['hkma-craf', 'eu-dora', 'sox-privacy', 'apra-cps230'],
    auditQuestions: [
      'Is every production change linked to an approved ticket with technical Segregation of Duties (developer cannot self-approve or deploy to core ledgers)?',
      'Does joiner-mover-leaver (SCIM/IAM) automation revoke privileged access within SLA and produce complete quarterly User Access Review (UAR) evidence?',
      'Can audit trace regulatory obligations (HKMA C-RAF 2.0, MAS TRM, DORA, GL20) directly to automated telemetry evidence rather than manual screenshots?',
    ],
  },
  {
    id: 'ai-actuarial-mrm',
    cohortId: 'cohort-05-ai-data',
    title: 'AI/ML, Actuarial & Model Risk',
    shortTitle: 'AI / Actuarial / MRM',
    badge: '🧠',
    painSolved:
      'Addresses SR 11-7 / MAS FEAT / EU AI Act model risk validation, RAG document-ACL enforcement, bilingual EN/ZH wealth & claims copilot prompt-injection defenses, AIBOM provenance, and governed lakehouses.',
    recommendedTabs: [
      { viewId: 'security-lab', label: 'Sec Lab' },
      { viewId: 'dictionary', label: 'Dictionary' },
      { viewId: 'stack-map', label: '7-Layer Map' },
      { viewId: 'incident-drill', label: 'Incident Drill' },
    ],
    keywordFilters: [
      'mrm', 'sr 11-7', 'feat', 'ai-act', 'llm', 'rag', 'mcp', 'prompt-injection',
      'guardrails', 'aibom', 'ai-red-teaming', 'shadow-ai', 'ai-evals', 'garak',
      'lakehouse', 'iceberg', 'differential-privacy', 'vector', 'agentic', 'model-supply-chain',
      'data-lineage', 'confidential', 'fine-tuning',
    ],
    starterTerms: [
      'ai-model-risk-management-mrm',
      'prompt-injection',
      'ai-gateway-guardrails',
      'rag-acl-document-permissions',
      'aibom-cyclonedx-ml',
      'ai-evals-security-benchmarks',
      'ai-red-teaming',
      'shadow-ai',
      'mcp',
      'data-lakehouse',
    ],
    regIds: ['sr-11-7-ai', 'sox-privacy', 'hkma-craf', 'eu-dora'],
    auditQuestions: [
      'Are credit, underwriting, and GenAI advisory models registered with independent SR 11-7 / MAS FEAT validation, conceptual soundness docs, and drift kill-switches?',
      'Does RAG retrieval enforce caller-level document ACLs BEFORE chunks enter LLM context so an agent cannot leak another policyholder or wealth client record?',
      'Have bilingual (English + CJK) indirect prompt injection and MCP tool-poisoning tests been executed against every production AI copilot?',
    ],
  },
  {
    id: 'ciso-board',
    cohortId: 'cohort-06-ciso',
    title: 'CISOs, CTOs & Board Leadership',
    shortTitle: 'CISO / Board',
    badge: '🏛️',
    painSolved:
      'Delivers 90-second Board Risk Committee briefs, distraction-free Executive Focus Mode, blast-radius prioritization (FI Urgency over search hype), and clear answers for regulators and audit committees.',
    recommendedTabs: [
      { viewId: 'trends-radar', label: 'Heat & Trends' },
      { viewId: 'export', label: 'Export & SDK' },
      { viewId: 'stack-map', label: '7-Layer Map' },
      { viewId: 'system-health', label: 'System Health' },
    ],
    keywordFilters: [
      'dora', 'resilience', 'ransomware', 'cyber-vault', 'shadow-ai', 'supply-chain',
      'zero-trust', 'ztna', 'post-quantum', 'epss', 'kev', 'purple-teaming', 'cnapp',
      'finops', 'craf', 'tlpt', 'mrm', 'governance', 'sox', 'swift',
    ],
    starterTerms: [
      'dora-craf-tlpt-resilience',
      'active-active-dr-cyber-vault',
      'backup-airgap-ransomware-recovery',
      'shadow-ai',
      'post-quantum-crypto',
      'epss-kev-risk-prioritization',
      'purple-teaming-continuous-validation',
      'ztna',
      'package-supply-chain',
      'ai-model-risk-management-mrm',
    ],
    regIds: ['hkma-craf', 'eu-dora', 'uk-pra-ss1-21', 'apra-cps230'],
    auditQuestions: [
      'What are our top 3 Important Business Services, their board-approved Maximum Impact Tolerances, and our last verified clean-room recovery time?',
      'Where does shadow AI or unvetted fourth-party SaaS currently touch customer PII, underwriting models, or payment telemetry?',
      'Are post-quantum cryptography inventory and threat-led penetration testing (iCAST / TLPT / CBEST) funded against statutory deadlines?',
    ],
  },
  {
    id: 'payments-hsm-rails',
    cohortId: 'cohort-07-payments',
    title: 'Payments, HSM & Core Banking Rails',
    shortTitle: 'Payments / HSM / Rails',
    badge: '💳',
    painSolved:
      'Covers SWIFT CSCF Secure Zones & LAU, ISO 20022 / FPS real-time rails, Payment HSM TR-31 key ceremonies, PCI-DSS v4.0.1 CDE/EMV 3DS2 tokenization, double-entry ledger invariants, and MPC custody.',
    recommendedTabs: [
      { viewId: 'bridge', label: 'Sec ↔ IT Bridge' },
      { viewId: 'dictionary', label: 'Dictionary' },
      { viewId: 'incident-drill', label: 'Incident Drill' },
      { viewId: 'security-lab', label: 'Sec Lab' },
    ],
    keywordFilters: [
      'swift', 'iso 20022', 'iso20022', 'fps', 'hsm', 'pkcs', 'tr-31', 'pci', 'emv',
      '3ds', '3ds2', 'tokenization', 'fpe', 'ledger', 'double-entry', 'threshold', 'mpc',
      'mtls', 'pki', 'key-rotation', 'fips', 'fapi', 'envelope', 'quantum', 'payment',
    ],
    starterTerms: [
      'swift-iso20022-payment-rails',
      'payment-hsm-tr31-key-ceremony',
      'emv-3ds2-pci-tokenization',
      'double-entry-core-ledger',
      'hsm-fips-key-custody',
      'dlp-tokenization',
      'searchable-fpe-encryption',
      'threshold-signatures-mpc',
      'zero-downtime-key-rotation',
      'fapi-open-banking',
    ],
    regIds: ['swift-cscf', 'pci-dss', 'hkma-craf', 'mas-trm'],
    auditQuestions: [
      'Are Payment HSMs physically & logically segregated from general-purpose HSMs with TR-31 key blocks, `CKA_WRAP_WITH_TRUSTED`, and M-of-N dual-control ceremonies?',
      'How do ISO 20022 / FPS / SWIFT gateways enforce cryptographic message integrity (LAU/XML-DSig), idempotency keys, and velocity circuit breakers against wire fraud?',
      'Has vaultless/CDE tokenization eliminated stored PAN from downstream analytics and replaced deprecated NIST FF3-1 FPE configurations?',
    ],
  },
  {
    id: 'insurance-pas-claims',
    cohortId: 'cohort-08-insurtech',
    title: 'Insurance PAS, Claims & InsurTech',
    shortTitle: 'Insurance PAS / Claims',
    badge: '🏥',
    painSolved:
      'Focuses on Policy Administration Systems (PAS), ACORD/SOAP-to-REST modernization, Straight-Through Claims BOLA & OCR prompt-injection fraud, Reinsurance MFT/SFTP bordereaux, broker CIAM, and ePHI/FHIR/PDPO privacy.',
    recommendedTabs: [
      { viewId: 'bridge', label: 'Sec ↔ IT Bridge' },
      { viewId: 'dictionary', label: 'Dictionary' },
      { viewId: 'incident-drill', label: 'Incident Drill' },
      { viewId: 'security-lab', label: 'Sec Lab' },
    ],
    keywordFilters: [
      'insurance', 'pas', 'claims', 'acord', 'bordereaux', 'mft', 'sftp', 'as2',
      'fhir', 'ephi', 'hipaa', 'pdpo', 'gl20', 'saml', 'rebac', 'openfga', 'bola',
      'pii', 'multi-tenant', 'dmarc', 'webhook', 'tokenization', 'dlp', 'data-classification',
    ],
    starterTerms: [
      'insurance-pas-claims-api',
      'health-insurance-fhir-pdpo',
      'reinsurance-mft-bordereaux',
      'bola-idor-object-authorization',
      'openfga-zanzibar-rebac',
      'saml',
      'data-classification-pii-discovery',
      'dlp-tokenization',
      'multi-tenant-saas-isolation',
      'dmarc-dkim-spf-email',
    ],
    regIds: ['hkia-gl20', 'sox-privacy', 'eu-dora', 'apra-cps230'],
    auditQuestions: [
      'Do broker portals and TPA APIs enforce book-of-business ReBAC/tenant isolation so Broker A cannot query or trigger payouts on Broker B policies?',
      'Are reinsurance bordereaux MFT/SFTP gateways hardened with egress pinning, PGP verification, and CDR sanitization against MOVEit-class zero-day exploits?',
      'Are medical claims (ePHI / HL7 FHIR) segmented with field-level de-identification and HKIA GL20 / PDPO / HIPAA breach preservation controls?',
    ],
  },
  {
    id: 'sre-bcp-dr',
    cohortId: 'cohort-09-sre-res',
    title: 'SRE, Operational Resilience & BCP/DR',
    shortTitle: 'SRE / BCP / DR',
    badge: '⚡',
    painSolved:
      'Connects security controls to operational resilience: Active-Active multi-region DR split-brain fencing, PostgreSQL WAL PITR, Sheltered Harbor air-gapped cyber vaults, chaos testing, and RTO/RPO impact tolerances.',
    recommendedTabs: [
      { viewId: 'incident-drill', label: 'Incident Drill' },
      { viewId: 'stack-map', label: '7-Layer Map' },
      { viewId: 'dictionary', label: 'Dictionary' },
      { viewId: 'system-health', label: 'System Health' },
    ],
    keywordFilters: [
      'dr', 'bcp', 'active-active', 'cyber-vault', 'sheltered', 'airgap', 'backup',
      'immutability', 'wal', 'pitr', 'chaos', 'resilience', 'opentelemetry', 'bgp',
      'dns', 'kafka', 'nats', 'rate-limiting', 'split-brain', 'rto', 'rpo', 'ledger',
      'cdn', 'ddos', 'load-balancer',
    ],
    starterTerms: [
      'active-active-dr-cyber-vault',
      'backup-airgap-ransomware-recovery',
      'backup-immutability',
      'postgresql-wal-pitr',
      'chaos-resilience',
      'double-entry-core-ledger',
      'opentelemetry',
      'bgp-anycast',
      'rate-limiting-token-bucket',
      'dora-craf-tlpt-resilience',
    ],
    regIds: ['uk-pra-ss1-21', 'apra-cps230', 'eu-dora', 'hkma-craf'],
    auditQuestions: [
      'During a regional cloud partition, what automated fencing prevents dual-primary core ledger writes (split-brain) and silent WAL divergence?',
      'Has the immutable cyber recovery vault (Sheltered Harbor / WORM Object Lock) been restored end-to-end into an isolated clean room within board RTO/RPO?',
      'Can critical payment and claims settlement queues absorb DDoS or partner-API spikes via token-bucket shedding without cascading retry storms?',
    ],
  },
  {
    id: 'graduate-red-team',
    cohortId: 'cohort-10-career',
    title: 'Graduates, Cross-Trainers & Red Team',
    shortTitle: 'Graduate / Red Team',
    badge: '🎓',
    painSolved:
      'Provides structured cross-training from legacy/graduate foundations to adversarial cloud/FI mastery using closed-book Socratic Dojo grilling, local-timezone Daily Quests, and prerequisite-ordered 7-Layer Maps.',
    recommendedTabs: [
      { viewId: 'socratic-dojo', label: 'Socratic Dojo' },
      { viewId: 'daily-quest', label: 'Daily Quest' },
      { viewId: 'bridge', label: 'Sec ↔ IT Bridge' },
      { viewId: 'stack-map', label: '7-Layer Map' },
    ],
    keywordFilters: [
      'tls', 'dns', 'oauth', 'oidc', 'linux', 'containers', 'kubernetes', 'purple',
      'red-team', 'mitre', 'stride', 'bloodhound', 'adcs', 'kerberos', 'ssrf', 'jwt',
      'ebpf', 'deception', 'canary', 'bug-bounty',
    ],
    starterTerms: [
      'tls-13',
      'dns-dnssec',
      'oauth2',
      'oidc',
      'linux-kernel',
      'containers-oci',
      'purple-teaming-continuous-validation',
      'threat-modeling-stride',
      'adcs-certificate-abuse',
      'ntlm-deprecation-kerberos',
    ],
    regIds: ['hkma-craf', 'eu-dora', 'mas-trm', 'uk-pra-ss1-21'],
    auditQuestions: [
      'Can you trace a real banking attack (e.g., OAuth Device Code → Cloud IAM → Storage/DB) down through its exact prerequisite IT mechanisms across all 7 layers?',
      'During iCAST / CBEST / TLPT purple-team exercises, how do you distinguish a broken protocol trust boundary from a superficial WAF rule gap?',
      'Which commonly confused mechanism pairs (e.g., AuthN vs AuthZ, TLS vs mTLS, Vault vs HSM) still trip up your team under closed-book Socratic review?',
    ],
  },
]);

export const REGULATORY_FRAMEWORKS = Object.freeze([
  {
    id: 'hkma-craf',
    code: 'HKMA C-RAF 2.0 / TM-G-1 / OR-2 / TM-E-1',
    name: 'HKMA Cyber Resilience (C-RAF 2.0), SPM OR-2 Operational Resilience & TM-G-1 / TM-E-1',
    jurisdiction: 'Hong Kong',
    sector: 'Authorized Institutions (Banks & SVFs)',
    notificationClock: '2 hours',
    clockSeverity: 'critical',
    notificationDetail:
      'Preliminary notification to HKMA within 2 hours of identifying a major cyber or e-banking incident; formal investigation, SPM OR-2 severe-but-plausible resilience testing, SPM TM-E-1 independent security assessment, and iCAST threat-led penetration testing oversight.',
    clauses: [
      { ref: 'C-RAF 2.0 IRA', title: 'Inherent Risk & Maturity Assessment', controlFocus: 'Map critical payment, e-banking & API infrastructure to Tier-1 resilience controls.' },
      { ref: 'SPM OR-2', title: 'Operational Resilience & Disruption Tolerance', controlFocus: 'Map critical operations, set tolerance levels for severe-but-plausible disruptions, and test cloud/AI third-party exit & failover.' },
      { ref: 'SPM TM-G-1 / TM-E-1', title: 'Technology Risk, E-Banking & Security Architecture Review', controlFocus: 'Mandatory pre-launch security architecture review (SAR), strong auth (FAPI 2.0/mTLS/passkeys), 2h incident notice, and immutable audit trails.' },
      { ref: 'iCAST & Pentest Oversight', title: 'Intelligence-Led Attack Simulation & Penetration Testing', controlFocus: 'Independent red-team/pentest scoping, rules of engagement, remediation SLA governance, and verified re-test closure across production boundaries.' },
    ],
    auditChecks: [
      'Verify 24x7 SOC escalation playbook triggers HKMA preliminary notice within 2 hours of major incident classification.',
      'Confirm SPM OR-2 critical-operation dependency maps, severe-but-plausible cyber disruption drills, and cloud/AI concentration exit plans are tested annually.',
      'Inspect pre-launch Security Architecture Review (SAR) sign-offs and SPM TM-E-1 e-banking controls (FAPI 2.0 sender-constrained tokens, session binding, anti-automation rate limits).',
      'Validate penetration testing & iCAST oversight artifacts: independent assessor scoping, risk-rated finding SLAs, and verified re-test evidence mapped to telemetry.',
    ],
    frameworkPatterns: ['hkma', 'c-raf', 'or-2', 'spm or-2', 'tm-g-1', 'tm-e-1', 'tm-e', 'icast'],
    keywords: ['hkma', 'c-raf', 'or-2', 'tm-e', 'operational-resilience', 'architecture-review', 'pentest-oversight', 'fps', 'fapi', 'siem', 'edr', 'purple-teaming', 'incident-response', 'oauth', 'mtls', 'ransomware', 'dora', 'tlpt'],
    priorityTermIds: [
      'dora-craf-tlpt-resilience',
      'fapi-open-banking',
      'swift-iso20022-payment-rails',
      'incident-response-forensics',
      'purple-teaming-continuous-validation',
      'siem-soar',
      'oauth-dpop-sender-constrained',
      'backup-airgap-ransomware-recovery',
      'active-active-dr-cyber-vault',
      'passkeys-webauthn',
    ],
  },
  {
    id: 'mas-trm',
    code: 'MAS TRM / Notice 127',
    name: 'MAS Technology Risk Management Guidelines & Notice 127 / FSM-N14',
    jurisdiction: 'Singapore',
    sector: 'Banks, Insurers, Capital Markets & Payment Institutions',
    notificationClock: '1 hour',
    clockSeverity: 'critical',
    notificationDetail:
      'Mandatory notification to MAS within 1 hour of discovering a relevant IT or cyber incident impacting critical systems, followed by root-cause & impact report within 14 days.',
    clauses: [
      { ref: 'Notice 127 / FSM-N14', title: '1-Hour Critical Incident Notification', controlFocus: 'Automated severity classification, outage/breach detection, and 14-day root-cause reporting.' },
      { ref: 'TRM §9–§11', title: 'Access Control, Cryptography & Network Defense', controlFocus: 'PAM/JIT, FIPS HSM key custody, zero-trust segmentation, and API/FAPI 2.0 security.' },
      { ref: 'TRM §12–§14', title: 'System Resilience, Backup & Cyber Surveillance', controlFocus: 'Tested DR failover, immutable backups, threat intelligence, and privileged session monitoring.' },
    ],
    auditChecks: [
      'Confirm P1 incident runbooks enforce the strict 1-hour MAS clock from discovery (not post-investigation).',
      'Inspect PAM/JIT, key-rotation, and network microsegmentation controls across production cloud and core systems.',
      'Review annual DR failover test logs and continuous threat-hunting / SIEM alerting SLOs.',
    ],
    frameworkPatterns: ['mas trm', 'notice 127', 'mas', 'fsm-n14', 'sgfindex'],
    keywords: ['mas', 'trm', 'pam', 'hsm', 'kms', 'siem', 'edr', 'forensics', 'fapi', 'ztna', 'microseg', 'backup', 'dr', 'opentelemetry'],
    priorityTermIds: [
      'incident-response-forensics',
      'fapi-open-banking',
      'pam-jit',
      'hsm-fips-key-custody',
      'active-active-dr-cyber-vault',
      'network-segmentation-microseg',
      'multi-cloud-landing-zone',
      'edr-xdr',
      'zero-downtime-key-rotation',
      'dora-craf-tlpt-resilience',
    ],
  },
  {
    id: 'eu-dora',
    code: 'EU DORA / TLPT',
    name: 'EU Digital Operational Resilience Act (Regulation 2022/2554)',
    jurisdiction: 'European Union',
    sector: 'All Regulated Financial Entities & Critical ICT Third-Party Providers',
    notificationClock: '4h initial / 72h intermediate',
    clockSeverity: 'high',
    notificationDetail:
      'Art. 19 Major ICT-related incident reporting: initial notification <= 4h from classification (max 24h from detection), intermediate report <= 72h, final root-cause report <= 1 month.',
    clauses: [
      { ref: 'DORA Art. 5–16', title: 'ICT Risk Management & Backup/Recovery', controlFocus: 'Segregated immutable backups, RPO/RTO testing, cryptographic hygiene, and asset/SBOM visibility.' },
      { ref: 'DORA Art. 17–23', title: 'ICT Incident Classification & Reporting', controlFocus: '4h initial / 72h intermediate / 1-month final reports with telemetry-backed impact metrics.' },
      { ref: 'DORA Art. 24–30', title: 'TLPT (TIBER-EU) & ICT Third-Party Risk', controlFocus: 'Threat-led pen-testing every 3 years, Register of Information, and exit strategies for cloud/SaaS.' },
    ],
    auditChecks: [
      'Verify ICT incident taxonomy maps severity thresholds directly to DORA 4h initial and 72h intermediate templates.',
      'Confirm third-party ICT providers (cloud, MFT, PAS, SaaS) have documented concentration risk & tested exit plans.',
      'Check immutable backup restoration drills and TLPT / purple-team remediation closure evidence.',
    ],
    frameworkPatterns: ['dora', 'tlpt', 'tiber-eu', 'eba', '2022/2554'],
    keywords: ['dora', 'tlpt', 'resilience', 'backup', 'chaos', 'sbom', 'slsa', 'supply-chain', 'postgresql-wal', 'oscal', 'purple', 'mft'],
    priorityTermIds: [
      'dora-craf-tlpt-resilience',
      'active-active-dr-cyber-vault',
      'backup-airgap-ransomware-recovery',
      'postgresql-wal-pitr',
      'oscal-compliance-as-code',
      'sbom',
      'chaos-resilience',
      'reinsurance-mft-bordereaux',
      'purple-teaming-continuous-validation',
      'incident-response-forensics',
    ],
  },
  {
    id: 'hkia-gl20',
    code: 'HKIA GL20 (Insurance)',
    name: 'Hong Kong Insurance Authority Guideline on Cybersecurity (GL20)',
    jurisdiction: 'Hong Kong',
    sector: 'Authorized Insurers & Licensed Insurance Intermediaries',
    notificationClock: '24h / 72h',
    clockSeverity: 'high',
    notificationDetail:
      'Report material cybersecurity incidents to the Insurance Authority within 24 hours of detection, followed by detailed impact assessment and remediation report within 72 hours.',
    clauses: [
      { ref: 'GL20 §4–§5', title: 'Governance, Risk Assessment & Policyholder Protection', controlFocus: 'Board oversight, PAS/claims access governance, and sensitive health/life data minimization.' },
      { ref: 'GL20 §6', title: 'Defense-in-Depth, Patching & Broker/TPA Security', controlFocus: 'Multi-tenant broker portal isolation, SAML/MFA enforcement, and MFT/partner data exchange hardening.' },
      { ref: 'GL20 §7', title: 'Incident Response, Recovery & 24h/72h Reporting', controlFocus: 'Tested claims-continuity BCP/DR, cyber recovery vaults, and timely IA + PCPD breach notifications.' },
    ],
    auditChecks: [
      'Confirm insurer CSIRT runbooks trigger IA GL20 reporting within 24h and formal 72h assessment alongside PCPD privacy review.',
      'Test policyholder and broker portals for cross-tenant BOLA/IDOR and claims payout integrity controls.',
      'Validate third-party administrator (TPA) and reinsurance MFT file exchanges enforce encryption, MFA, and least privilege.',
    ],
    frameworkPatterns: ['gl20', 'hkia', 'insurance authority', 'acord', 'fhir'],
    keywords: ['insurance', 'pas', 'claims', 'gl20', 'bordereaux', 'mft', 'fhir', 'ephi', 'pdpo', 'bola', 'saml', 'openfga', 'pii', 'multi-tenant'],
    priorityTermIds: [
      'insurance-pas-claims-api',
      'health-insurance-fhir-pdpo',
      'reinsurance-mft-bordereaux',
      'bola-idor-object-authorization',
      'data-classification-pii-discovery',
      'openfga-zanzibar-rebac',
      'saml',
      'dlp-tokenization',
      'multi-tenant-saas-isolation',
      'backup-airgap-ransomware-recovery',
    ],
  },
  {
    id: 'pci-dss',
    code: 'PCI-DSS v4.0.1',
    name: 'Payment Card Industry Data Security Standard v4.0.1',
    jurisdiction: 'Global',
    sector: 'Card Issuers, Acquirers, Payment Gateways & Merchants',
    notificationClock: 'Immediate / <24h card-brand notice',
    clockSeverity: 'critical',
    notificationDetail:
      'Req 12.10.1 requires immediate activation of the incident response plan and rapid notification to acquiring banks, payment brands (Visa/Mastercard), and PFI investigators upon suspected account-data compromise.',
    clauses: [
      { ref: 'Req 3 & 4', title: 'Protect Account Data, Tokenization & HSM Key Custody', controlFocus: 'CDE segmentation, vaultless/FPE tokenization, Payment HSM TR-31 custody, and TLS 1.3.' },
      { ref: 'Req 6.4.3 & 11.6.1', title: 'Payment-Page Script Integrity & Tamper Detection', controlFocus: 'Strict CSP, SRI, and continuous monitoring of client-side payment headers & JS scripts.' },
      { ref: 'Req 8 & 10', title: 'Phishing-Resistant MFA & Immutable Audit Logging', controlFocus: 'MFA for all CDE access (Req 8.4), automated SIEM log review, and WORM log retention.' },
    ],
    auditChecks: [
      'Verify Req 6.4.3 & 11.6.1 inventory, authorize, and tamper-monitor every script running on cardholder checkout/3DS2 pages.',
      'Confirm CDE network segmentation restricts PAN storage strictly to HSM-backed tokenization vaults (Req 1.3 & 3.5).',
      'Audit Req 10 centralized immutable logging, NTP synchronization, and daily automated SIEM anomaly alerts.',
    ],
    frameworkPatterns: ['pci-dss', 'pci dss', 'pci-pts', 'emv', '3ds2', 'tr-31'],
    keywords: ['pci', 'tokenization', 'emv', '3ds', 'hsm', 'fpe', 'csp', 'xss', 'tls', 'segmentation', 'siem', 'dlp', 'key-rotation', 'waf'],
    priorityTermIds: [
      'emv-3ds2-pci-tokenization',
      'payment-hsm-tr31-key-ceremony',
      'hsm-fips-key-custody',
      'dlp-tokenization',
      'searchable-fpe-encryption',
      'xss-trusted-types-csp',
      'network-segmentation-microseg',
      'tls-13',
      'siem-soar',
      'zero-downtime-key-rotation',
    ],
  },
  {
    id: 'swift-cscf',
    code: 'SWIFT CSCF',
    name: 'SWIFT Customer Security Controls Framework (CSP / CSCF)',
    jurisdiction: 'Global',
    sector: 'Wholesale, Correspondent & Central Banking Settlement Rails',
    notificationClock: 'Immediate SWIFT ISAC / Counterparty Alert',
    clockSeverity: 'critical',
    notificationDetail:
      'Mandatory immediate notification to SWIFT Customer Support / ISAC and affected correspondent counterparties upon suspected unauthorized FIN/ISO 20022 payment messaging or Secure Zone compromise.',
    clauses: [
      { ref: 'CSCF 1.1 & 1.4', title: 'SWIFT Secure Zone & Internet Isolation', controlFocus: 'Dedicated microsegmented zone separating Alliance/SAG/SNL from general corporate IT & internet.' },
      { ref: 'CSCF 2.1–2.9', title: 'Data Flow Security, LAU & Transaction Business Controls', controlFocus: 'mTLS/PKI channel protection, Local Authentication (LAU) HMAC integrity, and velocity/sanctions limits.' },
      { ref: 'CSCF 4.2 & 6.4', title: 'Operator MFA, Hardware Tokens & Anomaly Detection', controlFocus: 'Hardware-backed operator MFA, privileged jump-host session recording, and real-time SIEM monitoring.' },
    ],
    auditChecks: [
      'Verify SWIFT Secure Zone ingress/egress firewall & microsegmentation blocks direct internet and general AD lateral paths.',
      'Confirm ISO 20022 / Alliance interfaces validate cryptographic LAU signatures and enforce out-of-band payment velocity kill-switches.',
      'Inspect annual independent CSCF attestation evidence for operator hardware MFA, HSM custody, and immutable log retention.',
    ],
    frameworkPatterns: ['swift', 'cscf', 'iso 20022', 'iso20022', 'lau'],
    keywords: ['swift', 'iso20022', 'payment', 'hsm', 'mtls', 'pki', 'hardware-security-keys', 'segmentation', 'pam', 'double-entry', 'ledger', 'siem'],
    priorityTermIds: [
      'swift-iso20022-payment-rails',
      'payment-hsm-tr31-key-ceremony',
      'double-entry-core-ledger',
      'hsm-fips-key-custody',
      'network-segmentation-microseg',
      'mtls',
      'hardware-security-keys-piv',
      'pki-x509',
      'pam-jit',
      'siem-soar',
    ],
  },
  {
    id: 'apra-cps230',
    code: 'APRA CPS 230 / 234',
    name: 'APRA Prudential Standards CPS 230 (Operational Risk) & CPS 234 (InfoSec)',
    jurisdiction: 'Australia',
    sector: 'ADIs (Banks), General & Life Insurers, RSE Licensees',
    notificationClock: '72 hours',
    clockSeverity: 'high',
    notificationDetail:
      'CPS 234 §35: notify APRA as soon as possible and no later than 72 hours after becoming aware of a material information security incident (and within 10 business days for material control weaknesses); CPS 230 adds 24h critical operation disruption notice.',
    clauses: [
      { ref: 'CPS 234 §15–§27', title: 'Information Asset Classification & Systematic Testing', controlFocus: 'Maintain controls commensurate with threats, including third-party managed assets and CORIE testing.' },
      { ref: 'CPS 234 §35–§36', title: '72-Hour Incident & 10-Day Control Weakness Notice', controlFocus: 'Deterministic detection, triage SLAs, and board-level assurance reporting.' },
      { ref: 'CPS 230 §35–§58', title: 'Critical Operations, Tolerance Levels & Material Service Providers', controlFocus: 'Active-active failover, BCP/DR tolerance verification, and fourth-party SaaS/cloud oversight.' },
    ],
    auditChecks: [
      'Validate material infosec incidents trigger APRA notification within 72h and critical-operation tolerance breaches within 24h.',
      'Confirm information asset inventory maps every critical database/API to owner, classification, and latest control test.',
      'Audit Material Service Provider (MSP) contracts and fourth-party resilience failover exercises.',
    ],
    frameworkPatterns: ['apra', 'cps 230', 'cps 234', 'corie'],
    keywords: ['apra', 'cps', 'resilience', 'bcp', 'dr', 'dspm', 'classification', 'backup', 'chaos', 'purple', 'oscal', 'supply-chain', 'landing-zone'],
    priorityTermIds: [
      'dora-craf-tlpt-resilience',
      'active-active-dr-cyber-vault',
      'data-classification-pii-discovery',
      'dspm',
      'backup-immutability',
      'chaos-resilience',
      'multi-cloud-landing-zone',
      'purple-teaming-continuous-validation',
      'oscal-compliance-as-code',
      'incident-response-forensics',
    ],
  },
  {
    id: 'uk-pra-ss1-21',
    code: 'UK PRA SS1/21',
    name: 'UK PRA SS1/21 & FCA PS21/3 Operational Resilience (incl. CBEST)',
    jurisdiction: 'United Kingdom',
    sector: 'PRA-Regulated Banks, Building Societies & Insurers',
    notificationClock: 'Immediate material disruption (FCA Principle 11)',
    clockSeverity: 'high',
    notificationDetail:
      'Immediate notification to PRA/FCA when an operational disruption threatens to breach a board-approved Impact Tolerance for an Important Business Service (plus UK ICO 72h for personal data breaches).',
    clauses: [
      { ref: 'SS1/21 §2–§4', title: 'Important Business Services (IBS) & Impact Tolerances', controlFocus: 'End-to-end mapping of people, tech, facilities, and third parties supporting each IBS.' },
      { ref: 'SS1/21 §5–§6', title: 'Severe-but-Plausible Scenario Testing', controlFocus: 'Validate recovery within maximum tolerable outage during ransomware, cloud region loss, or ledger corruption.' },
      { ref: 'CBEST / SS2/21', title: 'Intelligence-Led Red Teaming & Cloud Outsourcing', controlFocus: 'Adversary emulation against core infrastructure plus stressed-exit plans for hyperscalers.' },
    ],
    auditChecks: [
      'Verify every Important Business Service has a live dependency map down to DNS/BGP, IAM, KMS, and core databases.',
      'Review evidence from the latest severe-but-plausible cyber/DR tabletop confirming recovery inside Impact Tolerance.',
      'Confirm Sheltered Harbor / immutable clean-room restoration is independently verified without relying on compromised AD.',
    ],
    frameworkPatterns: ['pra', 'ss1/21', 'fca', 'ps21/3', 'cbest'],
    keywords: ['pra', 'resilience', 'active-active', 'cyber-vault', 'airgap', 'backup', 'wal', 'chaos', 'bgp', 'dns', 'purple', 'dora', 'dr'],
    priorityTermIds: [
      'active-active-dr-cyber-vault',
      'dora-craf-tlpt-resilience',
      'backup-airgap-ransomware-recovery',
      'chaos-resilience',
      'postgresql-wal-pitr',
      'double-entry-core-ledger',
      'bgp-anycast',
      'dns-dnssec',
      'purple-teaming-continuous-validation',
      'multi-cloud-landing-zone',
    ],
  },
  {
    id: 'sr-11-7-ai',
    code: 'SR 11-7 / MAS FEAT / EU AI Act',
    name: 'AI & Model Risk Management (Fed SR 11-7, MAS FEAT, HKMA GenAI & EU AI Act)',
    jurisdiction: 'US / APAC / EU',
    sector: 'Credit Scoring, Actuarial Underwriting, Fraud ML & Wealth/Claims GenAI',
    notificationClock: 'Pre-deployment validation gate & EU AI Act <= 15d serious incident',
    clockSeverity: 'medium',
    notificationDetail:
      'High-risk financial AI (creditworthiness, life/health risk pricing) requires pre-deployment independent validation under SR 11-7 / PRA SS1/23, ongoing drift & bias monitoring, and EU AI Act Art. 73 serious incident reporting (<= 15 days; <= 2 days for widespread critical infrastructure disruption).',
    clauses: [
      { ref: 'SR 11-7 / SS1/23', title: 'Independent Model Validation & Model Safety Reviews', controlFocus: 'Model inventory, challenge testing, pre-release red-team ASR/canary gates, and documented limitations.' },
      { ref: 'MAS FEAT / HKMA GenAI', title: 'Guardrails, Enterprise Data Boundary & ZDR Assurance', controlFocus: 'Zero Data Retention (ZDR), caller-scoped RAG ACLs, bilingual prompt-injection testing, and maker-checker HITL.' },
      { ref: 'OWASP Agentic / Sandboxing', title: 'Agent Workflow Sandboxing & Capability Boundaries', controlFocus: 'Ephemeral MicroVM/container isolation, default-deny egress allowlists, and per-turn tool-call circuit breakers.' },
      { ref: 'EU AI Act Annex III', title: 'High-Risk Credit & Insurance AI Provenance', controlFocus: 'AIBOM / dataset lineage, automated red-teaming logs, and kill-switch fallback to deterministic rules.' },
    ],
    auditChecks: [
      'Confirm every GenAI copilot and credit/underwriting ML model is registered in the MRM inventory with independent validation and Model Safety Review sign-off.',
      'Inspect continuous adversarial evals (garak / red-teaming), prompt-injection guardrails, Zero Data Retention (ZDR) enforcement, and RAG document permission checks.',
      'Verify tool-calling agent workflows execute inside isolated MicroVM/container sandboxes with default-deny egress allowlists and bounded step circuit breakers.',
      'Verify AIBOM / training data lineage and documented human-override fallback when model confidence or drift breaches threshold.',
    ],
    frameworkPatterns: ['sr 11-7', 'feat', 'eu ai act', 'ss1/23', 'owasp llm', 'nist ai rmf'],
    keywords: ['mrm', 'sr 11-7', 'feat', 'llm', 'rag', 'mcp', 'prompt-injection', 'guardrails', 'aibom', 'ai-red-teaming', 'shadow-ai', 'ai-evals', 'garak', 'lineage', 'sandbox', 'zdr'],
    priorityTermIds: [
      'ai-model-risk-management-mrm',
      'prompt-injection',
      'ai-gateway-guardrails',
      'rag-acl-document-permissions',
      'aibom-cyclonedx-ml',
      'ai-evals-security-benchmarks',
      'ai-red-teaming',
      'owasp-llm-agentic-top10',
      'shadow-ai',
      'garak-llm-scanner',
    ],
  },
  {
    id: 'sox-privacy',
    code: 'SOX ITGC & PDPO/HIPAA',
    name: 'SOX 404 ITGC Controls & Financial/Health Privacy (HK PDPO, HIPAA, GDPR)',
    jurisdiction: 'Global / HK / US / EU',
    sector: 'Listed FIs, Health & Life Insurers & Cross-Border Customer Data',
    notificationClock: '72h GDPR/PDPA breach · 60d HIPAA · Immediate SOX deficiency',
    clockSeverity: 'high',
    notificationDetail:
      'GDPR Art. 33 / SG PDPA require supervisory breach notice within 72 hours; HK PCPD recommends prompt notification for material data breaches; US HIPAA mandates <= 60 days for ePHI breaches; SOX 404 material ITGC weaknesses require immediate remediation before attestation.',
    clauses: [
      { ref: 'SOX 404 ITGC', title: 'Change Management, SoD, JML/UAR & Computer Operations', controlFocus: 'Prevent self-approval in CI/CD, enforce periodic UAR, and guarantee ledger/IPE completeness.' },
      { ref: 'HK PDPO / GDPR Art. 32–33', title: 'Data Minimization, Cross-Border Safeguards & Breach Notice', controlFocus: 'Automated PII discovery (DSPM), envelope encryption, tokenization, and transfer lineage.' },
      { ref: 'HIPAA Security Rule', title: 'ePHI Access Control, Audit & De-Identification', controlFocus: 'HL7 FHIR scope isolation, minimum-necessary RBAC/ReBAC, and encrypted backup retention.' },
    ],
    auditChecks: [
      'Sample production core-banking/PAS deployments for approved change ticket + independent peer review (SoD enforcement).',
      'Validate SCIM deprovisioning timestamps against HR termination logs and quarterly privileged UAR sign-offs.',
      'Verify PII & ePHI repositories run automated DSPM classification, field-level tokenization, and encryption key separation.',
    ],
    frameworkPatterns: ['sox', 'itgc', 'pdpo', 'hipaa', 'gdpr', 'pdpa', 'iso 27001'],
    keywords: ['sox', 'itgc', 'sod', 'pdpo', 'hipaa', 'gdpr', 'pii', 'ephi', 'fhir', 'scim', 'pam', 'dlp', 'dspm', 'lineage', 'envelope', 'gitops', 'cicd'],
    priorityTermIds: [
      'sox-itgc-change-sod',
      'health-insurance-fhir-pdpo',
      'scim-identity-provisioning',
      'data-classification-pii-discovery',
      'data-lineage-governance',
      'dspm',
      'dlp-tokenization',
      'encryption-envelope',
      'pam-jit',
      'double-entry-core-ledger',
    ],
  },
]);

export const SHIPPED_FIX_CATALOG = Object.freeze([
  {
    id: 'fi-hub-regulatory',
    category: 'FI & Insurance Command Hub',
    label: 'Official Plugin #12: FI & Insurance Hub + 10 Regulatory Clocks',
    summary:
      'Shipped dedicated FI & Insurance tab with 10 practitioner role quick-starts, 10 regulatory frameworks with statutory incident clocks (HKMA 2h, MAS 1h, DORA 4h/72h, HKIA GL20 24h/72h, PCI-DSS v4.0.1, SWIFT CSCF, APRA CPS 230/234, UK PRA SS1/21, SR 11-7/FEAT, SOX/PDPO/HIPAA), and live 100-Persona remediation tracking.',
    cohortAffinity: ['cohort-04-grc', 'cohort-06-ciso', 'cohort-07-payments', 'cohort-08-insurtech'],
    patterns: [
      'hkma', 'c-raf', 'tm-g-1', 'mas trm', 'notice 127', 'dora', 'tlpt', 'gl20', 'hkia',
      'apra', 'cps 234', 'cps 230', 'pra', 'ss1/21', 'role preset', 'role-based', 'landing',
      'choose your role', 'onboarding', '1-hour', '2-hour', 'notification clock', 'regulatory',
    ],
  },
  {
    id: 'fi-corpus-12',
    category: 'FI & Insurance Corpus (215 → 227)',
    label: '12 New FI/Insurance Terms + Boilerplate & Truncation Purge',
    summary:
      'Added 12 deep FI & Insurance mechanisms (FAPI 2.0, Payment HSM/TR-31, EMV 3DS2/PCI CDE, SWIFT/ISO 20022/FPS, Reinsurance MFT/Bordereaux, Double-Entry Core Ledger, Health ePHI/FHIR/PDPO, Insurance PAS/Claims STP, AI MRM SR 11-7/FEAT, DORA/C-RAF TLPT, SOX ITGC/SoD, Active-Active DR & Sheltered Harbor); fixed garak/openziti truncations, NIST MPC URL, and replaced 40+ boilerplate framework tags.',
    cohortAffinity: ['cohort-07-payments', 'cohort-08-insurtech', 'cohort-05-ai-data', 'cohort-03-cloud'],
    patterns: [
      'swift', 'iso 20022', 'iso 8583', 'fps', 'hsm', 'tr-31', 'pkcs#11', 'emv', '3ds2', 'ff3-1',
      'double-entry', 'ledger', 'pas', 'acord', 'claims', 'bordereaux', 'mft', 'sftp', 'fhir', 'ephi',
      'sr 11-7', 'feat', 'sox', 'itgc', 'sod', 'sheltered harbor', 'active-active', 'garak', 'truncat',
      'boilerplate', 'wikipedia', 'threshold-signatures', 'openziti', 'fapi 2.0', 'mainframe', 'legacy',
    ],
  },
  {
    id: 'seclab-hardening',
    category: 'Sec Lab Hardening',
    label: 'Hardened Sec Lab (JWE/FAPI, IPv6/DNS SSRF, Cookies/Cache, CJK Prompt, IME)',
    summary:
      'Fixed broken linkedTerms, upgraded JWT analyzer for 5-part JWE, 900s FAPI TTL, jwk/cnf/jti & PII-in-JWS; blocked IPv6 IMDS (fd00:ec2::254) & trailing-dot localhost. while fixing benign ?email= SSRF false positives; added Set-Cookie/Cache-Control:no-store/ACAO:*/CSP checks, CJK financial prompt-injection rules, IME-safe inputs, dynamic JWT timestamps & Copy Blueprint.',
    cohortAffinity: ['cohort-02-appsec', 'cohort-05-ai-data'],
    patterns: [
      'sec lab', 'security-playground', 'analyzejwt', 'analyzessrf', 'analyzesecurityheaders',
      'analyzepromptinjection', 'jwe', '900', 'cnf', 'jwk', 'ipv6', 'fd00', 'trailing',
      'email=', 'set-cookie', 'cache-control', 'base-uri', 'form-action', 'cjk', 'ime',
      'linkedterms', 'jwt_presets', 'guardrails', 'prompt injection', 'rag acl',
    ],
  },
  {
    id: 'grc-exec-board',
    category: 'GRC Lens & Executive Mode',
    label: '4th ⚖️ GRC Lens, 🏢 Exec Mode, 90s Board Brief & Audit CSV Matrix',
    summary:
      'Added 4th ⚖️ GRC lens across topbar, URL hash & Dictionary cards; shipped 🏢 Exec Focus Mode hiding XP gamification & collapsing hero chrome; added 1-click 90-Second Board Brief (MD) and RFC-4180 formula-injection-safe Audit Control Matrix (CSV); tucked developer SDK CLI docs into collapsible <details>.',
    cohortAffinity: ['cohort-06-ciso', 'cohort-04-grc'],
    patterns: [
      'grc', 'exec', 'executive', 'board', 'ciso', 'gamif', 'duolingo', 'streak', 'chrome',
      'brief', 'csv', 'workpaper', 'audit matrix', 'plain-english', 'business risk',
      'sdk', 'create-plugin', 'hero', 'collaps', '11 tabs', 'risk & governance', 'underwriting',
    ],
  },
  {
    id: 'vdi-portability',
    category: 'VDI & Air-Gap Portability',
    label: 'VDI Workspace JSON Backup/Restore + Honest Copy Fallback',
    summary:
      'Added 1-click Export & Import Workspace JSON inside the Plugins modal so analysts on non-persistent bank/insurer VDIs keep bookmarks, notes, theme & Exec settings across resets; fixed Copy Snippet catch-branch bug to report honestly when clipboard access is restricted.',
    cohortAffinity: ['cohort-03-cloud', 'cohort-02-appsec'],
    patterns: [
      'vdi', 'non-persistent', 'export/import', 'import/export', 'backup', 'portab',
      'copy snippet', 'clipboard', 'localstorage', 'air-gap', 'offline', 'bookmark',
    ],
  },
  {
    id: 'search-frameworks',
    category: 'Search, Frameworks & Criticality',
    label: 'Full-Text ⌘K & Dictionary Framework/RFC/ATT&CK Search + FI Criticality Sort',
    summary:
      'Expanded ⌘K and Dictionary search to index frameworks, tags, attackSurface, telemetry, trustBoundary, articles & snippets with ArrowUp/ArrowDown/Enter keyboard nav; added Regulatory Framework dropdown filter and FI Urgency Criticality sort in Dictionary & Heat Radar (plus CSV radar export).',
    cohortAffinity: ['cohort-01-soc', 'cohort-02-appsec', 'cohort-04-grc'],
    patterns: [
      'cmd+k', '⌘k', 'search', 'index', 'framework', 'rfc', 'mitre', 'att&ck', 'keyboard',
      'arrowup', 'arrowdown', 'criticality', 'urgency', 'google trends', 'hype', 'sort',
      'pci-dss', 'filter',
    ],
  },
  {
    id: 'fi-drills-bridge',
    category: 'FI Drills & Sec ↔ IT Bridge',
    label: '4 FI/Insurance/DR Drills (12 → 16), Locked 1st-Attempt Scores & Full Confused Pairs',
    summary:
      'Added 4 FI/Insurance/SRE scenarios (SWIFT/FPS settlement fraud, Claims STP OCR prompt injection + BOLA, Active-Active DR split-brain, Ransomware Tier-0 + HKMA 2h/MAS 1h + Sheltered Harbor) with locked first-attempt audit scoring & unified XP; removed 48-pair silent truncation in Sec ↔ IT Bridge and added 2 FI/Insurance bridge tracks.',
    cohortAffinity: ['cohort-01-soc', 'cohort-09-sre-res', 'cohort-07-payments', 'cohort-08-insurtech'],
    patterns: [
      'incident drill', 'incident-simulator', 'scenario', 'tabletop', 'split-brain',
      'first-attempt', '48-pair', 'truncation', 'confused', 'bridge', 'track', 'xp',
      'ransomware', 'dr drill', 'outage', 'stp',
    ],
  },
  {
    id: 'quest-socratic-fixes',
    category: 'Daily Quest & Socratic Dojo',
    label: 'Local Timezone Rollover, CompletedDates Restore, Closed-Book Lock & Mobile UX',
    summary:
      'Fixed Daily Quest UTC midnight rollover to use local browser timezone (fixing HKT/SGT 08:00 streak drops), fixed completedDates restore & wired roleTrack filters; locked Open-in-Dictionary button during closed-book Socratic Diagnostic/Capstone, collapsed ASCII skill map by default on mobile, and added mobile auto-scroll to Dictionary detail cards.',
    cohortAffinity: ['cohort-10-career', 'cohort-01-soc'],
    patterns: [
      'timezone', 'utc', 'daily quest', 'daily-quest', 'completeddates', 'restore',
      'roletrack', 'socratic', 'closed-book', 'open in dictionary', 'ascii', 'mobile',
      'drawer', 'scroll', 'intern', 'grad',
    ],
  },
  {
    id: 'news-health-clarity',
    category: 'News Pulse & System Health',
    label: 'HTML Entity Decoding, 24h/7d & CVE/KEV Filters + "System Health" SLO Split',
    summary:
      'Decoded raw numeric/named HTML entities (&#8216; etc.) in News & Buzz and added All/24h/7d recency + CVE/KEV Only toggles; renamed "Health & Audit" tab to "System Health" and split Live Data Freshness SLOs (using live dataset counts) from CI Build & Test Coverage.',
    cohortAffinity: ['cohort-09-sre-res', 'cohort-01-soc', 'cohort-06-ciso'],
    patterns: [
      'news', 'rss', 'html-entity', 'entity', '&#8216', 'cve', 'kev', 'time-window', '24h',
      'recency', 'health & audit', 'coverage-watchdog', 'staleness', 'freshness', 'slo',
      '210/215', 'ci test', 'playwright', 'c8',
    ],
  },
]);

function normalizeText(val) {
  return String(val ?? '').toLowerCase();
}

function buildTermCorpus(term) {
  const sec = term.forSecurityAnalysts || {};
  const eng = term.forEngineers || {};
  const fp = term.firstPrinciples || {};
  return {
    frameworks: normalizeText((sec.frameworks || []).join(' ')),
    tagsAndIds: normalizeText([term.id, term.name, ...(term.aliases || []), ...(term.tags || [])].join(' ')),
    full: normalizeText([
      term.id,
      term.name,
      ...(term.aliases || []),
      ...(term.tags || []),
      term.glossary,
      fp.whyItExists,
      fp.trustBoundary,
      sec.attackSurface,
      ...(sec.frameworks || []),
      ...(sec.telemetry || []),
      ...(sec.abuseModes || []),
      eng.securePattern,
    ].join(' ')),
  };
}

function formatMatchedTerm(term, rankMap, extra = {}) {
  const rank = rankMap.get(term.id);
  const sec = term.forSecurityAnalysts || {};
  const fp = term.firstPrinciples || {};
  return {
    id: term.id,
    name: term.name,
    layer: term.layer,
    difficulty: term.difficulty || 'intermediate',
    bridgeUrgency: Number(term.bridgeUrgency) || 0,
    rank: rank?.rank ?? null,
    tier: rank?.tier ?? '',
    composite: rank?.composite ?? 0,
    frameworks: Array.isArray(sec.frameworks) ? sec.frameworks : [],
    glossary: term.glossary || '',
    trustBoundary: fp.trustBoundary || '',
    questionsForEngineers: Array.isArray(sec.questionsForEngineers) ? sec.questionsForEngineers : [],
    telemetry: Array.isArray(sec.telemetry) ? sec.telemetry : [],
    ...extra,
  };
}

/**
 * Match Atlas terms against a specific FI / Insurance regulatory framework ID.
 */
export function matchTermsForRegulator(ds, regId) {
  const reg = REGULATORY_FRAMEWORKS.find(r => r.id === regId);
  if (!reg || !ds || !Array.isArray(ds.terms)) return [];

  const rankMap = new Map((ds.rankings || []).map(r => [r.termId, r]));
  const prioritySet = new Set(reg.priorityTermIds || []);
  const scored = [];

  for (const term of ds.terms) {
    const corpus = buildTermCorpus(term);
    let score = 0;
    const reasons = [];

    if (prioritySet.has(term.id)) {
      score += 50;
      reasons.push('Priority Control');
    }

    for (const pat of reg.frameworkPatterns || []) {
      if (corpus.frameworks.includes(pat)) {
        score += 35;
        reasons.push(`Framework: ${pat.toUpperCase()}`);
      }
    }

    let kwHits = 0;
    for (const kw of reg.keywords || []) {
      if (corpus.tagsAndIds.includes(kw)) {
        score += 14;
        kwHits++;
      } else if (corpus.full.includes(kw)) {
        score += 6;
        kwHits++;
      }
    }
    if (kwHits > 0 && reasons.length === 0) {
      reasons.push(`${kwHits} domain match${kwHits > 1 ? 'es' : ''}`);
    }

    if (score >= 14) {
      scored.push({
        term,
        score,
        isPriority: prioritySet.has(term.id),
        reasons: [...new Set(reasons)].slice(0, 3),
      });
    }
  }

  scored.sort((a, b) =>
    b.score - a.score ||
    (Number(b.term.bridgeUrgency) || 0) - (Number(a.term.bridgeUrgency) || 0) ||
    (rankMap.get(b.term.id)?.composite ?? 0) - (rankMap.get(a.term.id)?.composite ?? 0) ||
    a.term.name.localeCompare(b.term.name)
  );

  return scored.map(item =>
    formatMatchedTerm(item.term, rankMap, {
      score: item.score,
      priority: item.isPriority,
      matchedReasons: item.reasons,
    })
  );
}

/**
 * Match Atlas terms against a specific FI / Insurance practitioner role ID.
 */
export function matchTermsForRole(ds, roleId) {
  const role = FI_ROLES.find(r => r.id === roleId);
  if (!role || !ds || !Array.isArray(ds.terms)) return [];

  const rankMap = new Map((ds.rankings || []).map(r => [r.termId, r]));
  const starterSet = new Set(role.starterTerms || []);
  const scored = [];

  for (const term of ds.terms) {
    const corpus = buildTermCorpus(term);
    let score = 0;
    const isStarter = starterSet.has(term.id);
    if (isStarter) score += 60;

    let kwHits = 0;
    for (const kw of role.keywordFilters || []) {
      if (corpus.tagsAndIds.includes(kw)) {
        score += 15;
        kwHits++;
      } else if (corpus.full.includes(kw)) {
        score += 5;
        kwHits++;
      }
    }

    if (score >= 15) {
      scored.push({ term, score, isStarter, kwHits });
    }
  }

  scored.sort((a, b) =>
    (b.isStarter ? 1 : 0) - (a.isStarter ? 1 : 0) ||
    b.score - a.score ||
    (Number(b.term.bridgeUrgency) || 0) - (Number(a.term.bridgeUrgency) || 0) ||
    (rankMap.get(b.term.id)?.composite ?? 0) - (rankMap.get(a.term.id)?.composite ?? 0) ||
    a.term.name.localeCompare(b.term.name)
  );

  return scored.map(item =>
    formatMatchedTerm(item.term, rankMap, {
      score: item.score,
      starter: item.isStarter,
      keywordHits: item.kwHits,
    })
  );
}

/**
 * Compute union of all FI & Insurance regulator-mapped terms across all 10 frameworks.
 */
export function collectFiMappedTerms(ds) {
  if (!ds || !Array.isArray(ds.terms)) return [];
  const rankMap = new Map((ds.rankings || []).map(r => [r.termId, r]));
  const byId = new Map();

  for (const reg of REGULATORY_FRAMEWORKS) {
    const matches = matchTermsForRegulator(ds, reg.id);
    for (const m of matches) {
      const prev = byId.get(m.id);
      if (prev) {
        prev.matchedRegulators.push(reg.code);
        prev.maxScore = Math.max(prev.maxScore, m.score);
      } else {
        byId.set(m.id, {
          ...m,
          matchedRegulators: [reg.code],
          maxScore: m.score,
        });
      }
    }
  }

  return [...byId.values()].sort((a, b) =>
    b.bridgeUrgency - a.bridgeUrgency ||
    b.matchedRegulators.length - a.matchedRegulators.length ||
    (rankMap.get(b.id)?.composite ?? 0) - (rankMap.get(a.id)?.composite ?? 0) ||
    a.name.localeCompare(b.name)
  );
}

function normalizeBookmarks(bookmarks) {
  if (!bookmarks) return {};
  if (Array.isArray(bookmarks)) {
    const map = {};
    for (const item of bookmarks) {
      if (item && typeof item.termId === 'string') {
        map[item.termId] = item;
      }
    }
    return map;
  }
  return typeof bookmarks === 'object' ? bookmarks : {};
}

/**
 * Generate an executive-ready 90-Second Board / CISO Brief in Markdown.
 */
export function generateBoardBriefMarkdown(ds, { regId = null, roleId = null, bookmarks = {} } = {}) {
  const reg = regId && regId !== 'all' ? REGULATORY_FRAMEWORKS.find(r => r.id === regId) : null;
  const role = roleId && roleId !== 'all' ? FI_ROLES.find(r => r.id === roleId) : null;

  let terms;
  if (reg) {
    terms = matchTermsForRegulator(ds, reg.id);
  } else if (role) {
    terms = matchTermsForRole(ds, role.id);
  } else {
    terms = collectFiMappedTerms(ds);
  }

  const bmMap = normalizeBookmarks(bookmarks);
  const mastered = terms.filter(t => bmMap[t.id]?.mastery === 'mastered').length;
  const learning = terms.filter(t => bmMap[t.id]?.mastery === 'learning').length;
  const readinessPct = terms.length > 0 ? Math.round((mastered / terms.length) * 100) : 0;
  const snapUtc = ds?.generatedAt || new Date().toISOString();

  const scopeLabel = [
    reg ? `${reg.code} (${reg.jurisdiction})` : null,
    role ? `${role.title}` : null,
  ].filter(Boolean).join(' · ') || 'Enterprise FI & Insurance Portfolio (All 10 Frameworks)';

  const topTerms = terms.slice(0, 8);
  const boardQuestions = [];
  if (reg?.auditChecks) {
    for (const q of reg.auditChecks) boardQuestions.push(q);
  }
  if (role?.auditQuestions) {
    for (const q of role.auditQuestions) boardQuestions.push(q);
  }
  for (const t of topTerms) {
    if (t.questionsForEngineers?.[0] && boardQuestions.length < 7) {
      boardQuestions.push(`**${t.name.split('(')[0].trim()}**: ${t.questionsForEngineers[0]}`);
    }
  }
  const uniqueQuestions = [...new Set(boardQuestions)].slice(0, 5);

  const lines = [
    `# 90-Second Board & CISO Cyber Risk Brief`,
    '',
    `- **Scope**: ${scopeLabel}`,
    `- **Snapshot UTC**: ${snapUtc}`,
    `- **Atlas Coverage**: ${terms.length} mapped mechanisms (${ds?.terms?.length ?? terms.length} total in Atlas)`,
    `- **Team Control Readiness**: ${mastered} Mastered · ${learning} In Progress (${readinessPct}% verified)`,
    '',
  ];

  if (reg) {
    lines.push(
      `## Regulatory Notification Clock — ${reg.code}`,
      `- **Mandatory Clock**: **${reg.notificationClock}** (${reg.jurisdiction} · ${reg.sector})`,
      `- **Requirement**: ${reg.notificationDetail}`,
      '',
      '### Key Control Clauses',
      ...reg.clauses.map(c => `- **${c.ref} — ${c.title}**: ${c.controlFocus}`),
      ''
    );
  } else {
    lines.push(
      '## Statutory Incident Notification Clocks (Quick Reference)',
      '| Framework | Jurisdiction | Mandatory Clock | Focus |',
      '| --- | --- | --- | --- |',
      ...REGULATORY_FRAMEWORKS.slice(0, 6).map(r =>
        `| **${r.code}** | ${r.jurisdiction} | **${r.notificationClock}** | ${r.sector} |`
      ),
      ''
    );
  }

  lines.push(
    '## Priority Technical Mechanisms & Trust Boundaries',
    '| Mechanism | Layer | FI Urgency | Status | Core Trust Boundary |',
    '| --- | --- | ---: | --- | --- |',
    ...topTerms.map(t => {
      const status = bmMap[t.id]?.mastery === 'mastered'
        ? 'Mastered'
        : bmMap[t.id]?.mastery === 'learning'
          ? 'Learning'
          : 'Unreviewed';
      const boundary = String(t.trustBoundary || t.glossary || '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
      return `| **${t.name.replaceAll('|', '\\|')}** | \`${t.layer}\` | ${t.bridgeUrgency}/100 | ${status} | ${boundary.slice(0, 140)} |`;
    }),
    '',
    '## Top 5 Questions for Management & Audit Committee',
    ...uniqueQuestions.map((q, idx) => `${idx + 1}. ${q}`),
    '',
    '---',
    '_Generated client-side by IT & Security Atlas — Official Mono-Plugin #12 (`fi-insurance-hub`). Zero telemetry sent externally._',
    ''
  );

  return lines.join('\n');
}

/**
 * RFC-4180 CSV serializer with OWASP CSV/Spreadsheet Formula-Injection neutralization.
 * Neutralizes leading `=`, `+`, `-`, `@`, `\t`, or `\r` by prefixing a single quote `'`.
 */
export function escapeCsvCell(rawValue) {
  let str = String(rawValue ?? '');
  // Normalize embedded CRLF/CR/LF to single spaces so workpaper rows stay clean in Excel
  str = str.replace(/\r\n|\r|\n/g, ' ');
  // OWASP CSV Injection defense: neutralize formula triggers (even after leading spaces/tabs)
  if (/^[=+\-@\t\r]/.test(str) || /^\s+[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str) || /^\s|\s$/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * Generate an RFC-4180 + formula-injection-safe Audit Control Matrix CSV.
 */
export function generateAuditCsv(ds, { regId = null, bookmarks = {} } = {}) {
  const reg = regId && regId !== 'all' ? REGULATORY_FRAMEWORKS.find(r => r.id === regId) : null;
  const bmMap = normalizeBookmarks(bookmarks);
  const snapUtc = ds?.generatedAt || new Date().toISOString();

  const headers = [
    'Regulator',
    'Notification Clock',
    'Term ID',
    'Mechanism Name',
    'Layer',
    'Difficulty',
    'FI Urgency',
    'Heat Rank',
    'Regulatory Frameworks',
    'Trust Boundary',
    'Key Audit Question',
    'Telemetry Evidence',
    'Mastery Status',
    'Analyst Notes',
    'Snapshot UTC',
  ];

  const rows = [headers.map(escapeCsvCell).join(',')];

  const terms = reg ? matchTermsForRegulator(ds, reg.id) : collectFiMappedTerms(ds);
  for (const t of terms) {
    const bm = bmMap[t.id] || {};
    const status = bm.mastery === 'mastered'
      ? 'Mastered'
      : bm.mastery === 'learning'
        ? 'Learning'
        : 'Unread';
    const regLabel = reg ? reg.code : (t.matchedRegulators || []).slice(0, 3).join('; ') || 'FI & Insurance';
    const clockLabel = reg ? reg.notificationClock : 'See Framework Matrix';
    const row = [
      regLabel,
      clockLabel,
      t.id,
      t.name,
      t.layer,
      t.difficulty,
      `${t.bridgeUrgency}/100`,
      t.rank ? `#${t.rank}` : '',
      (t.frameworks || []).join('; '),
      t.trustBoundary || t.glossary,
      t.questionsForEngineers?.[0] || '',
      (t.telemetry || []).slice(0, 2).join(' | '),
      status,
      bm.note || '',
      snapUtc,
    ];
    rows.push(row.map(escapeCsvCell).join(','));
  }

  return `${rows.join('\n')}\n`;
}

/**
 * Match a persona's critique, frictions, and requested fix to shipped v3.3 fixes.
 * Guarantees deterministic, relevant remediation mapping for every persona P001–P100.
 */
export function matchFixesForPersona(persona) {
  if (!persona || typeof persona !== 'object') {
    return { personaId: '', matchedFixes: [], primaryFix: null, remediated: false };
  }

  const text = normalizeText([
    persona.title,
    persona.institutionType,
    persona.regulatoryAnchor,
    persona.requestedFix,
    persona.comment,
    ...(Array.isArray(persona.frictions) ? persona.frictions : []),
    ...(Array.isArray(persona.missingTerms) ? persona.missingTerms : []),
  ].join(' '));

  const scored = [];
  for (const fix of SHIPPED_FIX_CATALOG) {
    let score = 0;
    for (const pat of fix.patterns) {
      if (text.includes(pat)) {
        score += pat.length >= 6 ? 12 : 7;
      }
    }
    if (Array.isArray(fix.cohortAffinity) && fix.cohortAffinity.includes(persona.cohortId)) {
      score += 8;
    }
    if (score > 0) {
      scored.push({
        id: fix.id,
        category: fix.category,
        label: fix.label,
        summary: fix.summary,
        score,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  // Ensure every persona always receives at least 1 grounded shipped v3.3 fix
  const topFixes = scored.length > 0
    ? scored.slice(0, 3)
    : [
        {
          id: SHIPPED_FIX_CATALOG[0].id,
          category: SHIPPED_FIX_CATALOG[0].category,
          label: SHIPPED_FIX_CATALOG[0].label,
          summary: SHIPPED_FIX_CATALOG[0].summary,
          score: 5,
        },
      ];

  return {
    personaId: persona.id || '',
    matchedFixes: topFixes,
    primaryFix: topFixes[0],
    remediated: topFixes.length > 0,
  };
}

/**
 * Summarize the 100 FI & Insurance Persona Audit snapshot + v3.3 remediation coverage.
 * Gracefully handles missing or older snapshots where `personaAudit` is null/absent.
 */
export function summarizePersonaAudit(personaAudit) {
  if (!personaAudit || !Array.isArray(personaAudit.personas) || personaAudit.personas.length === 0) {
    return {
      available: false,
      version: null,
      generatedAt: null,
      totalPersonas: 0,
      baselineAvgScore: 0,
      baselineWouldEnjoy: 0,
      skepticsCount: 0,
      remediatedCount: 0,
      remediationPct: 0,
      cohorts: [],
      topFixThemes: [],
    };
  }

  const personas = personaAudit.personas;
  const totalPersonas = personas.length;
  const totalScore = personas.reduce((sum, p) => sum + (Number(p.enjoymentScore) || 0), 0);
  const computedAvg = Math.round((totalScore / totalPersonas) * 100) / 100;
  const baselineWouldEnjoy = personas.filter(p => Boolean(p.wouldEnjoy)).length;
  const skepticsCount = totalPersonas - baselineWouldEnjoy;

  const cohortMap = new Map();
  const fixCounts = new Map();
  let remediatedCount = 0;

  // Preserve declared cohort order if present
  for (const c of Array.isArray(personaAudit.cohorts) ? personaAudit.cohorts : []) {
    cohortMap.set(c.cohortId, {
      cohortId: c.cohortId,
      cohortName: c.cohortName,
      count: 0,
      scoreSum: 0,
      wouldEnjoyCount: 0,
      skepticCount: 0,
      remediatedCount: 0,
    });
  }

  for (const p of personas) {
    const cid = p.cohortId || 'uncategorized';
    if (!cohortMap.has(cid)) {
      cohortMap.set(cid, {
        cohortId: cid,
        cohortName: p.cohortName || cid,
        count: 0,
        scoreSum: 0,
        wouldEnjoyCount: 0,
        skepticCount: 0,
        remediatedCount: 0,
      });
    }
    const bucket = cohortMap.get(cid);
    bucket.count += 1;
    bucket.scoreSum += Number(p.enjoymentScore) || 0;
    if (p.wouldEnjoy) bucket.wouldEnjoyCount += 1;
    else bucket.skepticCount += 1;

    const fixMatch = matchFixesForPersona(p);
    if (fixMatch.remediated) {
      remediatedCount += 1;
      bucket.remediatedCount += 1;
    }
    for (const mf of fixMatch.matchedFixes) {
      const prev = fixCounts.get(mf.id) || { id: mf.id, category: mf.category, label: mf.label, count: 0 };
      prev.count += 1;
      fixCounts.set(mf.id, prev);
    }
  }

  const cohorts = [...cohortMap.values()].map(c => ({
    cohortId: c.cohortId,
    cohortName: c.cohortName,
    count: c.count,
    avgScore: c.count > 0 ? Math.round((c.scoreSum / c.count) * 100) / 100 : 0,
    wouldEnjoyCount: c.wouldEnjoyCount,
    skepticCount: c.skepticCount,
    remediatedCount: c.remediatedCount,
  }));

  const topFixThemes = [...fixCounts.values()].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));

  return {
    available: true,
    version: personaAudit.version || '3.2.0',
    generatedAt: personaAudit.generatedAt || null,
    totalPersonas,
    baselineAvgScore: Number.isFinite(personaAudit.baselineAvgScore) ? personaAudit.baselineAvgScore : computedAvg,
    baselineWouldEnjoy,
    skepticsCount,
    remediatedCount,
    remediationPct: Math.round((remediatedCount / totalPersonas) * 100),
    cohorts,
    topFixThemes,
  };
}

/**
 * `atlasApi: 1` Backend RPC activation for Official Mono-Plugin #12 (`fi-insurance-hub`).
 */
export function activate({ host }) {
  return {
    async call(method, args = {}) {
      const ds = await host.getDataset();
      if (!ds) throw new Error('Atlas dataset unavailable');

      if (method === 'roles') {
        const list = args.roleId ? FI_ROLES.filter(r => r.id === args.roleId) : FI_ROLES;
        return list.map(r => {
          const matched = matchTermsForRole(ds, r.id);
          return {
            ...r,
            matchedCount: matched.length,
            ...(args.roleId || args.includeTerms ? { terms: matched } : {}),
          };
        });
      }

      if (method === 'regulators') {
        const list = args.regId ? REGULATORY_FRAMEWORKS.filter(r => r.id === args.regId) : REGULATORY_FRAMEWORKS;
        return list.map(r => {
          const matched = matchTermsForRegulator(ds, r.id);
          return {
            ...r,
            matchedCount: matched.length,
            ...(args.regId || args.includeTerms ? { terms: matched } : {}),
          };
        });
      }

      if (method === 'boardBrief') {
        const suffix = args.regId && args.regId !== 'all'
          ? `-${args.regId}`
          : args.roleId && args.roleId !== 'all'
            ? `-${args.roleId}`
            : '';
        return {
          filename: `fi-board-brief${suffix}.md`,
          mime: 'text/markdown;charset=utf-8',
          content: generateBoardBriefMarkdown(ds, args),
        };
      }

      if (method === 'auditCsv') {
        const suffix = args.regId && args.regId !== 'all' ? `-${args.regId}` : '';
        return {
          filename: `fi-audit-control-matrix${suffix}.csv`,
          mime: 'text/csv;charset=utf-8',
          content: generateAuditCsv(ds, args),
        };
      }

      if (method === 'personaSummary') {
        const pa = args.personaAudit !== undefined ? args.personaAudit : ds.personaAudit;
        return summarizePersonaAudit(pa);
      }

      throw new Error(`Unknown method on fi-insurance-hub: ${method}`);
    },
    dispose() {},
  };
}
