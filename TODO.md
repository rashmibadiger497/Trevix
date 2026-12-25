# Trevix — delivery outcomes

## Outcome 1 — Product shell and navigation

- The website presents Trevix as an AI-powered API performance observability SaaS.
- The primary workspace includes persistent navigation for Overview, Issues, Traces, Recommendations, Verification, Projects, and Settings.
- The current project, environment, time range, live telemetry state, and user/workspace context are visible.
- Layout is responsive and usable on desktop and narrow screens.

## Outcome 2 — Performance dashboard

- The dashboard displays total requests, requests per second, average latency, p50, p95, p99, error rate, and success rate.
- The dashboard shows latency trend, top slow endpoints, status-code distribution, database time, external API time, CPU, and memory context.
- Users can filter by environment and time range without a full page reload.
- Users can identify the slowest endpoint and view p95 latency for the selected time range.

## Outcome 3 — Bottleneck detection and issues

- Trevix shows detected issues with affected endpoint, severity, evidence, timestamp, and status.
- The issue view includes slow endpoint, slow database query, N+1 query, slow external API, high CPU, high memory, connection-pool exhaustion, error spike, and latency regression as supported issue types in the domain model.
- Selecting an issue opens an evidence-focused detail view with traces, slow spans, query patterns, external calls, errors, resource metrics, and deployment context.
- Issue status supports open, investigating, investigated, resolved, and ignored states in the UI model.

## Outcome 4 — AI investigation and recommendations

- Each investigated issue shows a structured root-cause report with likely root cause, confidence, reasoning, cited evidence, alternative hypotheses, recommended actions, missing evidence, and limitations.
- Raw telemetry context remains visible alongside the AI explanation.
- Recommendations include effort, expected impact, risk, verification method, and an applied/ignored/needs-investigation state.
- No UI action automatically changes code or infrastructure.

## Outcome 5 — Traces and verification

- Users can view a distributed trace waterfall with parent-child relationships and clear application, database, external API, and cache spans.
- The trace view highlights the slowest span and masks sensitive attributes.
- Verification presents baseline and post-fix comparisons for p50, p95, p99, average latency, requests per second, error rate, CPU, memory, database query count, and database time.
- Verification supports Improved, Unchanged, and Regression classifications and includes an interactive “Run verification” state.

## Outcome 6 — Projects and connection readiness

- Users can switch between projects and environments and see project connection status.
- The Projects screen includes connection instructions, SDK/agent install guidance, masked API key presentation, and key lifecycle actions in the UI model.
- Connection flow communicates that telemetry is sanitized, tenant/project/environment tagged, and production-safe.

## Outcome 7 — Engineering quality and delivery

- The route manifest is served from `/manus-routes.json` and matches the implemented page routes.
- TypeScript diagnostics report no actionable issues on the delivered source.
- The project passes `pnpm check` and `pnpm build`.
- The managed development server responds on the configured port and `/api/health` returns a healthy response.

## Outcome 8 — Persistent database and API workflows

- The managed MySQL database stores projects, telemetry snapshots, issues, recommendations, and verification runs through committed Drizzle migrations.
- The client reads projects, overview metrics, issues, recommendations, and verification history through the tRPC API rather than relying only on in-memory demo data.
- Issue status changes, recommendation status changes, project creation, and verification runs persist through server mutations and remain available after reload.
- `POST /api/telemetry/ingest` accepts validated project telemetry, updates the project snapshot, and returns an ingestion receipt; invalid project keys are rejected.
- Seed data is inserted only when the product tables are empty, so later user edits are preserved across restarts.

## Outcome 9 — End-to-end OTLP traces and evidence-backed investigations

- The managed stack accepts OTLP JSON traces at `/api/ingest/otlp/v1/traces`, authenticated by `X-Trevix-Project-Key`, and also exposes metrics and logs ingestion routes.
- Incoming resource spans and scope spans are parsed into tenant/project-scoped traces and spans with duration, parent-child relationships, service, endpoint, status code, span kind, and masked attributes.
- Authorization, cookies, API keys, tokens, secrets, connection strings, bearer values, SQL literals, and URL query values are masked before span attributes are stored.
- Trace ingestion automatically detects slow traces and repeated database spans, creates bottleneck issues, and avoids duplicate issues for the same project/type/endpoint within ten minutes.
- Users can load persisted traces in the trace viewer and inspect a live waterfall derived from stored spans.
- Users can run “Investigate with AI” for an issue; Trevix sends only structured evidence to the managed Gemini 3.8 Flash model, validates the JSON report, persists the investigation, and falls back to an evidence-only report on provider failure.

## Outcome 10 — Telemetry bottleneck lifecycle

- A dedicated `/telemetry` view shows the live path from OTLP capture through normalization, rule-based detection, evidence/AI investigation, human-approved optimization, and baseline verification.
- Pipeline counters are hydrated from persisted traces, issues, recommendations, and verification runs rather than static demo values.
- Users can select each stage to inspect its evidence summary and jump to the corresponding Traces, Issues, Recommendations, or Verification view.
- Detection rules visibly explain slow endpoints, N+1 database patterns, error spikes, and post-deploy regressions while communicating masking and no-auto-change safety boundaries.
