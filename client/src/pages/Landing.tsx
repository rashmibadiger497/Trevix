import { ArrowRight, ArrowUpRight, BellRing, Check, ChevronRight, Database, GitBranch, LockKeyhole, Network, Radar, ShieldCheck, Sparkles, Timer, Workflow, Zap } from "lucide-react";
import { Link } from "wouter";
import { LogoLockup, SignalMark } from "@/components/trevix/Primitives";

const stages = [
  { number: "01", label: "Capture", detail: "OTLP intake", icon: Network, tone: "amber" },
  { number: "02", label: "Normalize", detail: "Safe telemetry", icon: ShieldCheck, tone: "violet" },
  { number: "03", label: "Detect", detail: "Rules engine", icon: Radar, tone: "rose" },
  { number: "04", label: "Investigate", detail: "Evidence + AI", icon: Sparkles, tone: "blue" },
  { number: "05", label: "Optimize", detail: "Recommendations", icon: Zap, tone: "amber" },
  { number: "06", label: "Verify", detail: "Baseline compare", icon: Check, tone: "green" },
];

const featureCards = [
  { eyebrow: "01 / See the signal", title: "Telemetry that keeps its context.", detail: "Project-scoped traces, spans, metrics, and logs arrive in one place with sensitive attributes masked before persistence.", icon: Network },
  { eyebrow: "02 / Find the cause", title: "Bottlenecks, not noise.", detail: "Rules detect slow endpoints, N+1 queries, error spikes, and regressions with evidence attached to every issue.", icon: Radar },
  { eyebrow: "03 / Make the change", title: "Human-reviewed improvements.", detail: "AI-ranked recommendations stay proposals until your team applies them, then verification proves the result.", icon: Workflow },
];

function PipelinePreview() {
  return <div className="landing-preview" aria-label="Trevix telemetry pipeline preview">
    <div className="landing-preview__chrome"><span><i /><i /><i /></span><code>app.trevix.dev / telemetry / atlas-api</code><span className="landing-preview__live"><b /> pipeline live</span></div>
    <div className="landing-preview__body">
      <div className="landing-preview__side"><div className="landing-preview__mini-logo"><SignalMark compact /></div>{["Overview", "Telemetry", "Issues", "Traces", "Verify"].map((item, index) => <div className={`landing-preview__side-item ${index === 1 ? "is-active" : ""}`} key={item}><span />{item}</div>)}</div>
      <div className="landing-preview__main">
        <div className="landing-preview__heading"><div><span>OBSERVE / TELEMETRY INTELLIGENCE</span><strong>From signal to <em>solution</em></strong></div><span className="landing-preview__refresh"><b /> live telemetry</span></div>
        <div className="landing-preview__metrics"><div><span>Signals captured</span><strong>1</strong><small>OTLP trace</small></div><div><span>Bottlenecks</span><strong>5</strong><small>evidence-backed</small></div><div><span>Fixes applied</span><strong>3</strong><small>tracked actions</small></div><div><span>Verified improved</span><strong>8</strong><small>baseline compare</small></div></div>
        <div className="landing-preview__pipeline"><div className="landing-preview__pipeline-label"><span>THE TREVIX LOOP</span><strong>One request, six decisions</strong></div><div className="landing-preview__stages">{stages.map((stage, index) => { const Icon = stage.icon; return <div className={`landing-preview__stage landing-preview__stage--${stage.tone} ${index === 2 ? "is-active" : ""}`} key={stage.label}><div><span>{stage.number}</span><Icon /></div><strong>{stage.label}</strong><small>{stage.detail}</small>{index < stages.length - 1 && <ChevronRight />}</div>; })}</div></div>
        <div className="landing-preview__bottom"><div><span className="landing-preview__eyebrow">DETECTION ENGINE</span><strong>Why this became a bottleneck</strong><div className="landing-preview__rule"><span className="is-warn"><BellRing /></span><div><b>N+1 query</b><small>10+ repeated database spans</small></div><em>2 hits</em></div><div className="landing-preview__rule"><span><Timer /></span><div><b>Slow endpoint</b><small>p95 above 500ms</small></div><em>1 hit</em></div></div><div className="landing-preview__alert"><div><span className="landing-preview__eyebrow">REAL-TIME ALERTING</span><strong>Rules are watching</strong></div><div className="landing-preview__alert-row"><span>Latency regression</span><b>10%</b><i>Watching</i></div><div className="landing-preview__alert-row"><span>Error spike</span><b>2%</b><i>Watching</i></div></div></div>
      </div>
    </div>
  </div>;
}

