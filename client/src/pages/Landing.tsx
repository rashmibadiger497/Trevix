import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  GitBranch,
  KeyRound,
  Network,
  Radar,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { Link } from "wouter";
import { LogoLockup, SignalMark } from "@/components/trevix/Primitives";

const capabilities = [
  {
    icon: Radar,
    label: "Detection",
    title: "Code-based bottlenecks",
    detail:
      "Flag N+1 queries, blocking I/O, slow middleware, 5xx errors, and slow endpoints. Compare p95 and p99 with a rolling 7-day baseline and anomaly score.",
    meta: "N+1 · blocking I/O · p95 / p99",
  },
  {
    icon: Network,
    label: "Service graph",
    title: "Dependency map",
    detail:
      "Build cross-service edges from OTLP parent and child spans, with hop latency and error rates for each observed call.",
    meta: "api-gateway → orders-service → payments-db",
  },
  {
    icon: GitBranch,
    label: "Correlation",
    title: "W3C trace context",
    detail:
      "Carry trace_id and span_id through traces, logs, and metric exemplars. Baggage stays attached to the request context.",
    meta: "trace_id · span_id · baggage",
  },
  {
    icon: ShieldCheck,
    label: "Isolation",
    title: "Project and environment scope",
    detail:
      "Keep telemetry and queries scoped by project and environment. Tune retention independently for development, staging, and production.",
    meta: "dev 7/7/3d · staging 14/14/7d · prod 90/90/30d",
  },
  {
    icon: Webhook,
    label: "Alerting",
    title: "Signed webhook delivery",
    detail:
      "Route alerts by environment with HMAC signatures, exponential retries, cooldown deduplication, recovery events, a test runner, and delivery history.",
    meta: "HMAC · retry · recovery",
  },
  {
    icon: KeyRound,
    label: "Ingestion",
    title: "Scoped API keys",
    detail:
      "Keys are stored as hashes and shown once. Rotate with a 15-minute overlap, revoke, review usage, and apply per-key ingest limits.",
    meta: "project + environment · 15m overlap",
  },
];

const quickstartSteps = [
  {
    number: "01",
    title: "Instrument",
    detail:
      "Send OTLP traces with W3C context and a key scoped to this project and environment.",
    code: "OTLP / scoped key",
  },
  {
    number: "02",
    title: "Detect",
    detail:
      "Trevix flags repeated queries and slow paths, then checks latency against the rolling 7-day baseline.",
    code: "signal / baseline / score",
  },
  {
    number: "03",
    title: "Alert and trace",
    detail:
      "Environment-scoped rules route signed webhooks. Open a trace to inspect its spans, logs, and metric exemplars.",
    code: "rule / HMAC / trace_id",
  },
];

function PipelinePreview() {
  const steps = [
    { number: "01", title: "Span signal", value: "N+1 query · HTTP 500" },
    { number: "02", title: "7d baseline delta", value: "p95 980ms vs 450ms · +118%" },
    { number: "03", title: "Alert rule", value: "Environment-scoped match" },
    { number: "04", title: "Webhook delivery", value: "HMAC · status · retries" },
  ];

  return (
    <section className="landing-pipeline" aria-label="Trevix trace to alert pipeline preview">
      <div className="landing-pipeline__top">
        <div className="landing-pipeline__brand">
          <SignalMark compact />
          <div>
            <span>TRACE / CHECKOUT</span>
            <strong>One request, connected end to end</strong>
          </div>
        </div>
        <span className="landing-demo-tag"><i /> tagged dev sample</span>
      </div>
      <div className="landing-pipeline__services" aria-label="Observed service path">
        <span>api-gateway</span>
        <ChevronRight />
        <span>orders-service</span>
        <ChevronRight />
        <span>payments-db</span>
      </div>
      <div className="landing-pipeline__steps">
        {steps.map((step, index) => (
          <article className="landing-pipeline__step" key={step.number}>
            <span>{step.number} / {step.title}</span>
            <strong>{step.value}</strong>
            {index < steps.length - 1 && <ChevronRight aria-hidden="true" />}
          </article>
        ))}
      </div>
      <div className="landing-pipeline__foot">
        <Activity />
        <span>Sample traces stay in development and skip alert evaluation.</span>
        <code>trace_id → span_id</code>
      </div>
    </section>
  );
}

