# Trevix

<div align="center">

### API performance intelligence for teams that ship

[![Live on Render](https://img.shields.io/badge/Live%20on-Render-46E3B7?style=for-the-badge&logo=render&logoColor=white)](https://trevix.onrender.com)
[![GitHub Pages](https://img.shields.io/badge/Static-GitHub%20Pages-181717?style=for-the-badge&logo=github&logoColor=white)](https://rashmibadiger497.github.io/Trevix/)
[![Tests](https://img.shields.io/badge/Tests-13%20passing-7C3AED?style=for-the-badge&logo=vitest&logoColor=white)](#quality)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](#tech-stack)

**Trevix turns production telemetry into evidence-backed bottleneck detection, developer-focused optimization guidance, and controlled verification.**

[Open live app](https://trevix.onrender.com) · [Open static demo](https://rashmibadiger497.github.io/Trevix/) · [View source](https://github.com/rashmibadiger497/Trevix)

</div>

---

## What Trevix does

Trevix follows a complete observability-to-optimization workflow:

```mermaid
flowchart LR
    A[Application] -->|OTLP HTTP| B[Trevix ingestion]
    B --> C[Normalize + mask]
    C --> D[Endpoint aggregation]
    D --> E[Bottleneck detection]
    E --> F[Evidence + recommendations]
    F --> G[Human-reviewed fix]
    G --> H[Controlled verification]
```

- **Capture** HTTP, database, cache, and external-service spans from OpenTelemetry.
- **Normalize** durations and mask sensitive attributes before persistence.
- **Detect** slow endpoints, repeated database calls, error spikes, and regressions.
- **Explain** endpoint-level p50, p95, p99, error rate, database work, and external dependency work.
- **Recommend** concrete optimization directions with effort and risk.
- **Verify** before-and-after performance through the Fix Lab workflow.

> Trevix never changes production code or infrastructure automatically. Developers remain in control.

---

## Live deployments

| Deployment | URL | Purpose |
|---|---|---|
| Full Render app | https://trevix.onrender.com | Express, tRPC, OTLP ingestion, UI, and in-memory fallback |
| GitHub Pages demo | https://rashmibadiger497.github.io/Trevix/ | Static frontend preview |

The free Render instance sleeps after inactivity and may take up to roughly 50 seconds to wake.

---

## Key features

| Area | Included |
|---|---|
| Dashboard | Live overview, project context, latency, traffic, errors, and health |
| Telemetry | OTLP traces, metrics, and logs HTTP ingestion |
| Detection | Slow endpoint, N+1 query, error spike, and regression rules |
| Endpoint analysis | p50/p95/p99, average latency, error rate, DB/external span counts |
| Traces | Persisted trace waterfall with span timing and masked attributes |
| Recommendations | Endpoint-specific optimization guidance with effort and risk |
| Fix Lab | Investigation → recommendation → controlled verification sequence |
| Projects | Project creation, API key rotation, project-scoped data |
| Security | Hashed project keys, rate limiting, OTLP validation, secret-safe configuration |
| Persistence | MySQL/Drizzle support plus an in-memory development fallback |

---

## Architecture

```text
client/
  src/pages/Home.tsx       Workspace UI and feature views
  src/App.tsx             Route map and application shell
  src/index.css           Responsive Trevix design system

server/
  _core/index.ts          Express server and ingestion routes
  trevixRouter.ts         tRPC procedures
  trevixData.ts           Project, issue, recommendation, and verification logic
  trevixAdvanced.ts       OTLP parsing, trace storage, detection, and investigation
  memoryStore.ts          Free-hosting and local fallback backend
  apiKey.ts               Project API-key creation and hashing
  otlpValidation.ts       Strict OTLP payload validation
  _core/rateLimit.ts      Per-project/IP ingestion limits

drizzle/
  schema.ts               MySQL schema and constraints
  0000...0007*.sql        Checked-in migrations

examples/node-app/
  server.js               Separate Express test application
  instrumentation.js      OpenTelemetry NodeSDK configuration
  external-service.js     Slow external dependency
  e2e.mjs                 Real OTLP end-to-end verification
```

---

## Telemetry endpoints

All OTLP endpoints require:

```http
X-Trevix-Project-Key: <project-api-key>
```

| Endpoint | Purpose |
|---|---|
| `POST /api/ingest/otlp/v1/traces` | OTLP JSON trace batches |
| `POST /api/ingest/otlp/v1/metrics` | OTLP JSON metrics |
| `POST /api/ingest/otlp/v1/logs` | OTLP JSON logs |
| `POST /api/telemetry/ingest` | Validated project telemetry snapshots |
| `GET /api/health` | Service health |

The application accepts OTLP HTTP JSON payloads and validates them before processing.

---

## Local development

### Requirements

- Node.js 22+
- pnpm 10+
- Docker Desktop for local MySQL

### Install

```bash
corepack enable
corepack prepare pnpm@10.18.0 --activate
pnpm install --frozen-lockfile
```

### Start with MySQL

```bash
cp .env.example .env
# Set secure MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, and DATABASE_URL

docker compose up -d mysql
pnpm db:migrate
pnpm dev
```

Open:

```text
http://127.0.0.1:3000
```

### Start without MySQL

```bash
pnpm dev
```

Without `DATABASE_URL`, Trevix uses the in-memory fallback. Data resets when the process restarts.

---

## Real OpenTelemetry test application

The repository includes a separate test application under `examples/node-app`.

It creates real requests for:

- Normal endpoints
- Slow database queries
- N+1 database query patterns
- Controlled HTTP 500 responses
- A slow external HTTP dependency

Run it against a local or deployed Trevix service:

```bash
cd examples/node-app
cp .env.example .env
# Set TREVIX_PROJECT_KEY, MYSQL_USER, MYSQL_PASSWORD, and OTEL_EXPORTER_OTLP_ENDPOINT

pnpm install
pnpm e2e
```

The E2E script verifies actual HTTP requests, OTLP trace receipts, endpoint metrics, and detected issue types.

---

## Database and migrations

Trevix uses MySQL and Drizzle.

```bash
pnpm db:migrate
```

The checked-in migrations add:

- Projects and API-key hashes
- Telemetry snapshots
- Issues and recommendations
- Verification runs
- Traces and spans
- AI investigation history
- Alert rules and deliveries
- Foreign keys and query indexes

The migration flow is designed to preserve existing data and add constraints safely.

---

## Free deployment

### Render

The repository includes [`render.yaml`](./render.yaml).

1. Sign in to Render.
2. Create a new Blueprint from this repository.
3. Choose the free `trevix` web service.
4. Deploy.

The free Render service uses the in-memory fallback when `DATABASE_URL` is absent.

For durable data, configure `DATABASE_URL` with an external MySQL-compatible database and run migrations.

### GitHub Pages

The static frontend workflow is in [`.github/workflows/pages.yml`](./.github/workflows/pages.yml).

GitHub Pages hosts the frontend only. Express, tRPC, OTLP ingestion, and MySQL require a backend host.

---

## Quality

```bash
pnpm check
pnpm test
pnpm build
```

Current validation:

- TypeScript check passes
- 13 tests pass
- Production build succeeds
- Real OTLP E2E trace flow verified
- Database persistence verified across server restart

---

## Security notes

- Never commit `.env` or private credentials.
- Use `.env.example` as the safe template.
- Project API keys are stored as hashes.
- OTLP payloads are validated and size-limited.
- Ingestion endpoints are rate-limited.
- Sensitive attributes are masked before persistence.
- GitHub secret scanning and push protection should remain enabled.

---

## Current status

Trevix is ready for local development and demonstration.

It is not yet a complete production SaaS launch because real AI-provider configuration, durable external database provisioning, full project authorization, real load-test verification, backup automation, and production monitoring still need completion.

---

<div align="center">

Built for evidence-backed API performance engineering.

</div>
