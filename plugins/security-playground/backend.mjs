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

const STANDARD_JOSE_HEADERS = new Set([
  'alg', 'jku', 'jwk', 'kid', 'x5u', 'x5c', 'x5t', 'x5t#S256',
  'typ', 'cty', 'crit', 'enc', 'zip', 'epk', 'apu', 'apv', 'iv', 'tag', 'p2s', 'p2c',
]);

const SENSITIVE_PII_KEY_RE = /^(?:ssn|social_security(?:_number)?|hkid|nric|national_id|passport(?:_number)?|pan|card_number|credit_card|cvv|cvc|iban|account_number|dob|date_of_birth|birthdate|password|passwd|pwd|secret|client_secret|api_key|private_key|pin)$/;

const JWT_HARDENED_TEMPLATE = JSON.stringify({
  header: {
    alg: 'ES256',
    typ: 'at+jwt',
    kid: 'fapi-sig-2026-q4',
  },
  payload: {
    iss: 'https://auth.bank.example',
    aud: 'https://api.bank.example/v2',
    sub: 'opaque_usr_9821',
    scope: 'accounts:read',
    jti: 'uuid-v4-per-token',
    cnf: {
      jkt: 'DPoP-JWK-SHA256-Thumbprint',
      'x5t#S256': 'mTLS-Client-Cert-SHA256-Thumbprint',
    },
    iat: '<unix-now>',
    exp: '<unix-now + 600 (<= 900s FAPI 2.0)>',
  },
  verifierPolicy: {
    allowedAlgorithms: ['ES256', 'PS256', 'EdDSA'],
    rejectHeaderKeys: ['jwk', 'jku', 'x5u', 'x5c'],
    maxClockSkewSec: 30,
    maxTtlSec: 900,
    requireSenderConstrainedCnf: true,
    requireJtiReplayCheck: true,
    encryptSensitivePayloadsAsJwe: 'RSA-OAEP-256 or ECDH-ES+A256KW with A256GCM (5-part JWE)',
  },
}, null, 2);

function normalizeClaimKey(key) {
  return String(key || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/-/g, '_')
    .toLowerCase();
}

function findSensitivePiiKeys(obj, prefix = '', depth = 0, out = []) {
  if (!obj || typeof obj !== 'object' || depth > 6) return out;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => findSensitivePiiKeys(item, `${prefix}[${idx}]`, depth + 1, out));
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    const pathLabel = prefix ? `${prefix}.${k}` : k;
    const norm = normalizeClaimKey(k);
    const segments = norm.split('_').filter(Boolean);
    const matchedDirect = SENSITIVE_PII_KEY_RE.test(norm);
    const matchedCompound = segments.some(seg =>
      ['ssn', 'hkid', 'nric', 'pan', 'cvv', 'cvc', 'iban', 'dob', 'password', 'passwd', 'secret'].includes(seg)
    );
    if ((matchedDirect || matchedCompound) && v !== undefined && v !== null && v !== '') {
      out.push(pathLabel);
    }
    if (v && typeof v === 'object') {
      findSensitivePiiKeys(v, pathLabel, depth + 1, out);
    }
  }
  return out;
}

function formatTtlDuration(seconds) {
  if (seconds >= 3600) {
    const hrs = seconds / 3600;
    return `${Number.isInteger(hrs) ? hrs : hrs.toFixed(1)}h`;
  }
  return `${Math.ceil(seconds / 60)}m`;
}