export default function Landing() {
  return <div className="landing-page">
    <div className="landing-page__glow landing-page__glow--amber" /><div className="landing-page__glow landing-page__glow--violet" /><div className="landing-page__grain" />
    <header className="landing-nav"><Link href="/" className="landing-brand"><LogoLockup /></Link><nav><a href="#loop">The loop</a><a href="#capabilities">Capabilities</a><a href="#safety">Safety</a></nav><div className="landing-nav__actions"><Link href="/overview" className="landing-login">Open workspace <ArrowUpRight /></Link><Link href="/telemetry" className="landing-nav__cta">View telemetry <ArrowRight /></Link></div></header>
    <main>
      <section className="landing-hero"><div className="landing-hero__copy"><div className="landing-eyebrow"><span className="landing-eyebrow__dot" /> Performance intelligence for production APIs</div><h1>Find the bottleneck.<br /><em>Prove the fix.</em></h1><p> Trevix turns noisy production telemetry into a safe, human-reviewed path from signal to solution.</p><div className="landing-hero__actions"><Link href="/telemetry" className="landing-primary">Explore live telemetry <ArrowRight /></Link><a href="#loop" className="landing-secondary">See how it works <ChevronRight /></a></div><div className="landing-proof"><span><Check /> OTLP-native</span><span><Check /> Tenant-safe by default</span><span><Check /> No auto-changes</span></div></div><div className="landing-hero__visual"><PipelinePreview /><div className="landing-hero__visual-note"><span className="landing-note-line" /><span>One continuous loop from request to verified improvement.</span></div></div></section>
      <section className="landing-signal-strip"><div><strong>10s</strong><span>rule evaluation window</span></div><div><strong>6</strong><span>decisions per request</span></div><div><strong>100%</strong><span>human-reviewed changes</span></div><div><strong>0</strong><span>production auto-mutations</span></div></section>
      <section className="landing-section landing-loop" id="loop"><div className="landing-section__intro"><span className="landing-eyebrow">The Trevix loop</span><h2>Performance work,<br /><em>without the guesswork.</em></h2><p>Every stage keeps the evidence attached, so your team can move from a slow request to a verified improvement without losing the thread.</p><Link href="/telemetry" className="landing-text-link">Open the six-stage lifecycle <ArrowUpRight /></Link></div><div className="landing-loop__list">{stages.map((stage, index) => { const Icon = stage.icon; return <div className="landing-loop__row" key={stage.label}><span className="landing-loop__number">{stage.number}</span><span className={`landing-loop__icon landing-loop__icon--${stage.tone}`}><Icon /></span><div><strong>{stage.label}</strong><span>{stage.detail}</span></div><p>{["Accept resource and scope spans from production.", "Mask sensitive values and normalize durations.", "Detect patterns with configurable bottleneck rules.", "Rank root causes with cited evidence and confidence.", "Track actions by impact, effort, risk, and owner.", "Compare post-fix runs against the original baseline."][index]}</p><ArrowRight /></div>; })}</div></section>
      <section className="landing-section landing-capabilities" id="capabilities"><div className="landing-section__header"><div><span className="landing-eyebrow">Built for the hard part</span><h2>From raw telemetry<br /><em>to a decision.</em></h2></div><p>Observability is only useful when it changes what your team does next. Trevix makes the next action visible, reviewable, and measurable.</p></div><div className="landing-feature-grid">{featureCards.map(card => { const Icon = card.icon; return <article className="landing-feature" key={card.title}><span className="landing-feature__icon"><Icon /></span><span className="landing-eyebrow">{card.eyebrow}</span><h3>{card.title}</h3><p>{card.detail}</p><ArrowUpRight /></article>; })}</div></section>
      <section className="landing-safety" id="safety"><div className="landing-safety__icon"><LockKeyhole /></div><div><span className="landing-eyebrow">A safer operating model</span><h2>Observe deeply.<br /><em>Change deliberately.</em></h2><p>PII masking, project-scoped access, configurable alerts, and baseline verification are part of the workflow—not an afterthought.</p></div><div className="landing-safety__checks"><span><ShieldCheck /> Sensitive attributes masked</span><span><Database /> Evidence persisted by project</span><span><GitBranch /> Changes stay human-reviewed</span></div></section>
      <section className="landing-final"><span className="landing-eyebrow">Your next production question</span><h2>What changed,<br /><em>and can we trust the fix?</em></h2><p>Connect your telemetry and let Trevix keep the performance story together.</p><Link href="/telemetry" className="landing-primary">Enter the telemetry workspace <ArrowRight /></Link></section>
    </main>
    <footer className="landing-footer"><LogoLockup /><span>Performance intelligence for teams that ship.</span><span>© 2026 Trevix</span></footer>
  </div>;
}
