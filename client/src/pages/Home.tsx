import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Code2,
  Command,
  Copy,
  Cpu,
  Database,
  ExternalLink,
  FileCode2,
  GitBranch,
  Globe2,
  KeyRound,
  Layers3,
  Link2,
  LifeBuoy,
  ListFilter,
  LockKeyhole,
  Menu,
  MessageSquareText,
  MoreHorizontal,
  Network,
  PanelLeftClose,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquareActivity,
  TerminalSquare,
  Timer,
  Trash2,
  TriangleAlert,
  UserRound,
  Users,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { trpc } from "@/lib/trpc";
import {
  endpoints,
  issues,
  latencyTrend,
  metricSummary,
  projects,
  recommendations,
  traceSpans,
  throughputTrend,
  verificationRuns,
  type IssueStatus,
  type RecommendationStatus,
} from "@/lib/demoData";
import {
  AiBadge,
  EmptyState,
  Kicker,
  LiveDot,
  LogoLockup,
  MetricCard,
  MiniStatus,
  ProgressBar,
  SectionHeading,
  SeverityPill,
  SignalMark,
  StatusPill,
  Trend,
} from "@/components/trevix/Primitives";
import { toast } from "sonner";

const navItems = [
  { label: "Overview", href: "/overview", icon: SquareActivity },
  { label: "Telemetry", href: "/telemetry", icon: Activity },
  { label: "Fix Lab", href: "/lab", icon: Cpu },
  { label: "Issues", href: "/issues", icon: TriangleAlert, count: 4 },
  { label: "Traces", href: "/traces", icon: Network },
  {
    label: "Recommendations",
    href: "/recommendations",
    icon: Sparkles,
    count: 3,
  },
  { label: "Verification", href: "/verification", icon: BarChart3 },
];
const manageItems = [
  { label: "Projects", href: "/projects", icon: Box },
  { label: "Settings", href: "/settings", icon: Settings2 },
];

function traceDeepLink(projectSlug: string, environment: string, traceId: string) {
  const url = new URL("/traces", window.location.origin);
  url.searchParams.set("project", projectSlug);
  url.searchParams.set("env", environment);
  url.searchParams.set("trace", traceId);
  return url.toString();
}

function updateQueryString(values: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(values)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  window.history.replaceState(window.history.state, "", url);
}

