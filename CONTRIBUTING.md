# Contributing to IT & Security Atlas

We welcome new IT & Security terms, deeper first-principles explanations, real-world scenarios, and community `atlasApi: 1` plugins!

## Adding a New Term
1. Pick the appropriate layer file in `model/terms/<layer>.json`.
2. Fill out every required dual-lens field (`glossary`, `firstPrinciples`, `forSecurityAnalysts`, `forEngineers`, >= 2 verified GitHub repos, >= 2 authoritative articles, and acyclic `prerequisites`).
3. Refresh derived docs, banners, posters, and verify everything passes:
   ```bash
   npm run build:model
   npm run sync:links
   npm run verify
   npm run build:site
   ```

## Adding a New Plugin
```bash
npm run create-plugin -- my-plugin-name --kind hybrid
npm run verify:plugins
```
See [`docs/plugins.md`](docs/plugins.md) for the complete `atlasApi: 1` lifecycle reference.