export default function Landing() {
  return (
    <div className="landing-page">
      <div className="landing-page__glow landing-page__glow--amber" />
      <div className="landing-page__glow landing-page__glow--violet" />
      <div className="landing-page__grain" />
      <header className="landing-nav">
        <Link href="/" className="landing-brand" aria-label="Trevix home">
          <LogoLockup />
        </Link>
        <nav aria-label="Landing page navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#capabilities">Capabilities</a>
        </nav>
        <div className="landing-nav__actions">
          <Link href="/overview" className="landing-nav__cta">
            Open Dashboard <ArrowUpRight />
          </Link>
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-hero__copy">
            <div className="landing-eyebrow">
              <span className="landing-eyebrow__dot" />
              OpenTelemetry-native observability
            </div>
            <h1>
              Find where the request slows.
              <br />
              <em>Follow the evidence.</em>
            </h1>
            <p>
              Trevix detects code-level bottlenecks across services, compares
              latency with a rolling baseline, and routes signed alerts by
              environment.
            </p>
            <div className="landing-hero__actions">
              <Link href="/overview" className="landing-primary">
                Open Dashboard <ArrowRight />
              </Link>
              <Link href="/traces" className="landing-secondary">
                Load Sample Trace <ChevronRight />
              </Link>
            </div>
            <div className="landing-proof">
              <span><Check /> OTLP traces</span>
              <span><Check /> Project and environment scope</span>
              <span><Check /> HMAC webhook alerts</span>
            </div>
          </div>
          <div className="landing-hero__visual">
            <PipelinePreview />
          </div>
        </section>

        <section className="landing-section landing-how" id="how-it-works">
          <div className="landing-section__header">
            <div>
              <span className="landing-eyebrow">How it works</span>
              <h2>From first span<br /><em>to a useful alert.</em></h2>
            </div>
            <p>
              Every alert keeps its environment, baseline, and trace context so
              engineers can move from a signal to the request that caused it.
            </p>
          </div>
          <div className="landing-how__steps">
            {quickstartSteps.map(step => (
              <article className="landing-how__step" key={step.number}>
                <span className="landing-how__number">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.detail}</p>
                <code>{step.code}</code>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section landing-capabilities" id="capabilities">
          <div className="landing-section__header">
            <div>
              <span className="landing-eyebrow">Current MVP</span>
              <h2>Built around<br /><em>the request path.</em></h2>
            </div>
            <p>
              The working surface is traces, service edges, environment-scoped
              controls, and alert delivery you can inspect.
            </p>
          </div>
          <div className="landing-capability-grid">
            {capabilities.map(capability => {
              const Icon = capability.icon;
              return (
                <article className="landing-capability" key={capability.title}>
                  <div className="landing-capability__top">
                    <span className="landing-capability__icon"><Icon /></span>
                    <span>{capability.label}</span>
                  </div>
                  <h3>{capability.title}</h3>
                  <p>{capability.detail}</p>
                  <code>{capability.meta}</code>
                </article>
              );
            })}
          </div>
        </section>

        <section className="landing-final">
          <span className="landing-eyebrow">Try it with a sample trace</span>
          <h2>See the service path<br /><em>before wiring an SDK.</em></h2>
          <p>
            Load a tagged development trace to inspect the dependency map,
            latency, error rate, correlated log, and metric exemplar.
          </p>
          <Link href="/traces" className="landing-primary">
            Load Sample Trace <ArrowRight />
          </Link>
        </section>
      </main>

      <footer className="landing-footer">
        <LogoLockup />
        <span>OpenTelemetry traces. Clear request paths.</span>
        <span>© 2026 Trevix</span>
      </footer>
    </div>
  );
}
