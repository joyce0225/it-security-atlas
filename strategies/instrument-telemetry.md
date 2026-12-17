# Strategy 04: Instrument Telemetry Before Alerting

> **Core Question:** What tamper-resistant logs, traces, or kernel events prove normal behavior versus abuse?

## Shared Observability Between SRE and SOC
- **Correlate by `trace_id` & Actor Identity:** Propagate W3C `traceparent` from edge proxy -> API gateway -> microservice -> DB -> AI agent tool call so both latency debugging and breach forensics share one timeline.
- **Scrub at the Collector:** Strip `Authorization` headers, cookies, API keys, and raw PII centrally in the OpenTelemetry Collector before shipping to SRE or SIEM sinks.
- **Store Off-Host & Immutable:** Write CloudTrail, Entra ID, Kubernetes Audit, and journald logs to a dedicated Security Log Archive account with dead-man-switch health monitors.
- **Test Detections Like Code:** Manage Sigma/KQL rules in Git with unit tests (`Detection-as-Code`) and validate quarterly with Atomic/Stratus Red Team.
