# Starter Plugin Templates (`examples/plugins/`)

Copy any starter below into `plugins/<your-id>/`, customize it, and run `npm run verify:plugins && npm run build:site` — your plugin automatically loads into the CLI, local Hub, AND Web Dashboard!

| Archetype | Folder | What It Demonstrates |
| --- | --- | --- |
| **Source Plugin** | `hello-source/` | Pulls external threat/tech signals (e.g., CISA KEV or internal Jira) into the Atlas runtime |
| **Enricher Plugin** | `hello-enricher/` | Attaches company-specific runbook links & owning Slack channels to existing Atlas terms |
| **UI Surface Plugin** | `hello-surface/` | Adds a brand-new tab (`ui.mjs` + `panel.css`) directly into the React 19 Web Shell |
| **Exporter Plugin** | `hello-exporter/` | Generates a custom formatted digest (e.g., Slack Block Kit / Confluence summary) |

Or scaffold one interactively in 5 seconds:
```bash
npm run create-plugin -- my-custom-plugin --kind hybrid
```