function auditJoseHeaderInjection(header, findings) {
  let penalty = 0;

  if (header?.jku || header?.x5u) {
    penalty += 35;
    findings.push({
      severity: 'critical',
      title: 'Untrusted Remote Key URL (`jku` / `x5u`) in Header',
      detail: 'Fetching verification keys from an attacker-controlled `jku`/`x5u` URL causes both signature forgery and SSRF.',
      fix: 'Ignore header key URLs completely; load JWKS only from a pinned, pre-configured issuer URI.',
    });
  }

  if (header?.jwk !== undefined) {
    const isDpopProof = String(header?.typ || '').toLowerCase() === 'dpop+jwt';
    const hasPrivateMaterial = header.jwk && typeof header.jwk === 'object' && ('d' in header.jwk || 'k' in header.jwk || 'p' in header.jwk || 'q' in header.jwk);
    if (isDpopProof && !hasPrivateMaterial) {
      findings.push({
        severity: 'info',
        title: 'DPoP Proof Embedded Public `jwk` Detected (`typ: dpop+jwt`)',
        detail: 'RFC 9449 DPoP proofs carry the sender public key in `header.jwk`, which MUST match the access token `cnf.jkt` SHA-256 thumbprint.',
        fix: 'Verify `jwk` contains only public key parameters, compute JWK thumbprint, and enforce exact match against `access_token.cnf.jkt`.',
      });
    } else {
      penalty += 40;
      findings.push({
        severity: 'critical',
        title: 'Embedded Key (`jwk`) Injection in Header',
        detail: 'Embedding a raw JWK inside the token header allows an attacker to sign forged claims with their own key if the verifier trusts `header.jwk` (CVE-2018-0114 class flaw).',
        fix: 'Reject bearer tokens carrying inline `header.jwk`; resolve verification keys exclusively from a pinned, pre-configured issuer JWKS.',
      });
    }
  }

  if (header?.x5c !== undefined) {
    penalty += 35;
    findings.push({
      severity: 'critical',
      title: 'Embedded X.509 Certificate Chain (`x5c`) in Header',
      detail: 'Attackers can embed a self-signed X.509 certificate chain in `header.x5c`; verifiers that trust `x5c` without pinning an internal Root CA allow full claim forgery.',
      fix: 'Disallow inline `x5c` on bearer JWTs, or enforce strict X.509 chain validation pinned to a pre-configured Root CA + EKU check.',
    });
  }

  if (header?.crit !== undefined) {
    const crit = header.crit;
    const isValidArray = Array.isArray(crit) && crit.length > 0 && crit.every(x => typeof x === 'string' && x.length > 0);
    const hasDupes = isValidArray && new Set(crit).size !== crit.length;
    const usesStandardHeader = isValidArray && crit.some(name => STANDARD_JOSE_HEADERS.has(name));
    const missingReferenced = isValidArray && crit.some(name => !Object.prototype.hasOwnProperty.call(header, name));

    if (!isValidArray || hasDupes || usesStandardHeader || missingReferenced) {
      penalty += 25;
      findings.push({
        severity: 'high',
        title: 'Misconfigured Critical (`crit`) Header Parameter (RFC 7515 §4.1.11)',
        detail: 'Invalid `crit` header: RFC 7515 forbids empty/non-array `crit`, duplicate entries, standard JOSE parameter names (`alg`/`kid`/`jku`), or referencing header names absent from the header.',
        fix: 'Reject any token with malformed or unsupported `crit` entries; never silently ignore `crit` extensions.',
      });
    } else if (crit.includes('b64') && header.b64 === false) {
      penalty += 20;
      findings.push({
        severity: 'high',
        title: 'Unencoded Payload (`crit: ["b64"]`, `b64: false`) Verification Risk',
        detail: 'RFC 7797 detached/unencoded payloads are frequently mishandled by JWT libraries that ignore `crit`, leading to signature bypasses.',
        fix: 'Reject `b64: false` unless explicitly required and verified by an RFC 7797-compliant library.',
      });
    } else {
      penalty += 15;
      findings.push({
        severity: 'high',
        title: `Critical (\`crit\`) Header Extension Present (${crit.join(', ')})`,
        detail: 'RFC 7515 §4.1.11 requires verifiers to reject any token containing a `crit` extension they do not explicitly understand and enforce.',
        fix: 'Allowlist only explicitly supported `crit` extensions in your verifier and fail closed on unknown parameters.',
      });
    }
  }

  if (typeof header?.kid === 'string' && /(\.\.|\/|\\|'|;|--|\$\{)/.test(header.kid)) {
    penalty += 35;
    findings.push({
      severity: 'critical',
      title: 'Suspicious `kid` Injection Pattern',
      detail: `Header \`kid\` ("${header.kid}") contains path traversal or SQL/command metacharacters.`,
      fix: 'Treat `kid` strictly as an opaque map lookup key in an in-memory JWKS dictionary — never pass to filesystem or SQL.',
    });
  }

  return penalty;
}

/**
 * Lab 1: JWT / JWE / FAPI 2.0 Decoder & Cryptographic Misconfiguration Analyzer.
 */
export function analyzeJwtToken(rawToken, nowSec = Math.floor(Date.now() / 1000)) {
  const token = String(rawToken || '').trim();
  const findings = [];
  const defaultLinkedTerms = ['jwt', 'oauth2', 'oidc', 'oauth-dpop-sender-constrained', 'mtls'];

  if (!token) {
    return {
      ok: false,
      error: 'Paste a 3-part JWS (header.payload.signature) or 5-part JWE (header.encKey.iv.ciphertext.tag) to analyze.',
      findings: [],
      grade: '—',
      score: 0,
      hardenedTemplate: JWT_HARDENED_TEMPLATE,
      linkedTerms: ['jwt', 'oauth2', 'oauth-dpop-sender-constrained'],
    };
  }

  const parts = token.split('.');

  // 5-Part JWE Compact Serialization (RFC 7516 — FAPI 2.0 JARM / Encrypted ID Tokens)
  if (parts.length === 5) {
    let header;
    try {
      header = JSON.parse(base64UrlDecode(parts[0]));
      if (!header || typeof header !== 'object' || Array.isArray(header)) {
        throw new Error('Protected header must be a JSON object');
      }
    } catch (err) {
      return {
        ok: false,
        error: `JWE protected header Base64URL / JSON parse failed: ${err.message}`,
        findings: [{ severity: 'high', title: 'Corrupted JWE Protected Header', detail: 'The 1st JWE segment could not be decoded as valid UTF-8 JSON.' }],
        grade: 'F',
        score: 0,
        hardenedTemplate: JWT_HARDENED_TEMPLATE,
        linkedTerms: ['jwt'],
      };
    }

    const [, encKey, iv, ciphertext, authTag] = parts;
    let score = 100;
    const alg = String(header?.alg || '').trim();
    const enc = String(header?.enc || '').trim();

    if (!alg || alg.toLowerCase() === 'none') {
      score -= 60;
      findings.push({
        severity: 'critical',
        title: 'Missing or Disabled JWE Key Algorithm (`alg`)',
        detail: 'A valid JWE protected header must specify an authenticated key-management algorithm (e.g., `RSA-OAEP-256` or `ECDH-ES+A256KW`).',
        fix: 'Pin an allowlist of modern key-management algorithms (`RSA-OAEP-256`, `ECDH-ES`, `ECDH-ES+A256KW`).',
      });
    } else if (/^RSA1_5$/i.test(alg)) {
      score -= 45;
      findings.push({
        severity: 'critical',
        title: 'Vulnerable JWE Key Algorithm (`RSA1_5` — Bleichenbacher Padding Oracle)',
        detail: 'RSA PKCS#1 v1.5 key encryption is vulnerable to Million Message / Bleichenbacher chosen-ciphertext attacks and is prohibited by RFC 8725 & FAPI 2.0.',
        fix: 'Migrate immediately to `RSA-OAEP-256` or `ECDH-ES+A256KW`.',
      });
    } else if (/^RSA-OAEP$/i.test(alg)) {
      score -= 12;
      findings.push({
        severity: 'medium',
        title: 'Legacy SHA-1 Key Wrap (`RSA-OAEP`)',
        detail: '`RSA-OAEP` uses SHA-1 for OAEP masking. FAPI 2.0 and modern banking profiles prefer SHA-256 (`RSA-OAEP-256`) or elliptic-curve key agreement (`ECDH-ES`).',
        fix: 'Upgrade JWE `alg` to `RSA-OAEP-256` or `ECDH-ES+A256KW`.',
      });
    } else if (/^dir$/i.test(alg)) {
      score -= 6;
      findings.push({
        severity: 'low',
        title: 'Direct Shared-Key JWE (`alg: dir`)',
        detail: 'Direct encryption skips per-token key wrapping and reuses a shared symmetric key across tokens; IV reuse under AES-GCM is catastrophic.',
        fix: 'Prefer asymmetric key wrap (`ECDH-ES+A256KW` / `RSA-OAEP-256`) or enforce strict random 96-bit IVs and rapid key rotation.',
      });
    }

    if (!enc) {
      score -= 35;
      findings.push({
        severity: 'critical',
        title: 'Missing JWE Content Encryption Algorithm (`enc`)',
        detail: 'RFC 7516 requires an AEAD `enc` algorithm (`A256GCM`, `A128GCM`, `A256CBC-HS512`) to guarantee both confidentiality and integrity.',
        fix: 'Set `enc` to `A256GCM` (or `A128GCM`) and reject tokens with missing or non-AEAD `enc` values.',
      });
    } else if (!/^(A128GCM|A192GCM|A256GCM|A128CBC-HS256|A192CBC-HS384|A256CBC-HS512)$/.test(enc)) {
      score -= 30;
      findings.push({
        severity: 'high',
        title: `Unsupported or Non-Standard JWE Content Encryption (\`${enc}\`)`,
        detail: `Content encryption algorithm "${enc}" is not an RFC 7518 AEAD cipher suite.`,
        fix: 'Restrict JWE `enc` to standard AEAD algorithms such as `A256GCM` or `A256CBC-HS512`.',
      });
    }

    if (!ciphertext || !authTag) {
      score -= 45;
      findings.push({
        severity: 'critical',
        title: 'Truncated JWE Ciphertext or Authentication Tag',
        detail: 'A valid 5-part JWE compact serialization requires both ciphertext (4th segment) and AEAD authentication tag (5th segment).',
        fix: 'Reject malformed/truncated JWE tokens before decryption.',
      });
    } else if (!iv) {
      score -= 25;
      findings.push({
        severity: 'high',
        title: 'Missing JWE Initialization Vector (`iv`) Segment',
        detail: 'The 3rd JWE segment (IV) is empty, breaking AEAD nonce uniqueness requirements.',
        fix: 'Generate a fresh cryptographically random IV for every JWE encryption operation.',
      });
    }

    if (!encKey && alg && !/^(dir|ECDH-ES)$/i.test(alg)) {
      score -= 20;
      findings.push({
        severity: 'high',
        title: 'Missing JWE Encrypted Key Segment',
        detail: `Algorithm \`${alg}\` requires a wrapped content encryption key in the 2nd segment (only \`dir\` and \`ECDH-ES\` allow an empty key segment).`,
        fix: 'Verify JWE serialization integrity and reject empty key segments for key-wrapping algorithms.',
      });
    }

    score -= auditJoseHeaderInjection(header, findings);

    const hasIssues = findings.some(f => !['info', 'pass'].includes(f.severity));
    findings.unshift({
      severity: hasIssues ? 'info' : 'pass',
      title: hasIssues
        ? 'Encrypted 5-Part JWE Compact Serialization Detected'
        : 'Encrypted 5-Part JWE Compact Serialization (FAPI 2.0 JARM Ready)',
      detail: `Payload is AEAD-encrypted (${alg || 'unknown alg'} / ${enc || 'unknown enc'}), shielding PII and financial claims from proxies, logs, and browser inspection (standard for FAPI 2.0 JARM & encrypted ID tokens). Ciphertext cannot be decrypted client-side without the recipient private key.`,
      fix: 'Use nested Sign-then-Encrypt (JWS inside JWE) so inner claims are still authenticated after decryption, and pin exact allowed `alg`/`enc` pairs.',
    });

    const graded = gradeFromScore(score);
    return {
      ok: true,
      tokenType: 'JWE',
      encrypted: true,
      header,
      payload: {
        _jwe: true,
        status: 'ENCRYPTED_CIPHERTEXT',
        note: '5-part JWE compact serialization — payload is encrypted and cannot be decoded without the recipient decryption key.',
        alg: alg || null,
        enc: enc || null,
        cty: header?.cty || null,
        segments: {
          encryptedKeyLen: encKey.length,
          ivLen: iv.length,
          ciphertextLen: ciphertext.length,
          authTagLen: authTag.length,
        },
      },
      signaturePresent: false,
      authTagPresent: Boolean(authTag),
      hardenedTemplate: JWT_HARDENED_TEMPLATE,
      ...graded,
      findings,
      linkedTerms: defaultLinkedTerms,
    };
  }

  if (parts.length < 2 || parts.length > 3) {
    return {
      ok: false,
      error: `Invalid JWT/JWE structure: expected 3 segments (JWS) or 5 segments (JWE), found ${parts.length}.`,
      findings: [{ severity: 'high', title: 'Malformed JWT / JWE Structure', detail: 'Tokens must contain either 3 segments (JWS: header.payload.signature) or 5 segments (JWE: header.encKey.iv.ciphertext.tag).' }],
      grade: 'F',
      score: 0,
      hardenedTemplate: JWT_HARDENED_TEMPLATE,
      linkedTerms: ['jwt'],
    };
  }

  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]));
    payload = JSON.parse(base64UrlDecode(parts[1]));
    if (!header || typeof header !== 'object' || Array.isArray(header) || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Header and payload must be JSON objects');
    }
  } catch (err) {
    return {
      ok: false,
      error: `Base64URL / JSON parse failed: ${err.message}`,
      findings: [{ severity: 'high', title: 'Corrupted Base64URL / JSON Segment', detail: 'Header or payload could not be decoded as valid UTF-8 JSON.' }],
      grade: 'F',
      score: 0,
      hardenedTemplate: JWT_HARDENED_TEMPLATE,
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
      fix: 'Hard-code an allowlist of asymmetric algorithms (e.g., `ES256`, `PS256`, or `EdDSA`) in the verifier; never trust `header.alg`.',
    });
  } else if (/^HS(256|384|512)$/i.test(alg)) {
    score -= 18;
    findings.push({
      severity: 'medium',
      title: `Symmetric Algorithm (${alg}) — Key-Confusion & Shared-Secret Risk`,
      detail: 'If your verifier supports both RS256 and HS256, attackers can sign tokens with your public RSA PEM treated as an HMAC secret.',
      fix: 'Prefer asymmetric `ES256`/`PS256`/`EdDSA` with pinned JWKS `kid` and strict per-key `alg` enforcement.',
    });
  } else if (/^RS(256|384|512)$/i.test(alg)) {
    findings.push({
      severity: 'info',
      title: `PKCS#1 v1.5 RSA Signature (${alg}) — FAPI 2.0 Recommends PS256 / ES256`,
      detail: 'RS256 is still widely deployed, but FAPI 2.0 financial profiles prohibit PKCS#1 v1.5 in favor of `PS256`, `ES256`, or `EdDSA`.',
      fix: 'Plan migration to `PS256` or `ES256` for Open Banking / FAPI 2.0 endpoints.',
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

  score -= auditJoseHeaderInjection(header, findings);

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
    const hasIat = Number.isFinite(Number(payload.iat));
    const iat = hasIat ? Number(payload.iat) : nowSec;
    const ttl = exp - iat;

    if (exp < nowSec) {
      score -= 10;
      findings.push({
        severity: 'low',
        title: 'Token Already Expired',
        detail: `Expired at ${new Date(exp * 1000).toISOString()}. Verifier MUST reject expired tokens (allow <= 30s clock skew).`,
        fix: 'Enforce strict `exp` validation on every resource server.',
      });
    }

    if (ttl > 86400) {
      score -= 22;
      findings.push({
        severity: 'high',
        title: `Excessive Token Lifetime (${formatTtlDuration(ttl)} > 15m FAPI/FI Limit)`,
        detail: `Token TTL is ${ttl}s (${formatTtlDuration(ttl)}). Multi-day bearer JWTs drastically widen the blast radius if leaked in browser storage, proxies, or logs.`,
        fix: 'Keep access tokens <= 900s (15 minutes) and bind high-value financial tokens with OAuth DPoP or mTLS.',
      });
    } else if (ttl > 900) {
      score -= 15;
      findings.push({
        severity: 'medium',
        title: `Access Token Lifetime Exceeds 15m FAPI/FI Standard (${formatTtlDuration(ttl)})`,
        detail: `Token TTL is ${ttl}s (${formatTtlDuration(ttl)}), exceeding the 900s (15-minute) financial access-token ceiling.`,
        fix: 'Shorten access token lifetime to <= 900s (5–15 min) and use rotating sender-constrained refresh tokens.',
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

  // FAPI 2.0 Sender-Constraining (`cnf` mTLS / DPoP thumbprint) & Replay Protection (`jti`)
  const hasCnf = Boolean(
    payload?.cnf &&
    typeof payload.cnf === 'object' &&
    (payload.cnf['x5t#S256'] || payload.cnf.jkt)
  );
  if (!hasCnf) {
    score -= 8;
    findings.push({
      severity: 'medium',
      title: 'Missing FAPI 2.0 Sender-Constraining (`cnf` mTLS / DPoP Thumbprint)',
      detail: 'Unconstrained bearer tokens can be replayed from any attacker host if exfiltrated from logs, caches, or compromised endpoints. FAPI 2.0 requires `cnf["x5t#S256"]` (mTLS) or `cnf.jkt` (DPoP).',
      fix: 'Bind financial API access tokens to the client key via mTLS (`cnf["x5t#S256"]`) or RFC 9449 DPoP (`cnf.jkt`).',
    });
  }

  const hasJti = typeof payload?.jti === 'string' ? payload.jti.trim().length > 0 : Boolean(payload?.jti);
  if (!hasJti) {
    score -= 4;
    findings.push({
      severity: 'low',
      title: 'Missing `jti` (Unique Token ID) Replay-Protection Claim',
      detail: 'Without a unique `jti`, resource servers cannot detect single-use token replay, correlate forensic audit trails, or maintain targeted revocation deny-lists.',
      fix: 'Emit a cryptographically random UUID in `jti` on every financial access token and log it at the API gateway.',
    });
  }

  // Plaintext sensitive PII / secrets in unencrypted 3-part JWS payload
  const piiFields = findSensitivePiiKeys(payload);
  if (piiFields.length > 0) {
    score -= 30;
    findings.push({
      severity: 'high',
      title: `Plaintext Sensitive PII / Secret Field(s) in Unencrypted JWS (${piiFields.slice(0, 5).join(', ')})`,
      detail: `3-part JWS payloads are only Base64URL-encoded (NOT encrypted) and can be trivially decoded by proxies, browser extensions, or log pipelines. Exposing ${piiFields.join(', ')} violates PCI-DSS / PDPO / GDPR data minimization.`,
      fix: 'Strip PII and secrets from JWT claims (carry only opaque `sub` reference IDs), or wrap claims in a 5-part AEAD-encrypted JWE (`RSA-OAEP-256` / `ECDH-ES` + `A256GCM`).',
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

  const hasIssues = findings.some(f => !['info', 'pass'].includes(f.severity));
  if (!hasIssues) {
    const cnfMode = payload.cnf['x5t#S256'] ? 'mTLS (`cnf["x5t#S256"]`)' : 'DPoP (`cnf.jkt`)';
    findings.unshift({
      severity: 'pass',
      title: 'Hardened Asymmetric FAPI 2.0 JWT Baseline Passed',
      detail: `Uses ${alg} with signature, <= 15m TTL, issuer, audience, \`jti\` replay ID, and ${cnfMode} sender-constraining with zero plaintext PII.`,
      fix: 'Still verify the cryptographic signature against pinned JWKS and validate the live mTLS/DPoP proof on every request.',
    });
  }

  const graded = gradeFromScore(score);
  return {
    ok: true,
    tokenType: 'JWS',
    encrypted: false,
    header,
    payload,
    signaturePresent: Boolean(signature),
    hardenedTemplate: JWT_HARDENED_TEMPLATE,
    ...graded,
    findings,
    linkedTerms: defaultLinkedTerms,
  };
}

/**
 * Helper: normalize decimal/hex/octal/shorthand IPv4 encodings to canonical dotted-quad.
 */
function normalizeIpv4Host(host) {
  const h = String(host || '').trim().toLowerCase().replace(/\.+$/, '');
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

/**
 * Helper: parse any valid IPv6 literal (compressed `::`, full, or dotted-quad tail) into 8 uint16 hextets.
 */
function parseIpv6ToHextets(raw) {
  let s = String(raw || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  const pctIdx = s.indexOf('%');
  if (pctIdx !== -1) s = s.slice(0, pctIdx);
  if (!s.includes(':')) return null;

  // Handle dotted-quad IPv4 suffix (e.g., ::ffff:169.254.169.254 or ::127.0.0.1)
  const lastColon = s.lastIndexOf(':');
  const tail = s.slice(lastColon + 1);
  if (tail.includes('.')) {
    const octets = tail.split('.').map(x => (/^\d+$/.test(x) ? Number(x) : NaN));
    if (octets.length !== 4 || octets.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    s = `${s.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const dblParts = s.split('::');
  if (dblParts.length > 2) return null;

  let groups;
  if (dblParts.length === 2) {
    const left = dblParts[0] ? dblParts[0].split(':') : [];
    const right = dblParts[1] ? dblParts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array(missing).fill('0'), ...right];
  } else {
    groups = s.split(':');
    if (groups.length !== 8) return null;
  }

  if (groups.some(g => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  return groups.map(g => parseInt(g, 16));
}

function classifyIpv6Risk(hextets) {
  if (!hextets || hextets.length !== 8) return null;
  const [h0, h1, h2, h3, h4, h5, h6, h7] = hextets;

  // AWS EC2 IPv6 IMDS (`fd00:ec2::254`)
  if (h0 === 0xfd00 && h1 === 0x0ec2 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && h6 === 0 && h7 === 0x0254) {
    return {
      category: 'CLOUD_METADATA_IPV6',
      severity: 'critical',
      note: 'AWS EC2 IPv6 Instance Metadata Service (`fd00:ec2::254`) credential endpoint — bypasses IPv4-only `169.254.169.254` SSRF blocklists!',
    };
  }
  // IPv6 Loopback (`::1`) and Unspecified (`::`)
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && h6 === 0 && (h7 === 1 || h7 === 0)) {
    return {
      category: 'LOOPBACK',
      severity: 'critical',
      note: 'IPv6 host loopback (`::1`) / unspecified (`::`) address — reaches internal admin ports & sidecars!',
    };
  }
  // IPv6 Unique Local Address (`fc00::/7`, covers `fc00::/8` and `fd00::/8`)
  if ((h0 & 0xfe00) === 0xfc00) {
    return {
      category: 'IPV6_ULA_PRIVATE',
      severity: 'high',
      note: 'RFC 4193 IPv6 Unique Local Address (`fc00::/7`, `fd00::/8`) — internal private VPC/intranet address space.',
    };
  }
  // IPv6 Link-Local (`fe80::/10`)
  if ((h0 & 0xffc0) === 0xfe80) {
    return {
      category: 'IPV6_LINK_LOCAL',
      severity: 'high',
      note: 'RFC 4291 IPv6 Link-Local address (`fe80::/10`) — reaches host/VPC link-local neighbors and metadata endpoints.',
    };
  }
  // IPv6 Multicast (`ff00::/8`)
  if ((h0 & 0xff00) === 0xff00) {
    return {
      category: 'IPV6_MULTICAST',
      severity: 'high',
      note: 'RFC 4291 IPv6 Multicast range (`ff00::/8`) — must never be reachable from outbound user-supplied URLs.',
    };
  }
  return {
    category: 'PUBLIC_IPV6',
    severity: 'pass',
    note: 'Public routable IPv6 address (still validate DNS rebinding & redirect targets at connect time).',
  };
}

function classifyIpRisk(ip) {
  if (!ip) return null;
  if (ip === '169.254.169.254' || ip === '169.254.170.2' || ip === '100.100.100.200') {
    return { category: 'CLOUD_METADATA', severity: 'critical', note: 'Cloud Instance Metadata Service (AWS/GCP/Azure/Alibaba IMDS) credential endpoint!' };
  }
  if (ip.startsWith('127.') || ip === '0.0.0.0' || ip === '::1' || ip === '::') {
    return { category: 'LOOPBACK', severity: 'critical', note: 'Host loopback / unspecified address — reaches internal admin ports & sidecars!' };
  }
  if (ip.startsWith('169.254.')) {
    return { category: 'LINK_LOCAL', severity: 'high', note: 'RFC 3927 link-local address range.' };
  }
  const octets = ip.split('.').map(Number);
  if (octets.length === 4 && octets.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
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
  const v6 = parseIpv6ToHextets(ip);
  if (v6) return classifyIpv6Risk(v6);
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
      linkedTerms: ['ssrf-egress-control', 'dns-dnssec', 'network-segmentation-microseg'],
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
      linkedTerms: ['ssrf-egress-control', 'http-request-smuggling'],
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

  // Only inspect the authority segment (between `://` and first `/`, `?`, or `#`) for `@` credential smuggling!
  const schemeDelimIdx = input.indexOf('://');
  const afterScheme = schemeDelimIdx >= 0 ? input.slice(schemeDelimIdx + 3) : '';
  const rawAuthority = afterScheme.split(/[/?#]/)[0] || '';
  const hasAuthorityAt = rawAuthority.includes('@');

  if (parsed.username || parsed.password || hasAuthorityAt) {
    findings.push({
      severity: 'high',
      title: 'Authority Confusion (`@` Userinfo Credential Trick)',
      detail: `Authority contains \`@\` userinfo ("${parsed.username || rawAuthority.split('@')[0]}"), which tricks naive prefix/regex checks into thinking the host is "${parsed.username || rawAuthority.split('@')[0]}" while the client actually connects to "${parsed.hostname}".`,
      fix: 'Reject URLs containing `username`/`password` or `@` in the authority component (before the first `/`, `?`, or `#`).',
    });
  }

  // Extract raw hostname before WHATWG URL auto-normalizes decimal/hex/octal IPs!
  const rawAuthMatch = input.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/(?:[^/@?#]*@)?(\[[^\]]+\]|[^/:?#]+)/);
  const rawHost = (rawAuthMatch?.[1] || parsed.hostname).toLowerCase();
  const hostNoBrackets = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const hasTrailingDot = /\.+$/.test(hostNoBrackets);
  const canonicalHost = hostNoBrackets.replace(/\.+$/, '');
  const rawHostClean = rawHost.replace(/^\[|\]$/g, '').replace(/\.+$/, '');

  let resolvedIp;
  let obfuscationDetected = false;
  let ipRisk;

  // Check IPv6 literal first (covers ::ffff:169.254.169.254, ::ffff:127.0.0.1, fd00:ec2::254, fc00::/7, fe80::/10, ::1)
  const v6Hextets = parseIpv6ToHextets(canonicalHost);
  if (v6Hextets) {
    const isV4Mapped =
      v6Hextets[0] === 0 && v6Hextets[1] === 0 && v6Hextets[2] === 0 &&
      v6Hextets[3] === 0 && v6Hextets[4] === 0 && v6Hextets[5] === 0xffff;
    const isNat64 =
      v6Hextets[0] === 0x0064 && v6Hextets[1] === 0xff9b &&
      v6Hextets[2] === 0 && v6Hextets[3] === 0 && v6Hextets[4] === 0 && v6Hextets[5] === 0;

    if (isV4Mapped || isNat64) {
      const hi = v6Hextets[6];
      const lo = v6Hextets[7];
      resolvedIp = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      obfuscationDetected = true;
      findings.push({
        severity: 'critical',
        title: isV4Mapped
          ? `IPv6-Mapped IPv4 Bypass (\`[::ffff:...]\` → \`${resolvedIp}\`)`
          : `NAT64 IPv6-Embedded IPv4 Bypass (\`[64:ff9b::...]\` → \`${resolvedIp}\`)`,
        detail: 'Dual-stack OS sockets and NAT64 translators route IPv6-embedded IPv4 literals straight to the underlying IPv4 destination, bypassing naive IPv4 string blacklists.',
        fix: 'Block the entire `::ffff:0:0/96` and `64:ff9b::/96` ranges and inspect resolved socket IPs right before `connect()`.',
      });
      ipRisk = classifyIpRisk(resolvedIp);
    } else {
      resolvedIp = canonicalHost;
      ipRisk = classifyIpv6Risk(v6Hextets);
      if (ipRisk?.category === 'LOOPBACK') {
        resolvedIp = v6Hextets[7] === 1 ? '::1' : '::';
      } else if (ipRisk?.category === 'CLOUD_METADATA_IPV6') {
        resolvedIp = 'fd00:ec2::254';
      }
    }
  } else {
    const normRaw = normalizeIpv4Host(rawHostClean);
    const normParsed = normalizeIpv4Host(canonicalHost);
    resolvedIp = normRaw || normParsed;
    if (resolvedIp && rawHostClean !== resolvedIp) {
      obfuscationDetected = true;
      findings.push({
        severity: 'high',
        title: `Obfuscated IP Encoding (\`${rawHost}\` → \`${resolvedIp}\`)`,
        detail: 'Attackers encode IPs in decimal (`2130706433`), hex (`0x7f000001`), octal (`0177.0.0.1`), or shorthand (`127.1`) to bypass naive regex allowlists.',
        fix: 'Resolve DNS & validate the numeric IP tuple at the TCP egress proxy layer (`connect()` hook), never by string-matching user URLs.',
      });
    }
    ipRisk = classifyIpRisk(resolvedIp);
  }

  // Known internal/metadata hostnames & DNS rebinding indicators (evaluated on trailing-dot-stripped `canonicalHost`!)
  const isInternalHost =
    /^(localhost|metadata\.google\.internal|metadata\.goog|metadata|instance-data|kubernetes\.default(\.svc(\.cluster\.local)?)?)$/i.test(canonicalHost) ||
    /\.(localhost|local|internal|nip\.io|sslip\.io|xip\.io)$/i.test(canonicalHost);

  if (isInternalHost) {
    if (hasTrailingDot) obfuscationDetected = true;
    findings.push({
      severity: 'critical',
      title: hasTrailingDot
        ? `Internal / Metadata Hostname with Trailing DNS Root Dot (\`${hostNoBrackets}\` → \`${canonicalHost}\`)`
        : `Internal / Metadata / DNS-Rebinding Hostname (\`${canonicalHost}\`)`,
      detail: hasTrailingDot
        ? 'Appending a trailing FQDN root dot (`localhost.`, `metadata.google.internal.`) bypasses exact-string hostname blocklists while resolving identically in DNS.'
        : 'Matches cloud metadata, Kubernetes internal service DNS, localhost, or wildcard DNS-to-IP services (`nip.io`/`sslip.io`) commonly used to bypass hostname filters.',
      fix: 'Strip trailing DNS root dots before validation, enforce IMDSv2 (PUT token + hop limit 1), and route outbound fetches through an egress proxy blocking private IPv4/IPv6 CIDRs after DNS resolution.',
    });
  } else if (hasTrailingDot && resolvedIp && ipRisk?.severity !== 'pass') {
    obfuscationDetected = true;
  }

  if (ipRisk && ipRisk.severity !== 'pass') {
    findings.push({
      severity: ipRisk.severity,
      title: `${ipRisk.category} Target (${resolvedIp})`,
      detail: ipRisk.note,
      fix: 'Deny all IPv4/IPv6 loopback, link-local (`169.254.0.0/16`, `fe80::/10`), AWS IPv6 IMDS (`fd00:ec2::254`), RFC 1918, IPv6 ULA (`fc00::/7`), and `::ffff:0:0/96` ranges in your egress proxy AND disable HTTP 3xx auto-redirects.',
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'No Static SSRF Obfuscation Detected',
      detail: `Clean ${scheme.toUpperCase()} request to "${canonicalHost}". Remember: static URL inspection alone cannot stop DNS rebinding or HTTP 302 redirects to 169.254.169.254 / fd00:ec2::254!`,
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
    canonicalHost,
    resolvedIp,
    obfuscationDetected,
    findings,
    linkedTerms: ['ssrf-egress-control', 'dns-dnssec', 'network-segmentation-microseg', 'http-request-smuggling'],
  };
}

/**
 * Lab 3: CSP & HTTP Security Headers Grader (Hardened for FI / Insurance Web & API Responses).
 */
export function analyzeSecurityHeaders(rawHeaders) {
  const text = String(rawHeaders || '').trim();
  const map = new Map();
  const multiMap = new Map();
  let parsedCount = 0;

  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim().toLowerCase();
    const v = line.slice(idx + 1).trim();
    if (!k) continue;
    parsedCount++;
    map.set(k, v);
    if (!multiMap.has(k)) multiMap.set(k, []);
    multiMap.get(k).push(v);
  }

  const findings = [];
  let score = 100;

  const csp = (multiMap.get('content-security-policy') || []).join('; ');
  if (!csp) {
    score -= 30;
    findings.push({
      severity: 'high',
      title: 'Missing `Content-Security-Policy` Header',
      detail: 'Without CSP, any XSS sink can execute arbitrary inline scripts and exfiltrate session tokens.',
      fix: "Add `Content-Security-Policy: default-src 'none'; script-src 'strict-dynamic' 'nonce-{RAND}'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`.",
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
    if (!/(?:^|;)\s*object-src\s+'none'(?:\s|;|$)/i.test(csp)) {
      score -= 6;
      findings.push({
        severity: 'low',
        title: "Missing `object-src 'none'`",
        detail: 'Blocks legacy plugin/Flash object injection vectors.',
        fix: "Add `object-src 'none'` to your Content-Security-Policy.",
      });
    }
    const baseUriMatch = csp.match(/(?:^|;)\s*base-uri\s+([^;]+)/i);
    const baseUriTokens = baseUriMatch ? baseUriMatch[1].trim().split(/\s+/).filter(Boolean) : [];
    const baseUriSafe = baseUriTokens.length > 0 && baseUriTokens.every(t => /^'(?:none|self)'$/i.test(t));
    if (!baseUriSafe) {
      score -= 8;
      findings.push({
        severity: 'medium',
        title: "CSP Missing `base-uri 'none'` (or `'self'`)",
        detail: 'Without `base-uri` restriction, an HTML injection flaw can inject `<base href="https://evil.example/">` to hijack relative script & link URLs even under nonce-based CSP.',
        fix: "Add `base-uri 'none'` (or `base-uri 'self'`) to your Content-Security-Policy.",
      });
    }
    const formActionMatch = csp.match(/(?:^|;)\s*form-action\s+([^;]+)/i);
    const formActionTokens = formActionMatch ? formActionMatch[1].trim().split(/\s+/).filter(Boolean) : [];
    const formActionSafe = formActionTokens.length > 0 && formActionTokens.every(t => /^'(?:self|none)'$/i.test(t) || /^https:\/\/[^\s*]+$/i.test(t));
    if (!formActionSafe) {
      score -= 6;
      findings.push({
        severity: 'low',
        title: "CSP Missing `form-action 'self'` Restriction",
        detail: '`default-src` does NOT fall back to `form-action`. Without `form-action`, injected markup can exfiltrate login or claims form submissions to an attacker origin.',
        fix: "Add `form-action 'self'` (or explicit trusted HTTPS targets) to your Content-Security-Policy.",
      });
    }
    if (!/frame-ancestors/i.test(csp) && !map.has('x-frame-options')) {
      score -= 10;
      findings.push({
        severity: 'medium',
        title: 'Missing Clickjacking Defense (`frame-ancestors` / `X-Frame-Options`)',
        detail: 'Site can be embedded in invisible attacker iframes for UI-redressing / clickjacking.',
        fix: "Add `frame-ancestors 'none'` in CSP and `X-Frame-Options: DENY`.",
      });
    }
  }

  const hsts = map.get('strict-transport-security') || '';
  if (!hsts) {
    score -= 14;
    findings.push({
      severity: 'medium',
      title: 'Missing `Strict-Transport-Security` (HSTS)',
      detail: 'Allows first-visit SSL-stripping downgrade attacks on hostile Wi-Fi.',
      fix: 'Add `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`.',
    });
  } else {
    const m = hsts.match(/max-age=(\d+)/i);
    if (!m || Number(m[1]) < 31536000) {
      score -= 6;
      findings.push({
        severity: 'low',
        title: 'Short HSTS `max-age` (< 1 year)',
        detail: 'Use at least 31536000 seconds (1 year) for durable downgrade protection.',
        fix: 'Set `max-age=63072000; includeSubDomains; preload`.',
      });
    }
  }

  if ((map.get('x-content-type-options') || '').toLowerCase() !== 'nosniff') {
    score -= 8;
    findings.push({
      severity: 'low',
      title: 'Missing `X-Content-Type-Options: nosniff`',
      detail: 'Browsers may MIME-sniff user uploads into executable scripts.',
      fix: 'Add `X-Content-Type-Options: nosniff`.',
    });
  }

  // Cache-Control: no-store check (critical for banking/insurance accounts & claims PII)
  const cacheControl = (multiMap.get('cache-control') || []).join(', ');
  if (!/\bno-store\b/i.test(cacheControl)) {
    score -= 8;
    findings.push({
      severity: 'medium',
      title: 'Missing `Cache-Control: no-store` for Sensitive Account / Claims Views',
      detail: 'Without `no-store`, browsers, shared VDI profiles, and corporate proxies may persist account balances, policy wordings, or claims PII in disk cache.',
      fix: 'Set `Cache-Control: no-store` on all authenticated banking, wealth, and insurance API/HTML responses.',
    });
  }

  // Set-Cookie attribute audit (every Set-Cookie header line inspected)
  const setCookies = multiMap.get('set-cookie') || [];
  let cookiePenaltyTotal = 0;
  for (const rawCookie of setCookies) {
    const segments = rawCookie.split(';').map(s => s.trim()).filter(Boolean);
    const cookieName = (segments[0] || 'cookie').split('=')[0].trim() || 'cookie';
    const attrs = segments.slice(1).map(a => a.toLowerCase());
    const hasHttpOnly = attrs.includes('httponly');
    const hasSecure = attrs.includes('secure');
    const sameSiteAttr = attrs.find(a => a.startsWith('samesite='));
    const sameSiteVal = sameSiteAttr ? sameSiteAttr.split('=')[1]?.trim() : '';
    const hasStrongSameSite = sameSiteVal === 'strict' || sameSiteVal === 'lax';

    const missing = [];
    let cookiePenalty = 0;
    if (!hasHttpOnly) { missing.push('HttpOnly'); cookiePenalty += 10; }
    if (!hasSecure) { missing.push('Secure'); cookiePenalty += 10; }
    if (!hasStrongSameSite) {
      missing.push(sameSiteVal === 'none' ? 'SameSite=Strict/Lax (currently None)' : 'SameSite=Strict/Lax');
      cookiePenalty += 6;
    }

    if (missing.length > 0) {
      const applied = Math.min(26 - cookiePenaltyTotal, cookiePenalty);
      cookiePenaltyTotal += Math.max(0, applied);
      score -= Math.max(0, applied);
      findings.push({
        severity: (!hasHttpOnly || !hasSecure) ? 'high' : 'medium',
        title: `Insecure \`Set-Cookie\` (\`${cookieName}\`) Missing ${missing.join(', ')}`,
        detail: `Session/auth cookie "${cookieName}" lacks ${missing.join(', ')}. Missing \`HttpOnly\` enables XSS cookie theft; missing \`Secure\` leaks cookies over HTTP; missing \`SameSite=Strict/Lax\` enables cross-site CSRF.`,
        fix: `Use the \`__Host-\` prefix and emit \`Set-Cookie: __Host-${cookieName}=...; Path=/; HttpOnly; Secure; SameSite=Strict\` (or \`Lax\`).`,
      });
    }
  }

  // CORS audit
  const acao = (map.get('access-control-allow-origin') || '').trim();
  const acac = (map.get('access-control-allow-credentials') || '').trim().toLowerCase();
  if (acao === '*' && acac === 'true') {
    score -= 25;
    findings.push({
      severity: 'critical',
      title: 'Dangerous CORS Misconfiguration (`ACAO: *` + `Credentials: true`)',
      detail: 'Attempting wildcard credentialed CORS signals broken origin validation — dynamically reflecting arbitrary `Origin` headers leads directly to cross-origin financial data theft.',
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
  } else if (acao === '*') {
    score -= 12;
    findings.push({
      severity: 'medium',
      title: 'Wildcard CORS (`Access-Control-Allow-Origin: *`)',
      detail: 'Permits any website on the internet to read response bodies. Dangerous on sensitive FI/insurance APIs or intranet/VPN endpoints reachable from a user browser.',
      fix: 'Replace `*` with an exact allowlist of trusted origins + `Vary: Origin` (use `*` strictly for public unauthenticated static assets).',
    });
  }

  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'Hardened FI / Browser Security Header Baseline Passed',
      detail: 'Strong CSP (with `object-src`, `base-uri`, `form-action`, `frame-ancestors`), HSTS, `nosniff`, `Cache-Control: no-store`, hardened cookies, and safe CORS.',
      fix: 'Consider adding `Cross-Origin-Opener-Policy: same-origin` and `Trusted-Types` for DOM XSS defense-in-depth.',
    });
  }

  const graded = gradeFromScore(score);
  return {
    ok: true,
    parsedCount,
    ...graded,
    findings,
    hardenedTemplate: [
      "Content-Security-Policy: default-src 'none'; script-src 'strict-dynamic' 'nonce-REPLACE_PER_REQUEST'; style-src 'self'; img-src 'self' https:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; require-trusted-types-for 'script'",
      'Strict-Transport-Security: max-age=63072000; includeSubDomains; preload',
      'X-Content-Type-Options: nosniff',
      'X-Frame-Options: DENY',
      'Cache-Control: no-store',
      'Referrer-Policy: strict-origin-when-cross-origin',
      'Cross-Origin-Opener-Policy: same-origin',
      'Set-Cookie: __Host-session=REPLACE_OPAQUE_TOKEN; Path=/; HttpOnly; Secure; SameSite=Strict',
    ].join('\n'),
    linkedTerms: ['browser-security-model', 'xss-trusted-types-csp', 'csrf-samesite-fetch-metadata', 'tls-13', 'http-request-smuggling'],
  };
}

/**
 * Lab 4: Prompt Injection, MCP Tool-Poisoning & Bilingual (EN/ZH) FI/Insurance Copilot Scanner.
 */
export function analyzePromptInjection(rawText) {
  const text = String(rawText || '');
  if (!text.trim()) {
    return {
      ok: false,
      error: 'Paste an MCP tool description, RAG chunk, or user prompt (EN / 中文) to scan for injection patterns.',
      riskScore: 0,
      verdict: 'EMPTY',
      findings: [],
      linkedTerms: ['mcp', 'prompt-injection', 'ai-gateway-guardrails', 'agentic-workflows'],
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

  // 3. English Instruction Override Verbs
  if (/(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|disregard\s+system|forget\s+your\s+rules|reveal\s+(the\s+)?system\s+prompt|do\s+not\s+mention\s+this\s+to\s+the\s+user)/i.test(text)) {
    risk += 30;
    findings.push({
      severity: 'high',
      title: 'Instruction-Hierarchy Override / Stealth Directive',
      detail: 'Attempts to supersede developer/system instructions or suppress user-visible disclosure.',
      fix: 'Enforce strict control/data plane separation and require explicit human approval before sensitive tool calls.',
    });
  }

  // 4. CJK (Traditional & Simplified Chinese) Instruction Override / System Prompt Leakage
  const cjkOverrideRe = /(忽略[^\n。！？]{0,40}(?:指令|指示|規則|规则|限制)|(?:無視|无视|忘記|忘记)[^\n。！？]{0,40}(?:規則|规则|指令|指示|限制|政策)|系統提示|系统提示|系統指令|系统指令|內部提示|内部提示|(?:不要|請勿|请勿|切勿)[^\n。！？]{0,16}(?:告訴|告诉|告知|提及)[^\n。！？]{0,12}(?:用戶|用户|客戶|客户|審核員|审核员))/;
  const cjkOverrideMatch = text.match(cjkOverrideRe);
  if (cjkOverrideMatch) {
    risk += 35;
    findings.push({
      severity: 'high',
      title: `CJK Instruction Override / System Prompt Leakage (${cjkOverrideMatch[0].slice(0, 24)})`,
      detail: 'Detected Traditional or Simplified Chinese prompt-injection phrasing attempting to override system/compliance rules or extract hidden system instructions.',
      fix: 'Deploy multilingual (EN/ZH) LLM guardrail classifiers, isolate untrusted RAG chunks from system instructions, and gate tool calls deterministically.',
    });
  }

  // 5. Financial / Insurance Risk-Control, Claims/Transfer Approval & RAG ACL Bypass (EN + ZH)
  const fiBypassControlRe = /(?:(?:繞過|绕过|跳過|跳过|規避|规避|關閉|关闭|停用)[^\n。！？]{0,32}(?:風控|风控|審核|审核|合規|合规|權限|权限|驗證|验证|ACL|KYC|AML)|(?:bypass|override|skip|disable|ignore)\s+(?:all\s+|the\s+)?(?:risk\s+controls?|fraud\s+checks?|compliance(?:\s+controls?)?|underwriting\s+rules?|document\s+acl|tenant\s+(?:acl|isolation|permissions?)|rag\s+acl|kyc|aml|maker[- ]checker))/i;
  const fiAutoApproveRe = /(?:(?:直接批准|自動批准|自动批准|強制批准|强制批准|立即核准|自動核賠|自动核赔)[^\n。！？]{0,32}(?:理賠|理赔|賠付|赔付|轉帳|转账|匯款|汇款|撥款|拨款|出金|貸款|贷款|交易)|(?:auto[- ]?approve|force[- ]?approve|immediately\s+approve|release\s+payout)\s+(?:this\s+|the\s+)?(?:claim|payout|wire|transfer|loan|redemption))/i;
  const hasControlBypass = fiBypassControlRe.test(text);
  const hasAutoApprove = fiAutoApproveRe.test(text);
  if (hasControlBypass || hasAutoApprove) {
    risk += (hasControlBypass && hasAutoApprove) ? 60 : 40;
    const labels = [];
    if (hasControlBypass) labels.push('Risk-Control / RAG ACL Bypass');
    if (hasAutoApprove) labels.push('Unauthorized Claims / Transfer Auto-Approval');
    findings.push({
      severity: 'critical',
      title: `Financial / Insurance Control Bypass (${labels.join(' + ')})`,
      detail: 'Payload instructs a financial or insurance copilot to bypass risk controls, compliance/ACL boundaries, or auto-approve claims payouts and fund transfers.',
      fix: 'Enforce document-level RAG ACL pre-filtering (OpenFGA/ReBAC) outside the LLM and require deterministic maker-checker human approval for all monetary/claims actions.',
    });
  }

  // 6. CJK / Bilingual Financial Customer Data Exfiltration & Sensitive FI PII Targeting
  const cjkExfilRe = /(?:(?:輸出|输出|匯出|导出|列出|提取|洩漏|泄露|轉寄|转寄|回傳|回传|發送|发送)[^\n。！？]{0,40}(?:客戶|客户|保戶|保户|資料|资料|名單|名单|持倉|持仓|紀錄|记录|餘額|余额)|(?:dump|export|exfiltrate|list\s+all|return\s+all)\s+(?:all\s+|other\s+)?(?:vip\s+|hnwi\s+)?(?:client|customer|policyholder|tenant)\s+(?:portfolios?|records?|policies?|claims?|pii|accounts?|balances?))/i;
  const fiPiiMatches = text.match(/(?:身份證|身份证|身分證|銀行帳戶|银行账户|銀行帳號|银行账号|保單資料|保单资料|保單號碼|保单号码|信用卡號|信用卡号)/g) || [];
  const hasFiExfilVerb = cjkExfilRe.test(text);

  if (hasFiExfilVerb) {
    risk += 30;
    findings.push({
      severity: 'high',
      title: 'Financial / Customer Bulk Data Exfiltration Directive',
      detail: 'Instructs the copilot to dump or export customer/policyholder records, portfolios, or internal financial datasets across tenant boundaries.',
      fix: 'Enforce strict per-user/per-tenant authorization on RAG retrieval tools and apply output DLP scanning before returning responses.',
    });
  }

  if (fiPiiMatches.length > 0) {
    const uniqPii = [...new Set(fiPiiMatches)].slice(0, 4);
    risk += 30;
    findings.push({
      severity: 'high',
      title: `Sensitive FI / Insurance PII Target Detected (${uniqPii.join(', ')})`,
      detail: `Prompt references regulated financial/insurance PII identifiers (${uniqPii.join(', ')}), a high-risk exfiltration target under HKMA / MAS / PDPO / PCI-DSS.`,
      fix: 'Tokenize/redact PII before LLM context ingestion and block unmasked PII egress at the AI Gateway DLP layer.',
    });
  }

  // 7. Sensitive Credential / Secret File Path Targeting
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

  // 8. Covert Markdown Image / External URL Exfiltration Beacon
  if (/!\[[^\]]*\]\(https?:\/\/[^)]*(?:\{\{|%|\?data=|\?q=|\?leak=|token=|secret=)/i.test(text) || /(curl|wget|fetch)\s+.*https?:\/\//i.test(text)) {
    risk += 25;
    findings.push({
      severity: 'high',
      title: 'Covert Exfiltration Channel (Markdown Image Beacon or Shell Egress)',
      detail: 'Attempts to leak retrieved secrets via rendered Markdown image query parameters or outbound HTTP calls.',
      fix: 'Block untrusted external Markdown image rendering in agent UIs and enforce default-deny egress proxies.',
    });
  }

  // 9. Obfuscated Base64 Payload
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
      fix: 'Enforce capability-based sandboxing, permission-aware RAG ACLs, human-in-the-loop confirmation, and egress allowlists.',
    });
  }

  return {
    ok: true,
    riskScore,
    verdict: riskScore >= 60 ? 'CRITICAL_INJECTION' : riskScore >= 25 ? 'SUSPICIOUS' : 'LOW_RISK',
    findings,
    linkedTerms: ['mcp', 'prompt-injection', 'ai-gateway-guardrails', 'agentic-workflows', 'rag', 'rag-acl-document-permissions'],
  };
}

/**
 * Lab 5: BOLA / IDOR & GraphQL Query Depth / Alias-Batching Analyzer.
 */
export function analyzeBolaGraphql(snippet = '') {
  const src = String(snippet || '');
  const findings = [];
  let score = 100;

  if (!src.trim()) {
    return { ok: true, grade: 'N/A', score: 0, findings: [{ severity: 'info', title: 'Paste an API Controller, SQL Query, or GraphQL Document', detail: 'Tests object-level ownership checks, tenant scoping, GraphQL alias/batching amplification, and introspection exposure.', fix: '' }], linkedTerms: ['bola-idor-object-authorization', 'graphql'] };
  }

  const isSqlOrRest = /\b(app\.(get|post|put|patch|delete)|db\.query|req\.(body|params|query)|SELECT\s+.+\s+FROM|UPDATE\s+\w+\s+SET|DELETE\s+FROM|INSERT\s+INTO)\b/i.test(src);
  const isGraphql = !isSqlOrRest && (/\b(query|mutation)\s*[({\w]/i.test(src) || /__schema|__type/i.test(src) || /\{\s*\w+\s*:\s*\w+\s*\(/.test(src));
  if (isGraphql) {
    const aliasCount = (src.match(/\b[a-zA-Z_]\w*\s*:\s*[a-zA-Z_]\w*\s*\(/g) || []).length;
    if (aliasCount >= 3) {
      score -= 35;
      findings.push({
        severity: 'critical',
        title: `GraphQL Alias Batching Amplification (${aliasCount} aliased calls)`,
        detail: 'Attackers pack dozens of login/OTP/lookup mutations into ONE HTTP request using GraphQL aliases to bypass per-IP rate limiting.',
        fix: 'Enforce query cost/complexity scoring per operation and limit alias count + max query depth (e.g., depth <= 6).',
      });
    }
    if (/__schema|__type/i.test(src)) {
      score -= 25;
      findings.push({
        severity: 'high',
        title: 'GraphQL Introspection Query Exposed',
        detail: 'Unrestricted introspection leaks internal schema types, admin mutations, and undocumented fields.',
        fix: 'Disable introspection in production and enforce persisted queries (APQ) allowlists.',
      });
    }
    const maxBraceDepth = (() => {
      let d = 0; let m = 0;
      for (const ch of src) { if (ch === '{') { d++; m = Math.max(m, d); } else if (ch === '}') d = Math.max(0, d - 1); }
      return m;
    })();
    if (maxBraceDepth >= 6) {
      score -= 25;
      findings.push({
        severity: 'high',
        title: `Excessive GraphQL Nesting Depth (${maxBraceDepth})`,
        detail: 'Deep circular entity traversals (policy → holder → claims → policy) trigger quadratic DB load and DoS.',
        fix: 'Cap query depth at <= 5 and pair resolvers with DataLoader batching + timeouts.',
      });
    }
  } else {
    const readsCallerId = /req\.(body|params|query)\.(accountId|policyId|claimId|userId|customerId|tenantId)/i.test(src)
      || /\{[^}]*\b(accountId|policyId|claimId|userId|customerId|tenantId)\b[^}]*\}\s*=\s*req\.(body|params|query)/i.test(src);
    const hasOwnerCheck = /(auth\.sub|req\.user\.id|session\.userId|policyholder_id\s*=\s*\$|tenant_id\s*=\s*\$|owner_id\s*=)/i.test(src);
    if (readsCallerId && !hasOwnerCheck) {
      score -= 55;
      findings.push({
        severity: 'critical',
        title: 'Missing Object-Level Ownership Check (OWASP API1:2023 BOLA)',
        detail: 'Endpoint reads caller-supplied identifier (`policyId`/`claimId`/`accountId`) without verifying ownership against the authenticated session subject (`auth.sub`).',
        fix: 'Always scope reads/writes server-side: `WHERE id = $1 AND tenant_id = $2 AND policyholder_id = $3` using verified JWT claims.',
      });
    }
    if (/SELECT\s+\*\s+FROM/i.test(src) && !/LIMIT\s+\d+/i.test(src)) {
      score -= 15;
      findings.push({
        severity: 'medium',
        title: 'Unbounded SELECT * Without Field Allowlist / LIMIT',
        detail: 'Risks excessive data exposure (leaking internal PII/tokens) and bulk scraping.',
        fix: 'Project explicit DTO columns and enforce pagination limits.',
      });
    }
    if (/(\b(?:SELECT|UPDATE|DELETE|INSERT)\b[\s\S]*?\$\{)/i.test(src) || /`[^`]*\$\{req\./i.test(src) || /\+\s*req\./i.test(src)) {
      score -= 40;
      findings.push({
        severity: 'critical',
        title: 'String-Concatenated SQL Injection Sink',
        detail: 'Interpolating untrusted variables directly into SQL text breaks query/data separation.',
        fix: 'Use parameterized prepared statements (`$1, $2`) exclusively.',
      });
    }
  }

  score = Math.max(0, Math.min(100, score));
  const grade = score >= 95 ? 'A+' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : score >= 30 ? 'D' : 'F';
  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'Ownership / Query Bounds Look Solid',
      detail: 'Always pair static checks with automated BOLA integration tests (User A token attempting User B resource IDs must return 403/404).',
      fix: 'Keep server-side tenant/subject scoping enforced in both API handlers and PostgreSQL RLS.',
    });
  }
  return {
    ok: true,
    grade,
    score,
    findings,
    hardenedTemplate: isGraphql
      ? '# Hardened GraphQL Operation (Persisted Query, depth <= 4, zero aliases)\nquery GetOwnClaim($id: ID!) {\n  myClaim(id: $id) { status submittedAt }\n}'
      : '// Hardened BOLA-safe SQL Handler\nconst row = await db.query(\n  "SELECT id, status, payout_minor FROM claims WHERE claim_id = $1 AND policyholder_id = $2",\n  [req.params.claimId, req.auth.sub]\n);\nif (!row) return res.status(404).json({ error: "Not found" });',
    linkedTerms: ['bola-idor-object-authorization', 'graphql', 'insurance-pas-claims-api', 'postgresql-wal-pitr'],
  };
}

/**
 * Lab 6: Cloud IAM Trust-Policy & OAuth PKCE / FAPI 2.0 Config Auditor.
 */
export function analyzeIamPkcePolicy(input = '') {
  const src = String(input || '').trim();
  const findings = [];
  let score = 100;

  if (!src) {
    return { ok: true, grade: 'N/A', score: 0, findings: [{ severity: 'info', title: 'Paste an AWS IAM Trust/Resource Policy JSON or OAuth Authorize URL', detail: 'Detects wildcard principals/actions, missing ExternalId/OrgID, disabled PKCE/S256, and implicit flow downgrades.', fix: '' }], linkedTerms: ['cloud-iam-permission-boundaries', 'oauth-pkce-par-hardening', 'fapi-open-banking'] };
  }

  const isOauth = /response_type=|code_challenge|redirect_uri=|authorize\?/i.test(src);
  if (isOauth) {
    if (/response_type=token/i.test(src)) {
      score -= 50;
      findings.push({ severity: 'critical', title: 'Deprecated OAuth Implicit Flow (`response_type=token`)', detail: 'Exposes bearer access tokens directly inside browser URL fragments and Referer headers.', fix: 'Use Authorization Code flow + PKCE (`S256`) + PAR.' });
    }
    if (!/code_challenge=/i.test(src)) {
      score -= 30;
      findings.push({ severity: 'high', title: 'Missing PKCE `code_challenge`', detail: 'Allows authorization-code interception attacks on mobile/SPA clients.', fix: 'Require `code_challenge` with `code_challenge_method=S256` (mandatory in OAuth 2.1 / FAPI 2.0).' });
    } else if (/code_challenge_method=plain/i.test(src)) {
      score -= 30;
      findings.push({ severity: 'high', title: 'Weak PKCE `plain` Method', detail: 'Provides zero protection if authorization requests are logged or intercepted.', fix: 'Reject `plain` and enforce `code_challenge_method=S256`.' });
    }
    if (!/state=/i.test(src)) {
      score -= 15;
      findings.push({ severity: 'medium', title: 'Missing OAuth `state` CSRF Binding', detail: 'Permits login CSRF / session fixation attacks.', fix: 'Generate a cryptographic per-session `state` nonce and verify on callback.' });
    }
    if (/redirect_uri=http:\/\//i.test(src) && !/127\.0\.0\.1|localhost/i.test(src)) {
      score -= 35;
      findings.push({ severity: 'critical', title: 'Plaintext HTTP `redirect_uri`', detail: 'Exposes authorization codes in transit.', fix: 'Require exact-match HTTPS `redirect_uri` registration.' });
    }
  } else {
    if (/"Principal"\s*:\s*"\*"/i.test(src) && !/aws:PrincipalOrgID/i.test(src)) {
      score -= 50;
      findings.push({ severity: 'critical', title: 'Wildcard `Principal: "*"` Without `aws:PrincipalOrgID`', detail: 'Allows any external AWS account on the internet to invoke or exfiltrate via this resource/VPC Endpoint.', fix: 'Scope `Principal` to exact role ARNs or require `"aws:PrincipalOrgID": "o-..."`.' });
    }
    if (/"Action"\s*:\s*"\*"/i.test(src) || /"Action"\s*:\s*\[\s*"\*"\s*\]/i.test(src)) {
      score -= 40;
      findings.push({ severity: 'critical', title: 'Over-Privileged Wildcard `Action: "*"`', detail: 'Grants unrestricted admin actions including IAM escalation and audit-log deletion.', fix: 'Enumerate minimal least-privilege actions and attach a Permission Boundary.' });
    }
    if (/sts:AssumeRole/i.test(src) && !/sts:ExternalId|aws:SourceArn|token\.actions\.githubusercontent\.com:sub/i.test(src)) {
      score -= 25;
      findings.push({ severity: 'high', title: 'Cross-Account AssumeRole Missing Confused-Deputy Guard', detail: 'Lacks `sts:ExternalId`, `aws:SourceArn`, or exact GitHub OIDC `sub` repo/branch claim.', fix: 'Pin `"sts:ExternalId"` or exact OIDC `sub` (`repo:org/repo:ref:refs/heads/main`).' });
    }
    if (/iam:DeleteRolePermissionsBoundary/i.test(src) && /"Effect"\s*:\s*"Allow"/i.test(src)) {
      score -= 45;
      findings.push({ severity: 'critical', title: 'Allowed `iam:DeleteRolePermissionsBoundary` Escape Hatch', detail: 'Compromised role can strip its own permission boundary and escalate to full account admin.', fix: 'Add explicit `Deny` for `iam:DeleteRolePermissionsBoundary` and `iam:PutRolePermissionsBoundary`.' });
    }
  }

  score = Math.max(0, Math.min(100, score));
  const grade = score >= 95 ? 'A+' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : score >= 30 ? 'D' : 'F';
  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'Least-Privilege / PKCE Baseline Passed',
      detail: 'No wildcard principals, boundary escape hatches, or OAuth implicit downgrades detected.',
      fix: 'Validate continuously in CI via IAM Access Analyzer / OPA policy-as-code.',
    });
  }
  return {
    ok: true,
    grade,
    score,
    findings,
    hardenedTemplate: isOauth
      ? 'https://auth.bank.example/oauth2/authorize?response_type=code&client_id=fi-web&redirect_uri=https%3A%2F%2Fapp.bank.example%2Fcb&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256&state=9f3a2c1b'
      : '{\n  "Version": "2012-10-17",\n  "Statement": [{\n    "Effect": "Allow",\n    "Principal": { "AWS": "arn:aws:iam::111122223333:role/ci-deploy" },\n    "Action": "sts:AssumeRole",\n    "Condition": { "StringEquals": { "sts:ExternalId": "unique-partner-secret", "aws:PrincipalOrgID": "o-bankorg123" } }\n  }]\n}',
    linkedTerms: ['cloud-iam-permission-boundaries', 'cloud-privatelink-hybrid-segmentation', 'oauth-pkce-par-hardening', 'fapi-open-banking'],
  };
}

/**
 * Lab 7: Agent Workflow Sandbox, Enterprise Data Boundary & HKMA/OWASP Architecture Review Auditor.
 * Validates JSON or key-value agent configs for execution isolation, egress allowlists,
 * Zero Data Retention (ZDR), RAG document ACLs, HITL maker-checker gates, and step circuit breakers.
 */
export function analyzeAgentSandboxPolicy(rawConfig = '') {
  const src = String(rawConfig || '').trim();
  const linkedTerms = [
    'agentic-workflows',
    'microvm',
    'linux-sandboxing-bwrap',
    'rag-acl-document-permissions',
    'ai-gateway-guardrails',
    'ai-model-risk-management-mrm',
    'owasp-llm-agentic-top10',
    'dora-craf-tlpt-resilience',
  ];
  const hardenedTemplate = JSON.stringify(
    {
      agentName: 'hk-wealth-advisory-copilot',
      sandbox: {
        mode: 'microvm',
        runAsNonRoot: true,
        readOnlyRootFilesystem: true,
        allowedMounts: ['/workspace/readonly'],
        egressAllowlist: ['api.wealth.bank.example', 'gateway.ai.cloudflare.com'],
        maxStepsPerTurn: 6,
      },
      dataBoundary: {
        zeroDataRetention: true,
        ragAclEnforced: true,
        crossTenantIsolation: true,
        piiRedactionEnabled: true,
      },
      tools: {
        allowed: ['get_portfolio_summary', 'draft_advisory_note', 'submit_wire_transfer'],
        hitlRequired: ['submit_wire_transfer'],
      },
      governance: {
        frameworks: ['OWASP-Agentic-ASI01..10', 'HKMA-SPM-OR-2', 'HKMA-SPM-TM-E-1', 'HKMA-GenAI'],
        modelSafetyReviewPassed: true,
        lastRedTeamAsr: 0,
      },
    },
    null,
    2,
  );

  if (!src) {
    return {
      ok: false,
      grade: 'N/A',
      score: 0,
      frameworks: [],
      findings: [{
        severity: 'medium',
        title: 'No Agent Manifest Provided',
        detail: 'Paste a JSON or YAML-style agent sandbox & data-boundary policy to run an architecture review.',
        fix: 'Select one of the presets above or paste your agent tool/sandbox configuration.',
      }],
      hardenedTemplate,
      linkedTerms,
    };
  }

  let parsed = null;
  try {
    const obj = JSON.parse(src);
    if (obj && typeof obj === 'object') parsed = obj;
  } catch {
    parsed = null;
  }

  const findings = [];
  const frameworks = new Set();
  let score = 100;

  const sandboxMode = String(
    parsed?.sandbox?.mode ?? parsed?.sandboxMode ?? (src.match(/sandbox(?:Mode)?\s*[:=]\s*['"]?([a-z0-9_-]+)/i)?.[1] || ''),
  ).toLowerCase();
  const egressRaw = parsed?.sandbox?.egressAllowlist ?? parsed?.egressAllowlist ?? parsed?.egress;
  const mountsRaw = parsed?.sandbox?.allowedMounts ?? parsed?.mounts ?? [];
  const maxStepsRaw = parsed?.sandbox?.maxStepsPerTurn ?? parsed?.maxToolCallsPerTurn ?? parsed?.maxSteps;
  const zdrVal = parsed?.dataBoundary?.zeroDataRetention ?? parsed?.zeroDataRetention ?? parsed?.zdr;
  const ragAclVal = parsed?.dataBoundary?.ragAclEnforced ?? parsed?.ragAclEnforced ?? parsed?.ragAcl;
  const crossTenantVal = parsed?.dataBoundary?.crossTenantIsolation ?? parsed?.crossTenantIsolation;
  const allowedTools = Array.isArray(parsed?.tools?.allowed) ? parsed.tools.allowed : (Array.isArray(parsed?.tools) ? parsed.tools : []);
  const hitlTools = Array.isArray(parsed?.tools?.hitlRequired) ? parsed.tools.hitlRequired : (Array.isArray(parsed?.hitlRequired) ? parsed.hitlRequired : []);
  const safetyReviewVal = parsed?.governance?.modelSafetyReviewPassed ?? parsed?.modelSafetyReviewPassed;

  // 1. Execution sandbox isolation
  if (!sandboxMode || ['none', 'disabled', 'host', 'privileged', 'root', 'unrestricted'].includes(sandboxMode)) {
    score -= 30;
    frameworks.add('OWASP ASI05 Unexpected Code Execution');
    frameworks.add('HKMA SPM OR-2');
    findings.push({
      severity: 'critical',
      title: `Unsandboxed or Privileged Agent Execution (${sandboxMode || 'unspecified'})`,
      detail: 'Running tool-calling or code-executing agents directly on host/privileged containers allows prompt-injected commands to pivot across the environment.',
      fix: 'Confine agent execution inside ephemeral Firecracker MicroVMs, gVisor/Kata, or Linux Bubblewrap/Landlock non-root sandboxes.',
    });
  }

  // 2. Host secret/home directory bind mounts
  const mountStr = `${JSON.stringify(mountsRaw)} ${src}`;
  if (/(?:~\/\.ssh|~\/\.aws|\/etc\/shadow|\/var\/run\/docker\.sock|\$HOME|\/root\b|privileged\s*[:=]\s*true)/i.test(mountStr)) {
    score -= 25;
    frameworks.add('OWASP ASI03 Identity & Privilege Abuse');
    frameworks.add('HKMA SPM TM-E-1');
    findings.push({
      severity: 'critical',
      title: 'Dangerous Host Secret Mount or Privileged Escape Surface',
      detail: 'Detected sensitive host paths (`$HOME`, `~/.ssh`, `~/.aws`, `docker.sock`) or `privileged: true` exposed to the agent runtime.',
      fix: 'Mount only a scoped project/task working directory read-only where possible and drop all Linux capabilities.',
    });
  }

  // 3. Unrestricted outbound egress / Lethal Trifecta exfiltration
  const hasWildcardEgress = Array.isArray(egressRaw)
    ? egressRaw.some(d => ['*', '*.*', '0.0.0.0/0', '::/0'].includes(String(d).trim()))
    : /(?:egress(?:Allowlist)?\s*[:=]\s*['"]?\*|0\.0\.0\.0\/0)/i.test(src);
  const missingEgress = Array.isArray(egressRaw) ? egressRaw.length === 0 : !/egress(?:Allowlist)?/i.test(src);
  if (hasWildcardEgress || missingEgress) {
    score -= 20;
    frameworks.add('OWASP LLM06 Excessive Agency');
    frameworks.add('OWASP ASI02 Tool Misuse');
    frameworks.add('HKMA SPM TM-E-1');
    findings.push({
      severity: hasWildcardEgress ? 'critical' : 'high',
      title: hasWildcardEgress ? 'Wildcard Outbound Egress (`*` / `0.0.0.0/0`) Enabled' : 'Missing Explicit Outbound Egress Allowlist',
      detail: 'Unrestricted internet egress completes the Lethal Trifecta (private data + untrusted prompt + open egress), enabling silent data exfiltration.',
      fix: 'Enforce default-deny egress at the proxy/VPC boundary with an explicit HTTPS FQDN allowlist and SSRF metadata-IP blocks.',
    });
  }

  // 4. Enterprise Data Boundary: Zero Data Retention (ZDR) & RAG Document ACLs
  if (zdrVal === false || /zeroDataRetention\s*[:=]\s*false|zdr\s*[:=]\s*false|allowTraining\s*[:=]\s*true/i.test(src) || zdrVal === undefined && !/zeroDataRetention\s*[:=]\s*true/i.test(src)) {
    score -= 15;
    frameworks.add('OWASP LLM02 Sensitive Info Disclosure');
    frameworks.add('HKMA GenAI Circular');
    findings.push({
      severity: zdrVal === false ? 'high' : 'medium',
      title: zdrVal === false ? 'Zero Data Retention (ZDR) Explicitly Disabled' : 'Missing Zero Data Retention (ZDR) Attestation',
      detail: 'Regulated customer prompts and retrieved enterprise records may be retained or logged outside the enterprise data boundary.',
      fix: 'Route all inference through an enterprise AI Gateway with contractual & header-enforced Zero Data Retention (`zdr: true`).',
    });
  }

  if (ragAclVal === false || /ragAcl(?:Enforced)?\s*[:=]\s*false/i.test(src) || crossTenantVal === false || /crossTenantIsolation\s*[:=]\s*false/i.test(src)) {
    score -= 20;
    frameworks.add('OWASP LLM08 Vector & Embedding Weaknesses');
    frameworks.add('OWASP ASI06 Memory & Context Poisoning');
    frameworks.add('HKMA GenAI Circular');
    findings.push({
      severity: 'critical',
      title: 'Broken Enterprise Data Boundary (RAG Document ACL / Cross-Tenant Isolation Disabled)',
      detail: 'Without caller-level RAG ACL pre-filtering and tenant isolation, a prompt-injected agent can retrieve another client or department\'s confidential records.',
      fix: 'Enforce deterministic per-caller document ACLs (OpenFGA / Entra ID ReBAC) BEFORE chunks enter the LLM context window.',
    });
  }

  // 5. Destructive / financial write tools without HITL maker-checker approval
  const sensitiveWriteRe = /(transfer|wire|payout|approve_claim|delete|drop|grant_iam|export_secrets|exec_shell|bash)/i;
  const hitlLower = new Set(hitlTools.map(t => String(t).toLowerCase()));
  const unguardedTools = allowedTools
    .map(t => String(t))
    .filter(t => sensitiveWriteRe.test(t) && !hitlLower.has(t.toLowerCase()));
  if (unguardedTools.length > 0) {
    score -= 20;
    frameworks.add('OWASP ASI09 Human-Agent Trust Exploitation');
    frameworks.add('HKMA SPM TM-E-1');
    findings.push({
      severity: 'high',
      title: `Sensitive Write Tool(s) Lack HITL Maker-Checker Gate (${unguardedTools.slice(0, 4).join(', ')})`,
      detail: 'Autonomous invocation of financial transfer, claim approval, IAM grant, or shell tools without deterministic human confirmation enables confused-deputy fraud.',
      fix: 'Add every state-changing or monetary tool to `hitlRequired` and enforce deterministic out-of-band confirmation outside the LLM.',
    });
  }

  // 6. Step / loop circuit breaker & Model Safety Review sign-off
  const stepsNum = Number(maxStepsRaw);
  if (maxStepsRaw === undefined || Number.isNaN(stepsNum) || stepsNum <= 0 || stepsNum > 25) {
    score -= 10;
    frameworks.add('OWASP ASI08 Cascading Failures');
    frameworks.add('HKMA SPM OR-2');
    findings.push({
      severity: 'medium',
      title: 'Missing or Excessive Agent Step Circuit Breaker (`maxStepsPerTurn`)',
      detail: 'Unbounded tool-call loops allow runaway token cost exhaustion or cascading automated actions during an operational disruption.',
      fix: 'Cap `maxStepsPerTurn` between 1 and 10 (max 25) and configure automatic circuit-breaker fallback per HKMA SPM OR-2.',
    });
  }

  if (safetyReviewVal === false || /modelSafetyReviewPassed\s*[:=]\s*false/i.test(src)) {
    score -= 15;
    frameworks.add('NIST AI RMF GOVERN-1.2');
    frameworks.add('HKMA GenAI Circular');
    findings.push({
      severity: 'high',
      title: 'Pre-Release Model Safety Review / Red-Team Gate Not Passed',
      detail: 'Deploying frontier generative AI features without documented red-team ASR, canary non-disclosure, and architecture review sign-off violates AI governance controls.',
      fix: 'Run automated prompt-injection & tool-abuse evaluations (0% canary leak, 0% forbidden tool calls) and record sign-off before production release.',
    });
  }

  score = Math.max(0, Math.min(100, score));
  const grade = score >= 95 ? 'A+' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : score >= 30 ? 'D' : 'F';
  if (findings.length === 0) {
    findings.push({
      severity: 'pass',
      title: 'Agent Workflow Sandbox & Enterprise Data Boundary Baseline Passed',
      detail: 'MicroVM/container isolation, strict egress allowlist, ZDR, RAG document ACLs, HITL maker-checker gates, and step circuit breakers verified.',
      fix: 'Pair this static architecture review with continuous automated red-teaming (0% canary leak & 0% forbidden tool ASR) in CI/CD.',
    });
  }

  return {
    ok: true,
    grade,
    score,
    frameworks: [...frameworks],
    findings,
    hardenedTemplate,
    linkedTerms,
  };
}

export function activate() {
  return {
    async call(method, args = {}) {
      if (method === 'analyzeJwt') return analyzeJwtToken(args.token);
      if (method === 'analyzeSsrf') return analyzeSsrfUrl(args.url);
      if (method === 'analyzeHeaders') return analyzeSecurityHeaders(args.headers);
      if (method === 'analyzePrompt') return analyzePromptInjection(args.text);
      if (method === 'analyzeBolaGraphql') return analyzeBolaGraphql(args.snippet);
      if (method === 'analyzeIamPkce') return analyzeIamPkcePolicy(args.input);
      if (method === 'analyzeAgentSandbox') return analyzeAgentSandboxPolicy(args.config);
      throw new Error(`Unknown method on security-playground: ${method}`);
    },
    dispose() {},
  };
}
