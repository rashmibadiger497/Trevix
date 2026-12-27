# Trevix

**OpenTelemetry-native API observability for finding slow paths and tracing them across services.** Trevix ingests traces, metrics, and logs; groups data by project and environment; compares endpoint latency with a rolling baseline; and routes matching alerts to signed webhooks.

[Open the live app](https://trevix.onrender.com) | [Open the static preview](https://rashmibadiger497.github.io/Trevix/) | [View source](https://github.com/rashmibadiger497/Trevix)

## What Trevix includes

- OTLP/HTTP ingestion for traces, metrics, and logs, with project/environment-scoped ingestion keys.
- Trace and span views with W3C trace context, correlated logs and metric exemplars, and shareable trace links.
- Detection for slow endpoints and spans, repeated database calls (N+1 patterns), blocking work, and server errors.
- Current p95/p99 latency, a rolling seven-day baseline, regression deltas, and anomaly scores.
- A service dependency map derived from cross-service parent/child spans, with hop latency and error rates.
- Environment-scoped webhook rules, HMAC signatures, retries, cooldown/deduplication, recovery events, a test runner, and a delivery log.
- Hashed project/environment ingestion keys, one-time secret display, revocation, overlapping rotation, usage timestamps, and rate limits.
- Per-environment retention settings and a one-click sample trace that populates the service map without silently sending demo alerts.
- Recommendations and a Fix Lab view for reviewing and comparing a proposed change.

## How a trace gets to an alert

```mermaid
flowchart LR
    A[Instrumented service] -->|OTLP HTTP + scoped key| B[Express ingestion]
    B --> C[Validate and scope by project/environment]
    C --> D[Store traces, spans, logs, and metrics]
    D --> E[Aggregate endpoint and service latency]
    E --> F[Detect bottlenecks and baseline regressions]
    F --> G[Dashboard, trace links, and correlated evidence]
    F --> H[Environment-scoped alert rule]
    H --> I[Signed webhook, retries, cooldown, recovery]
```

Services send OTLP JSON to Trevix. The ingestion route checks the project key, applies a rate limit, validates the payload, and associates records with their project and environment. Trevix uses trace/span IDs and parent relationships to connect services, logs, and metric exemplars. The dashboard derives endpoint and dependency summaries from those records. Matching rules create signed webhook deliveries and record their outcomes.

## Technology

| Layer | Stack |
|---|---|
| Web app | React 19, TypeScript 5.9, Vite 7, Tailwind CSS 4, Radix UI, Wouter |
| Data fetching | tRPC 11, TanStack Query, SuperJSON |
| Server | Node.js, Express 4, TypeScript, tRPC |
| Telemetry | OpenTelemetry OTLP/HTTP trace, metric, and log ingestion; Node SDK instrumentation for dogfooding |
| Persistence | MySQL through Drizzle ORM and mysql2 when `DATABASE_URL` is set; in-memory store otherwise |
| Tests | Vitest |

## Run locally

Requirements: Node.js 22 or newer and pnpm 10.

```bash
pnpm install
pnpm dev
```

Open `http://127.0.0.1:3000`. The landing page is `/`; the dashboard is `/overview`. Without `DATABASE_URL`, Trevix uses the in-memory store, so data is reset when the server restarts.

To use MySQL, set `DATABASE_URL` in `.env`, then apply the checked-in migrations and start the app:

```bash
pnpm db:migrate
pnpm dev
```

`pnpm check`, `pnpm test`, and `pnpm build` run the TypeScript check, Vitest suite, and production build respectively.

## Connect an application

In the dashboard, choose a project and environment, create an ingestion key, and open **Connect Your App**. The quickstart provides Node.js/OpenTelemetry, Collector YAML, and curl examples.

The OTLP trace URL is:

```text
http://127.0.0.1:3000/api/ingest/otlp/v1/traces
```

Trevix requires the project key in this header:

```http
X-Trevix-Project-Key: <project-and-environment-scoped-key>
```

The dashboard's exporter examples also include a Bearer header, but the `X-Trevix-Project-Key` header is what authenticates OTLP ingestion. The metrics and logs routes are `/api/ingest/otlp/v1/metrics` and `/api/ingest/otlp/v1/logs`.

## Try the sample trace

Open **Traces** in the dashboard and choose **Load Sample Multi-Service Trace**. It creates a tagged `api-gateway -> orders-service -> payments-db` trace with an N+1 pattern, a downstream 500, and correlated log/metric records. The sample is clearly marked, stored in development, and skips alert evaluation so it does not quietly trigger configured webhooks.

## Optional self-dogfooding

Self-instrumentation is opt-in and requires a project/environment-scoped key. Stop any existing Trevix process on port 3000 first. In PowerShell, start Trevix with tracing enabled:

```powershell
$env:TREVIX_API_KEY = "<development ingestion key>"
$env:TREVIX_ENVIRONMENT = "development"
$env:OTEL_SERVICE_NAME = "trevix-self"
pnpm dogfood:start
```

In a second terminal, start the traffic generator. It defaults to 36 hours and one cycle per minute; set the duration to 24 or 48 for those run lengths.

```powershell
$env:TREVIX_API_KEY = "<development ingestion key>"
$env:TREVIX_ENVIRONMENT = "development"
$env:DOGFOOD_DURATION_HOURS = "36"
$env:DOGFOOD_INTERVAL_SECONDS = "60"
pnpm dogfood:traffic
```

The generator exercises ordinary routes and sends synthetic normal, slow, N+1, and error traces. It prints counts and stops on Ctrl+C. Production traffic is blocked unless `DOGFOOD_ALLOW_PRODUCTION=true` is explicitly set. See [DOGFOOD_LOG.md](./DOGFOOD_LOG.md) for the friction log template.

## Deploy on Render

[`render.yaml`](./render.yaml) defines the `trevix` Node web service. It installs the pinned pnpm version, runs `pnpm build`, starts with `pnpm start`, and checks `/api/health`. The Blueprint enables automatic deploys from `main`. To connect this repository, create a Render Blueprint from the repo and review the service environment values. Set `DATABASE_URL` to use durable MySQL storage; without it, the service uses the in-memory fallback.

## Repository map

```text
client/src/
  App.tsx                 Routes, app shell, and themed loading overlay
  pages/Landing.tsx       Product landing page
  pages/Home.tsx          Dashboard, traces, dependency map, keys, and alerts
  index.css               Trevix tokens and responsive styling

server/
  _core/index.ts          Express server, OTLP routes, tRPC, and Vite setup
  trevixRouter.ts         Dashboard and project tRPC procedures
  trevixData.ts           Projects, keys, retention, sample data, and webhooks
  trevixAdvanced.ts       OTLP parsing, traces, metrics, detection, and map
  memoryStore.ts          In-memory development and fallback store
  apiKey.ts               API key generation and hashing
  otlpValidation.ts       OTLP payload validation

instrumentation.ts        Opt-in Trevix self-instrumentation
scripts/                  Dogfood startup and traffic generator
drizzle/                  MySQL schema and migrations
examples/node-app/        Separate instrumented example application
```

## Tests and status

```bash
pnpm check
pnpm test
```

The current suite contains 16 tests across six files, including OTLP validation, multi-service dependency edges, project/environment ingestion scoping, API key rotation overlap, and webhook cooldown/recovery behavior.

Trevix is an MVP for local development and demonstration. OTLP ingestion requires scoped keys, but dashboard tRPC procedures currently use public procedures and accept project/environment identifiers from the client. Add and enforce dashboard tenant authorization before hosting sensitive data for multiple independent customers. The in-memory fallback is also not durable; configure MySQL for persistence.

