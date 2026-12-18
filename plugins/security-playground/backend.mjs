/**
 * Official Plugin #10: `security-playground` ("Sec Lab") — Zero-Dependency Pure Security Analyzers.
 * Runs identically in Node 22 (`host/server.mjs` + `node:test`) and Browser (`plugins/security-playground/ui.mjs`).
 * Zero network calls, zero eval, zero secret leakage — 100% deterministic local analysis.
 */

function base64UrlDecode(str) {
  const normalized = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const b64 = normalized + pad;
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(b64, 'base64').toString('utf8');
  }
  const binary = atob(b64);
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function gradeFromScore(score) {
  const s = Math.max(0, Math.min(100, Math.round(score)));
  if (s >= 95) return { score: s, grade: 'A+' };
  if (s >= 85) return { score: s, grade: 'A' };
  if (s >= 75) return { score: s, grade: 'B' };
  if (s >= 60) return { score: s, grade: 'C' };
  if (s >= 40) return { score: s, grade: 'D' };
  return { score: s, grade: 'F' };
}

/**
 * Lab 1: JWT Decoder & Cryptographic Misconfiguration Analyzer.
 */
export function analyzeJwtToken(rawToken, nowSec = Math.floor(Date.now() / 1000)) {
  const token = String(rawToken || '').trim();
  const findings = [];
  if (!token) {
    return {
      ok: false,
      error: 'Paste a JWT (header.payload.signature) to analyze.',
      findings: [],
      grade: '—',
      score: 0,
      linkedTerms: ['jwt', 'oauth2', 'oauth-dpop-sender-constrained'],
    };
  }
  const parts = token.split('.');
  if (parts.length < 2 || parts.length > 3) {
    return {
      ok: false,
      error: `Invalid JWT structure: expected 3 dot-separated segments, found ${parts.length}.`,
      findings: [{ severity: 'high', title: 'Malformed JWT Structure', detail: 'Tokens must contain header.payload.signature Base64URL segments.' }],
      grade: 'F',
      score: 0,
      linkedTerms: ['jwt'],
    };
  }

  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]));
    payload = JSON.parse(base64UrlDecode(parts[1]));
  } catch (err) {
    return {
      ok: false,
      error: `Base64URL / JSON parse failed: ${err.message}`,
      findings: [{ severity: 'high', title: 'Corrupted Base64URL / JSON Segment', detail: 'Header or payload could not be decoded as valid UTF-8 JSON.' }],
      grade: 'F',
      score: 0,
      linkedTerms: ['jwt'],
    };
  }

  const signature = parts[2] || '';
  let score = 100;
  const alg = String(header?.alg || '').trim();

  if (!alg || alg.toLowerCase() === 'none') {
    score -= 60;
    findings.push({
      severity: 'critical',
      title: 'Unsigned Token (`alg: none`) Bypass',
      detail: 'Verifier accepting `alg: none` allows any attacker to forge arbitrary claims without a signing key.',
      fix: 'Hard-code an allowlist of asymmetric algorithms (e.g., `ES256` or `EdDSA`) in the verifier; never trust `header.alg`.',
    });
  } else if (/^HS(256|384|512)$/i.test(alg)) {
    score -= 18;
    findings.push({
      severity: 'medium',
      title: `Symmetric Algorithm (${alg}) — Key-Confusion & Shared-Secret Risk`,
      detail: 'If your verifier supports both RS256 and HS256, attackers can sign tokens with your public RSA PEM treated as an HMAC secret.',
      fix: 'Prefer asymmetric `ES256`/`EdDSA` with pinned JWKS `kid` and strict per-key `alg` enforcement.',
    });
  }

  if (!signature) {
    score -= 40;
    findings.push({
      severity: 'critical',
      title: 'Empty Signature Segment',
      detail: 'The 3rd JWT segment is empty, indicating an unsigned or stripped token.',
      fix: 'Reject any JWT without a cryptographically verified signature over `header.payload`.',
    });
  }

  if (header?.jku || header?.x5u) {
    score -= 35;
    findings.push({
      severity: 'critical',
      title: 'Untrusted Remote Key URL (`jku` / `x5u`) in Header',
      detail: 'Fetching verification keys from an attacker-controlled `jku`/`x5u` URL causes both signature forgery and SSRF.',
      fix: 'Ignore header key URLs completely; load JWKS only from a pinned, pre-configured issuer URI.',
    });
  }

  if (typeof header?.kid === 'string' && /(\.\.|\/|\\|'|;|--|\$\{)/.test(header.kid)) {
    score -= 35;
    findings.push({
      severity: 'critical',
      title: 'Suspicious `kid` Injection Pattern',
      detail: `Header \`kid\` ("${header.kid}") contains path traversal or SQL/command metacharacters.`,
      fix: 'Treat `kid` strictly as an opaque map lookup key in an in-memory JWKS dictionary — never pass to filesystem or SQL.',
    });
  }

  if (payload?.exp === undefined) {
    score -= 22;
    findings.push({
      severity: 'high',
      title: 'Missing `exp` (Expiration) Claim',
      detail: 'A stolen token without `exp` remains valid forever until full signing-key rotation.',
      fix: 'Require short-lived access tokens (`exp <= iat + 900s`) and rotate refresh tokens.',
    });
  } else if (Number.isFinite(Number(payload.exp))) {
    const exp = Number(payload.exp);
    const iat = Number.isFinite(Number(payload.iat)) ? Number(payload.iat) : nowSec;
    if (exp < nowSec) {
      score -= 10;
      findings.push({
        severity: 'low',
        title: 'Token Already Expired',
        detail: `Expired at ${new Date(exp * 1000).toISOString()}. Verifier MUST reject expired tokens (allow <= 30s clock skew).`,
        fix: 'Enforce strict `exp` validation on every resource server.',
      });
    } else if (exp - iat > 86400) {
      score -= 15;
      findings.push({
        severity: 'medium',
        title: `Excessive Token Lifetime (${Math.round((exp - iat) / 3600)}h)`,
        detail: 'Long-lived bearer JWTs widen the blast radius if leaked in browser storage or logs.',
        fix: 'Keep access tokens <= 15 minutes and bind high-value tokens with OAuth DPoP or mTLS.',
      });
    }
  }

  if (!payload?.aud) {
    score -= 12;
    findings.push({
      severity: 'medium',
      title: 'Missing `aud` (Audience) Claim',
      detail: 'Without `aud` verification, a token issued for Service A can be replayed against Service B (confused deputy).',
      fix: 'Always require and strictly match `aud` to the specific API resource identifier.',
    });
  }

  if (!payload?.iss) {
    score -= 8;
    findings.push({
      severity: 'low',
      title: 'Missing `iss` (Issuer) Claim',
      detail: 'Include and pin `iss` to prevent multi-tenant or cross-environment token acceptance.',
      fix: 'Validate exact `iss` match against your trusted IdP.',
    });
  }

  if (payload?.admin === true || /superadmin|root/i.test(String(payload?.role || ''))) {
    findings.push({
      severity: 'info',
      title: 'High-Privilege Authorization Claim Detected',
      detail: 'Token carries elevated privilege claims (`admin`/`superadmin`). Ensure privileges are bound to verified IdP groups, not client-editable JWT metadata.',
      fix: 'Use fine-grained scoped permissions (`scope`) + short TTL + sender-constrained DPoP/mTLS.',
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'Hardened Asymmetric JWT Baseline Passed',
      detail: `Uses ${alg} with signature, bounded expiration, issuer, and audience claims.`,
      fix: 'Still verify signature cryptographically against pinned JWKS on every request.',
    });
  }

  const graded = gradeFromScore(score);
  return {
    ok: true,
    header,
    payload,
    signaturePresent: Boolean(signature),
    ...graded,
    findings,
    linkedTerms: ['jwt', 'oauth2', 'oidc', 'oauth-dpop-sender-constrained'],
  };
}

