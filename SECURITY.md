# Security Policy

## Trust Boundaries in IT & Security Atlas
- **Browser UI plugins (`plugins/*/ui.mjs`)** MUST NOT import Node built-ins and run strictly inside browser/static surfaces without local filesystem or credential authority.
- **Local Node backends (`plugins/*/backend.mjs`)** run with the local OS user's permissions when you execute the Local Hub (`npm run hub`) or CLI. Only enable third-party plugins whose source code you trust.
- **Zero-Secret Static Builds:** Static snapshots (`data/snapshots/v1.json`) and `_site/` bundles NEVER store API tokens, cookies, or local filesystem paths.
- **SQLite Storage:** Local Hub databases under `.atlas-data/` are gitignored and hold only public snapshots, personal study bookmarks, and plugin enablement flags.

## Reporting a Vulnerability
Please open a GitHub Security Advisory on `joyce0225/it-security-atlas` or contact the maintainer privately before public disclosure.
