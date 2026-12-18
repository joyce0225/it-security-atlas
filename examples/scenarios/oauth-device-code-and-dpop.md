# Worked Cross-Layer Scenario: OAuth 2.0 Device Code Phishing & DPoP Sender-Constrained Defenses

> **Layers Traversed:** Layer 03 (Identity & Crypto) ↔ Layer 02 (Network & Transport) ↔ Layer 07 (App, Observability & SecOps)

## 1. Incident Narrative
A finance executive enrolled in phishing-resistant **FIDO2 Passkeys** receives a legitimate-looking Teams message inviting them to review a quarterly compensation deck on `https://microsoft.com/devicelogin`. They enter an 8-character code (`F7H2-K9Q4`), tap their hardware Passkey, and approve sign-in. Within 90 seconds, an attacker-controlled VPS in an unmanaged ASN mints Microsoft Graph access & refresh tokens and begins bulk-downloading SharePoint files—completely bypassing MFA phishing resistance.

## 2. First-Principles Root Mechanism
1. **WebAuthn Origin Binding Holds — Yet Auth Still Fails:** WebAuthn cryptographically verified that the browser origin was `login.microsoftonline.com`. No fake phishing domain existed.
2. **Trust Boundary Split in RFC 8628:** OAuth 2.0 Device Authorization Grant deliberately decouples the *user-agent performing authentication* (victim's managed laptop) from the *client polling `/token`* (attacker's headless script).
3. **Bearer Token Cash Semantics:** Even after issuance, standard `Authorization: Bearer` tokens grant authority solely by string possession—any machine holding the token can replay it across networks.

## 3. Dual-Lens Playbook

### For Security Analysts (Detection & Investigation)
- **Key Log Fields:** `authenticationProtocol == "deviceCode"`, `deviceDetail.isCompliant == false`, mismatched `ipAddress` / ASN between interactive browser authorization and token redemption.
- **High-Signal Hunt Query (KQL Concept):** Alert on `SigninLogs | where AuthenticationProtocol == "deviceCode" and ResultType == 0` followed within 15m by `MailItemsAccessed` or `FileDownloaded` from an unusual Autonomous System.
- **Questions for IAM / Platform Engineers:**
  1. Which exact hardware groups (meeting room displays, CLI tools) legitimately require Device Code flow?
  2. Are high-privilege Graph/API sessions enforced with Conditional Access token protection or DPoP?

### For IT & Software Engineers (Structural Elimination)
1. **Block Device Code Globally by Default:** Create an Entra ID / Okta Conditional Access policy denying `Authentication flows -> Device code flow` for all users, with narrow exclusion groups for dedicated kiosk/TV devices.
2. **Adopt Sender-Constrained Tokens (RFC 9449 DPoP / RFC 8705 mTLS):** Bind access & refresh tokens to a non-exportable WebCrypto/TPM hardware private key (`cnf.jkt` thumbprint) and validate per-request `DPoP` proof signatures (`htm`, `htu`, `ath`, `jti` replay cache) on resource APIs.

## 4. Atlas Cross-Links
- [`oauth-device-code-phishing`](../../layers/identity-crypto/README.md)
- [`oauth-dpop-sender-constrained`](../../layers/identity-crypto/README.md)
- [`passkeys-webauthn`](../../layers/identity-crypto/README.md)
- [`entra-id-active-directory`](../../layers/identity-crypto/README.md)