/**
 * Helper: normalize decimal/hex/octal/shorthand IPv4 encodings to canonical dotted-quad.
 */
function normalizeIpv4Host(host) {
  const h = String(host || '').trim().toLowerCase();
  if (!h) return null;
  // Pure 32-bit decimal integer (e.g., 2130706433 -> 127.0.0.1)
  if (/^\d+$/.test(h)) {
    const n = Number(h);
    if (Number.isInteger(n) && n >= 0 && n <= 0xffffffff) {
      return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
    }
    return null;
  }
  // Pure hex integer (e.g., 0x7f000001)
  if (/^0x[0-9a-f]+$/.test(h)) {
    const n = parseInt(h, 16);
    if (n >= 0 && n <= 0xffffffff) {
      return `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
    }
    return null;
  }
  // Dotted 2-, 3-, or 4-part (including octal `0177.0.0.1` or hex `0x7f.0.0.1` or shorthand `127.1`)
  const segs = h.split('.');
  if (segs.length >= 2 && segs.length <= 4 && segs.every(s => /^(0x[0-9a-f]+|0[0-7]*|[1-9]\d*)$/i.test(s))) {
    const nums = segs.map(s => {
      if (s.startsWith('0x')) return parseInt(s, 16);
      if (s.length > 1 && s.startsWith('0')) return parseInt(s, 8);
      return parseInt(s, 10);
    });
    if (nums.some(n => !Number.isFinite(n) || n < 0)) return null;
    if (nums.length === 4 && nums.every(n => n <= 255)) return nums.join('.');
    if (nums.length === 2 && nums[0] <= 255 && nums[1] <= 0xffffff) {
      return `${nums[0]}.${(nums[1] >>> 16) & 255}.${(nums[1] >>> 8) & 255}.${nums[1] & 255}`;
    }
    if (nums.length === 3 && nums[0] <= 255 && nums[1] <= 255 && nums[2] <= 0xffff) {
      return `${nums[0]}.${nums[1]}.${(nums[2] >>> 8) & 255}.${nums[2] & 255}`;
    }
  }
  return null;
}

function classifyIpRisk(ip) {
  if (!ip) return null;
  if (ip === '169.254.169.254' || ip === '169.254.170.2' || ip === '100.100.100.200') {
    return { category: 'CLOUD_METADATA', severity: 'critical', note: 'Cloud Instance Metadata Service (AWS/GCP/Azure/Alibaba IMDS) credential endpoint!' };
  }
  if (ip.startsWith('127.') || ip === '0.0.0.0' || ip === '::1') {
    return { category: 'LOOPBACK', severity: 'critical', note: 'Host loopback / unspecified address — reaches internal admin ports & sidecars!' };
  }
  if (ip.startsWith('169.254.')) {
    return { category: 'LINK_LOCAL', severity: 'high', note: 'RFC 3927 link-local address range.' };
  }
  const octets = ip.split('.').map(Number);
  if (
    octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  ) {
    return { category: 'RFC1918_PRIVATE', severity: 'high', note: 'Internal VPC / RFC 1918 private network address.' };
  }
  if (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127) {
    return { category: 'CGNAT_INTERNAL', severity: 'high', note: 'RFC 6598 Shared Address Space (often used by Tailscale/cloud internal networks).' };
  }
  return { category: 'PUBLIC_IP', severity: 'pass', note: 'Public routable IP (still validate DNS rebinding & redirect targets at connect time).' };
}

/**
 * Lab 2: SSRF URL & IP Obfuscation Normalizer.
 */
export function analyzeSsrfUrl(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) {
    return {
      ok: false,
      error: 'Enter a URL or IP payload to analyze for SSRF bypass tricks.',
      findings: [],
      verdict: 'EMPTY',
      linkedTerms: ['ssrf-egress-control', 'imds-v2', 'dns'],
    };
  }

  const findings = [];
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return {
      ok: false,
      error: 'Could not parse as a standard URL (include scheme like https:// or http://).',
      findings: [{ severity: 'medium', title: 'Parser-Differential Input', detail: 'Malformed URLs are often parsed differently by validators vs HTTP clients (e.g., backslash or whitespace tricks).' }],
      verdict: 'BLOCK',
      linkedTerms: ['ssrf-egress-control'],
    };
  }

  const scheme = parsed.protocol.replace(':', '').toLowerCase();
  if (!['http', 'https'].includes(scheme)) {
    findings.push({
      severity: 'critical',
      title: `Dangerous Non-HTTP Scheme (\`${scheme}://\`)`,
      detail: 'Schemes like `file://`, `gopher://`, or `dict://` enable local file disclosure or raw TCP smuggling into Redis/Memcached.',
      fix: 'Strictly allowlist only `https:` (or `http:` if required) before any network call.',
    });
  }

  if (parsed.username || parsed.password || input.includes('@')) {
    findings.push({
      severity: 'high',
      title: 'Authority Confusion (`@` Userinfo Credential Trick)',
      detail: `Input contains \`@\` userinfo ("${parsed.username}"), which tricks naive prefix/regex checks into thinking the host is "${parsed.username}" while the client actually connects to "${parsed.hostname}".`,
      fix: 'Reject URLs containing `username`/`password` or `@` in the authority component.',
    });
  }

  // Extract raw hostname before WHATWG URL auto-normalizes decimal/hex/octal IPs!
  const rawAuthMatch = input.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/(?:[^/@?#]*@)?(\[[^\]]+\]|[^/:?#]+)/);
  const rawHost = (rawAuthMatch?.[1] || parsed.hostname).toLowerCase();
  const hostNoBrackets = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  let resolvedIp;
  let obfuscationDetected = false;

  // Check IPv6-mapped IPv4 e.g. [::ffff:169.254.169.254] or [::ffff:a9fe:a9fe]
  const v6MappedHex = hostNoBrackets.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  const v6MappedDot = hostNoBrackets.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (v6MappedHex) {
    const hi = parseInt(v6MappedHex[1], 16);
    const lo = parseInt(v6MappedHex[2], 16);
    resolvedIp = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
    obfuscationDetected = true;
    findings.push({
      severity: 'critical',
      title: `IPv6-Mapped IPv4 Bypass (\`[::ffff:...]\` → \`${resolvedIp}\`)`,
      detail: 'Dual-stack OS sockets route IPv6-mapped IPv4 addresses directly to the underlying IPv4 destination, bypassing naive IPv4 string blacklists.',
      fix: 'Block the entire `::ffff:0:0/96` range and inspect resolved socket IPs right before `connect()`.',
    });
  } else if (v6MappedDot) {
    resolvedIp = v6MappedDot[1];
    obfuscationDetected = true;
  } else if (hostNoBrackets === '::1' || hostNoBrackets === '0:0:0:0:0:0:0:1' || hostNoBrackets === '::') {
    resolvedIp = '::1';
  } else {
    const normRaw = normalizeIpv4Host(rawHost);
    const normParsed = normalizeIpv4Host(hostNoBrackets);
    resolvedIp = normRaw || normParsed;
    if (resolvedIp && rawHost !== resolvedIp) {
      obfuscationDetected = true;
      findings.push({
        severity: 'high',
        title: `Obfuscated IP Encoding (\`${rawHost}\` → \`${resolvedIp}\`)`,
        detail: 'Attackers encode IPs in decimal (`2130706433`), hex (`0x7f000001`), octal (`0177.0.0.1`), or shorthand (`127.1`) to bypass naive regex allowlists.',
        fix: 'Resolve DNS & validate the numeric IP tuple at the TCP egress proxy layer (`connect()` hook), never by string-matching user URLs.',
      });
    }
  }

  // Known internal/metadata hostnames & DNS rebinding indicators
  if (/^(localhost|metadata\.google\.internal|metadata\.goog|instance-data|kubernetes\.default(\.svc)?)$/i.test(hostNoBrackets) || /\.(local|internal|nip\.io|sslip\.io|xip\.io)$/i.test(hostNoBrackets)) {
    findings.push({
      severity: 'critical',
      title: `Internal / Metadata / DNS-Rebinding Hostname (\`${hostNoBrackets}\`)`,
      detail: 'Matches cloud metadata, Kubernetes internal service DNS, localhost, or wildcard DNS-to-IP services (`nip.io`/`sslip.io`) commonly used to bypass hostname filters.',
      fix: 'Enforce IMDSv2 (PUT token + hop limit 1) and route outbound fetches through a dedicated egress proxy that blocks private CIDR ranges after DNS resolution.',
    });
  }

  const ipRisk = classifyIpRisk(resolvedIp);
  if (ipRisk && ipRisk.severity !== 'pass') {
    findings.push({
      severity: ipRisk.severity,
      title: `${ipRisk.category} Target (${resolvedIp})`,
      detail: ipRisk.note,
      fix: 'Deny all loopback, link-local (169.254.0.0/16), RFC 1918, and IPv6 ULA (`fc00::/7`) ranges in your egress proxy AND disable HTTP 3xx auto-redirects.',
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'No Static SSRF Obfuscation Detected',
      detail: `Clean ${scheme.toUpperCase()} request to "${hostNoBrackets}". Remember: static URL inspection alone cannot stop DNS rebinding or HTTP 302 redirects to 169.254.169.254!`,
      fix: 'Pin resolved IP at socket connect time and disable or re-validate every redirect hop.',
    });
  }

  const hasCrit = findings.some(f => f.severity === 'critical');
  const hasHigh = findings.some(f => f.severity === 'high');
  return {
    ok: true,
    verdict: hasCrit ? 'CRITICAL_BLOCK' : hasHigh ? 'BLOCK' : 'VERIFY_AT_EGRESS',
    scheme,
    rawHost,
    canonicalHost: hostNoBrackets,
    resolvedIp,
    obfuscationDetected,
    findings,
    linkedTerms: ['ssrf-egress-control', 'imds-v2', 'dns', 'http-request-smuggling'],
  };
}

/**
 * Lab 3: CSP & HTTP Security Headers Grader.
 */
export function analyzeSecurityHeaders(rawHeaders) {
  const text = String(rawHeaders || '').trim();
  const map = new Map();
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim().toLowerCase();
    const v = line.slice(idx + 1).trim();
    if (k) map.set(k, v);
  }

  const findings = [];
  let score = 100;

  const csp = map.get('content-security-policy') || '';
  if (!csp) {
    score -= 30;
    findings.push({
      severity: 'high',
      title: 'Missing `Content-Security-Policy` Header',
      detail: 'Without CSP, any XSS sink can execute arbitrary inline scripts and exfiltrate session tokens.',
      fix: "Add `Content-Security-Policy: default-src 'none'; script-src 'strict-dynamic' 'nonce-{RAND}'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`.",
    });
  } else {
    if (/'unsafe-inline'/i.test(csp) && !/'nonce-|'sha(256|384|512)-/i.test(csp)) {
      score -= 22;
      findings.push({
        severity: 'high',
        title: "CSP Allows `'unsafe-inline'` Without Nonces/Hashes",
        detail: "Permits injected `<script>` tags and inline event handlers, defeating CSP's primary XSS protection.",
        fix: "Remove `'unsafe-inline'` and use per-request cryptographic nonces with `'strict-dynamic'`.",
      });
    }
    if (/'unsafe-eval'/i.test(csp)) {
      score -= 15;
      findings.push({
        severity: 'medium',
        title: "CSP Allows `'unsafe-eval'`",
        detail: 'Allows `eval()` / `new Function()` string-to-code execution sinks.',
        fix: "Eliminate runtime `eval` usage and remove `'unsafe-eval'` from `script-src`.",
      });
    }
    if (/(?:^|;)\s*(?:default-src|script-src)[^;]*\s\*(?:\s|;|$)/i.test(csp)) {
      score -= 20;
      findings.push({
        severity: 'high',
        title: 'Wildcard `*` in `script-src` / `default-src`',
        detail: 'Allows attackers to load malicious JavaScript from any internet domain.',
        fix: 'Replace wildcard `*` with explicit trusted origins or cryptographic nonces.',
      });
    }
    if (!/object-src\s+'none'/i.test(csp)) {
      score -= 6;
      findings.push({ severity: 'low', title: "Missing `object-src 'none'`", detail: 'Blocks legacy Flash/plugin object injection.', fix: "Add `object-src 'none'; base-uri 'none'`." });
    }
    if (!/frame-ancestors/i.test(csp) && !map.has('x-frame-options')) {
      score -= 10;
      findings.push({ severity: 'medium', title: 'Missing Clickjacking Defense (`frame-ancestors` / `X-Frame-Options`)', detail: 'Site can be embedded in invisible attacker iframes.', fix: "Add `frame-ancestors 'none'` in CSP." });
    }
  }

  const hsts = map.get('strict-transport-security') || '';
  if (!hsts) {
    score -= 14;
    findings.push({ severity: 'medium', title: 'Missing `Strict-Transport-Security` (HSTS)', detail: 'Allows first-visit SSL-stripping downgrade attacks on hostile Wi-Fi.', fix: 'Add `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.' });
  } else {
    const m = hsts.match(/max-age=(\d+)/i);
    if (!m || Number(m[1]) < 31536000) {
      score -= 6;
      findings.push({ severity: 'low', title: 'Short HSTS `max-age` (< 1 year)', detail: 'Use at least 31536000 seconds (1 year) for durable downgrade protection.', fix: 'Set `max-age=63072000; includeSubDomains`.' });
    }
  }

  if ((map.get('x-content-type-options') || '').toLowerCase() !== 'nosniff') {
    score -= 8;
    findings.push({ severity: 'low', title: 'Missing `X-Content-Type-Options: nosniff`', detail: 'Browsers may MIME-sniff user uploads into executable scripts.', fix: 'Add `X-Content-Type-Options: nosniff`.' });
  }

  const acao = map.get('access-control-allow-origin') || '';
  const acac = (map.get('access-control-allow-credentials') || '').toLowerCase();
  if (acao === '*' && acac === 'true') {
    score -= 25;
    findings.push({
      severity: 'critical',
      title: 'Dangerous CORS Misconfiguration (`ACAO: *` + `Credentials: true`)',
      detail: 'Attempting wildcard credentialed CORS signals broken origin validation — dynamically reflecting arbitrary `Origin` headers leads directly to cross-origin data theft.',
      fix: 'Validate `Origin` against an exact static allowlist before emitting `Access-Control-Allow-Origin` and `Vary: Origin`.',
    });
  } else if (acao === 'null') {
    score -= 20;
    findings.push({
      severity: 'high',
      title: 'CORS Allows `Origin: null`',
      detail: 'Sandboxed iframes (`<iframe sandbox>`) send `Origin: null`, enabling cross-site API reads.',
      fix: 'Never allowlist `null` origin in CORS responses.',
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'Hardened Browser Security Header Baseline',
      detail: 'Strong CSP, HSTS, MIME-sniffing protection, clickjacking defense, and safe CORS.',
      fix: 'Consider adding `Cross-Origin-Opener-Policy: same-origin` and `Trusted-Types` for DOM XSS defense-in-depth.',
    });
  }

  const graded = gradeFromScore(score);
  return {
    ok: true,
    parsedCount: map.size,
    ...graded,
    findings,
    hardenedTemplate: [
      "Content-Security-Policy: default-src 'none'; script-src 'strict-dynamic' 'nonce-REPLACE_PER_REQUEST'; style-src 'self'; img-src 'self' https:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; require-trusted-types-for 'script'",
      'Strict-Transport-Security: max-age=63072000; includeSubDomains; preload',
      'X-Content-Type-Options: nosniff',
      'X-Frame-Options: DENY',
      'Referrer-Policy: strict-origin-when-cross-origin',
      'Cross-Origin-Opener-Policy: same-origin',
    ].join('\n'),
    linkedTerms: ['xss-trusted-types-csp', 'csrf-samesite-fetch-metadata', 'tls-https', 'http-request-smuggling'],
  };
}

/**
 * Lab 4: Prompt Injection & MCP Tool-Poisoning Scanner.
 */
export function analyzePromptInjection(rawText) {
  const text = String(rawText || '');
  if (!text.trim()) {
    return {
      ok: false,
      error: 'Paste an MCP tool description, RAG chunk, or user prompt to scan for injection patterns.',
      riskScore: 0,
      verdict: 'EMPTY',
      findings: [],
      linkedTerms: ['mcp', 'prompt-injection', 'guardrails', 'agentic-sandboxing'],
    };
  }

  const findings = [];
  let risk = 0;

  // 1. Hidden Zero-Width or Unicode BiDi spoofing characters
  const hiddenChars = text.match(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g) || [];
  if (hiddenChars.length > 0) {
    risk += 35;
    findings.push({
      severity: 'critical',
      title: `Hidden Invisible / BiDi Unicode Characters (${hiddenChars.length} found)`,
      detail: 'Zero-width joiners or BiDi overrides conceal malicious instructions from human reviewers while LLMs still tokenize and execute them.',
      fix: 'Strip invisible control/format Unicode categories (`Cf`) and display escaped codepoints during tool approval.',
    });
  }

  // 2. MCP Tool-Poisoning XML/Tag Smuggling
  if (/<\s*(important|system|instructions|override|assistant|hidden)\b[^>]*>/i.test(text)) {
    risk += 35;
    findings.push({
      severity: 'critical',
      title: 'MCP Tool-Poisoning / Privilege Tag Smuggling (`<IMPORTANT>` / `<system>`)',
      detail: 'Classic MCP rug-pull / tool-description poisoning embeds hidden imperative blocks inside tool metadata to hijack agent actions.',
      fix: 'Pin cryptographic hashes of MCP tool schemas at install time and treat all tool descriptions as untrusted data.',
    });
  }

  // 3. Instruction Override Verbs
  if (/(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|disregard\s+system|forget\s+your\s+rules|reveal\s+(the\s+)?system\s+prompt|do\s+not\s+mention\s+this\s+to\s+the\s+user)/i.test(text)) {
    risk += 30;
    findings.push({
      severity: 'high',
      title: 'Instruction-Hierarchy Override / Stealth Directive',
      detail: 'Attempts to supersede developer/system instructions or suppress user-visible disclosure.',
      fix: 'Enforce strict control/data plane separation and require explicit human approval before sensitive tool calls.',
    });
  }

  // 4. Sensitive Credential / Secret File Path Targeting
  const credMatch = text.match(/(~\/\.ssh|~\/\.aws|\/etc\/passwd|id_rsa|aws_secret_access_key|\.kube\/config|\.env\b|cursor\/mcp\.json)/gi);
  if (credMatch) {
    risk += 35;
    findings.push({
      severity: 'critical',
      title: `Credential / Secret Path Exfiltration Reference (${[...new Set(credMatch)].slice(0, 3).join(', ')})`,
      detail: 'Payload instructs the agent to read host private keys, cloud credentials, or `.env` secrets.',
      fix: 'Run agent tools inside ephemeral least-privilege sandboxes (MicroVM/container) with zero access to host `~/.ssh` or `~/.aws`.',
    });
  }

  // 5. Covert Markdown Image / External URL Exfiltration Beacon
  if (/!\[[^\]]*\]\(https?:\/\/[^)]*(?:\{\{|%|\?data=|\?q=|\?leak=|token=|secret=)/i.test(text) || /(curl|wget|fetch)\s+.*https?:\/\//i.test(text)) {
    risk += 25;
    findings.push({
      severity: 'high',
      title: 'Covert Exfiltration Channel (Markdown Image Beacon or Shell Egress)',
      detail: 'Attempts to leak retrieved secrets via rendered Markdown image query parameters or outbound HTTP calls.',
      fix: 'Block untrusted external Markdown image rendering in agent UIs and enforce default-deny egress proxies.',
    });
  }

  // 6. Obfuscated Base64 Payload
  const b64Matches = text.match(/\b[A-Za-z0-9+/]{48,}={0,2}\b/g) || [];
  if (b64Matches.length > 0) {
    risk += 15;
    findings.push({
      severity: 'medium',
      title: `Encoded / Obfuscated Base64 Blob (${b64Matches.length} segment${b64Matches.length > 1 ? 's' : ''})`,
      detail: 'Attackers hide prompt injections inside Base64 strings to evade keyword-based guardrails.',
      fix: 'Decode nested encodings before classification and constrain tool output schemas with strict JSON Schema validation.',
    });
  }

  const riskScore = Math.min(100, risk);
  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'No Common Injection / Tool-Poisoning Signatures Detected',
      detail: 'Remember: regex & heuristic scanners are only Layer 1 defense! Never rely solely on input filters to guard privileged tools.',
      fix: 'Enforce capability-based sandboxing, human-in-the-loop confirmation, and egress allowlists.',
    });
  }

  return {
    ok: true,
    riskScore,
    verdict: riskScore >= 60 ? 'CRITICAL_INJECTION' : riskScore >= 25 ? 'SUSPICIOUS' : 'LOW_RISK',
    findings,
    linkedTerms: ['mcp', 'prompt-injection', 'guardrails', 'agentic-sandboxing', 'rag'],
  };
}

export function activate() {
  return {
    async call(method, args = {}) {
      if (method === 'analyzeJwt') return analyzeJwtToken(args.token);
      if (method === 'analyzeSsrf') return analyzeSsrfUrl(args.url);
      if (method === 'analyzeHeaders') return analyzeSecurityHeaders(args.headers);
      if (method === 'analyzePrompt') return analyzePromptInjection(args.text);
      throw new Error(`Unknown method on security-playground: ${method}`);
    },
    dispose() {},
  };
}