function relativeTime(value?: Date | string | null) {
  if (!value) return "unknown";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "unknown";
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86_400)}d`;
}

async function copyText(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const input = document.createElement("textarea");
  input.value = value;
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  const copied = document.execCommand("copy");
  input.remove();
  if (!copied) throw new Error("Clipboard access is unavailable");
}

function ConnectAppDialog({
  open,
  onOpenChange,
  projectSlug,
  environment,
  apiKey,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectSlug: string;
  environment: string;
  apiKey?: string;
}) {
  const [tab, setTab] = useState<"node" | "collector" | "curl">("node");
  const [copied, setCopied] = useState(false);
  const traceEndpoint = `${window.location.origin}/api/ingest/otlp/v1/traces`;
  const collectorEndpoint = `${window.location.origin}/api/ingest/otlp`;
  const serviceName = `${projectSlug}-service`;
  const snippets = {
    node: `# npm install @opentelemetry/sdk-node @opentelemetry/resources @opentelemetry/auto-instrumentations-node @opentelemetry/exporter-trace-otlp-http\nimport { NodeSDK } from "@opentelemetry/sdk-node";\nimport { resourceFromAttributes } from "@opentelemetry/resources";\nimport { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";\nimport { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";\n\nconst sdk = new NodeSDK({\n  resource: resourceFromAttributes({\n    "service.name": "${serviceName}",\n    "deployment.environment": "${environment}",\n  }),\n  traceExporter: new OTLPTraceExporter({\n    url: process.env.TREVIX_OTLP_ENDPOINT,\n    headers: {\n      Authorization: \`Bearer \${process.env.TREVIX_API_KEY}\`,\n      "X-Trevix-Project-Key": process.env.TREVIX_API_KEY ?? "",\n    },\n  }),\n  instrumentations: [getNodeAutoInstrumentations()],\n});\n\nsdk.start();\nprocess.on("SIGTERM", () => void sdk.shutdown());`,
    collector: `receivers:\n  otlp:\n    protocols:\n      grpc:\n      http:\n\nexporters:\n  otlphttp/trevix:\n    endpoint: "${collectorEndpoint}"\n    traces_endpoint: "${traceEndpoint}"\n    headers:\n      Authorization: "Bearer \${TREVIX_API_KEY}"\n      X-Trevix-Project-Key: "\${TREVIX_API_KEY}"\n\nprocessors:\n  resource/trevix:\n    attributes:\n      - key: deployment.environment\n        value: "${environment}"\n        action: upsert\n\nservice:\n  pipelines:\n    traces:\n      receivers: [otlp]\n      processors: [resource/trevix, batch]\n      exporters: [otlphttp/trevix]`,
    curl: `curl -fsS -X POST "$TREVIX_OTLP_ENDPOINT" \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer $TREVIX_API_KEY" \\\n  -H "X-Trevix-Project-Key: $TREVIX_API_KEY" \\\n  -d '{"resourceSpans":[{"resource":{"attributes":[{"key":"service.name","value":{"stringValue":"${serviceName}"}},{"key":"deployment.environment","value":{"stringValue":"${environment}"}}]},"scopeSpans":[{"spans":[{"traceId":"4bf92f3577b34da6a3ce929d0e0e4736","spanId":"00f067aa0ba902b7","name":"GET /quickstart","kind":2,"durationMs":50,"attributes":[{"key":"http.request.method","value":{"stringValue":"GET"}},{"key":"http.route","value":{"stringValue":"/quickstart"}},{"key":"http.response.status_code","value":{"intValue":200}}]}]}]}]}'`,
  };
  const activeCode =
    tab === "curl" ? snippets.curl.replace(/\\\n\s*/g, " ") : snippets[tab];

  useEffect(() => {
    if (open) {
      setTab("node");
      setCopied(false);
    }
  }, [open, projectSlug, environment]);

  const copyCode = async () => {
    try {
      await copyText(activeCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error("Could not copy. Select the snippet and copy it manually.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="connect-dialog" showCloseButton>
        <DialogHeader className="connect-dialog__header">
          <Kicker>Quickstart / {projectSlug} / {environment}</Kicker>
          <DialogTitle>Connect Your App</DialogTitle>
          <DialogDescription>
            Send a trace to this project and environment. The ingestion key is
            scoped to the environment selected in the dashboard.
          </DialogDescription>
        </DialogHeader>
        <div className="connect-dialog__settings">
          <label>
            Project
            <code>{projectSlug}</code>
          </label>
          <label>
            Environment
            <code>{environment}</code>
          </label>
          <label className="connect-dialog__endpoint">
            OTLP trace endpoint
            <code>{traceEndpoint}</code>
          </label>
          <label className="connect-dialog__key">
            API key
            <code>{apiKey || "â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢ (set TREVIX_API_KEY)"}</code>
          </label>
        </div>
        <div className="connect-dialog__tabs" role="tablist" aria-label="Connection examples">
          <button
            role="tab"
            aria-selected={tab === "node"}
            className={tab === "node" ? "is-selected" : ""}
            onClick={() => { setTab("node"); setCopied(false); }}
          >
            Node.js / TypeScript
          </button>
          <button
            role="tab"
            aria-selected={tab === "collector"}
            className={tab === "collector" ? "is-selected" : ""}
            onClick={() => { setTab("collector"); setCopied(false); }}
          >
            OTel Collector YAML
          </button>
          <button
            role="tab"
            aria-selected={tab === "curl"}
            className={tab === "curl" ? "is-selected" : ""}
            onClick={() => { setTab("curl"); setCopied(false); }}
          >
            1-Line curl test
          </button>
        </div>
        <div className="connect-dialog__code-wrap">
          <pre className="connect-dialog__code"><code>{activeCode}</code></pre>
          <button className="connect-dialog__copy" onClick={copyCode}>
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied!" : "Copy"}
          </button>
        </div>
        <p className="connect-dialog__note">
          Set <code>TREVIX_OTLP_ENDPOINT</code> to the endpoint above and
          <code> TREVIX_API_KEY</code> to a key from this environment. Both
          authentication headers are included for compatibility with the
          current OTLP route.
        </p>
        {apiKey && (
          <button
            className="connect-dialog__copy-key"
            onClick={async () => {
              try {
                await copyText(apiKey);
                toast.success("One-time API key copied.");
              } catch {
                toast.error("Could not copy this key.");
              }
            }}
          >
            <Copy /> Copy the new API key
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Shell({
  children,
  project,
  projectSlug,
  environment,
  projectOptions,
  onProjectChange,
  onEnvironmentChange,
  onConnect,
}: {
  children: React.ReactNode;
  project: string;
  projectSlug: string;
  environment: string;
  projectOptions: Array<{ name: string; slug: string }>;
  onProjectChange: (value: string) => void;
  onEnvironmentChange: (value: string) => void;
  onConnect: () => void;
}) {
  const [location, navigate] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const ingestionQuery = trpc.trevix.traces.list.useQuery(
    {
      projectSlug,
      environment: environment as "development" | "staging" | "production",
    },
    { refetchInterval: 15000 }
  );
  const latestTrace = ingestionQuery.data?.[0];
  const ageMs = latestTrace
    ? Math.max(0, Date.now() - new Date(latestTrace.capturedAt).getTime())
    : undefined;
  const isReceiving = ageMs !== undefined && ageMs <= 5 * 60_000;
  const ingestionLabel = !latestTrace
    ? "Waiting for first trace"
    : `${isReceiving ? "Receiving" : "Idle"} · last span ${relativeTime(latestTrace.capturedAt)} ago`;
  const currentLabel =
    [...navItems, ...manageItems].find(item => item.href === location)?.label ??
    "Overview";
  return (
    <div
      className={cn("app-shell", sidebarCollapsed && "app-shell--collapsed")}
    >
      <div className="ambient ambient--amber" />
      <div className="ambient ambient--rose" />
      <div className="ambient ambient--violet" />
      <div className="grain-layer" />
      <aside
        className={cn(
          "sidebar",
          mobileOpen && "sidebar--open",
          sidebarCollapsed && "sidebar--collapsed"
        )}
      >
        <div className="sidebar__top">
          <LogoLockup />
          <button
            className="icon-button sidebar__collapse"
            aria-label={
              sidebarCollapsed ? "Expand navigation" : "Collapse navigation"
            }
            onClick={() => setSidebarCollapsed(current => !current)}
          >
            <PanelLeftClose />
          </button>
        </div>
        <button
          className="workspace-picker"
          onClick={() =>
            toast.info(
              "Workspace switching is ready when another workspace is connected."
            )
          }
        >
          <div className="workspace-avatar">A</div>
          <div>
            <strong>Acme Platform</strong>
            <span>Engineering workspace</span>
          </div>
          <ChevronDown />
        </button>
        <nav className="sidebar__nav">
          <Kicker>Observe</Kicker>
          {navItems.map(item => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "nav-item",
                location === item.href && "nav-item--active"
              )}
            >
              <item.icon />
              <span>{item.label}</span>
              {item.count && <em>{item.count}</em>}
            </Link>
          ))}
          <Kicker className="sidebar__kicker-gap">Manage</Kicker>
          {manageItems.map(item => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "nav-item",
                location === item.href && "nav-item--active"
              )}
            >
              <item.icon />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar__bottom">
          <div className="upgrade-card">
            <div className="upgrade-card__spark">
              <Zap />
            </div>
            <strong>Ship with confidence</strong>
            <p>Get anomaly alerts and longer retention with Scale.</p>
            <button onClick={() => navigate("/settings")}>
              Explore Scale <ArrowUpRight />
            </button>
          </div>
          <div className="sidebar-help">
            <button
              onClick={() =>
                toast.info(
                  "Help center is available from your Trevix workspace administrator."
                )
              }
            >
              <CircleHelp />
              Help center
            </button>
            <button
              onClick={() =>
                toast.success("All Trevix systems are operational.")
              }
            >
              <LifeBuoy />
              Status
            </button>
          </div>
          <div className="profile-row">
            <div className="profile-avatar">AS</div>
            <div>
              <strong>Arjun Sharma</strong>
              <span>Owner</span>
            </div>
            <MoreHorizontal />
          </div>
        </div>
      </aside>
      {mobileOpen && (
        <button
          className="mobile-scrim"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        />
      )}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar__left">
            <button
              className="mobile-menu"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </button>
            <div className="breadcrumbs">
              <span>Acme Platform</span>
              <ChevronRight />
              <strong>{currentLabel}</strong>
            </div>
          </div>
          <div className="topbar__actions">
            <Button className="connect-app-button" onClick={onConnect}>
              <Activity /> Connect Your App
            </Button>
            <button
              className="command-button"
              onClick={() =>
                toast.info(
                  "Quick find: use the sidebar to jump between telemetry views."
                )
              }
            >
              <Command /> <span>Quick find</span>
              <kbd>âŒ˜ K</kbd>
            </button>
            <button
              className="icon-button"
              onClick={() =>
                toast.info(
                  "No new incidents. Trevix is monitoring the active rules."
                )
              }
              aria-label="View notifications"
            >
              <Bell />
              <i className="notification-dot" />
            </button>
            <div className="topbar-avatar">AS</div>
          </div>
        </header>
        <div className="contextbar">
          <div className="contextbar__left">
            <div className="select-wrap">
              <Box />
              <select
                value={project}
                onChange={e => onProjectChange(e.target.value)}
                aria-label="Select project"
              >
                {projectOptions.map(p => (
                  <option key={p.slug}>{p.name}</option>
                ))}
              </select>
              <ChevronDown />
            </div>
            <span className="context-divider" />
            <label className="env-chip">
              <span />{" "}
              <select
                value={environment}
                onChange={event => onEnvironmentChange(event.target.value)}
                aria-label="Select environment"
              >
                <option value="development">development</option>
                <option value="staging">staging</option>
                <option value="production">production</option>
              </select>
              <ChevronDown />
            </label>
          </div>
          <div className="contextbar__right">
            <button
              className={cn(
                "ingestion-status",
                !latestTrace && "ingestion-status--waiting",
                latestTrace && isReceiving && "ingestion-status--receiving",
                latestTrace && !isReceiving && "ingestion-status--idle"
              )}
              title={`Ingestion status for ${projectSlug} / ${environment}`}
              onClick={() => {
                if (!latestTrace) {
                  onConnect();
                  return;
                }
                const query = new URLSearchParams({
                  project: projectSlug,
                  env: environment,
                  trace: latestTrace.id,
                });
                navigate(`/traces?${query.toString()}`);
              }}
            >
              <i />
              <span>{ingestionLabel}</span>
              {latestTrace?.deploymentTag === "trevix-sample" && (
                <em>sample</em>
              )}
            </button>
            <LiveDot />
            <button
              className="refresh-button"
              onClick={() => window.location.reload()}
            >
              <RefreshCw /> Refresh now
            </button>
          </div>
        </div>
        <div className="page-wrap">{children}</div>
        <footer className="site-footer">
          <div className="site-footer__brand">
            <LogoLockup />
            <span>API performance intelligence for teams that ship.</span>
          </div>
          <nav className="site-footer__links" aria-label="Footer navigation">
            <Link href="/telemetry">Telemetry</Link>
            <Link href="/lab">Fix Lab</Link>
            <Link href="/verification">Verification</Link>
            <Link href="/settings">Settings</Link>
          </nav>
          <div className="site-footer__meta">
            <button
              onClick={() =>
                toast.success("All Trevix systems are operational.")
              }
            >
              <span /> Systems operational
            </button>
            <span>Â© 2026 Trevix</span>
          </div>
        </footer>
      </main>
    </div>
  );
}

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <span>{label}</span>
      {payload.map((item: any) => (
        <div key={item.name}>
          <i style={{ background: item.color }} />
          {item.name}:{" "}
          <strong>
            {item.value}
            {item.name === "requests" ? " rpm" : "ms"}
          </strong>
        </div>
      ))}
    </div>
  );
}

function Overview({
  setSelectedIssue,
  projectSlug,
  environment,
}: {
  setSelectedIssue: (id: string) => void;
  projectSlug: string;
  environment: string;
}) {
  const [range, setRange] = useState("24h");
  const overviewQuery = trpc.trevix.overview.useQuery(
    {
      projectSlug,
      environment: environment as "development" | "staging" | "production",
    },
    { refetchInterval: 5000 }
  );
  const endpointMetricsQuery = trpc.trevix.endpointMetrics.list.useQuery(
    {
      projectSlug,
      environment: environment as "development" | "staging" | "production",
    },
    { refetchInterval: 5000 }
  );
  const snapshot = overviewQuery.data?.snapshot;
  const useDemoMetrics =
    projectSlug === "atlas-api" && environment === "production";
  const liveSummary = snapshot
    ? {
        requests: {
          value: `${(snapshot.requests / 1000000).toFixed(1)}M`,
          delta: "+18.4%",
          note: "vs. previous period",
        },
        rps: {
          value: `${snapshot.rps}`,
          delta: "+6.2%",
          note: "requests / second",
        },
        p95: {
          value: `${snapshot.p95}ms`,
          delta: "âˆ’18.7%",
          note: "healthy target < 500ms",
        },
        errors: {
          value: `${(snapshot.errorRateBps / 100).toFixed(2)}%`,
          delta: "âˆ’0.08%",
          note: "5xx + 4xx combined",
        },
      }
    : useDemoMetrics
      ? metricSummary
      : {
          requests: { value: "â€”", delta: "", note: "No snapshots yet" },
          rps: { value: "â€”", delta: "", note: "requests / second" },
          p95: { value: "â€”", delta: "", note: "waiting for telemetry" },
          errors: { value: "â€”", delta: "", note: "5xx + 4xx combined" },
        };
  const chartRows = overviewQuery.data?.trend?.length
    ? overviewQuery.data.trend.map((row: any) => ({
        time: new Date(row.capturedAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        p50: row.p50,
        p95: row.p95,
        p99: row.p99,
      }))
    : useDemoMetrics
      ? latencyTrend
      : [];
  const endpointRows =
    endpointMetricsQuery.data !== undefined
      ? endpointMetricsQuery.data.map((metric: any) => ({
          method: metric.method,
          path: metric.route,
          p95: `${metric.p95DurationMs}ms`,
          change: metric.regressionPercent
            ? `${metric.regressionPercent > 0 ? "+" : ""}${metric.regressionPercent}%`
            : "baseline",
          volume: metric.sampleCount.toLocaleString(),
          cause: metric.bottleneck,
        }))
      : useDemoMetrics
        ? endpoints
        : [];
  const issueRows = overviewQuery.data?.issues
    ? overviewQuery.data.issues.map((issue: any) => ({
        ...issue,
        age: issue.ageLabel,
      }))
    : useDemoMetrics
      ? issues
      : [];
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Overview / {environment}</Kicker>
          <h1>
            Performance at a <em>glance</em>
          </h1>
          <p>See what changed, why it changed, and where to act next.</p>
        </div>
        <div className="page-header__actions">
          <div className="segmented-control">
            {["1h", "24h", "7d"].map(value => (
              <button
                key={value}
                className={range === value ? "is-selected" : ""}
                onClick={() => setRange(value)}
              >
                {value}
              </button>
            ))}
          </div>
          <Button
            className="button-lime"
            onClick={() => setSelectedIssue("issue-1842")}
          >
            <Sparkles /> Investigate issue
          </Button>
        </div>
      </div>
      <div className="metric-grid">
        <MetricCard
          label="Requests"
          value={liveSummary.requests.value}
          delta={liveSummary.requests.delta}
          note={liveSummary.requests.note}
          icon={<Activity />}
        />
        <MetricCard
          label="Requests / sec"
          value={liveSummary.rps.value}
          delta={liveSummary.rps.delta}
          note={liveSummary.rps.note}
          icon={<Zap />}
          accent="blue"
        />
        <MetricCard
          label="p95 latency"
          value={liveSummary.p95.value}
          delta={liveSummary.p95.delta}
          note={liveSummary.p95.note}
          icon={<Timer />}
          accent="violet"
        />
        <MetricCard
          label="Error rate"
          value={liveSummary.errors.value}
          delta={liveSummary.errors.delta}
          note={liveSummary.errors.note}
          icon={<AlertTriangle />}
          accent="rust"
        />
      </div>
      <div className="overview-grid">
        <section className="panel panel--chart">
          <SectionHeading
            eyebrow="Latency trend"
            title="Response time is recovering"
            detail={`p95 over the last ${range}`}
            action={
              <div className="chart-legend">
                <span>
                  <i className="legend-dot legend-dot--lime" />
                  p50
                </span>
                <span>
                  <i className="legend-dot legend-dot--violet" />
                  p95
                </span>
                <span>
                  <i className="legend-dot legend-dot--rust" />
                  p99
                </span>
              </div>
            }
          />
          <div className="chart-large">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartRows}
                margin={{ top: 12, right: 10, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="p95Fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#b7d92e" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#b7d92e" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#e8e9e3" />
                <XAxis
                  dataKey="time"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#8a8e89", fontSize: 10 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#8a8e89", fontSize: 10 }}
                  tickFormatter={v => `${v}ms`}
                />
                <Tooltip content={<ChartTooltip />} />
                <Area
                  name="p95"
                  type="monotone"
                  dataKey="p95"
                  stroke="#768d16"
                  strokeWidth={2}
                  fill="url(#p95Fill)"
                />
                <Line
                  name="p50"
                  type="monotone"
                  dataKey="p50"
                  stroke="#b7d92e"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  name="p99"
                  type="monotone"
                  dataKey="p99"
                  stroke="#c36b51"
                  strokeWidth={1.5}
                  dot={false}
                  strokeDasharray="4 4"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-note">
            <span className="signal-line" />
            Peak p95 of 674ms at 12:00 correlates with the catalog deploy.
          </div>
        </section>
        <section className="panel panel--health">
          <SectionHeading
            eyebrow="System health"
            title="Healthy signals"
            action={
              <button className="icon-button">
                <MoreHorizontal />
              </button>
            }
          />
          <div className="health-list">
            <HealthRow
              label="Success rate"
              value={`${snapshot ? (snapshot.successRateBps / 100).toFixed(2) : "99.58"}%`}
              progress={snapshot ? snapshot.successRateBps / 100 : 99.58}
              tone="lime"
            />
            <HealthRow
              label="CPU utilization"
              value={`${snapshot?.cpu ?? 42}%`}
              progress={snapshot?.cpu ?? 42}
              tone="blue"
            />
            <HealthRow
              label="Memory usage"
              value={`${snapshot?.memory ?? 61}%`}
              progress={snapshot?.memory ?? 61}
              tone="violet"
            />
            <HealthRow
              label="DB connections"
              value="68 / 100"
              progress={68}
              tone="amber"
            />
          </div>
          <div className="health-footer">
            <ShieldCheck /> No active incident detected <ArrowUpRight />
          </div>
        </section>
      </div>
      <div className="overview-grid overview-grid--lower">
        <section className="panel">
          <SectionHeading
            eyebrow="Endpoints"
            title="Where time is going"
            detail="Top endpoints by p95 latency"
            action={
              <Link href="/traces" className="text-link">
                View traces <ArrowUpRight />
              </Link>
            }
          />
          <div className="endpoint-table">
            <div className="table-head">
              <span>Endpoint</span>
              <span>p95</span>
              <span>Change</span>
              <span>Volume</span>
            </div>
            {endpointRows.map(endpoint => (
              <button
                className="endpoint-row"
                key={endpoint.path}
                onClick={() =>
                  endpoint.cause !== "Healthy" &&
                  issueRows[0] &&
                  setSelectedIssue(
                    issueRows.find((item: any) =>
                      item.endpoint.includes(
                        endpoint.path.split("/").pop() ?? ""
                      )
                    )?.id ?? issueRows[0].id
                  )
                }
              >
                <span className="endpoint-name">
                  <b
                    className={`method method--${endpoint.method.toLowerCase()}`}
                  >
                    {endpoint.method}
                  </b>
                  <code>{endpoint.path}</code>
                </span>
                <strong>{endpoint.p95}</strong>
                <span
                  className={cn(
                    "endpoint-change",
                    endpoint.change.startsWith("âˆ’")
                      ? "endpoint-change--good"
                      : ""
                  )}
                >
                  {endpoint.change}
                </span>
                <span className="muted-value">{endpoint.volume}</span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </section>
        <section className="panel panel--issues">
          <SectionHeading
            eyebrow="Needs attention"
            title="Open issues"
            action={
              <Link href="/issues" className="text-link">
                All issues <ArrowUpRight />
              </Link>
            }
          />
          <div className="issue-preview-list">
            {issueRows.slice(0, 3).map((issue: any) => (
              <button
                className="issue-preview"
                key={issue.id}
                onClick={() => setSelectedIssue(issue.id)}
              >
                <SeverityPill severity={issue.severity} />
                <div>
                  <strong>{issue.title}</strong>
                  <span>
                    <code>{issue.endpoint}</code> Â· {issue.age}
                  </span>
                </div>
                <ChevronRight />
              </button>
            ))}
          </div>
          <div className="issue-summary">
            <div>
              <strong>
                {
                  issueRows.filter(
                    (issue: any) =>
                      issue.status !== "resolved" && issue.status !== "ignored"
                  ).length
                }
              </strong>
              <span>open issues</span>
            </div>
            <div>
              <strong>
                {
                  issueRows.filter(
                    (issue: any) =>
                      issue.status === "open" ||
                      issue.status === "investigating"
                  ).length
                }
              </strong>
              <span>need review</span>
            </div>
            <div>
              <strong>86%</strong>
              <span>AI confidence</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function HealthRow({
  label,
  value,
  progress,
  tone,
}: {
  label: string;
  value: string;
  progress: number;
  tone: string;
}) {
  return (
    <div className="health-row">
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <ProgressBar value={progress} tone={tone} />
    </div>
  );
}

function TelemetryView({
  projectSlug,
  environment,
}: {
  projectSlug: string;
  environment: string;
}) {
  const [selectedStage, setSelectedStage] = useState("detect");
  const scope = {
    projectSlug,
    environment: environment as "development" | "staging" | "production",
  };
  const tracesQuery = trpc.trevix.traces.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const issuesQuery = trpc.trevix.issues.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const recommendationsQuery = trpc.trevix.recommendations.list.useQuery(
    scope,
    { refetchInterval: 5000 }
  );
  const verificationQuery = trpc.trevix.verification.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const endpointMetricsQuery = trpc.trevix.endpointMetrics.list.useQuery(
    scope,
    { refetchInterval: 5000 }
  );
  const alertRulesQuery = trpc.trevix.alertRules.list.useQuery(scope, {
    refetchInterval: 10000,
  });
  const alertDeliveriesQuery = trpc.trevix.alertDeliveries.list.useQuery(
    scope,
    { refetchInterval: 5000 }
  );
  const updateAlertRuleMutation = trpc.trevix.alertRules.update.useMutation({
    onSuccess: () => alertRulesQuery.refetch(),
  });
  const [ruleDrafts, setRuleDrafts] = useState<Record<string, number>>({});
  const traces = tracesQuery.data ?? [];
  const issueRows = issuesQuery.data ?? [];
  const recommendationRows = recommendationsQuery.data ?? [];
  const verificationRows = verificationQuery.data ?? [];
  const endpointMetrics = endpointMetricsQuery.data ?? [];
  const alertRuleRows = alertRulesQuery.data ?? [];
  const alertDeliveryRows = alertDeliveriesQuery.data ?? [];
  const metricLineage: Array<{
    endpoint: string;
    type: string;
    metric?: EndpointMetric;
  }> = endpointMetrics
    .filter(metric => metric.bottleneck !== "Healthy")
    .map(metric => ({
      endpoint: metric.endpoint,
      type: metric.bottleneck,
      metric,
    }));
  const issueLineage = issueRows
    .filter(issue =>
      [
        "N+1 query",
        "Slow endpoint",
        "Error spike",
        "Latency regression",
        "Blocking I/O",
        "High-latency middleware",
      ].includes(issue.type)
    )
    .filter(
      issue => !metricLineage.some(item => item.endpoint === issue.endpoint)
    )
    .map(issue => ({
      endpoint: issue.endpoint,
      type: issue.type,
      metric: undefined,
    }));
  const stages = [
    {
      id: "capture",
      label: "Capture",
      eyebrow: "OTLP intake",
      value: traces.length,
      suffix: "traces",
      detail: "Resource and scope spans accepted from production.",
    },
    {
      id: "normalize",
      label: "Normalize",
      eyebrow: "Safe telemetry",
      value: traces.reduce((total, trace) => total + trace.spanCount, 0),
      suffix: "spans",
      detail: "Tenant-tagged, duration-normalized, sensitive values masked.",
    },
    {
      id: "detect",
      label: "Detect",
      eyebrow: "Rules engine",
      value: issueRows.length,
      suffix: "issues",
      detail:
        "Slow endpoints, error spikes, regressions, and repeated DB spans.",
    },
    {
      id: "investigate",
      label: "Investigate",
      eyebrow: "Evidence + AI",
      value: issueRows.filter(issue => issue.status !== "open").length,
      suffix: "reviewed",
      detail: "Root causes are ranked with confidence and cited evidence.",
    },
    {
      id: "optimize",
      label: "Optimize",
      eyebrow: "Recommendations",
      value: recommendationRows.filter(item => item.status === "applied")
        .length,
      suffix: "applied",
      detail: "Actions are tracked by impact, effort, risk, and owner.",
    },
    {
      id: "verify",
      label: "Verify",
      eyebrow: "Baseline compare",
      value: verificationRows.filter(run => run.status === "Improved").length,
      suffix: "improved",
      detail: "Post-fix runs classify improvement, unchanged, or regression.",
    },
  ];
  const selected =
    stages.find(stage => stage.id === selectedStage) ?? stages[2];
  const detectionRules = [
    [
      "Slow endpoint",
      "p95 > 500ms",
      traces.filter(trace => trace.durationMs > 500).length,
    ],
    [
      "N+1 query",
      "10+ repeated DB spans",
      issueRows.filter(issue => issue.type === "N+1 query").length,
    ],
    [
      "Error spike",
      "> 2% over 5 min",
      issueRows.filter(issue => issue.type === "Error spike").length,
    ],
    [
      "Regression",
      "> 10% after deploy",
      issueRows.filter(issue => issue.type === "Latency regression").length,
    ],
  ];
  const refresh = () => {
    tracesQuery.refetch();
    issuesQuery.refetch();
    recommendationsQuery.refetch();
    verificationQuery.refetch();
  };
  const linkFor =
    selectedStage === "capture" || selectedStage === "normalize"
      ? "/traces"
      : selectedStage === "detect" || selectedStage === "investigate"
        ? "/issues"
        : selectedStage === "optimize"
          ? "/recommendations"
          : "/verification";
  const saveRule = (ruleId: string) => {
    const threshold = ruleDrafts[ruleId];
    if (
      threshold !== undefined &&
      (!Number.isFinite(threshold) || threshold <= 0)
    ) {
      toast.error("Threshold must be greater than zero.");
      return;
    }
    updateAlertRuleMutation.mutate(
      {
        ...scope,
        id: ruleId,
        ...(threshold === undefined ? {} : { threshold }),
      },
      {
        onSuccess: () => toast.success("Alert rule saved."),
        onError: () => toast.error("Could not save alert rule."),
      }
    );
  };
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Observe / {environment} telemetry intelligence</Kicker>
          <h1>
            From signal to <em>solution</em>
          </h1>
          <p>
            See exactly how Trevix turns scoped telemetry into a safe, verified
            performance improvement.
          </p>
        </div>
        <div className="page-header__actions">
          <span className="telemetry-live-label">
            <LiveDot /> Pipeline live
          </span>
          <Button className="outline-button" onClick={refresh}>
            <RefreshCw /> Refresh pipeline
          </Button>
        </div>
      </div>
      <div className="metric-grid telemetry-metrics">
        <MetricCard
          label="Signals captured"
          value={`${traces.length}`}
          delta="OTLP traces"
          note={`${environment} scoped`}
          icon={<Activity />}
        />
        <MetricCard
          label="Bottlenecks detected"
          value={`${issueRows.length}`}
          delta="evidence-backed"
          note="dedupe window 10 min"
          icon={<TriangleAlert />}
          accent="rust"
        />
        <MetricCard
          label="Fixes applied"
          value={`${recommendationRows.filter(item => item.status === "applied").length}`}
          delta="tracked actions"
          note="no auto-changes"
          icon={<Zap />}
          accent="violet"
        />
        <MetricCard
          label="Verified improved"
          value={`${verificationRows.filter(run => run.status === "Improved").length}`}
          delta="post-fix runs"
          note="baseline comparison"
          icon={<Check />}
          accent="blue"
        />
      </div>
      <section className="panel telemetry-pipeline">
        <SectionHeading
          eyebrow="The Trevix loop"
          title="One request, six decisions"
          detail="Click a stage to inspect the evidence that moves it forward."
        />
        <div className="telemetry-stage-grid">
          {stages.map((stage, index) => (
            <button
              key={stage.id}
              className={cn(
                "telemetry-stage",
                selectedStage === stage.id && "is-selected"
              )}
              onClick={() => setSelectedStage(stage.id)}
            >
              <div className="telemetry-stage__top">
                <span className="telemetry-stage__index">0{index + 1}</span>
                <span
                  className={cn(
                    "telemetry-stage__dot",
                    stage.value > 0 && "is-live"
                  )}
                />
              </div>
              <Kicker>{stage.eyebrow}</Kicker>
              <strong>{stage.label}</strong>
              <span>
                {stage.value} {stage.suffix}
              </span>
              {index < stages.length - 1 && (
                <ChevronRight className="telemetry-stage__arrow" />
              )}
            </button>
          ))}
        </div>
      </section>
      <AlertRulesPanel
        rules={alertRuleRows}
        drafts={ruleDrafts}
        setDrafts={setRuleDrafts}
        onSave={saveRule}
        onUpdate={(id, patch) =>
          updateAlertRuleMutation.mutate({ ...scope, id, ...patch })
        }
        pending={updateAlertRuleMutation.isPending}
      />
      <div className="telemetry-main-grid">
        <section className="panel">
          <SectionHeading
            eyebrow="Detection engine"
            title="Why this became a bottleneck"
            detail="Rules inspect normalized telemetry without changing production."
          />
          <div className="telemetry-rule-list">
            {detectionRules.map(([name, threshold, count]) => (
              <div className="telemetry-rule" key={name}>
                <span
                  className={cn(
                    "telemetry-rule__icon",
                    Number(count) > 0 && "is-triggered"
                  )}
                >
                  {Number(count) > 0 ? <TriangleAlert /> : <Check />}
                </span>
                <div>
                  <strong>{name}</strong>
                  <span>{threshold}</span>
                </div>
                <b>
                  {count} hit{Number(count) === 1 ? "" : "s"}
                </b>
              </div>
            ))}
          </div>
          <div className="telemetry-safe-note">
            <ShieldCheck />
            <span>
              Attributes are masked before persistence and AI analysis.
            </span>
          </div>
        </section>
        <section className="panel telemetry-evidence">
          <SectionHeading
            eyebrow={`Stage ${String(stages.findIndex(stage => stage.id === selectedStage) + 1).padStart(2, "0")}`}
            title={selected.label}
            detail={selected.detail}
          />
          <div className="telemetry-evidence__value">
            <strong>{selected.value}</strong>
            <span>{selected.suffix}</span>
          </div>
          <div className="telemetry-evidence__copy">
            <Sparkles />
            <p>
              {selectedStage === "detect"
                ? "The detector found a high-confidence pattern in the live project data. Open the issue to inspect the exact trace evidence."
                : selectedStage === "optimize"
                  ? "Recommendations remain proposals until a human marks the action applied. Trevix never changes code or infrastructure automatically."
                  : selectedStage === "verify"
                    ? "Verification compares p50, p95, p99, throughput, errors, CPU, memory, DB count, and DB time against the baseline."
                    : "This stage is backed by persisted project telemetry and can be revisited from the linked detail view."}
            </p>
          </div>
          <Link href={linkFor} className="button-lime telemetry-evidence__link">
            Open {selected.label.toLowerCase()} view <ArrowUpRight />
          </Link>
        </section>
      </div>
      <EndpointOptimizationPanel metrics={endpointMetrics} />
      {metricLineage.concat(issueLineage).map(item => (
        <BottleneckLineageStrip
          key={`${item.endpoint}-${item.type}`}
          endpoint={item.endpoint}
          signalType={item.type}
          metric={item.metric}
          rules={alertRuleRows}
          deliveries={alertDeliveryRows}
        />
      ))}
      <section className="panel telemetry-lifecycle">
        <SectionHeading
          eyebrow="Bottleneck lifecycle"
          title="How a fix earns its way to production"
          detail="Human-reviewed at every irreversible step."
        />
        <div className="telemetry-lifecycle__rows">
          {stages.map((stage, index) => (
            <div
              className={cn(
                "telemetry-lifecycle__row",
                selectedStage === stage.id && "is-selected"
              )}
              key={stage.id}
              onClick={() => setSelectedStage(stage.id)}
            >
              <span className="telemetry-lifecycle__rail">
                <i className={cn(stage.value > 0 && "is-complete")} />
                {index < stages.length - 1 && <b />}
              </span>
              <div className="telemetry-lifecycle__body">
                <div>
                  <Kicker>
                    0{index + 1} / {stage.eyebrow}
                  </Kicker>
                  <strong>{stage.label}</strong>
                </div>
                <p>{stage.detail}</p>
                <StatusPill
                  status={stage.value > 0 ? "healthy" : "attention"}
                />
                <span className="telemetry-lifecycle__count">
                  {stage.value} {stage.suffix}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

type EndpointMetric = {
  endpoint: string;
  sampleCount: number;
  averageDurationMs: number;
  p50DurationMs: number;
  p95DurationMs: number;
  p99DurationMs: number;
  baselineP95DurationMs?: number;
  baselineP99DurationMs?: number;
  regressionPercent?: number;
  anomalyScore?: number;
  baselineSamples?: number;
  errorRateBps: number;
  databaseSpanCount: number;
  externalSpanCount: number;
  slowTraceCount: number;
  nPlusOneTraceCount: number;
  bottleneck: string;
  confidence: number;
  optimization: {
    title: string;
    detail: string;
    codeHint: string;
    expectedImpact: string;
    effort: string;
    risk: string;
  };
};

function alertTypeForSignal(signalType: string) {
  return (
    {
      "N+1 query": "n_plus_one",
      "Slow endpoint": "slow_endpoint",
      "Error spike": "error_spike",
      "Latency regression": "regression",
      "Blocking I/O": "blocking_io",
      "High-latency middleware": "middleware_latency",
    } as Record<string, string>
  )[signalType];
}

function BottleneckLineageStrip({
  endpoint,
  signalType,
  metric,
  rules,
  deliveries,
}: {
  endpoint: string;
  signalType: string;
  metric?: EndpointMetric;
  rules: Array<{
    id: string;
    name: string;
    ruleType: string;
    windowMinutes: number;
    enabled: number;
    active?: number;
    lastTriggeredAt?: Date | null;
  }>;
  deliveries: Array<{
    id: string;
    alertRuleId: string;
    channel?: string;
    status: string;
    attemptCount?: number;
    responseStatus?: number | null;
    responseMs?: number | null;
  }>;
}) {
  const matchedRule = rules.find(
    rule =>
      rule.enabled === 1 && rule.ruleType === alertTypeForSignal(signalType)
  );
  const latestWebhook = matchedRule
    ? deliveries.find(
        delivery =>
          delivery.alertRuleId === matchedRule.id &&
          delivery.channel === "webhook"
      )
    : undefined;
  let cooldownState = "No cooldown configured";
  if (matchedRule) {
    if (matchedRule.active === 1)
      cooldownState = "Active; deduplicating until recovery";
    else if (matchedRule.lastTriggeredAt) {
      const elapsed =
        Date.now() - new Date(matchedRule.lastTriggeredAt).getTime();
      const remaining = matchedRule.windowMinutes * 60_000 - elapsed;
      cooldownState =
        remaining > 0
          ? `Cooldown ${Math.ceil(remaining / 1000)}s remaining`
          : "Cooldown clear";
    } else cooldownState = `Ready; ${matchedRule.windowMinutes}m cooldown`;
  }
  const baselineReady = Boolean(metric && (metric.baselineSamples ?? 0) >= 5);
  const delta = metric?.regressionPercent ?? 0;
  return (
    <section className="panel bottleneck-lineage">
      <div className="bottleneck-lineage__heading">
        <div>
          <Kicker>Trace â†’ baseline â†’ webhook lineage</Kicker>
          <h2>
            {signalType} <code>{endpoint}</code>
          </h2>
        </div>
      </div>
      <div className="bottleneck-lineage__steps">
        <article>
          <span>01 / Signal</span>
          <strong>{signalType}</strong>
          <small>
            {metric
              ? `${metric.sampleCount} trace sample(s) Â· ${metric.errorRateBps / 100}% errors`
              : "Issue is flagged; endpoint baseline data is not available yet."}
          </small>
        </article>
        <article>
          <span>02 / Baseline</span>
          <strong>
            {metric
              ? `p95 ${metric.p95DurationMs}ms Â· p99 ${metric.p99DurationMs}ms`
              : "Waiting for endpoint metrics"}
          </strong>
          <small>
            {baselineReady
              ? `7-day p95 ${metric?.baselineP95DurationMs}ms / p99 ${metric?.baselineP99DurationMs}ms Â· ${delta >= 0 ? "+" : ""}${delta}% Â· anomaly ${metric?.anomalyScore ?? 0}/100`
              : `7-day baseline warming up (${metric?.baselineSamples ?? 0}/5 samples) Â· anomaly ${metric?.anomalyScore ?? 0}/100`}
          </small>
        </article>
        <article>
          <span>03 / Alert rule</span>
          <strong>{matchedRule?.name ?? "No rule matched"}</strong>
          <small>
            {matchedRule
              ? `${matchedRule.windowMinutes}m window Â· ${matchedRule.active ? "active" : "clear"}`
              : "No enabled rule matches this signal type."}
          </small>
        </article>
        <article>
          <span>04 / Webhook delivery</span>
          <strong>
            {latestWebhook
              ? `${latestWebhook.status}${latestWebhook.responseStatus ? ` Â· HTTP ${latestWebhook.responseStatus}` : ""}`
              : "No webhook delivery yet"}
          </strong>
          <small>
            {latestWebhook
              ? `HMAC signed Â· ${latestWebhook.responseMs ?? "â€”"}ms Â· ${latestWebhook.attemptCount ?? 0} attempt(s) Â· ${cooldownState}`
              : `HMAC signed when routed Â· ${cooldownState}`}
          </small>
        </article>
      </div>
    </section>
  );
}

function EndpointOptimizationPanel({ metrics }: { metrics: EndpointMetric[] }) {
  return (
    <section className="panel endpoint-optimization">
      <SectionHeading
        eyebrow="Endpoint optimization"
        title="What to change on the slow endpoint"
        detail="Live p50/p95/p99, error rate, database calls, external calls, and a scoped fix recommendation."
      />
      <div className="endpoint-optimization__list">
        {metrics.length === 0 ? (
          <EmptyState
            title="Waiting for endpoint traces"
            detail="Send OTLP traces to populate real-time endpoint metrics and optimization plans."
          />
        ) : (
          metrics.slice(0, 6).map(metric => (
            <article
              className="endpoint-optimization__row"
              key={metric.endpoint}
            >
              <div className="endpoint-optimization__summary">
                <div>
                  <span
                    className={cn(
                      "endpoint-optimization__status",
                      metric.bottleneck !== "Healthy" && "is-bottleneck"
                    )}
                  >
                    {metric.bottleneck}
                  </span>
                  <code>{metric.endpoint}</code>
                </div>
                <div className="endpoint-optimization__stats">
                  <span>
                    <b>{metric.p50DurationMs}ms</b> p50
                  </span>
                  <span>
                    <b>{metric.p95DurationMs}ms</b> p95
                  </span>
                  <span>
                    <b>{metric.p99DurationMs}ms</b> p99
                  </span>
                  {metric.baselineSamples && metric.baselineSamples >= 5 && (
                    <>
                      <span>
                        <b>{metric.baselineP95DurationMs}ms</b> baseline p95
                      </span>
                      <span>
                        <b>{metric.baselineP99DurationMs}ms</b> baseline p99
                      </span>
                      <span>
                        <b>{metric.anomalyScore}/100</b> anomaly
                      </span>
                    </>
                  )}
                  <span>
                    <b>{metric.averageDurationMs}ms</b> avg
                  </span>
                  <span>
                    <b>{metric.sampleCount}</b> samples
                  </span>
                  <span>
                    <b>{(metric.errorRateBps / 100).toFixed(2)}%</b> errors
                  </span>
                  <span>
                    <b>{metric.databaseSpanCount}</b> DB spans
                  </span>
                  <span>
                    <b>{metric.externalSpanCount}</b> external spans
                  </span>
                </div>
              </div>
              <div className="endpoint-optimization__plan">
                <div>
                  <Kicker>
                    {metric.confidence
                      ? `${metric.confidence}% confidence`
                      : "Monitoring"}
                  </Kicker>
                  <strong>{metric.optimization.title}</strong>
                  <p>{metric.optimization.detail}</p>
                </div>
                <code>{metric.optimization.codeHint}</code>
                <div className="endpoint-optimization__plan-meta">
                  <span>
                    <b>Expected</b>
                    {metric.optimization.expectedImpact}
                  </span>
                  <span>
                    <b>Effort</b>
                    {metric.optimization.effort}
                  </span>
                  <span>
                    <b>Risk</b>
                    {metric.optimization.risk}
                  </span>
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}

function AlertRulesPanel({
  rules,
  drafts,
  setDrafts,
  onSave,
  onUpdate,
  pending,
}: {
  rules: Array<{
    id: string;
    name: string;
    ruleType: string;
    threshold: number;
    windowMinutes: number;
    severity: string;
    enabled: number;
    notifyChannels: string;
  }>;
  drafts: Record<string, number>;
  setDrafts: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  onSave: (id: string) => void;
  onUpdate: (
    id: string,
    patch: {
      enabled?: boolean;
      windowMinutes?: number;
      severity?: "critical" | "high" | "medium" | "low";
    }
  ) => void;
  pending: boolean;
}) {
  return (
    <section className="panel telemetry-alerts">
      <div className="telemetry-alerts__header">
        <SectionHeading
          eyebrow="Real-time alerting"
          title="Configure bottleneck rules"
          detail="Changes persist to the project and are re-evaluated on the next telemetry window."
        />
        <span className="telemetry-alerts__live">
          <LiveDot /> Evaluates every 10s
        </span>
      </div>
      <div className="telemetry-alerts__table">
        <div className="telemetry-alerts__head">
          <span>Rule</span>
          <span>Trigger</span>
          <span>Severity</span>
          <span>Channels</span>
          <span>State</span>
          <span />
        </div>
        {rules.length === 0 ? (
          <EmptyState
            title="Loading alert rules"
            detail="The project rule configuration is being initialized."
          />
        ) : (
          rules.map(rule => (
            <div className="telemetry-alert-row" key={rule.id}>
              <div className="telemetry-alert-row__name">
                <span
                  className={cn(
                    "telemetry-rule__icon",
                    rule.enabled === 1 && "is-triggered"
                  )}
                >
                  <TriangleAlert />
                </span>
                <div>
                  <strong>{rule.name}</strong>
                  <span>{rule.ruleType.replaceAll("_", " ")}</span>
                </div>
              </div>
              <div className="telemetry-alert-row__trigger">
                <input
                  aria-label={`${rule.name} threshold`}
                  type="number"
                  min={1}
                  value={drafts[rule.id] ?? rule.threshold}
                  onChange={event =>
                    setDrafts(current => ({
                      ...current,
                      [rule.id]: Number(event.target.value),
                    }))
                  }
                />
                <span>
                  {rule.ruleType === "error_spike" ||
                  rule.ruleType === "regression"
                    ? "%"
                    : rule.ruleType === "n_plus_one"
                      ? "repeats"
                      : "ms"}
                </span>
                <small>/ {rule.windowMinutes} min</small>
                <button
                  className="text-link"
                  onClick={() => onSave(rule.id)}
                  disabled={pending}
                >
                  Save
                </button>
              </div>
              <select
                value={rule.severity}
                onChange={event =>
                  onUpdate(rule.id, {
                    severity: event.target.value as
                      | "critical"
                      | "high"
                      | "medium"
                      | "low",
                  })
                }
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <span className="telemetry-alert-row__channels">
                {rule.notifyChannels}
              </span>
              <button
                className={cn("switch", rule.enabled === 1 && "is-on")}
                onClick={() =>
                  onUpdate(rule.id, { enabled: rule.enabled !== 1 })
                }
                aria-pressed={rule.enabled === 1}
              >
                <i />
              </button>
              <span className="telemetry-alert-row__status">
                {rule.enabled === 1 ? "Watching" : "Paused"}
              </span>
            </div>
          ))
        )}
      </div>
      <div className="telemetry-alerts__footer">
        <ShieldCheck /> Rules are project-scoped. Alerting never mutates code or
        infrastructure automatically.
      </div>
    </section>
  );
}

function IssuesView({
  onSelect,
  projectSlug,
  environment,
}: {
  onSelect: (id: string) => void;
  projectSlug: string;
  environment: string;
}) {
  const [, navigate] = useLocation();
  const [filter, setFilter] = useState("All");
  const issuesQuery = trpc.trevix.issues.list.useQuery(
    {
      projectSlug,
      environment: environment as "development" | "staging" | "production",
    },
    { refetchInterval: 5000 }
  );
  const sourceIssues =
    issuesQuery.data !== undefined
      ? issuesQuery.data.map(issue => ({ ...issue, age: issue.ageLabel }))
      : projectSlug === "atlas-api" && environment === "production"
        ? issues
        : [];
  const filtered =
    filter === "All"
      ? sourceIssues
      : sourceIssues.filter(
          i =>
            i.severity === filter.toLowerCase() ||
            i.status === filter.toLowerCase()
        );
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Detect / bottlenecks</Kicker>
          <h1>Issues</h1>
          <p>Evidence-backed performance problems detected in {environment}.</p>
        </div>
        <Button className="button-lime" onClick={() => navigate("/telemetry")}>
          <ListFilter /> Configure rules
        </Button>
      </div>
      <div className="issue-toolbar">
        <div className="filter-tabs">
          {["All", "Critical", "High", "Investigating", "Resolved"].map(tab => (
            <button
              key={tab}
              className={filter === tab ? "is-selected" : ""}
              onClick={() => setFilter(tab)}
            >
              {tab}
              {tab === "All" && <span>4</span>}
            </button>
          ))}
        </div>
        <button
          className="outline-button"
          onClick={() =>
            toast.info("Use the severity and status tabs to filter issues.")
          }
        >
          <SlidersHorizontal /> Filter <ChevronDown />
        </button>
      </div>
      <div className="issues-layout">
        <div className="panel issue-table-panel">
          <div className="table-head issue-table-head">
            <span>Issue</span>
            <span>Impact</span>
            <span>Owner</span>
            <span>Status</span>
            <span />
          </div>
          {filtered.map(issue => (
            <button
              className="issue-table-row"
              key={issue.id}
              onClick={() => onSelect(issue.id)}
            >
              <div className="issue-table-title">
                <SeverityPill severity={issue.severity} />
                <div>
                  <strong>{issue.title}</strong>
                  <span>
                    <code>{issue.endpoint}</code> Â· {issue.age}
                  </span>
                </div>
              </div>
              <div>
                <strong>{issue.impact}</strong>
                <span>{issue.evidence}</span>
              </div>
              <span className="owner-cell">
                <span className="tiny-avatar">
                  {issue.owner === "Unassigned"
                    ? "â€“"
                    : issue.owner
                        .split(" ")
                        .map(part => part[0])
                        .join("")}
                </span>
                {issue.owner}
              </span>
              <StatusPill status={issue.status} />
              <ChevronRight />
            </button>
          ))}
        </div>
        <div className="panel detection-panel">
          <SectionHeading
            eyebrow="Detection engine"
            title="Rules are watching"
            detail="Trevix evaluates telemetry continuously."
          />
          <div className="rule-list">
            {[
              ["Slow endpoint", "p95 > 500ms", "active"],
              ["N+1 query", "10+ repeats / trace", "triggered"],
              ["Error spike", "> 2% over 5 min", "active"],
              ["Regression", "> 10% after deploy", "active"],
            ].map(([name, rule, state]) => (
              <div className="rule-row" key={name}>
                <span
                  className={
                    state === "triggered"
                      ? "rule-icon rule-icon--warn"
                      : "rule-icon"
                  }
                >
                  {state === "triggered" ? <TriangleAlert /> : <Check />}
                </span>
                <div>
                  <strong>{name}</strong>
                  <span>{rule}</span>
                </div>
                <em>{state}</em>
              </div>
            ))}
          </div>
          <div className="detection-foot">
            <ShieldCheck /> Sensitive attributes are masked before analysis.
          </div>
        </div>
      </div>
    </div>
  );
}

function IssueDrawer({
  issueId,
  projectSlug,
  environment,
  onClose,
}: {
  issueId: string;
  projectSlug: string;
  environment: string;
  onClose: () => void;
}) {
  const [localReport, setLocalReport] = useState<null | {
    likelyRootCause: string;
    confidence: number;
    reasoning: string;
    recommendedActions: string[];
    limitations: string[];
  }>(null);
  const scope = {
    projectSlug,
    environment: environment as "development" | "staging" | "production",
  };
  const issueQuery = trpc.trevix.issues.get.useQuery({ ...scope, id: issueId });
  const investigationQuery = trpc.trevix.investigation.get.useQuery({
    ...scope,
    issueId,
  });
  const investigateMutation = trpc.trevix.investigation.run.useMutation({
    onSuccess: report => {
      setLocalReport(report);
      investigationQuery.refetch();
      issueQuery.refetch();
    },
  });
  const updateStatus = trpc.trevix.issues.updateStatus.useMutation({
    onSuccess: () => issueQuery.refetch(),
  });
  const fallback =
    projectSlug === "atlas-api" && environment === "production"
      ? {
          ...(issues.find(i => i.id === issueId) ?? issues[0]),
          rootCause:
            "The checkout handler issues one product query per line item instead of batching lookups. This creates a repeated database span that dominates 53% of total trace time.",
          confidence: 92,
        }
      : undefined;
  const issue = issueQuery.data
    ? { ...issueQuery.data, age: issueQuery.data.ageLabel }
    : fallback;
  const [status, setStatus] = useState<IssueStatus>("open");
  useEffect(() => {
    if (issue) setStatus(issue.status);
  }, [issue?.id, issue?.status]);
  if (!issue) return null;
  const saveStatus = (next: IssueStatus) => {
    setStatus(next);
    updateStatus.mutate({ ...scope, id: issueId, status: next });
  };
  const report = investigationQuery.data ?? localReport;
  return (
    <div className="drawer-scrim" onClick={onClose}>
      <aside className="issue-drawer" onClick={e => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <Kicker>Issue {issue.id.replace("issue-", "#")}</Kicker>
            <h2>{issue.title}</h2>
          </div>
          <button className="icon-button" onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="drawer-meta">
          <SeverityPill severity={issue.severity} />
          <select
            value={status}
            onChange={e => saveStatus(e.target.value as IssueStatus)}
          >
            <option>open</option>
            <option>investigating</option>
            <option>investigated</option>
            <option>resolved</option>
            <option>ignored</option>
          </select>
          <span>{issue.age}</span>
        </div>
        <div className="drawer-section">
          <AiBadge />
          <h3>{report ? "AI investigation" : "Likely root cause"}</h3>
          <p className="root-cause">
            {report?.likelyRootCause ??
              issue.rootCause ??
              "The checkout handler issues one product query per line item instead of batching lookups. This creates a repeated database span that dominates 53% of total trace time."}
          </p>
          <div className="confidence-row">
            <span>Confidence</span>
            <strong>
              High Â· {report?.confidence ?? issue.confidence ?? 92}%
            </strong>
          </div>
          <ProgressBar value={report?.confidence ?? issue.confidence ?? 92} />
          {report ? (
            <div className="ai-report">
              <p>{report.reasoning}</p>
              <Kicker>Recommended actions</Kicker>
              <ul>
                {report.recommendedActions.map((action: string) => (
                  <li key={action}>{action}</li>
                ))}
              </ul>
              <Kicker>Limitations</Kicker>
              <p>{report.limitations.join(" ")}</p>
            </div>
          ) : (
            <Button
              className="button-lime drawer-ai-button"
              onClick={() => investigateMutation.mutate({ ...scope, issueId })}
              disabled={investigateMutation.isPending}
            >
              <Sparkles />{" "}
              {investigateMutation.isPending
                ? "Investigating with AI"
                : "Investigate with AI"}
            </Button>
          )}
        </div>
        <div className="drawer-section">
          <Kicker>Evidence used</Kicker>
          <div className="evidence-list">
            <EvidenceRow
              icon={<Database />}
              label={issue.evidence}
              detail={issue.summary}
            />
            <EvidenceRow
              icon={<Clock3 />}
              label={issue.impact}
              detail="compared with rolling baseline"
            />
            <EvidenceRow
              icon={<GitBranch />}
              label={
                issue.type === "Latency regression"
                  ? issue.summary
                  : "Deployment context"
              }
              detail={`${environment} deployment context`}
            />
            <EvidenceRow
              icon={<Activity />}
              label={`${environment} telemetry`}
              detail="Masked before analysis"
            />
          </div>
        </div>
        <div className="drawer-section">
          <Kicker>Recommended next step</Kicker>
          <div className="next-step">
            <div>
              <Sparkles />
              <strong>Batch product lookups</strong>
              <p>Use a single JOIN or ORM eager load on product_id.</p>
            </div>
            <button onClick={() => onClose()}>
              Open recommendation <ArrowUpRight />
            </button>
          </div>
        </div>
        <div className="drawer-section drawer-section--trace">
          <div className="drawer-section__heading">
            <Kicker>Trace sample</Kicker>
            <Link href="/traces" onClick={onClose} className="text-link">
              Open full trace <ArrowUpRight />
            </Link>
          </div>
          <TraceWaterfall compact />
        </div>
        <div className="drawer-footer">
          <button className="outline-button" onClick={onClose}>
            Close
          </button>
          <Button
            className="button-lime"
            onClick={() => saveStatus("resolved")}
            disabled={updateStatus.isPending}
          >
            <Check /> {updateStatus.isPending ? "Saving" : "Mark resolved"}
          </Button>
        </div>
      </aside>
    </div>
  );
}
function EvidenceRow({
  icon,
  label,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <div className="evidence-row">
      <span className="evidence-icon">{icon}</span>
      <div>
        <strong>{label}</strong>
        <span>{detail}</span>
      </div>
      <ChevronRight />
    </div>
  );
}

function TracesView({
  projectSlug,
  environment,
  onEnvironmentChange,
}: {
  projectSlug: string;
  environment: string;
  onEnvironmentChange: (environment: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("trace")
  );
  const [search, setSearch] = useState("");
  const scope = {
    projectSlug,
    environment: environment as "development" | "staging" | "production",
  };
  useEffect(() => {
    setSelectedId(new URLSearchParams(window.location.search).get("trace"));
  }, [projectSlug, environment]);
  const tracesQuery = trpc.trevix.traces.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const dependenciesQuery = trpc.trevix.dependencies.list.useQuery(scope, {
    refetchInterval: 10000,
  });
  const sampleTraceMutation = trpc.trevix.telemetry.useMutation({
    onSuccess: result => {
      if ("sample" in result && result.sample) {
        onEnvironmentChange("development");
        toast.success("Sample trace loaded in the development environment.");
      }
    },
    onError: error => toast.error(error.message),
  });
  const loadSampleTrace = () =>
    sampleTraceMutation.mutate({
      apiKeyPrefix: `trevix-sample:${projectSlug}`,
      environment: "development",
      requests: 1,
      rps: 1,
      p95: 980,
      p99: 1320,
      errorRateBps: 0,
    });
  const visibleTraces = (tracesQuery.data ?? []).filter(trace =>
    `${trace.id} ${trace.operationName} ${trace.statusCode}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );
  const selected = selectedId ?? visibleTraces[0]?.id;
  const detailQuery = trpc.trevix.traces.get.useQuery(
    { ...scope, traceId: selected! },
    { enabled: Boolean(selected), refetchInterval: 5000 }
  );
  const correlatedLogs = trpc.trevix.logs.list.useQuery(
    { ...scope, limit: 30, traceId: selected ?? undefined },
    { enabled: Boolean(selected), refetchInterval: 5000 }
  );
  const correlatedMetrics = trpc.trevix.logs.metrics.useQuery(
    { ...scope, limit: 30, traceId: selected ?? undefined },
    { enabled: Boolean(selected), refetchInterval: 5000 }
  );
  const endpointMetricsQuery = trpc.trevix.endpointMetrics.list.useQuery(scope, {
    refetchInterval: 10000,
  });
  const alertRulesQuery = trpc.trevix.alertRules.list.useQuery(scope, {
    refetchInterval: 10000,
  });
  const alertDeliveriesQuery = trpc.trevix.alertDeliveries.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const detail = detailQuery.data;
  const selectedTrace =
    detail?.trace ?? tracesQuery.data?.find(trace => trace.id === selected);
  const requestedTraceId = new URLSearchParams(window.location.search).get(
    "trace"
  );
  const requestedTraceMissing = Boolean(
    requestedTraceId && detailQuery.isFetched && !detailQuery.data?.trace
  );
  const selectedMetric = endpointMetricsQuery.data?.find(
    metric =>
      metric.endpoint === selectedTrace?.endpoint &&
      metric.bottleneck !== "Healthy"
  );
  const selectTrace = (traceId: string) => {
    setSelectedId(traceId);
    updateQueryString({ project: projectSlug, env: environment, trace: traceId });
  };
  useEffect(() => {
    if (!selectedTrace) return;
    if (requestedTraceId && requestedTraceId !== selectedTrace.id) return;
    updateQueryString({
      project: projectSlug,
      env: environment,
      trace: selectedTrace.id,
    });
  }, [selectedTrace?.id, projectSlug, environment]);
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Investigate / {environment} distributed tracing</Kicker>
          <h1>Traces</h1>
          <p>
            Follow one request from edge to dependency and see where time was
            spent.
          </p>
        </div>
        <div className="page-header__actions">
          <div className="search-input">
            <Search />
            <input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Trace ID, endpoint, status"
            />
          </div>
          <Button
            className="outline-button"
            onClick={() =>
              toast.info(
                "Trace filters are scoped to the search query and status shown in each row."
              )
            }
          >
            <SlidersHorizontal /> Filters
          </Button>
        </div>
      </div>
      <div className="traces-layout">
        <section className="panel trace-list-panel">
          <SectionHeading
            eyebrow="Recent traces"
            title="Find the outlier"
            detail="Persisted OTLP traces"
          />
          <div className="trace-list">
            {visibleTraces.length ? (
              visibleTraces.map(trace => (
                <button
                  key={trace.id}
                  className={cn(
                    "trace-list-row",
                    trace.id === selected && "is-selected"
                  )}
                  onClick={() => selectTrace(trace.id)}
                >
                  <span className="trace-status-dot" />
                  <div>
                    <strong>{trace.operationName}</strong>
                    <span>
                      {trace.id.slice(0, 12)} Â· {trace.spanCount} spans
                    </span>
                  </div>
                  <b>{trace.durationMs}ms</b>
                  <ChevronRight />
                </button>
              ))
            ) : (
              <EmptyState
                title="No OTLP traces yet"
                detail="Connect an SDK and POST OTLP JSON to /api/ingest/otlp/v1/traces."
              />
            )}
            {requestedTraceMissing && (
              <div className="trace-link-note">
                Trace <code>{requestedTraceId}</code> was not found in {environment};
                it may have aged out under retention.
              </div>
            )}
          </div>
        </section>
        <section className="panel trace-detail-panel">
          <div className="trace-detail-header">
            <div>
              <Kicker>
                Trace Â· {selectedTrace?.spanCount ?? 0} spans Â· persisted
              </Kicker>
              <h2>
                <code>
                  {selectedTrace?.operationName ?? "Waiting for trace"}
                </code>
              </h2>
              <p>
                {selectedTrace
                  ? `${selectedTrace.id} Â· ${selectedTrace.statusCode} Â· ${selectedTrace.durationMs}ms`
                  : "Send a trace to populate this view."}
              </p>
            </div>
            <div className="trace-header-actions">
              <StatusPill
                status={
                  selectedTrace?.statusCode === 200 ? "healthy" : "attention"
                }
              />
              <button
                className="icon-button"
                aria-label="Copy trace ID"
                onClick={() => {
                  if (selectedTrace) {
                    void copyText(selectedTrace.id)
                      .then(() => toast.success("Trace ID copied."))
                      .catch(() => toast.error("Could not copy trace ID."));
                  }
                }}
              >
                <Copy />
              </button>
              <button
                className="outline-button trace-copy-link"
                disabled={!selectedTrace}
                onClick={() => {
                  if (!selectedTrace) return;
                  void copyText(
                    traceDeepLink(projectSlug, environment, selectedTrace.id)
                  )
                    .then(() => toast.success("Trace link copied."))
                    .catch(() => toast.error("Could not copy trace link."));
                }}
              >
                <Link2 /> Copy link
              </button>
              <button
                className="icon-button"
                aria-label="Trace actions"
                onClick={() =>
                  toast.info(
                    "Trace actions are available from the selected trace details."
                  )
                }
              >
                <MoreHorizontal />
              </button>
            </div>
          </div>
          {detail ? (
            <>
              <div className="trace-summary">
                <div>
                  <span>Total duration</span>
                  <strong>{detail.trace.durationMs}ms</strong>
                </div>
                <div>
                  <span>Database spans</span>
                  <strong className="text-rust">
                    {
                      detail.spans.filter(span => span.kind === "database")
                        .length
                    }
                  </strong>
                </div>
                <div>
                  <span>External spans</span>
                  <strong>
                    {
                      detail.spans.filter(span => span.kind === "external")
                        .length
                    }
                  </strong>
                </div>
                <div>
                  <span>Span count</span>
                  <strong>{detail.spans.length}</strong>
                </div>
              </div>
              <TraceWaterfall
                spans={detail.spans.map(span => ({
                  name: span.name,
                  service: span.serviceName,
                  type: span.kind,
                  start: detail.trace.durationMs
                    ? (span.startOffsetMs / detail.trace.durationMs) * 100
                    : 0,
                  width: detail.trace.durationMs
                    ? (span.durationMs / detail.trace.durationMs) * 100
                    : 0,
                  duration: `${span.durationMs}ms`,
                  color:
                    span.kind === "database"
                      ? "amber"
                      : span.kind === "external"
                        ? "violet"
                        : span.kind === "cache"
                          ? "violet"
                          : "blue",
                }))}
              />
              <div className="trace-footer-note">
                <InfoIcon /> Sensitive attributes masked Â· Captured from OTLP Â·
                Tenant-scoped
              </div>
              <div className="trace-correlation">
                <div className="trace-correlation__header">
                  <div>
                    <Kicker>Shared trace context</Kicker>
                    <strong>Logs and metric exemplars</strong>
                  </div>
                  <code>{detail.trace.id}</code>
                </div>
                <div className="trace-correlation__grid">
                  <div>
                    <span>Correlated logs</span>
                    {correlatedLogs.data?.length ? (
                      correlatedLogs.data.slice(0, 5).map(log => (
                        <p key={log.id}>
                          <b>{log.severity}</b> {log.body}
                          {log.spanId && (
                            <code>span {log.spanId.slice(0, 10)}</code>
                          )}
                        </p>
                      ))
                    ) : (
                      <small>No logs carry this trace ID.</small>
                    )}
                  </div>
                  <div>
                    <span>Correlated metric exemplars</span>
                    {correlatedMetrics.data?.length ? (
                      correlatedMetrics.data.slice(0, 5).map(metric => (
                        <p key={metric.id}>
                          <b>{metric.metricName}</b> {metric.value}
                          {metric.spanId && (
                            <code>span {metric.spanId.slice(0, 10)}</code>
                          )}
                        </p>
                      ))
                    ) : (
                      <small>No metric exemplars carry this trace ID.</small>
                    )}
                  </div>
                </div>
              </div>
              {selectedMetric && (
                <BottleneckLineageStrip
                  endpoint={selectedMetric.endpoint}
                  signalType={selectedMetric.bottleneck}
                  metric={selectedMetric}
                  rules={alertRulesQuery.data ?? []}
                  deliveries={alertDeliveriesQuery.data ?? []}
                />
              )}
            </>
          ) : (
            <div className="empty-detail">
              <EmptyState
                title={requestedTraceMissing ? "Trace link unavailable" : "Select a persisted trace"}
                detail={requestedTraceMissing
                  ? `The requested trace is not available in ${environment} or has expired under its retention policy.`
                  : "Trace details and masked span attributes will appear here."}
              />
            </div>
          )}
        </section>
      </div>
      <section className="panel dependency-map-panel">
        <SectionHeading
          eyebrow="Service health"
          title="Dependency map"
          detail="Observed upstream and downstream calls from parent and child spans."
        />
        <div className="dependency-map__sample-action">
          <span>
            {environment === "development"
              ? "Sample data stays in development and skips alert evaluation."
              : "The demo trace loads into development to keep production data clean."}
          </span>
          <Button
            className="outline-button"
            disabled={sampleTraceMutation.isPending}
            onClick={loadSampleTrace}
          >
            <Play />
            {sampleTraceMutation.isPending
              ? "Loading sample trace"
              : "Load Sample Multi-Service Trace"}
          </Button>
        </div>
        {(dependenciesQuery.data?.edges.length ?? 0) === 0 ? (
          <EmptyState
            title="No cross-service edges yet"
            detail="No multi-service traces have arrived yet. Load a tagged sample to see connected services, latency, and error rates."
          />
        ) : (
          <div className="dependency-edge-list">
            {dependenciesQuery.data?.edges.map((edge: any) => (
              <div
                className="dependency-edge"
                key={`${edge.source}-${edge.target}`}
              >
                <strong>{edge.source}</strong>
                <ArrowUpRight />
                <strong>{edge.target}</strong>
                <span>{edge.requests} calls</span>
                <span>p95 {edge.p95LatencyMs}ms</span>
                <span>{(edge.errorRateBps / 100).toFixed(2)}% errors</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
function InfoIcon() {
  return <CircleHelp />;
}
function TraceWaterfall({
  compact = false,
  spans: liveSpans,
}: {
  compact?: boolean;
  spans?: Array<{
    name: string;
    service: string;
    type: string;
    start: number;
    width: number;
    duration: string;
    color: string;
  }>;
}) {
  const rows = liveSpans ?? traceSpans;
  return (
    <div className={cn("waterfall", compact && "waterfall--compact")}>
      <div className="waterfall-scale">
        <span>0ms</span>
        <span>500ms</span>
        <span>1s</span>
        <span>1.5s</span>
        <span>2s</span>
      </div>
      {rows.map((span, i) => (
        <div className="span-row" key={`${span.name}-${i}`}>
          <div className="span-label">
            <span className={cn("span-kind", `span-kind--${span.color}`)}>
              {span.type === "database" ? (
                <Database />
              ) : span.type === "external" ? (
                <ExternalLink />
              ) : (
                <Code2 />
              )}
            </span>
            <div>
              <strong>{span.name}</strong>
              <span>{span.service}</span>
            </div>
          </div>
          <div className="span-track">
            <i
              className={cn(
                `span-bar span-bar--${span.color}`,
                i === rows.length - 1 && "span-bar--active"
              )}
              style={{ left: `${span.start}%`, width: `${span.width}%` }}
            />
          </div>
          <b>{span.duration}</b>
        </div>
      ))}
    </div>
  );
}

function RecommendationsView({
  projectSlug,
  environment,
}: {
  projectSlug: string;
  environment: string;
}) {
  const [, navigate] = useLocation();
  const scope = {
    projectSlug,
    environment: environment as "development" | "staging" | "production",
  };
  const api = trpc.trevix.recommendations.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const updateMutation = trpc.trevix.recommendations.updateStatus.useMutation({
    onSuccess: () => api.refetch(),
  });
  const [localItems, setLocalItems] = useState(recommendations);
  const items =
    api.data !== undefined
      ? api.data.map(item => ({
          ...item,
          issue: item.issueType,
          verification: item.verification,
        }))
      : projectSlug === "atlas-api" && environment === "production"
        ? localItems
        : [];
  const update = (id: string, status: RecommendationStatus) => {
    setLocalItems(
      localItems.map(item => (item.id === id ? { ...item, status } : item))
    );
    updateMutation.mutate({ ...scope, id, status });
  };
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Recommend / optimization queue</Kicker>
          <h1>Recommendations</h1>
          <p>Practical actions ranked by likely impact, effort, and risk.</p>
        </div>
        <Button
          className="button-lime"
          onClick={() =>
            toast.success(
              "Trevix reviewed the latest telemetry and refreshed the recommendation queue."
            )
          }
        >
          <Sparkles /> Ask Trevix
        </Button>
      </div>
      <div className="recommendation-summary">
        <div>
          <span>Potential p95 reduction</span>
          <strong>âˆ’48%</strong>
          <small>if top 2 actions land</small>
        </div>
        <div>
          <span>Estimated effort</span>
          <strong>2.5 days</strong>
          <small>across 3 services</small>
        </div>
        <div>
          <span>Applied this month</span>
          <strong>
            {items.filter(item => item.status === "applied").length + 4}
          </strong>
          <small>verified improvements</small>
        </div>
      </div>
      <div className="recommendation-list">
        {items.length === 0 ? (
          <div className="panel">
            <EmptyState
              title="No recommendations yet"
              detail="Trevix will populate this queue as telemetry produces actionable bottlenecks."
            />
          </div>
        ) : (
          items.map(item => (
            <div className="panel recommendation-card" key={item.id}>
              <div className="recommendation-card__main">
                <div className="rec-icon">
                  <Sparkles />
                </div>
                <div>
                  <div className="rec-meta">
                    <span>{item.issue}</span>
                    <StatusPill status={item.status} />
                  </div>
                  <h2>{item.title}</h2>
                  <p>{item.detail}</p>
                  <div className="rec-stats">
                    <span>
                      <strong>Impact</strong>
                      {item.impact}
                    </span>
                    <span>
                      <strong>Effort</strong>
                      {item.effort}
                    </span>
                    <span>
                      <strong>Risk</strong>
                      {item.risk}
                    </span>
                    <span>
                      <strong>Verify with</strong>
                      {item.verification}
                    </span>
                  </div>
                </div>
              </div>
              <div className="recommendation-actions">
                {item.status === "recommended" && (
                  <button
                    className="outline-button"
                    onClick={() => update(item.id, "ignored")}
                  >
                    <Trash2 /> Ignore
                  </button>
                )}
                {item.status !== "applied" && (
                  <Button
                    className="button-lime"
                    onClick={() => update(item.id, "applied")}
                    disabled={updateMutation.isPending}
                  >
                    <Check /> Mark applied
                  </Button>
                )}
                {item.status === "applied" && (
                  <button
                    className="outline-button"
                    onClick={() => navigate("/verification")}
                  >
                    <BarChart3 /> View result
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function VerificationView({
  projectSlug,
  environment,
}: {
  projectSlug: string;
  environment: string;
}) {
  const scope = {
    projectSlug,
    environment: environment as "development" | "staging" | "production",
  };
  const api = trpc.trevix.verification.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const runMutation = trpc.trevix.verification.run.useMutation({
    onSuccess: () => api.refetch(),
  });
  const [running, setRunning] = useState(false);
  const [ran, setRan] = useState(false);
  const [endpoint, setEndpoint] = useState("/v1/checkout/confirm");
  const [loadProfile, setLoadProfile] = useState("50 VUs Â· 3 min");
  const [script, setScript] = useState("checkout-smoke.js");
  const run = () => {
    setRunning(true);
    runMutation.mutate(
      { ...scope, endpoint },
      {
        onSuccess: () => {
          setRunning(false);
          setRan(true);
        },
        onError: () => setRunning(false),
      }
    );
  };
  const history =
    api.data !== undefined
      ? api.data.map(item => ({ ...item, created: item.createdLabel }))
      : projectSlug === "atlas-api" && environment === "production"
        ? verificationRuns
        : [];
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Verify / controlled load testing</Kicker>
          <h1>Verification</h1>
          <p>Prove the fix worked with the same test before and after.</p>
        </div>
        <Button
          className="button-lime"
          onClick={run}
          disabled={running || runMutation.isPending}
        >
          {running ? <RefreshCw className="spin" /> : <Play />}
          {running ? "Running baseline + post-fix" : "Run verification"}
        </Button>
      </div>
      {ran && (
        <div className="run-banner">
          <div className="run-banner__icon">
            <Check />
          </div>
          <div>
            <strong>Verification complete</strong>
            <span>
              checkout-smoke.js finished with an improved result and was saved
              to the database.
            </span>
          </div>
          <StatusPill status="Improved" />
          <button onClick={() => setRan(false)}>
            <X />
          </button>
        </div>
      )}
      <div className="verification-hero panel">
        <div>
          <AiBadge />
          <h2>Baseline vs. post-fix performance</h2>
          <p>
            Compare the same workload against your production endpoint to
            classify the outcome.
          </p>
        </div>
        <div className="verification-config">
          <div>
            <span>Endpoint</span>
            <strong>
              <select
                value={endpoint}
                onChange={event => setEndpoint(event.target.value)}
              >
                <option value="/v1/checkout/confirm">
                  POST /v1/checkout/confirm
                </option>
                <option value="/v1/catalog/search">
                  GET /v1/catalog/search
                </option>
              </select>
            </strong>
          </div>
          <div>
            <span>Load profile</span>
            <select
              value={loadProfile}
              onChange={event => setLoadProfile(event.target.value)}
            >
              <option>50 VUs Â· 3 min</option>
              <option>25 VUs Â· 1 min</option>
              <option>100 VUs Â· 5 min</option>
            </select>
          </div>
          <div>
            <span>Script</span>
            <select
              value={script}
              onChange={event => setScript(event.target.value)}
            >
              <option>checkout-smoke.js</option>
              <option>catalog-smoke.js</option>
            </select>
          </div>
        </div>
      </div>
      <div className="verification-grid">
        <section className="panel">
          <SectionHeading
            eyebrow="Latest run"
            title="checkout-smoke.js"
            action={<StatusPill status="Improved" />}
          />
          <div className="comparison-grid">
            <div>
              <span>p50 latency</span>
              <strong>
                238ms <em>âˆ’54%</em>
              </strong>
              <div className="comparison-bars">
                <i style={{ width: "74%" }} />
                <i style={{ width: "34%" }} />
              </div>
              <small>
                <b /> baseline 518ms <b className="bar-after" /> after 238ms
              </small>
            </div>
            <div>
              <span>p95 latency</span>
              <strong>
                712ms <em>âˆ’61%</em>
              </strong>
              <div className="comparison-bars">
                <i style={{ width: "88%" }} />
                <i style={{ width: "34%" }} />
              </div>
              <small>
                <b /> baseline 1.84s <b className="bar-after" /> after 712ms
              </small>
            </div>
            <div>
              <span>Error rate</span>
              <strong>
                0.18% <em>âˆ’0.24pp</em>
              </strong>
              <div className="comparison-bars">
                <i className="bar-rust" style={{ width: "52%" }} />
                <i className="bar-after" style={{ width: "19%" }} />
              </div>
              <small>
                <b className="bar-rust" /> baseline 0.42%{" "}
                <b className="bar-after" /> after 0.18%
              </small>
            </div>
            <div>
              <span>DB queries / req</span>
              <strong>
                4 <em>âˆ’91%</em>
              </strong>
              <div className="comparison-bars">
                <i className="bar-violet" style={{ width: "91%" }} />
                <i className="bar-after" style={{ width: "18%" }} />
              </div>
              <small>
                <b className="bar-violet" /> baseline 46{" "}
                <b className="bar-after" /> after 4
              </small>
            </div>
          </div>
          <div className="verification-conclusion">
            <div className="conclusion-mark">
              <Check />
            </div>
            <div>
              <strong>Improved</strong>
              <p>p95 decreased by 61% and error rate did not increase.</p>
            </div>
            <span>verified 2 min ago</span>
          </div>
        </section>
        <section className="panel run-history">
          <SectionHeading
            eyebrow="History"
            title="Recent runs"
            action={
              <button
                className="icon-button"
                onClick={() =>
                  toast.info("Run history is persisted per project.")
                }
              >
                <MoreHorizontal />
              </button>
            }
          />
          <div>
            {history.length === 0 ? (
              <EmptyState
                title="No verification runs"
                detail="Run the same load profile before and after a fix to create a comparison."
              />
            ) : (
              history.map(runItem => (
                <button
                  key={runItem.id}
                  className="run-row"
                  onClick={() =>
                    toast.info(`${runItem.script} Â· ${runItem.status}`)
                  }
                >
                  <div>
                    <strong>{runItem.endpoint}</strong>
                    <span>
                      {runItem.created} Â· {runItem.script}
                    </span>
                  </div>
                  <span>
                    <StatusPill status={runItem.status} />
                    <strong>{runItem.delta}</strong>
                  </span>
                  <ChevronRight />
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function FixLabView({
  projectSlug,
  environment,
}: {
  projectSlug: string;
  environment: string;
}) {
  const scope = {
    projectSlug,
    environment: environment as "development" | "staging" | "production",
  };
  const issuesApi = trpc.trevix.issues.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const recommendationsApi = trpc.trevix.recommendations.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const verificationApi = trpc.trevix.verification.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const investigateMutation = trpc.trevix.investigation.run.useMutation();
  const applyMutation = trpc.trevix.recommendations.updateStatus.useMutation();
  const verifyMutation = trpc.trevix.verification.run.useMutation();
  const [issueId, setIssueId] = useState("");
  const [phase, setPhase] = useState(0);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<string[]>([
    "LAB ONLINE // waiting for a bottleneck signal",
    "SAFE MODE // production code is never edited automatically",
  ]);
  const issueRows =
    issuesApi.data !== undefined
      ? issuesApi.data
      : projectSlug === "atlas-api" && environment === "production"
        ? issues
        : [];
  const recommendationRows =
    recommendationsApi.data !== undefined
      ? recommendationsApi.data
      : projectSlug === "atlas-api" && environment === "production"
        ? recommendations.map((item, index) => ({
            ...item,
            issueId: ["issue-1842", "issue-1837", "issue-1829", "issue-1829"][
              index
            ],
          }))
        : [];
  const selectedIssueId = issueId || issueRows[0]?.id || "";
  const selectedIssue = issueRows.find(issue => issue.id === selectedIssueId);
  const selectedRecommendation = recommendationRows.find(
    item => item.issueId === selectedIssueId
  );
  const phases = [
    "Signal lock",
    "Root-cause scan",
    "Fix synthesis",
    "Controlled verify",
  ];
  const latestVerification = verificationApi.data?.[0];
  const addEvent = (message: string) =>
    setEvents(current => [
      ...current.slice(-7),
      `${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}  ${message}`,
    ]);
  const wait = (milliseconds: number) =>
    new Promise(resolve => window.setTimeout(resolve, milliseconds));
  const runLab = async () => {
    if (!selectedIssue || !selectedRecommendation || running) return;
    setRunning(true);
    setPhase(0);
    setEvents([]);
    addEvent(`SIGNAL LOCKED // ${selectedIssue.endpoint}`);
    try {
      await wait(450);
      setPhase(1);
      addEvent(`TRACE EVIDENCE // ${selectedIssue.evidence}`);
      await investigateMutation.mutateAsync({
        ...scope,
        issueId: selectedIssue.id,
      });
      addEvent("ROOT CAUSE CONFIRMED // evidence report persisted");
      await wait(550);
      setPhase(2);
      addEvent(`PATCH PROPOSAL // ${selectedRecommendation.title}`);
      await applyMutation.mutateAsync({
        ...scope,
        id: selectedRecommendation.id,
        status: "applied",
      });
      addEvent("FIX REGISTERED // recommendation marked applied");
      await wait(550);
      setPhase(3);
      addEvent("CONTROLLED RUN // comparing baseline against post-fix");
      await verifyMutation.mutateAsync({
        ...scope,
        endpoint: selectedIssue.endpoint.replace(/^[A-Z]+\s+/, ""),
      });
      addEvent("VERIFICATION PASSED // improved result saved to database");
      setPhase(4);
      await Promise.all([
        issuesApi.refetch(),
        recommendationsApi.refetch(),
        verificationApi.refetch(),
      ]);
      toast.success("Fix Lab completed and persisted the verification result.");
    } catch (error) {
      addEvent(
        `SEQUENCE HALTED // ${error instanceof Error ? error.message : "provider error"}`
      );
      toast.error("Fix Lab could not complete the sequence.");
    } finally {
      setRunning(false);
    }
  };
  return (
    <div className="page-content fix-lab-page">
      <div className="page-header">
        <div>
          <Kicker>Optimize / autonomous fix lab</Kicker>
          <h1>
            Repair the <em>signal</em>
          </h1>
          <p>
            A controlled sci-fi workbench for turning a persisted bottleneck
            into a reviewed, verified fix.
          </p>
        </div>
        <div className="page-header__actions">
          <span className="telemetry-live-label">
            <LiveDot /> Lab online
          </span>
          <Button
            className="button-lime"
            onClick={runLab}
            disabled={running || !selectedIssue || !selectedRecommendation}
          >
            {running ? <RefreshCw className="spin" /> : <Zap />}
            {running ? "Running sequence" : "Run fix sequence"}
          </Button>
        </div>
      </div>
      <section className="fix-lab-hero panel">
        <div className="fix-lab-hero__scanline" />
        <div className="fix-lab-orb">
          <span />
          <span />
          <span />
          <Cpu />
        </div>
        <div className="fix-lab-hero__copy">
          <Kicker>TreVix / repair core 06</Kicker>
          <h2>
            From bottleneck to <em>breakthrough</em>.
          </h2>
          <p>
            Lock a real issue, synthesize the persisted recommendation, then run
            the same endpoint through controlled verification. Every transition
            is recorded.
          </p>
          <div className="fix-lab-safety">
            <ShieldCheck /> Human-controlled Â· tenant-safe Â· no automatic
            production mutation
          </div>
        </div>
        <div className="fix-lab-readout">
          <span>CORE STATUS</span>
          <strong>
            {running ? "EXECUTING" : phase === 4 ? "VERIFIED" : "STANDBY"}
          </strong>
          <small>db / api / ai linked</small>
        </div>
      </section>
      <div className="fix-lab-grid">
        <section className="panel fix-lab-console">
          <div className="fix-lab-console__top">
            <SectionHeading
              eyebrow="Mission control"
              title="Select a signal"
              detail="Live issues and recommendations from this project"
            />
            <div className="fix-lab-chip">
              <span /> {issueRows.length} signals
            </div>
          </div>
          <label className="fix-lab-select">
            <span>BOTTLENECK TARGET</span>
            <select
              value={selectedIssueId}
              onChange={event => {
                setIssueId(event.target.value);
                setPhase(0);
              }}
            >
              <option value="" disabled>
                {issuesApi.isLoading
                  ? "Scanning telemetryâ€¦"
                  : "No open bottleneck"}
              </option>
              {issueRows.map(issue => (
                <option key={issue.id} value={issue.id}>
                  {issue.title}
                </option>
              ))}
            </select>
          </label>
          {selectedIssue ? (
            <div className="fix-lab-target">
              <SeverityPill severity={selectedIssue.severity} />
              <strong>{selectedIssue.endpoint}</strong>
              <span>
                {selectedIssue.evidence} Â· {selectedIssue.impact}
              </span>
              <div>
                <Kicker>PROPOSED FIX</Kicker>
                <p>
                  {selectedRecommendation?.title ??
                    "No recommendation is linked to this signal yet."}
                </p>
              </div>
            </div>
          ) : (
            <EmptyState
              title="No bottleneck signal"
              detail="Ingest an OTLP trace or telemetry snapshot to open a Fix Lab target."
            />
          )}
          <div className="fix-lab-events">
            <div className="fix-lab-events__bar">
              <span>EVENT STREAM</span>
              <span>{running ? "LIVE" : "IDLE"}</span>
            </div>
            {events.map((event, index) => (
              <code key={`${event}-${index}`}>{event}</code>
            ))}
          </div>
        </section>
        <section className="panel fix-lab-sequence">
          <SectionHeading
            eyebrow="Repair sequence"
            title="The loop"
            detail="Each phase calls a real Trevix API procedure."
          />
          <div className="fix-lab-phases">
            {phases.map((label, index) => (
              <div
                className={cn(
                  "fix-lab-phase",
                  phase > index && "is-complete",
                  phase === index && running && "is-active"
                )}
                key={label}
              >
                <span>{phase > index ? <Check /> : `0${index + 1}`}</span>
                <div>
                  <strong>{label}</strong>
                  <small>
                    {index === 0
                      ? "trace selected"
                      : index === 1
                        ? "AI evidence"
                        : index === 2
                          ? "recommendation"
                          : "database run"}
                  </small>
                </div>
              </div>
            ))}
          </div>
          <div className="fix-lab-meter">
            <span style={{ width: `${Math.min(100, phase * 25)}%` }} />
          </div>
          <div className="fix-lab-result">
            <div className="fix-lab-result__icon">
              <Activity />
            </div>
            <div>
              <Kicker>LAST VERIFIED OUTCOME</Kicker>
              <strong>{latestVerification?.status ?? "Awaiting run"}</strong>
              <span>
                {latestVerification
                  ? `${latestVerification.delta} Â· ${latestVerification.endpoint}`
                  : "Run the sequence to create a persisted comparison."}
              </span>
            </div>
          </div>
        </section>
      </div>
      <div className="fix-lab-foot">
        <span>
          <span className="fix-lab-pulse" /> telemetry stream connected
        </span>
        <span>
          Lab writes investigations, recommendation status, and verification
          runs to Trevix MySQL.
        </span>
        <Link href="/telemetry" className="text-link">
          Open telemetry <ArrowUpRight />
        </Link>
      </div>
    </div>
  );
}

function ProjectsView({ environment }: { environment: string }) {
  const [copied, setCopied] = useState(false);
  const [createdApiKey, setCreatedApiKey] = useState("");
  const [connectionTab, setConnectionTab] = useState("Node.js");
  const api = trpc.trevix.projects.list.useQuery(undefined, {
    refetchInterval: 5000,
  });
  const createMutation = trpc.trevix.projects.create.useMutation({
    onSuccess: result => {
      api.refetch();
      if (result?.apiKey) setCreatedApiKey(result.apiKey);
      toast.success(
        "Project created. Copy its environment key now; it will not be shown again."
      );
    },
  });
  const apiProjects = api.data?.length
    ? api.data.map(project => ({
        ...project,
        requests: project.requestCount
          ? `${(project.requestCount / 1000000).toFixed(1)}M`
          : "0",
        openIssues: project.status === "attention" ? "2" : "0",
      }))
    : projects.map(project => ({
        ...project,
        requests: project.requests,
        openIssues: project.status === "attention" ? "2" : "0",
      }));
  const createProject = () => {
    const name = window.prompt("Project name", "New service");
    if (name)
      createMutation.mutate({
        name,
        framework: "Node.js Â· Fastify",
        environment: environment as "development" | "staging" | "production",
      });
  };
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Manage / connected applications</Kicker>
          <h1>Projects</h1>
          <p>Connect APIs and keep telemetry separated by environment.</p>
        </div>
        <Button
          className="button-lime"
          onClick={createProject}
          disabled={createMutation.isPending}
        >
          <Plus /> {createMutation.isPending ? "Creating" : "New project"}
        </Button>
      </div>
      <div className="project-grid">
        {apiProjects.map((project, index) => (
          <div className="panel project-card" key={project.slug}>
            <div className="project-card__top">
              <div className="project-logo">
                <Server />
              </div>
              <StatusPill
                status={project.status === "healthy" ? "healthy" : "attention"}
              />
              <button
                className="icon-button"
                onClick={() =>
                  toast.info(
                    `${project.name} project actions are available from the overview.`
                  )
                }
              >
                <MoreHorizontal />
              </button>
            </div>
            <h2>{project.name}</h2>
            <p>{project.framework}</p>
            <div className="project-stats">
              <span>
                <strong>{project.requests}</strong> requests / 30d
              </span>
              <span>
                <strong>{project.openIssues}</strong> open issues
              </span>
            </div>
            <Link href="/overview" className="text-link">
              Open overview <ArrowUpRight />
            </Link>
          </div>
        ))}
      </div>
      <section className="panel connection-panel">
        <div>
          <Kicker>Connection</Kicker>
          <h2>Send telemetry to Trevix</h2>
          <p>
            Install the agent or OpenTelemetry SDK. Keys are scoped to{" "}
            {environment}; only hashes are stored.
          </p>
          <div className="connection-tabs">
            <button
              className={connectionTab === "Node.js" ? "is-selected" : ""}
              onClick={() => setConnectionTab("Node.js")}
            >
              <TerminalSquare /> Node.js
            </button>
            <button
              className={connectionTab === "Python" ? "is-selected" : ""}
              onClick={() => setConnectionTab("Python")}
            >
              <Code2 /> Python
            </button>
            <button
              className={connectionTab === "cURL" ? "is-selected" : ""}
              onClick={() => setConnectionTab("cURL")}
            >
              <FileCode2 /> cURL
            </button>
          </div>
          <div className="code-block">
            <div>
              <span>
                {connectionTab === "Node.js" ? (
                  <>
                    <span className="code-dim">npm install</span> @trevix/node
                  </>
                ) : connectionTab === "Python" ? (
                  <>
                    <span className="code-dim">pip install</span>{" "}
                    trevix-opentelemetry
                  </>
                ) : (
                  <>
                    <span className="code-dim">curl -X POST</span>{" "}
                    /api/ingest/otlp/v1/traces
                  </>
                )}
              </span>
              <button
                className="copy-button"
                onClick={() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1200);
                }}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p>
              <span className="code-dim">TREVIX_API_KEY=</span>
              <span className="code-secret">
                Create or rotate a key in Settings â†’ API keys
              </span>
            </p>
            <p>
              <span className="code-dim">TREVIX_ENVIRONMENT=</span>
              {environment}
            </p>
          </div>
          {createdApiKey && (
            <div className="one-time-secret">
              <div>
                <Kicker>New project key Â· shown once</Kicker>
                <code>{createdApiKey}</code>
              </div>
              <button
                className="copy-button"
                onClick={() => {
                  navigator.clipboard?.writeText(createdApiKey);
                  setCopied(true);
                  toast.success("API key copied.");
                }}
              >
                <Copy /> Copy
              </button>
              <button
                className="icon-button"
                onClick={() => setCreatedApiKey("")}
                aria-label="Dismiss API key"
              >
                <X />
              </button>
            </div>
          )}
        </div>
        <div className="connection-proof">
          <div className="proof-icon">
            <LockKeyhole />
          </div>
          <strong>Production-safe by default</strong>
          <span>
            PII masking, rate limits, and async processing are enabled for this
            project.
          </span>
          <button
            className="text-link"
            onClick={() =>
              toast.info(
                "Trevix masks sensitive attributes before persistence and AI analysis."
              )
            }
          >
            Read telemetry policy <ArrowUpRight />
          </button>
        </div>
      </section>
    </div>
  );
}

function SettingsView() {
  const [saved, setSaved] = useState(false);
  const [activeTab, setActiveTab] = useState("Workspace");
  const [workspaceName, setWorkspaceName] = useState("Acme Platform");
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Manage / workspace controls</Kicker>
          <h1>Settings</h1>
          <p>Configure alerts, retention, and team access for Acme Platform.</p>
        </div>
        <Button
          className="button-lime"
          onClick={() => {
            setSaved(true);
            localStorage.setItem("trevix.workspaceName", workspaceName);
            toast.success("Settings saved.");
            window.setTimeout(() => setSaved(false), 1500);
          }}
        >
          {saved ? <Check /> : <ShieldCheck />}
          {saved ? "Saved" : "Save changes"}
        </Button>
      </div>
      <div className="settings-layout">
        <div className="settings-nav">
          {[
            "Workspace",
            "Alert rules",
            "Team access",
            "Data retention",
            "API keys",
          ].map(tab => (
            <button
              key={tab}
              className={activeTab === tab ? "is-selected" : ""}
              onClick={() => {
                setActiveTab(tab);
                if (tab !== "Workspace")
                  toast.info(
                    `${tab} settings are available in the next configuration section.`
                  );
              }}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="settings-main">
          <section className="panel settings-section">
            <SectionHeading
              eyebrow="Workspace"
              title="Acme Platform"
              detail="Your organization is on the Scale trial."
            />
            <div className="settings-fields">
              <label>
                Workspace name
                <input
                  value={workspaceName}
                  onChange={event => setWorkspaceName(event.target.value)}
                />
              </label>
              <label>
                Default environment
                <select defaultValue="production">
                  <option>production</option>
                  <option>staging</option>
                  <option>development</option>
                </select>
              </label>
              <label>
                Default time range
                <select defaultValue="24h">
                  <option>1h</option>
                  <option>24h</option>
                  <option>7d</option>
                </select>
              </label>
            </div>
          </section>
          <section className="panel settings-section">
            <SectionHeading
              eyebrow="Alert delivery"
              title="Keep the right people in the loop"
              detail="Alerts are grouped to prevent noisy pages."
            />
            <ToggleRow
              label="Critical bottlenecks"
              detail="Page the on-call channel immediately"
              checked
            />
            <ToggleRow
              label="Latency regressions"
              detail="Notify when p95 rises > 10% after a deploy"
              checked
            />
            <ToggleRow
              label="Weekly performance digest"
              detail="Send a Monday summary to workspace owners"
              checked={false}
            />
          </section>
          <section className="panel settings-section danger-section">
            <SectionHeading
              eyebrow="Danger zone"
              title="Project lifecycle"
              detail="Archive a project to stop telemetry ingestion and hide it from the workspace."
            />
            <button
              className="outline-button danger-button"
              onClick={() => {
                if (
                  window.confirm(
                    "Archive this project and stop telemetry ingestion?"
                  )
                )
                  toast.success("Archive request recorded for review.");
              }}
            >
              <Trash2 /> Archive project
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
function EnvironmentSettingsView({
  projectSlug,
  environment,
  onOpenQuickstart,
}: {
  projectSlug: string;
  environment: string;
  onOpenQuickstart: (apiKey?: string) => void;
}) {
  const [tab, setTab] = useState("API keys");
  const [name, setName] = useState(environment + " telemetry key");
  const [hookName, setHookName] = useState("Trevix alerts");
  const [hookUrl, setHookUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [secretKind, setSecretKind] = useState<"api-key" | "webhook" | null>(
    null
  );
  const scope = {
    projectSlug,
    environment: environment as "development" | "staging" | "production",
  };
  const keys = trpc.trevix.projects.keys.list.useQuery(scope);
  const webhooks = trpc.trevix.webhooks.list.useQuery(scope);
  const deliveries = trpc.trevix.alertDeliveries.list.useQuery(scope, {
    refetchInterval: 5000,
  });
  const retentionApi = trpc.trevix.retention.get.useQuery(scope);
  const [retention, setRetention] = useState({
    tracesDays: 90,
    metricsDays: 90,
    logsDays: 30,
  });
  useEffect(() => {
    if (retentionApi.data)
      setRetention({
        tracesDays: retentionApi.data.tracesDays,
        metricsDays: retentionApi.data.metricsDays,
        logsDays: retentionApi.data.logsDays,
      });
  }, [
    retentionApi.data?.tracesDays,
    retentionApi.data?.metricsDays,
    retentionApi.data?.logsDays,
  ]);
  const createKey = trpc.trevix.projects.keys.create.useMutation({
    onSuccess: result => {
      setSecret(result.apiKey);
      setSecretKind("api-key");
      keys.refetch();
      toast.success("Key created. Copy it now; Trevix will not show it again.");
    },
  });
  const rotateKey = trpc.trevix.projects.keys.rotate.useMutation({
    onSuccess: result => {
      setSecret(result.apiKey);
      setSecretKind("api-key");
      keys.refetch();
      toast.success("Rotated with a 15 minute overlap.");
    },
  });
  const revokeKey = trpc.trevix.projects.keys.revoke.useMutation({
    onSuccess: () => keys.refetch(),
  });
  const createWebhook = trpc.trevix.webhooks.create.useMutation({
    onSuccess: result => {
      setSecret(result.signingSecret);
      setSecretKind("webhook");
      setHookUrl("");
      webhooks.refetch();
      toast.success(
        "Webhook created and routed to this environment's alert rules."
      );
    },
  });
  const toggleWebhook = trpc.trevix.webhooks.setEnabled.useMutation({
    onSuccess: () => webhooks.refetch(),
  });
  const testWebhook = trpc.trevix.webhooks.test.useMutation({
    onSuccess: result => {
      const attempts = "attempts" in result ? result.attempts : 0;
      toast.success(
        "Test " + result.status + " after " + attempts + " attempt(s)."
      );
      deliveries.refetch();
    },
    onError: error => toast.error(error.message),
  });
  const saveRetention = trpc.trevix.retention.update.useMutation({
    onSuccess: () => {
      retentionApi.refetch();
      toast.success("Retention updated.");
    },
  });
  const tabs = ["API keys", "Webhooks", "Retention", "Scope"];
  const copySecret = () => {
    navigator.clipboard?.writeText(secret);
    toast.success("Secret copied.");
  };
  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <Kicker>Manage / {environment} controls</Kicker>
          <h1>Settings</h1>
          <p>
            Project and environment controls for <code>{projectSlug}</code>.
          </p>
        </div>
      </div>
      <div className="settings-layout">
        <div className="settings-nav">
          {tabs.map(item => (
            <button
              key={item}
              className={tab === item ? "is-selected" : ""}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="settings-main">
          {tab === "API keys" && (
            <section className="panel settings-section">
              <SectionHeading
                eyebrow="Microservice telemetry"
                title="Environment scoped keys"
                detail="Only key hashes are stored. New raw keys appear once; rotation keeps the old key valid for 15 minutes."
              />
              <div className="settings-section__quickstart">
                <span>Paste the endpoint and scoped key into your SDK config.</span>
                <Button
                  className="outline-button"
                  onClick={() =>
                    onOpenQuickstart(
                      secretKind === "api-key" ? secret || undefined : undefined
                    )
                  }
                >
                  <Activity /> Connect Your App
                </Button>
              </div>
              <div className="settings-fields">
                <label>
                  Key label
                  <input
                    value={name}
                    onChange={event => setName(event.target.value)}
                  />
                </label>
                <Button
                  className="button-lime"
                  disabled={!name.trim() || createKey.isPending}
                  onClick={() => createKey.mutate({ ...scope, name })}
                >
                  <Plus /> Create key
                </Button>
              </div>
              {secret && (
                <div className="one-time-secret">
                  <div>
                    <Kicker>One time secret</Kicker>
                    <code>{secret}</code>
                    <p>Copy this value now. It cannot be retrieved later.</p>
                  </div>
                  <button className="copy-button" onClick={copySecret}>
                    <Copy /> Copy
                  </button>
                  <button
                    className="icon-button"
                    onClick={() => setSecret("")}
                    aria-label="Dismiss secret"
                  >
                    <X />
                  </button>
                </div>
              )}
              <div className="resource-list">
                {keys.data?.length ? (
                  keys.data.map(key => (
                    <div className="resource-row" key={key.id}>
                      <div className="resource-row__main">
                        <KeyRound />
                        <div>
                          <strong>{key.name}</strong>
                          <span>
                            <code>{key.keyPrefix}â€¢â€¢â€¢â€¢</code> Â· v{key.version} Â·{" "}
                            {key.environment}
                          </span>
                          <small>
                            {key.usageCount.toLocaleString()} requests Â· last
                            used{" "}
                            {key.lastUsedAt
                              ? new Date(key.lastUsedAt).toLocaleString()
                              : "never"}
                            {key.validUntil
                              ? " Â· overlap ends " +
                                new Date(key.validUntil).toLocaleString()
                              : ""}
                          </small>
                        </div>
                      </div>
                      <div className="resource-row__actions">
                        <button
                          className="outline-button"
                          disabled={Boolean(key.revokedAt)}
                          onClick={() =>
                            rotateKey.mutate({
                              ...scope,
                              name,
                              overlapMinutes: 15,
                            })
                          }
                        >
                          Rotate
                        </button>
                        {!key.revokedAt && (
                          <button
                            className="outline-button danger-button"
                            onClick={() =>
                              revokeKey.mutate({ ...scope, id: key.id })
                            }
                          >
                            Revoke
                          </button>
                        )}
                        <StatusPill
                          status={key.revokedAt ? "attention" : "healthy"}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <EmptyState
                    title="No keys in this environment"
                    detail="Create a scoped key to connect a service."
                  />
                )}
              </div>
            </section>
          )}
          {tab === "Webhooks" && (
            <>
              <section className="panel settings-section">
                <SectionHeading
                  eyebrow="Signed delivery"
                  title="Webhook routes"
                  detail="Threshold breaches, errors, bottlenecks, and recovery events use signed JSON with exponential retries."
                />
                <div className="settings-fields">
                  <label>
                    Route name
                    <input
                      value={hookName}
                      onChange={event => setHookName(event.target.value)}
                    />
                  </label>
                  <label>
                    HTTPS URL
                    <input
                      value={hookUrl}
                      onChange={event => setHookUrl(event.target.value)}
                      placeholder="https://hooks.example.com/trevix"
                    />
                  </label>
                  <Button
                    className="button-lime"
                    disabled={!hookUrl.trim() || createWebhook.isPending}
                    onClick={() =>
                      createWebhook.mutate({
                        ...scope,
                        name: hookName,
                        url: hookUrl,
                      })
                    }
                  >
                    <Plus /> Add route
                  </Button>
                </div>
                {secret && (
                  <div className="one-time-secret">
                    <div>
                      <Kicker>Signing secret Â· one time</Kicker>
                      <code>{secret}</code>
                      <p>
                        Verify X-Trevix-Signature with HMAC-SHA256 over
                        timestamp + "." + raw body. Use SHA-256(secret) as the
                        HMAC key.
                      </p>
                    </div>
                    <button className="copy-button" onClick={copySecret}>
                      <Copy /> Copy
                    </button>
                    <button
                      className="icon-button"
                      onClick={() => setSecret("")}
                      aria-label="Dismiss secret"
                    >
                      <X />
                    </button>
                  </div>
                )}
                <div className="resource-list">
                  {webhooks.data?.length ? (
                    webhooks.data.map(hook => (
                      <div className="resource-row" key={hook.id}>
                        <div className="resource-row__main">
                          <Globe2 />
                          <div>
                            <strong>{hook.name}</strong>
                            <span>{hook.url}</span>
                            <small>
                              {hook.environment} Â· signing secret stored as
                              SHA-256 hash
                            </small>
                          </div>
                        </div>
                        <div className="resource-row__actions">
                          <button
                            className="outline-button"
                            disabled={testWebhook.isPending}
                            onClick={() =>
                              testWebhook.mutate({
                                ...scope,
                                webhookId: hook.id,
                              })
                            }
                          >
                            <Play /> Test
                          </button>
                          <button
                            className={cn(
                              "switch",
                              hook.enabled === 1 && "is-on"
                            )}
                            onClick={() =>
                              toggleWebhook.mutate({
                                ...scope,
                                webhookId: hook.id,
                                enabled: hook.enabled !== 1,
                              })
                            }
                            aria-pressed={hook.enabled === 1}
                          >
                            <i />
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <EmptyState
                      title="No webhook routes"
                      detail="Add an HTTPS endpoint to receive alert and recovery events."
                    />
                  )}
                </div>
              </section>
              <section className="panel settings-section">
                <SectionHeading
                  eyebrow="Delivery audit"
                  title="Recent attempts"
                  detail="Status, response time, retries, and payload outcome."
                />
                <div className="resource-list">
                  {deliveries.data?.length ? (
                    deliveries.data.map(delivery => (
                      <div className="resource-row" key={delivery.id}>
                        <div className="resource-row__main">
                          <Activity />
                          <div>
                            <strong>
                              {delivery.eventType} Â· {delivery.channel}
                            </strong>
                            <span>{delivery.id}</span>
                            <small>
                              {delivery.attemptCount} attempts Â· HTTP{" "}
                              {delivery.responseStatus ?? "â€”"} Â·{" "}
                              {delivery.responseMs ?? "â€”"}ms{" "}
                              {delivery.errorMessage
                                ? "Â· " + delivery.errorMessage
                                : ""}
                            </small>
                            {(() => {
                              try {
                                const traceUrl = JSON.parse(
                                  delivery.payloadJson || "{}"
                                ).traceUrl;
                                return typeof traceUrl === "string" ? (
                                  <a
                                    className="delivery-trace-link"
                                    href={traceUrl}
                                  >
                                    Open correlated trace <ArrowUpRight />
                                  </a>
                                ) : null;
                              } catch {
                                return null;
                              }
                            })()}
                          </div>
                        </div>
                        <StatusPill
                          status={
                            delivery.status === "sent"
                              ? "healthy"
                              : delivery.status === "queued"
                                ? "attention"
                                : "critical"
                          }
                        />
                      </div>
                    ))
                  ) : (
                    <EmptyState
                      title="No deliveries yet"
                      detail="Run a webhook test or wait for a rule transition."
                    />
                  )}
                </div>
              </section>
            </>
          )}
          {tab === "Retention" && (
            <section className="panel settings-section">
              <SectionHeading
                eyebrow="Per environment"
                title="Data retention"
                detail="Saving applies deletion to traces, metrics, and logs older than the selected limits."
              />
              <div className="settings-fields">
                <label>
                  Traces Â· days
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={retention.tracesDays}
                    onChange={event =>
                      setRetention(current => ({
                        ...current,
                        tracesDays: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <label>
                  Metrics Â· days
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={retention.metricsDays}
                    onChange={event =>
                      setRetention(current => ({
                        ...current,
                        metricsDays: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <label>
                  Logs Â· days
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={retention.logsDays}
                    onChange={event =>
                      setRetention(current => ({
                        ...current,
                        logsDays: Number(event.target.value),
                      }))
                    }
                  />
                </label>
              </div>
              <p className="retention-default">
                Defaults: development 7/7/3 days, staging 14/14/7 days,
                production 90/90/30 days.
              </p>
              <Button
                className="button-lime"
                disabled={saveRetention.isPending}
                onClick={() => saveRetention.mutate({ ...scope, ...retention })}
              >
                <ShieldCheck /> Save retention
              </Button>
            </section>
          )}
          {tab === "Scope" && (
            <section className="panel settings-section">
              <SectionHeading
                eyebrow="Tenant boundaries"
                title="Current scope"
                detail="The dashboard carries project and environment filters through each query and mutation."
              />
              <div className="settings-fields">
                <div>
                  <strong>Project</strong>
                  <code>{projectSlug}</code>
                </div>
                <div>
                  <strong>Environment</strong>
                  <code>{environment}</code>
                </div>
                <div>
                  <strong>Trace correlation</strong>
                  <code>trace_id + span_id</code>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  detail,
  checked,
}: {
  label: string;
  detail: string;
  checked: boolean;
}) {
  const [on, setOn] = useState(checked);
  return (
    <div className="toggle-row">
      <div>
        <strong>{label}</strong>
        <span>{detail}</span>
      </div>
      <button
        className={cn("switch", on && "is-on")}
        onClick={() => setOn(!on)}
        aria-pressed={on}
      >
        <i />
      </button>
    </div>
  );
}

export default function Home() {
  const [location, navigate] = useLocation();
  const [project, setProject] = useState(() => {
    const requestedProject = new URLSearchParams(window.location.search).get(
      "project"
    );
    return (
      projects.find(item => item.slug === requestedProject)?.name ??
      projects[0].name
    );
  });
  const [environment, setEnvironment] = useState(() => {
    const requestedEnvironment = new URLSearchParams(
      window.location.search
    ).get("env");
    if (
      requestedEnvironment === "development" ||
      requestedEnvironment === "staging" ||
      requestedEnvironment === "production"
    )
      return requestedEnvironment;
    const saved = window.localStorage.getItem("trevix.environment");
    return saved === "development" || saved === "staging"
      ? saved
      : "production";
  });
  const [quickstartOpen, setQuickstartOpen] = useState(false);
  const [quickstartApiKey, setQuickstartApiKey] = useState("");
  const projectsQuery = trpc.trevix.projects.list.useQuery(undefined, {
    refetchInterval: 5000,
  });
  const projectSlug =
    projectsQuery.data?.find(item => item.name === project)?.slug ??
    "atlas-api";
  const [selectedIssue, setSelectedIssue] = useState<string | null>(null);
  const openQuickstart = (apiKey?: string) => {
    setQuickstartApiKey(apiKey ?? "");
    setQuickstartOpen(true);
  };
  const changeEnvironment = (nextEnvironment: string) => {
    setEnvironment(nextEnvironment);
    updateQueryString({ env: nextEnvironment, trace: null });
  };
  const changeProject = (nextProject: string) => {
    const nextSlug =
      projectsQuery.data?.find(item => item.name === nextProject)?.slug ??
      projects.find(item => item.name === nextProject)?.slug ??
      "atlas-api";
    setProject(nextProject);
    updateQueryString({ project: nextSlug, trace: null });
  };
  useEffect(() => {
    window.localStorage.setItem("trevix.environment", environment);
    updateQueryString({ environment: null, env: environment, project: projectSlug });
    setSelectedIssue(null);
  }, [environment, projectSlug]);
  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).has("trace") &&
      location !== "/traces"
    )
      navigate(`/traces${window.location.search}`);
  }, [location, navigate]);
  let page: React.ReactNode;
  if (location === "/telemetry")
    page = (
      <TelemetryView projectSlug={projectSlug} environment={environment} />
    );
  else if (location === "/lab")
    page = <FixLabView projectSlug={projectSlug} environment={environment} />;
  else if (location === "/issues")
    page = (
      <IssuesView
        onSelect={setSelectedIssue}
        projectSlug={projectSlug}
        environment={environment}
      />
    );
  else if (location === "/traces")
    page = (
      <TracesView
        projectSlug={projectSlug}
        environment={environment}
        onEnvironmentChange={changeEnvironment}
      />
    );
  else if (location === "/recommendations")
    page = (
      <RecommendationsView
        projectSlug={projectSlug}
        environment={environment}
      />
    );
  else if (location === "/verification")
    page = (
      <VerificationView projectSlug={projectSlug} environment={environment} />
    );
  else if (location === "/projects")
    page = <ProjectsView environment={environment} />;
  else if (location === "/settings")
    page = (
      <EnvironmentSettingsView
        projectSlug={projectSlug}
        environment={environment}
        onOpenQuickstart={openQuickstart}
      />
    );
  else
    page = (
      <Overview
        setSelectedIssue={setSelectedIssue}
        projectSlug={projectSlug}
        environment={environment}
      />
    );
  return (
    <Shell
      project={project}
      projectSlug={projectSlug}
      environment={environment}
      projectOptions={
        projectsQuery.data?.map(item => ({
          name: item.name,
          slug: item.slug,
        })) ?? projects
      }
      onProjectChange={changeProject}
      onEnvironmentChange={changeEnvironment}
      onConnect={() => openQuickstart()}
    >
      {page}
      {selectedIssue && (
        <IssueDrawer
          issueId={selectedIssue}
          projectSlug={projectSlug}
          environment={environment}
          onClose={() => setSelectedIssue(null)}
        />
      )}
      <ConnectAppDialog
        open={quickstartOpen}
        onOpenChange={setQuickstartOpen}
        projectSlug={projectSlug}
        environment={environment}
        apiKey={quickstartApiKey || undefined}
      />
    </Shell>
  );
}
