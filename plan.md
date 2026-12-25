# Trevix — implementation and design plan

## Scope

Trevix is a polished API performance intelligence SaaS console and landing experience. The first deliverable will provide a credible, interactive MVP surface using seeded telemetry data: overview dashboard, issue detection, AI investigation, recommendations, verification runs, project/environment controls, connection setup, and responsive navigation. Data and actions are structured so backend wiring can replace demo state without redesigning the UI.

## Implementation approach

- Use the existing React + TypeScript + Tailwind + wouter starter.
- Keep the app shell route-driven with a persistent left rail and top context bar, while using tRPC queries and mutations for project, telemetry, issue, recommendation, and verification state.
- Use the existing Express/tRPC foundation plus managed MySQL/Drizzle for persistent product workflows and expose `/api/telemetry/ingest` for connected applications.
- Preserve `client/src/lib/demoData.ts` as an offline-safe fallback while the live database hydrates the dashboard; successful API responses replace the fallback state.
- Add an additive trace/span/AI-investigation persistence layer. OTLP JSON ingestion is exposed at `/api/ingest/otlp/v1/traces`, `/metrics`, and `/logs`; the trace path parses resource and scope spans, masks sensitive attributes and SQL literals, and triggers duplicate-safe bottleneck detection.
- Use the managed LLM proxy with the live `gemini-3.8-flash` model for structured, evidence-only issue investigation. Persist the report and render its root cause, confidence, evidence-derived reasoning, recommended actions, and limitations in the issue drawer.
- Use Recharts for latency/throughput trends and lightweight CSS/SVG composition for sparklines and trace waterfall rows.
- Keep routes in `client/src/App.tsx` and synchronize `public/manus-routes.json` with all top-level screens.
- Preserve the starter's auth/OAuth hooks, but treat the dashboard as a ready-to-wire product preview with an explicit demo workspace.

## Project structure

- `client/src/App.tsx`: route map and app shell entry.
- `client/src/pages/`: overview, issues, traces, recommendations, verification, projects, and settings screens.
- `client/src/components/`: reusable sidebar, metric cards, charts, status badges, empty states, dialogs, and trace details.
- `client/src/lib/demoData.ts`: typed seeded telemetry, issues, recommendations, and verification runs.
- `client/src/index.css`: Trevix visual system, responsive layout, hover/focus states, chart surfaces, and subtle motion.
- `public/manus-routes.json`: complete page route manifest.
- `server/routers.ts`, `server/db.ts`, `drizzle/schema.ts`: retained starter backend seams for future persistence.

## Design direction

Three candidate directions were considered:

1. `Signal Room / control-plane editorial` — 0.07 probability.
2. `Neon observatory` — 0.04 probability.
3. `Warm engineering notebook` — 0.06 probability.

Chosen direction: **Nocturne signal atelier / living control plane**.

### Design movement
A restrained but atmospheric control-room aesthetic inspired by the supplied Nocturne reference: near-black canvas, translucent glass surfaces, paper-toned type, and warm amber / rose / violet light drifting behind an evidence-led interface.

### Core principles
1. Evidence first: data, state, and causal explanation should scan before decoration.
2. Living atmosphere: soft color fields make the console feel present without competing with telemetry.
3. Editorial hierarchy: serif display headlines, mono instrumentation labels, and breathable panels create a strong reading rhythm.
4. Action follows insight: every issue panel ends with a next move, not just a chart.

### Color philosophy
Near-black ink and translucent charcoal create the instrument-panel foundation. Paper white carries the main reading layer, while amber, rose, and violet behave like a living signal field behind the UI. Amber is Trevix's ownable action color; rust and violet stay reserved for severity and system distinctions.

### Layout paradigm
A left command rail anchors the workspace while the main canvas is an asymmetric editorial stream: a wide KPI/latency band, an evidence column, and a narrower action column. Detail screens use a split evidence/diagnosis layout rather than generic centered card grids.

### Signature elements
- A warm amber vertical signal line for selected navigation, healthy states, and the current AI evidence thread.
- Monospace telemetry labels paired with oversized, tight numeric readouts.
- Hairline trace/wave motifs in card headers and chart backgrounds.

### Interaction philosophy
Controls should feel like instruments: compact, labeled, and immediate. Filters update visible data without page reloads; clicking an issue opens a focused evidence drawer; applying a recommendation updates the status in-place; “Run verification” creates a pending state before revealing results.

### Animation
Use short, low-amplitude transitions: 160–220ms ease-out for navigation and panel changes, subtle shimmer only for active/queued verification, and a gently animated signal dot on the live telemetry badge. No looping decorative motion that competes with charts.

### Typography system
Use `Inter` for UI and `IBM Plex Mono` for endpoint names, labels, and numeric telemetry. Headlines are tight and semibold; section labels are uppercase, 10–11px, tracked, and monospace. Body copy stays 13–15px with generous line-height.

### Brand essence
API performance intelligence for engineers who need to know what changed, why it slowed down, and what to do next. Personality: forensic, composed, useful.

### Brand voice
Headlines are direct and evidence-led; CTAs are verbs with technical intent. Example lines: “Know what slowed down.” and “Trace the cost before you change the code.”

### Wordmark and logo
The Trevix mark is a compact three-bar “signal fork”: three angled vertical strokes that converge into a single lime point. The wordmark is lowercase, tight, and textural rather than a generic all-caps SaaS lockup.

### Signature brand color
Electric lime `#D4FF45` against ink `#101110`.

## Build workflow

1. Replace starter Home with the Trevix app shell and seeded overview.
2. Add the remaining screens and domain components with shared responsive primitives.
3. Add route manifest, metadata, and project logo metadata.
4. Run diagnostics, typecheck, and production build.
5. Start the managed dev server, verify health and route manifest, then inspect the preview if a concrete visual defect appears.
6. Commit the finished deliverable to the managed repository for checkpointing.
