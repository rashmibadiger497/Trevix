import { nanoid } from "nanoid";
import { createProjectApiKey, hashProjectApiKey } from "./apiKey";

type ProjectStatus = "healthy" | "attention";
type IssueStatus =
  | "open"
  | "investigating"
  | "investigated"
  | "resolved"
  | "ignored";
type RecommendationStatus =
  | "recommended"
  | "applied"
  | "ignored"
  | "needs investigation";

export type MemoryProject = {
  id: number;
  name: string;
  slug: string;
  framework: string;
  environment: string;
  requestCount: number;
  status: ProjectStatus;
  apiKeyPrefix: string;
  apiKeyHash: string;
  apiKeyVersion: number;
  apiKeyLastRotatedAt: Date;
  apiKeyRevokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type MemoryIssue = {
  id: string;
  projectId: number;
  environment?: string;
  type: string;
  severity: "critical" | "high" | "medium" | "low";
  status: IssueStatus;
  endpoint: string;
  title: string;
  ageLabel: string;
  impact: string;
  evidence: string;
  owner: string;
  summary: string;
  rootCause: string;
  confidence: number;
  createdAt: Date;
  updatedAt: Date;
};

export type MemoryRecommendation = {
  id: string;
  projectId: number;
  environment?: string;
  issueId: string;
  issueType: string;
  title: string;
  detail: string;
  impact: string;
  effort: string;
  risk: string;
  status: RecommendationStatus;
  verification: string;
  createdAt: Date;
  updatedAt: Date;
};

export type MemoryTrace = {
  id: string;
  projectId: number;
  environment?: string;
  deploymentTag?: string;
  operationName: string;
  endpoint: string;
  spanCount: number;
  durationMs: number;
  statusCode: number;
  capturedAt: Date;
};

export type MemorySpan = {
  id: string;
  projectId?: number;
  traceId: string;
  parentSpanId?: string | null;
  environment?: string;
  name: string;
  serviceName: string;
  kind: "application" | "database" | "external" | "cache";
  startOffsetMs: number;
  durationMs: number;
  statusCode?: number;
  attributes: Record<string, unknown>;
};

export type EndpointMetric = {
  projectId: number;
  environment?: string;
  endpoint: string;
  method: string;
  route: string;
  sampleCount: number;
  averageDurationMs: number;
  p50DurationMs: number;
  p95DurationMs: number;
  p99DurationMs: number;
  baselineP95DurationMs?: number;
  baselineP99DurationMs?: number;
  regressionPercent?: number;
  anomalyScore?: number;
  errorRateBps: number;
  databaseSpanCount: number;
  externalSpanCount: number;
  slowTraceCount: number;
  nPlusOneTraceCount: number;
  bottleneck:
    | "N+1 query"
    | "Error spike"
    | "Slow endpoint"
    | "Blocking I/O"
    | "High-latency middleware"
    | "Latency regression"
    | "Healthy";
  blockingSpanCount?: number;
  middlewareSpanCount?: number;
  confidence: number;
  lastSeen: Date;
  durations: number[];
  statusCodes: number[];
  optimization: {
    title: string;
    detail: string;
    codeHint: string;
    expectedImpact: string;
    effort: string;
    risk: string;
  };
};

export type MemoryInvestigation = {
  id: string;
  issueId: string;
  projectId: number;
  status: "completed";
  likelyRootCause: string;
  confidence: number;
  reasoning: string;
  evidenceUsed: string[];
  alternativeHypotheses: string[];
  recommendedActions: string[];
  additionalDataNeeded: string[];
  limitations: string[];
  createdAt: Date;
};

type MemoryAlertRule = {
  id: string;
  projectId: number;
  environment?: string;
  name: string;
  ruleType:
    | "slow_endpoint"
    | "n_plus_one"
    | "error_spike"
    | "regression"
    | "blocking_io"
    | "middleware_latency";
  threshold: number;
  windowMinutes: number;
  severity: "critical" | "high" | "medium" | "low";
  enabled: number;
  notifyChannels: string;
  createdAt: Date;
  updatedAt: Date;
  lastTriggeredAt: Date | null;
  active?: number;
};

export type MemoryApiKey = {
  id: string;
  projectId: number;
  environment: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  version: number;
  usageCount: number;
  lastUsedAt: Date | null;
  validUntil: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

export type MemoryWebhook = {
  id: string;
  projectId: number;
  environment: string;
  name: string;
  url: string;
  signingKeyHash: string;
  enabled: number;
  createdAt: Date;
  updatedAt: Date;
};

export type MemoryRetentionPolicy = {
  id: string;
  projectId: number;
  environment: string;
  tracesDays: number;
  metricsDays: number;
  logsDays: number;
  updatedAt: Date;
};

type MemoryVerificationRun = {
  id: string;
  projectId: number;
  environment?: string;
  endpoint: string;
  createdLabel: string;
  status: "Improved" | "Unchanged" | "Regression";
  baselineP95: number;
  afterP95: number;
  delta: string;
  script: string;
  createdAt: Date;
};

type MemoryAlertDelivery = {
  id: string;
  projectId: number;
  alertRuleId: string;
  webhookId?: string;
  environment?: string;
  channel: string;
  eventType?: "triggered" | "resolved" | "test";
  status: "queued" | "sent" | "failed";
  payloadJson: string;
  errorMessage: string | null;
  attemptCount?: number;
  responseStatus?: number | null;
  responseMs?: number | null;
  createdAt: Date;
  deliveredAt: Date | null;
  lastAttemptAt?: Date;
};

const now = () => new Date();

export const memoryStore = {
  projects: [
    {
      id: 1,
      name: "Atlas API",
      slug: "atlas-api",
      framework: "Node.js · Fastify",
      environment: "production",
      requestCount: 14_200_000,
      status: "healthy",
      apiKeyPrefix: "tvx_prod_atlas",
      apiKeyHash: hashProjectApiKey("tvx_prod_atlas"),
      apiKeyVersion: 1,
      apiKeyLastRotatedAt: now(),
      apiKeyRevokedAt: null,
      createdAt: now(),
      updatedAt: now(),
    },
    {
      id: 2,
      name: "Mercury Checkout",
      slug: "mercury-checkout",
      framework: "Django · REST",
      environment: "production",
      requestCount: 8_700_000,
      status: "attention",
      apiKeyPrefix: "tvx_prod_mercury",
      apiKeyHash: hashProjectApiKey("tvx_prod_mercury"),
      apiKeyVersion: 1,
      apiKeyLastRotatedAt: now(),
      apiKeyRevokedAt: null,
      createdAt: now(),
      updatedAt: now(),
    },
    {
      id: 3,
      name: "Northstar Web",
      slug: "northstar-web",
      framework: "Go · chi",
      environment: "staging",
      requestCount: 5_100_000,
      status: "healthy",
      apiKeyPrefix: "tvx_stg_northstar",
      apiKeyHash: hashProjectApiKey("tvx_stg_northstar"),
      apiKeyVersion: 1,
      apiKeyLastRotatedAt: now(),
      apiKeyRevokedAt: null,
      createdAt: now(),
      updatedAt: now(),
    },
  ] as MemoryProject[],
  snapshots: [
    {
      id: 1,
      projectId: 1,
      environment: "production",
      requests: 14_200_000,
      rps: 588,
      averageLatency: 238,
      p50: 127,
      p95: 462,
      p99: 706,
      errorRateBps: 42,
      successRateBps: 9958,
      databaseTime: 982,
      externalTime: 246,
      cpu: 42,
      memory: 61,
      capturedAt: now(),
    },
  ],
  issues: [
    {
      id: "issue-1842",
      projectId: 1,
      type: "N+1 query",
      severity: "critical",
      status: "investigating",
      endpoint: "POST /v1/checkout/confirm",
      title: "Repeated product lookups are inflating checkout latency",
      ageLabel: "18 min ago",
      impact: "p95 +312%",
      evidence: "42 repeated SELECTs",
      owner: "A. Sharma",
      summary:
        "A single checkout trace performs the same product lookup once per line item.",
      rootCause:
        "The checkout handler issues one product query per line item instead of batching lookups.",
      confidence: 92,
      createdAt: now(),
      updatedAt: now(),
    },
    {
      id: "issue-1837",
      projectId: 1,
      type: "Slow database query",
      severity: "high",
      status: "open",
      endpoint: "GET /v1/catalog/search",
      title: "Search query scans 1.8M rows without the category index",
      ageLabel: "42 min ago",
      impact: "p95 742ms",
      evidence: "Full table scan",
      owner: "Unassigned",
      summary:
        "The search query filters by category and availability but the composite index is missing.",
      rootCause:
        "The production schema lacks a composite index for category_id and is_available.",
      confidence: 88,
      createdAt: now(),
      updatedAt: now(),
    },
    {
      id: "issue-1829",
      projectId: 1,
      type: "Latency regression",
      severity: "medium",
      status: "investigated",
      endpoint: "POST /v1/payment/intents",
      title: "Payment provider latency rose after release 2.3.8",
      ageLabel: "2 hr ago",
      impact: "p95 +22%",
      evidence: "Deploy correlation",
      owner: "P. Nair",
      summary: "Stripe spans account for most of the regression.",
      rootCause:
        "The payment provider accounts for most of the latency increase.",
      confidence: 81,
      createdAt: now(),
      updatedAt: now(),
    },
    {
      id: "issue-1811",
      projectId: 1,
      type: "Error spike",
      severity: "low",
      status: "resolved",
      endpoint: "GET /v1/accounts/:id",
      title: "Transient 502s from the profile cache layer",
      ageLabel: "Yesterday",
      impact: "0.8% errors",
      evidence: "Cache timeout",
      owner: "R. Mehta",
      summary: "The error rate returned to baseline after cache recovery.",
      rootCause:
        "A short-lived cache timeout caused upstream profile reads to fail.",
      confidence: 96,
      createdAt: now(),
      updatedAt: now(),
    },
  ] as MemoryIssue[],
  recommendations: [
    {
      id: "rec-1",
      projectId: 1,
      issueId: "issue-1842",
      issueType: "N+1 query",
      title: "Batch product lookups with a single JOIN",
      detail:
        "Replace the per-item product.findOne loop with a JOIN or ORM eager load.",
      impact: "High",
      effort: "2–4 hrs",
      risk: "Low",
      status: "recommended",
      verification: "p95 checkout latency",
      createdAt: now(),
      updatedAt: now(),
    },
    {
      id: "rec-2",
      projectId: 1,
      issueId: "issue-1837",
      issueType: "Slow database query",
      title: "Add a composite index for catalog search",
      detail: "Create an index on (category_id, is_available).",
      impact: "High",
      effort: "30 min",
      risk: "Low",
      status: "recommended",
      verification: "DB time + rows scanned",
      createdAt: now(),
      updatedAt: now(),
    },
    {
      id: "rec-3",
      projectId: 1,
      issueId: "issue-1829",
      issueType: "External API",
      title: "Add a 700ms timeout and circuit breaker",
      detail:
        "Bound payment provider waits and return a recoverable pending state.",
      impact: "Medium",
      effort: "1–2 days",
      risk: "Medium",
      status: "needs investigation",
      verification: "external span p95",
      createdAt: now(),
      updatedAt: now(),
    },
  ] as MemoryRecommendation[],
  verificationRuns: [
    {
      id: "run-028",
      projectId: 1,
      endpoint: "/v1/checkout/confirm",
      createdLabel: "Today, 14:26",
      status: "Improved",
      baselineP95: 1840,
      afterP95: 712,
      delta: "−61%",
      script: "checkout-smoke.js",
      createdAt: now(),
    },
    {
      id: "run-027",
      projectId: 1,
      endpoint: "/v1/catalog/search",
      createdLabel: "Yesterday, 17:42",
      status: "Improved",
      baselineP95: 742,
      afterP95: 298,
      delta: "−60%",
      script: "catalog-search.js",
      createdAt: now(),
    },
  ] as MemoryVerificationRun[],
  traces: [] as MemoryTrace[],
  spans: [] as MemorySpan[],
  endpointMetrics: [] as EndpointMetric[],
  investigations: [] as MemoryInvestigation[],
  alertRules: [
    {
      id: "rule-slow",
      projectId: 1,
      name: "Slow endpoint",
      ruleType: "slow_endpoint",
      threshold: 500,
      windowMinutes: 5,
      severity: "high",
      enabled: 1,
      notifyChannels: "in-app, email",
      createdAt: now(),
      updatedAt: now(),
      lastTriggeredAt: null,
    },
    {
      id: "rule-n-plus-one",
      projectId: 1,
      name: "N+1 query",
      ruleType: "n_plus_one",
      threshold: 10,
      windowMinutes: 5,
      severity: "critical",
      enabled: 1,
      notifyChannels: "in-app, slack",
      createdAt: now(),
      updatedAt: now(),
      lastTriggeredAt: null,
    },
    {
      id: "rule-error",
      projectId: 1,
      name: "Error spike",
      ruleType: "error_spike",
      threshold: 2,
      windowMinutes: 5,
      severity: "high",
      enabled: 1,
      notifyChannels: "in-app, email",
      createdAt: now(),
      updatedAt: now(),
      lastTriggeredAt: null,
    },
    {
      id: "rule-regression",
      projectId: 1,
      name: "Latency regression",
      ruleType: "regression",
      threshold: 10,
      windowMinutes: 15,
      severity: "medium",
      enabled: 1,
      notifyChannels: "in-app",
      createdAt: now(),
      updatedAt: now(),
      lastTriggeredAt: null,
    },
  ] as MemoryAlertRule[],
  alertDeliveries: [] as MemoryAlertDelivery[],
  apiKeys: [] as MemoryApiKey[],
  webhooks: [] as MemoryWebhook[],
  retentionPolicies: [] as MemoryRetentionPolicy[],
  logs: [] as Array<{
    id: string;
    projectId: number;
    environment: string;
    timestamp: Date;
    severity: string;
    body: string;
    traceId: string | null;
    spanId: string | null;
    attributes: Record<string, unknown>;
    capturedAt: Date;
  }>,
  metrics: [] as Array<{
    id: string;
    projectId: number;
    environment: string;
    metricName: string;
    value: number;
    timestamp: Date;
    traceId: string | null;
    spanId: string | null;
    attributes: Record<string, unknown>;
    capturedAt: Date;
  }>,
};

memoryStore.apiKeys.push(
  ...memoryStore.projects.map(project => ({
    id: `legacy-${project.id}`,
    projectId: project.id,
    environment: project.environment,
    name: "Legacy project key",
    keyPrefix: project.apiKeyPrefix,
    keyHash: project.apiKeyHash,
    version: project.apiKeyVersion,
    usageCount: 0,
    lastUsedAt: null,
    validUntil: null,
    revokedAt: project.apiKeyRevokedAt,
    createdAt: project.apiKeyLastRotatedAt,
  }))
);

function projectBySlug(slug: string) {
  return memoryStore.projects.find(project => project.slug === slug);
}

function percentile(values: number[], percentileValue: number) {
  if (values.length === 0) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[
    Math.min(
      ordered.length - 1,
      Math.max(0, Math.ceil(ordered.length * percentileValue) - 1)
    )
  ];
}

export function buildEndpointOptimization(
  metric: Omit<EndpointMetric, "optimization">
) {
  if (metric.bottleneck === "N+1 query") {
    return {
      title: "Batch repeated database calls",
      detail:
        "Replace per-item queries with one batched query or ORM eager load. Keep the database query shape stable and verify the returned row count.",
      codeHint:
        "Fetch all IDs in one query (`WHERE id IN (...)`) or use a DataLoader/batched loader; avoid queries inside loops.",
      expectedImpact: "Reduce database span count and endpoint p95",
      effort: "2–4 hours",
      risk: "Low",
    };
  }
  if (metric.bottleneck === "Error spike") {
    return {
      title: "Add guarded error handling and retry boundaries",
      detail:
        "Inspect the failing dependency, return a stable error contract, and add bounded retries only for idempotent operations.",
      codeHint:
        "Add a timeout, classify retryable 5xx/429 responses, and emit the trace error status plus dependency name.",
      expectedImpact: "Reduce 5xx rate and prevent retry storms",
      effort: "2–6 hours",
      risk: "Low",
    };
  }
  if (metric.bottleneck === "Slow endpoint") {
    if (
      metric.databaseSpanCount > 0 &&
      metric.databaseSpanCount / metric.sampleCount >= 2
    ) {
      return {
        title: "Reduce database work on the critical path",
        detail:
          "Review the slowest database spans, query plan, index coverage, and selected columns. Remove unnecessary round trips.",
        codeHint:
          "Run EXPLAIN on the slow query, add a selective index, and project only required columns.",
        expectedImpact: "Reduce p95 database and endpoint latency",
        effort: "1–4 hours",
        risk: "Low",
      };
    }
    if (metric.externalSpanCount > 0) {
      return {
        title: "Bound and parallelize external calls",
        detail:
          "Set a strict timeout, parallelize independent calls, and use a circuit breaker for repeated dependency failures.",
        codeHint:
          "Use Promise.all for independent calls and an AbortController/timeout for each external request.",
        expectedImpact: "Reduce critical-path wait time",
        effort: "2–8 hours",
        risk: "Medium",
      };
    }
    return {
      title: "Profile application CPU and cache opportunities",
      detail:
        "The endpoint is slow but database/external spans do not explain it. Profile CPU, serialization, and repeated in-process work.",
      codeHint:
        "Profile the handler, cache immutable results, and avoid synchronous JSON/serialization work on the critical path.",
      expectedImpact: "Reduce application-side p95 latency",
      effort: "2–6 hours",
      risk: "Low",
    };
  }
  return {
    title: "No immediate optimization required",
    detail:
      "The endpoint is within the configured latency and error thresholds. Keep monitoring for regressions.",
    codeHint: "Continue collecting traces and compare p95 after deployments.",
    expectedImpact: "Maintain current performance",
    effort: "Monitoring",
    risk: "None",
  };
}

function updateEndpointMetric(
  projectId: number,
  environment: string,
  endpoint: string,
  durationMs: number,
  statusCode: number,
  databaseSpans: number,
  externalSpans: number,
  nPlusOne: boolean,
  blockingSpans = 0,
  middlewareSpans = 0
) {
  const method = endpoint.split(" ")[0] || "GET";
  const route = endpoint.slice(method.length).trim() || "/";
  let metric = memoryStore.endpointMetrics.find(
    item =>
      item.projectId === projectId &&
      item.environment === environment &&
      item.endpoint === endpoint
  );
  if (!metric) {
    metric = {
      projectId,
      environment,
      endpoint,
      method,
      route,
      sampleCount: 0,
      averageDurationMs: 0,
      p50DurationMs: 0,
      p95DurationMs: 0,
      p99DurationMs: 0,
      baselineP95DurationMs: 0,
      baselineP99DurationMs: 0,
      regressionPercent: 0,
      anomalyScore: 0,
      errorRateBps: 0,
      databaseSpanCount: 0,
      externalSpanCount: 0,
      slowTraceCount: 0,
      nPlusOneTraceCount: 0,
      blockingSpanCount: 0,
      middlewareSpanCount: 0,
      bottleneck: "Healthy",
      confidence: 0,
      lastSeen: now(),
      durations: [],
      statusCodes: [],
      optimization: {
        title: "",
        detail: "",
        codeHint: "",
        expectedImpact: "",
        effort: "",
        risk: "",
      },
    };
    memoryStore.endpointMetrics.push(metric);
  }
  metric.durations.push(durationMs);
  metric.statusCodes.push(statusCode);
  if (metric.durations.length > 500) metric.durations.shift();
  if (metric.statusCodes.length > 500) metric.statusCodes.shift();
  metric.sampleCount = metric.durations.length;
  metric.averageDurationMs = Math.round(
    metric.durations.reduce((sum, value) => sum + value, 0) / metric.sampleCount
  );
  metric.p50DurationMs = percentile(metric.durations, 0.5);
  metric.p95DurationMs = percentile(metric.durations, 0.95);
  metric.p99DurationMs = percentile(metric.durations, 0.99);
  const baselineValues = memoryStore.traces
    .filter(
      item =>
        item.projectId === projectId &&
        item.environment === environment &&
        item.endpoint === endpoint &&
        Date.now() - item.capturedAt.getTime() >= 15 * 60_000
    )
    .map(item => item.durationMs);
  metric.baselineP95DurationMs = percentile(baselineValues, 0.95);
  metric.baselineP99DurationMs = percentile(baselineValues, 0.99);
  metric.regressionPercent =
    metric.baselineP95DurationMs > 0
      ? Math.round(
          (metric.p95DurationMs / metric.baselineP95DurationMs - 1) * 100
        )
      : 0;
  metric.anomalyScore =
    metric.baselineP95DurationMs > 0
      ? Math.min(100, Math.max(0, Math.round(metric.regressionPercent * 2)))
      : 0;
  metric.blockingSpanCount = (metric.blockingSpanCount ?? 0) + blockingSpans;
  metric.middlewareSpanCount =
    (metric.middlewareSpanCount ?? 0) + middlewareSpans;
  metric.errorRateBps = Math.round(
    (metric.statusCodes.filter(value => value >= 500).length /
      metric.sampleCount) *
      10_000
  );
  metric.databaseSpanCount += databaseSpans;
  metric.externalSpanCount += externalSpans;
  metric.slowTraceCount += durationMs > 500 ? 1 : 0;
  metric.nPlusOneTraceCount += nPlusOne ? 1 : 0;
  metric.lastSeen = now();
  metric.bottleneck =
    metric.nPlusOneTraceCount > 0
      ? "N+1 query"
      : metric.errorRateBps / 100 > 2
        ? "Error spike"
        : blockingSpans > 0
          ? "Blocking I/O"
          : middlewareSpans > 0
            ? "High-latency middleware"
            : (metric.regressionPercent ?? 0) >= 10
              ? "Latency regression"
              : metric.p95DurationMs > 500
                ? "Slow endpoint"
                : "Healthy";
  metric.confidence =
    metric.bottleneck === "N+1 query"
      ? 94
      : metric.bottleneck === "Error spike"
        ? 90
        : metric.bottleneck === "Slow endpoint"
          ? 91
          : metric.bottleneck === "Latency regression" ||
              metric.bottleneck === "Blocking I/O" ||
              metric.bottleneck === "High-latency middleware"
            ? 86
            : 0;
  const { optimization: _, ...metricWithoutOptimization } = metric;
  metric.optimization = buildEndpointOptimization(metricWithoutOptimization);
  return metric;
}

export function getMemoryApiKeyContext(apiKey: string) {
  const apiKeyHash = hashProjectApiKey(apiKey);
  const key = memoryStore.apiKeys.find(
    item =>
      item.keyHash === apiKeyHash &&
      item.revokedAt === null &&
      (!item.validUntil || item.validUntil.getTime() > Date.now())
  );
  if (key) {
    key.lastUsedAt = now();
    key.usageCount += 1;
    const project = memoryStore.projects.find(
      item => item.id === key.projectId
    );
    if (!project) return undefined;
    return {
      project,
      environment: key.environment,
      key,
    };
  }
  const project = memoryStore.projects.find(
    item => item.apiKeyHash === apiKeyHash && item.apiKeyRevokedAt === null
  );
  return project
    ? { project, environment: project.environment, key: null }
    : undefined;
}

function projectByKey(apiKey: string) {
  return getMemoryApiKeyContext(apiKey)?.project;
}

export function listMemoryEndpointMetrics(slug: string, environment?: string) {
  const project = projectBySlug(slug);
  return project
    ? memoryStore.endpointMetrics
        .filter(
          item =>
            item.projectId === project.id &&
            (!environment ||
              (item.environment ?? project.environment) === environment)
        )
        .sort((a, b) => b.p95DurationMs - a.p95DurationMs)
        .map(item => ({
          ...item,
          durations: undefined,
          statusCodes: undefined,
        }))
    : [];
}

function addIssue(
  projectId: number,
  type: string,
  severity: MemoryIssue["severity"],
  endpoint: string,
  title: string,
  evidence: string,
  impact: string,
  summary: string,
  rootCause: string,
  confidence: number,
  environment = "production"
) {
  const existing = memoryStore.issues.find(
    issue =>
      issue.projectId === projectId &&
      (issue.environment ?? environment) === environment &&
      issue.type === type &&
      issue.endpoint === endpoint &&
      Date.now() - issue.createdAt.getTime() < 10 * 60_000
  );
  if (existing) return existing;
  const issue: MemoryIssue = {
    id: `issue-${nanoid(8)}`,
    projectId,
    environment,
    type,
    severity,
    status: "open",
    endpoint,
    title,
    ageLabel: "Just now",
    impact,
    evidence,
    owner: "Unassigned",
    summary,
    rootCause,
    confidence,
    createdAt: now(),
    updatedAt: now(),
  };
  memoryStore.issues.unshift(issue);
  memoryStore.recommendations.unshift({
    id: `rec-${nanoid(8)}`,
    projectId,
    environment,
    issueId: issue.id,
    issueType: type,
    title: `Review ${title.toLowerCase()}`,
    detail: `Use the captured evidence to validate and apply a scoped fix for ${endpoint}.`,
    impact: severity === "critical" || severity === "high" ? "High" : "Medium",
    effort: "1–2 hrs",
    risk: "Low",
    status: "recommended",
    verification: "Controlled before/after comparison",
    createdAt: now(),
    updatedAt: now(),
  });
  return issue;
}

function normalizeAttrs(
  attrs: Array<{ key?: string; value?: Record<string, unknown> }> = []
) {
  return Object.fromEntries(
    attrs.map(item => {
      const key = item.key ?? "attribute";
      const value = item.value ?? {};
      return [
        key,
        value.stringValue ??
          value.intValue ??
          value.doubleValue ??
          value.boolValue ??
          value,
      ];
    })
  );
}

function maskAttributes(attributes: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => {
      if (
        /authorization|cookie|token|password|secret|api-key|connection-string/i.test(
          key
        )
      )
        return [key, "[REDACTED]"];
      if (typeof value === "string")
        return [
          key,
          value
            .replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]")
            .replace(/(https?:\/\/[^?]+)\?[^\s]+/gi, "$1?[REDACTED]"),
        ];
      return [key, value];
    })
  );
}

function spanKind(
  name: string,
  attributes: Record<string, unknown>
): MemorySpan["kind"] {
  const value =
    `${name} ${String(attributes["db.system"] ?? "")} ${String(attributes["http.host"] ?? "")} ${String(attributes["url.full"] ?? "")}`.toLowerCase();
  if (/redis|cache/.test(value)) return "cache";
  if (/select|insert|update|delete|postgres|mysql|mongo|db\./.test(value))
    return "database";
  if (/http|stripe|provider|external/.test(value)) return "external";
  return "application";
}

export function getMemoryProjectBySlug(slug: string) {
  return projectBySlug(slug);
}

export function getMemoryProjectByApiKey(apiKey: string) {
  return projectByKey(apiKey);
}

export function getMemoryOverview(slug: string, environment?: string) {
  const project = projectBySlug(slug);
  if (!project) return null;
  const selectedEnvironment = environment ?? project.environment;
  const snapshot = [...memoryStore.snapshots]
    .filter(
      item =>
        item.projectId === project.id &&
        item.environment === selectedEnvironment
    )
    .sort((a, b) => b.capturedAt.getTime() - a.capturedAt.getTime())[0];
  const trend = [...memoryStore.snapshots]
    .filter(
      item =>
        item.projectId === project.id &&
        item.environment === selectedEnvironment
    )
    .sort((a, b) => b.capturedAt.getTime() - a.capturedAt.getTime())
    .slice(0, 24)
    .reverse();
  return {
    project,
    snapshot,
    trend,
    issues: memoryStore.issues.filter(
      issue =>
        issue.projectId === project.id &&
        (issue.environment ?? project.environment) === selectedEnvironment
    ),
  };
}

export function getMemoryIssue(id: string) {
  return memoryStore.issues.find(issue => issue.id === id);
}

export function setMemoryIssueStatus(id: string, status: IssueStatus) {
  const issue = getMemoryIssue(id);
  if (!issue) return undefined;
  issue.status = status;
  issue.updatedAt = now();
  return issue;
}

export function setMemoryRecommendationStatus(
  id: string,
  status: RecommendationStatus
) {
  const recommendation = memoryStore.recommendations.find(
    item => item.id === id
  );
  if (!recommendation) return undefined;
  recommendation.status = status;
  recommendation.updatedAt = now();
  return recommendation;
}

export function runMemoryVerification(
  slug: string,
  endpoint: string,
  environment?: string
) {
  const project = projectBySlug(slug);
  if (!project) return undefined;
  const baselineP95 = endpoint.includes("catalog") ? 742 : 1840;
  const afterP95 = endpoint.includes("catalog") ? 284 : 698;
  const run = {
    id: `run-${nanoid(6)}`,
    projectId: project.id,
    environment: environment ?? project.environment,
    endpoint,
    createdLabel: "Just now",
    status: "Improved" as const,
    baselineP95,
    afterP95,
    delta: `−${Math.round((1 - afterP95 / baselineP95) * 100)}%`,
    script: endpoint.includes("catalog")
      ? "catalog-search.js"
      : "checkout-smoke.js",
    createdAt: now(),
  };
  memoryStore.verificationRuns.unshift(run);
  return run;
}

export function createMemoryProject(input: {
  name: string;
  framework: string;
  environment: string;
}) {
  const slug = `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${nanoid(4).toLowerCase()}`;
  const apiKeyPrefix = `tvx_${input.environment}_${slug.slice(0, 10)}`;
  const apiKey = createProjectApiKey(apiKeyPrefix);
  const project: MemoryProject = {
    id: Math.max(...memoryStore.projects.map(item => item.id)) + 1,
    ...input,
    slug,
    requestCount: 0,
    status: "healthy",
    apiKeyPrefix,
    apiKeyHash: hashProjectApiKey(apiKey),
    apiKeyVersion: 1,
    apiKeyLastRotatedAt: now(),
    apiKeyRevokedAt: null,
    createdAt: now(),
    updatedAt: now(),
  };
  memoryStore.projects.unshift(project);
  memoryStore.apiKeys.push({
    id: `key-${nanoid(8)}`,
    projectId: project.id,
    environment: input.environment,
    name: `${input.environment} ingest key`,
    keyPrefix: apiKeyPrefix,
    keyHash: project.apiKeyHash,
    version: 1,
    usageCount: 0,
    lastUsedAt: null,
    validUntil: null,
    revokedAt: null,
    createdAt: now(),
  });
  return { project, apiKey };
}

export function rotateMemoryProjectApiKey(currentApiKey: string) {
  const context = getMemoryApiKeyContext(currentApiKey);
  if (!context?.project) throw new Error("Invalid project API key");
  const result = createMemoryScopedApiKey(
    context.project.slug,
    context.environment,
    "Rotated ingest key",
    15
  );
  return { project: context.project, apiKey: result.apiKey };
}

export function createMemoryScopedApiKey(
  slug: string,
  environment: string,
  name: string,
  overlapMinutes = 0
) {
  const project = projectBySlug(slug);
  if (!project) throw new Error("Project not found");
  const active = memoryStore.apiKeys
    .filter(
      key =>
        key.projectId === project.id &&
        key.environment === environment &&
        !key.revokedAt
    )
    .sort((a, b) => b.version - a.version);
  const version = (active[0]?.version ?? 0) + 1;
  const keyPrefix = `tvx_${environment}_${project.slug.slice(0, 10)}`;
  const apiKey = createProjectApiKey(keyPrefix);
  const validUntil = overlapMinutes
    ? new Date(Date.now() + overlapMinutes * 60_000)
    : null;
  if (overlapMinutes && active[0]) active[0].validUntil = validUntil;
  const record: MemoryApiKey = {
    id: `key-${nanoid(8)}`,
    projectId: project.id,
    environment,
    name,
    keyPrefix,
    keyHash: hashProjectApiKey(apiKey),
    version,
    usageCount: 0,
    lastUsedAt: null,
    validUntil: null,
    revokedAt: null,
    createdAt: now(),
  };
  memoryStore.apiKeys.unshift(record);
  if (environment === project.environment) {
    project.apiKeyPrefix = keyPrefix;
    project.apiKeyHash = record.keyHash;
    project.apiKeyVersion = version;
    project.apiKeyLastRotatedAt = now();
    project.updatedAt = now();
  }
  return { key: record, apiKey };
}

export function listMemoryApiKeys(slug: string, environment?: string) {
  const project = projectBySlug(slug);
  return project
    ? memoryStore.apiKeys
        .filter(
          key =>
            key.projectId === project.id &&
            (!environment || key.environment === environment)
        )
        .map(({ keyHash: _secret, ...key }) => key)
    : [];
}

export function revokeMemoryApiKey(slug: string, id: string) {
  const project = projectBySlug(slug);
  const key = memoryStore.apiKeys.find(
    item => item.id === id && item.projectId === project?.id
  );
  if (!key) return undefined;
  key.revokedAt = now();
  const current = memoryStore.projects.find(item => item.id === key.projectId);
  if (current?.apiKeyHash === key.keyHash)
    current.apiKeyRevokedAt = key.revokedAt;
  return listMemoryApiKeys(slug, key.environment).find(item => item.id === id);
}

export function ingestMemoryTelemetry(input: {
  apiKeyPrefix: string;
  environment?: string;
  requests: number;
  rps: number;
  p95: number;
  p99?: number;
  errorRateBps?: number;
  cpu?: number;
  memory?: number;
}) {
  const context = getMemoryApiKeyContext(input.apiKeyPrefix);
  const project = context?.project;
  if (!project) throw new Error("Invalid project API key");
  const environment = context.environment;
  const p99 = input.p99 ?? Math.round(input.p95 * 1.48);
  const errorRateBps = input.errorRateBps ?? 42;
  memoryStore.snapshots.unshift({
    id: memoryStore.snapshots.length + 1,
    projectId: project.id,
    environment,
    requests: input.requests,
    rps: input.rps,
    averageLatency: Math.round(input.p95 * 0.52),
    p50: Math.round(input.p95 * 0.28),
    p95: input.p95,
    p99,
    errorRateBps,
    successRateBps: 10_000 - errorRateBps,
    databaseTime: Math.round(input.p95 * 0.46),
    externalTime: Math.round(input.p95 * 0.18),
    cpu: input.cpu ?? 42,
    memory: input.memory ?? 61,
    capturedAt: now(),
  });
  project.requestCount = input.requests;
  project.updatedAt = now();
  if (input.p95 > 500)
    addIssue(
      project.id,
      "Slow endpoint",
      "high",
      "telemetry snapshot",
      "Telemetry p95 exceeded 500ms",
      `p95 ${input.p95}ms`,
      `p95 ${input.p95}ms`,
      "A live telemetry snapshot crossed the configured latency threshold.",
      "The live p95 latency exceeded the slow-endpoint rule.",
      92,
      environment
    );
  if (errorRateBps / 100 > 2)
    addIssue(
      project.id,
      "Error spike",
      "high",
      "telemetry snapshot",
      "Live error rate crossed 2%",
      `${(errorRateBps / 100).toFixed(2)}% errors`,
      `${(errorRateBps / 100).toFixed(2)}% errors`,
      "The live error rate crossed the configured error-spike threshold.",
      "The ingest snapshot reported an elevated error rate.",
      90,
      environment
    );
  return {
    accepted: true,
    projectId: project.id,
    environment,
    capturedAt: new Date().toISOString(),
  };
}

export function ingestMemoryOtlpTraces(
  apiKey: string,
  payload: {
    resourceSpans?: Array<{
      resource?: {
        attributes?: Array<{ key?: string; value?: Record<string, unknown> }>;
      };
      scopeSpans?: Array<{ spans?: Array<Record<string, unknown>> }>;
    }>;
  }
) {
  const context = getMemoryApiKeyContext(apiKey);
  const project = context?.project;
  if (!project) throw new Error("Invalid project API key");
  const environment = context.environment;
  const inputSpans: Array<Record<string, unknown>> = [];
  for (const resource of payload.resourceSpans ?? []) {
    for (const scope of resource.scopeSpans ?? []) {
      for (const span of scope.spans ?? [])
        inputSpans.push({ ...span, resource });
    }
  }
  const byTrace = new Map<string, Array<Record<string, unknown>>>();
  for (const span of inputSpans) {
    const traceId = String(span.traceId ?? "");
    const spanId = String(span.spanId ?? "");
    if (!traceId || !spanId) continue;
    byTrace.set(traceId, [...(byTrace.get(traceId) ?? []), span]);
  }
  let detectedIssues = 0;
  let spanCount = 0;
  let maxDurationMs = 0;
  let maxNPlusOneCount = 0;
  let maxErrorRatePercent = 0;
  let maxRegressionPercent = 0;
  let maxBlockingIoCount = 0;
  let maxMiddlewareLatencyCount = 0;
  for (const [traceId, spans] of byTrace) {
    const parsed = spans.map(span => {
      const attrs = normalizeAttrs(
        (span.attributes as Array<{
          key?: string;
          value?: Record<string, unknown>;
        }>) ?? []
      );
      const resource = span.resource as
        | {
            resource?: {
              attributes?: Array<{
                key?: string;
                value?: Record<string, unknown>;
              }>;
            };
          }
        | undefined;
      const resourceAttrs = normalizeAttrs(
        resource?.resource?.attributes ?? []
      );
      const start = Number(span.startTimeUnixNano ?? 0) / 1_000_000;
      const end = Number(span.endTimeUnixNano ?? start) / 1_000_000;
      const method = String(
        attrs["http.method"] ?? attrs["http.request.method"] ?? "GET"
      );
      const route = String(
        attrs["http.route"] ??
          attrs["url.path"] ??
          attrs["http.target"] ??
          span.name ??
          "/"
      );
      const statusCode = Number(
        attrs["http.status_code"] ?? attrs["http.response.status_code"] ?? 200
      );
      return {
        id: String(span.spanId),
        traceId,
        parentSpanId: span.parentSpanId ? String(span.parentSpanId) : null,
        name: String(span.name ?? "span"),
        durationMs: Math.max(0, Number(span.durationMs ?? end - start)),
        serviceName: String(
          attrs["service.name"] ??
            resourceAttrs["service.name"] ??
            attrs["service"] ??
            "api"
        ),
        kind: spanKind(String(span.name ?? ""), attrs),
        start,
        end,
        statusCode: Number.isFinite(statusCode) ? statusCode : 200,
        endpoint: `${method} ${route}`,
        attributes: maskAttributes(attrs),
      };
    });
    const minStart = Math.min(...parsed.map(item => item.start));
    const durationMs = Math.max(
      0,
      Math.max(...parsed.map(item => item.end)) - minStart
    );
    const root = parsed.find(item => !item.parentSpanId) ?? parsed[0];
    const rootInput = spans.find(span => String(span.spanId) === root.id);
    const resource = rootInput?.resource as
      | {
          resource?: {
            attributes?: Array<{
              key?: string;
              value?: Record<string, unknown>;
            }>;
          };
        }
      | undefined;
    const resourceAttrs = normalizeAttrs(resource?.resource?.attributes ?? []);
    const deploymentTag =
      String(
        resourceAttrs["deployment.tag"] ??
          resourceAttrs["deployment.id"] ??
          resourceAttrs["service.version"] ??
          resourceAttrs["git.commit.sha"] ??
          ""
      ) || undefined;
    const trace: MemoryTrace = {
      id: traceId,
      projectId: project.id,
      environment,
      deploymentTag,
      operationName: root?.name ?? "OTLP trace",
      endpoint: root?.endpoint ?? "UNKNOWN",
      spanCount: parsed.length,
      durationMs: Math.round(durationMs),
      statusCode: root?.statusCode ?? 200,
      capturedAt: now(),
    };
    memoryStore.traces.unshift(trace);
    for (const item of parsed) {
      memoryStore.spans.unshift({
        id: item.id,
        projectId: project.id,
        traceId,
        parentSpanId: item.parentSpanId ?? null,
        environment,
        name: item.name,
        serviceName: item.serviceName,
        kind: item.kind,
        startOffsetMs: Math.max(0, item.start - minStart),
        durationMs: Math.max(0, item.end - item.start),
        statusCode: item.statusCode,
        attributes: item.attributes,
      });
    }
    spanCount += parsed.length;
    if (durationMs > 500) {
      addIssue(
        project.id,
        "Slow endpoint",
        "high",
        root.endpoint,
        `Slow endpoint: ${root.endpoint}`,
        `${Math.round(durationMs)}ms trace`,
        `${Math.round(durationMs)}ms`,
        "An OTLP trace exceeded the slow endpoint threshold.",
        "The captured trace duration exceeded 500ms.",
        91,
        environment
      );
      detectedIssues += 1;
    }
    const databaseSpans = parsed.filter(item => item.kind === "database");
    const externalSpans = parsed.filter(item => item.kind === "external");
    const nPlusOne = databaseSpans.length >= 10;
    const blockingSpans = parsed.filter(
      item =>
        /^(true|1)$/i.test(
          String(
            item.attributes["trevix.blocking_io"] ??
              item.attributes.blocking ??
              ""
          )
        ) || /sync|blocking|readFileSync|writeFileSync/i.test(item.name)
    );
    const middlewareSpans = parsed.filter(
      item =>
        /middleware|request hook|route hook/i.test(item.name) ||
        item.attributes["middleware.name"]
    );
    maxDurationMs = Math.max(maxDurationMs, durationMs);
    maxNPlusOneCount = Math.max(maxNPlusOneCount, databaseSpans.length);
    maxErrorRatePercent = Math.max(
      maxErrorRatePercent,
      (parsed.filter(item => item.statusCode >= 500).length / parsed.length) *
        100
    );
    maxBlockingIoCount = Math.max(
      maxBlockingIoCount,
      blockingSpans.filter(item => item.durationMs >= 25).length
    );
    maxMiddlewareLatencyCount = Math.max(
      maxMiddlewareLatencyCount,
      middlewareSpans.filter(item => item.durationMs >= 100).length
    );
    updateEndpointMetric(
      project.id,
      environment,
      root.endpoint,
      durationMs,
      root.statusCode,
      databaseSpans.length,
      externalSpans.length,
      nPlusOne,
      blockingSpans.length,
      middlewareSpans.length
    );
    if (nPlusOne) {
      addIssue(
        project.id,
        "N+1 query",
        "critical",
        root.endpoint,
        `Repeated database calls: ${root.endpoint}`,
        `${databaseSpans.length} database spans`,
        `${databaseSpans.length} repeats`,
        "The trace contains repeated database spans consistent with an N+1 pattern.",
        "Repeated database calls dominate the trace.",
        94,
        environment
      );
      detectedIssues += 1;
    }
    if (root.statusCode >= 500) {
      addIssue(
        project.id,
        "Error spike",
        "high",
        root.endpoint,
        `Server error: ${root.endpoint}`,
        `HTTP ${root.statusCode}`,
        `HTTP ${root.statusCode}`,
        "The trace returned a server error.",
        "The endpoint returned a 5xx status.",
        89,
        environment
      );
      detectedIssues += 1;
    }
    const slowBlocking = blockingSpans.find(item => item.durationMs >= 25);
    if (slowBlocking) {
      addIssue(
        project.id,
        "Blocking I/O",
        "high",
        root.endpoint,
        `Blocking I/O detected in ${root.endpoint}`,
        `${slowBlocking.name} · ${Math.round(slowBlocking.durationMs)}ms`,
        `${Math.round(slowBlocking.durationMs)}ms on request path`,
        "A synchronous or explicitly blocking span ran on the request path.",
        "Blocking work occupied the event loop during this request.",
        86,
        environment
      );
      detectedIssues += 1;
    }
    const slowMiddleware = middlewareSpans.find(item => item.durationMs >= 100);
    if (slowMiddleware) {
      addIssue(
        project.id,
        "High-latency middleware",
        "high",
        root.endpoint,
        `Slow middleware detected in ${root.endpoint}`,
        `${slowMiddleware.name} · ${Math.round(slowMiddleware.durationMs)}ms`,
        `${Math.round(slowMiddleware.durationMs)}ms middleware`,
        "A request middleware or hook consumed over 100ms.",
        "A middleware span is delaying the request path.",
        86,
        environment
      );
      detectedIssues += 1;
    }
    const baseline = memoryStore.traces
      .filter(
        item =>
          item.projectId === project.id &&
          item.environment === environment &&
          item.endpoint === root.endpoint &&
          item.id !== traceId &&
          Date.now() - item.capturedAt.getTime() >= 15 * 60_000 &&
          Date.now() - item.capturedAt.getTime() <= 7 * 86_400_000
      )
      .map(item => item.durationMs);
    if (baseline.length >= 5) {
      const baselineP95 = percentile(baseline, 0.95);
      const regressionPercent = baselineP95
        ? Math.round((durationMs / baselineP95 - 1) * 100)
        : 0;
      maxRegressionPercent = Math.max(maxRegressionPercent, regressionPercent);
      if (regressionPercent >= 10) {
        addIssue(
          project.id,
          "Latency regression",
          "high",
          root.endpoint,
          `p95 regressed ${regressionPercent}% after ${deploymentTag ?? "deployment"}`,
          `Current ${Math.round(durationMs)}ms vs baseline p95 ${baselineP95}ms`,
          `p95 +${regressionPercent}%`,
          `Current latency is above the rolling baseline after deployment ${deploymentTag ?? "tag unavailable"}.`,
          `Latency rose ${regressionPercent}% compared with the rolling baseline.`,
          88,
          environment
        );
        detectedIssues += 1;
      }
    }
  }
  return {
    accepted: true,
    traces: byTrace.size,
    spans: spanCount,
    detectedIssues,
    projectId: project.id,
    environment,
    maxDurationMs,
    maxNPlusOneCount,
    maxErrorRatePercent,
    maxRegressionPercent,
    maxBlockingIoCount,
    maxMiddlewareLatencyCount,
  };
}

export function listMemoryTraces(slug: string, environment?: string) {
  const project = projectBySlug(slug);
  return project
    ? memoryStore.traces
        .filter(
          trace =>
            trace.projectId === project.id &&
            (!environment ||
              (trace.environment ?? project.environment) === environment)
        )
        .sort((a, b) => b.capturedAt.getTime() - a.capturedAt.getTime())
    : [];
}

export function getMemoryTrace(
  traceId: string,
  projectId?: number,
  environment?: string
) {
  const trace = memoryStore.traces.find(
    item =>
      item.id === traceId &&
      (projectId === undefined || item.projectId === projectId) &&
      (!environment || item.environment === environment)
  );
  if (!trace) return null;
  const spans = memoryStore.spans
    .filter(item => item.traceId === traceId)
    .sort((a, b) => a.startOffsetMs - b.startOffsetMs);
  return { trace, spans };
}

export function investigateMemoryIssue(issueId: string) {
  const issue = getMemoryIssue(issueId);
  if (!issue) throw new Error("Issue not found");
  const report: MemoryInvestigation = {
    id: `ai-${nanoid(8)}`,
    issueId,
    projectId: issue.projectId,
    status: "completed",
    likelyRootCause: issue.rootCause,
    confidence: issue.confidence,
    reasoning: issue.summary,
    evidenceUsed: [issue.evidence, issue.impact],
    alternativeHypotheses: [
      "The issue may be amplified by a concurrent deploy or traffic shift.",
    ],
    recommendedActions: [
      "Capture a representative trace after the next fix and compare p95.",
    ],
    additionalDataNeeded: ["A wider trace sample and query plan."],
    limitations: [
      "In-process demo mode: evidence-only report; no database was configured.",
    ],
    createdAt: now(),
  };
  memoryStore.investigations.unshift(report);
  issue.status = "investigated";
  issue.updatedAt = now();
  return report;
}

export function getMemoryInvestigation(issueId: string) {
  return (
    memoryStore.investigations.find(report => report.issueId === issueId) ??
    null
  );
}

export function evaluateMemoryAlertRules(
  projectId: number,
  signal: {
    durationMs?: number;
    nPlusOneCount?: number;
    errorRatePercent?: number;
    regressionPercent?: number;
    endpoint?: string;
    evidence?: string;
  }
) {
  const triggered: Array<{
    ruleId: string;
    name: string;
    channelStatuses: Array<{ channel: string; status: string }>;
  }> = [];
  const nowValue = now();
  for (const rule of memoryStore.alertRules.filter(
    item => item.projectId === projectId && item.enabled === 1
  )) {
    const measured =
      rule.ruleType === "slow_endpoint"
        ? signal.durationMs
        : rule.ruleType === "n_plus_one"
          ? signal.nPlusOneCount
          : rule.ruleType === "error_spike"
            ? signal.errorRatePercent
            : signal.regressionPercent;
    if (measured === undefined || measured < rule.threshold) continue;
    if (
      rule.lastTriggeredAt &&
      nowValue.getTime() - rule.lastTriggeredAt.getTime() <
        rule.windowMinutes * 60_000
    )
      continue;
    rule.lastTriggeredAt = nowValue;
    rule.updatedAt = nowValue;
    const channelStatuses = rule.notifyChannels
      .split(",")
      .map(channel => ({ channel: channel.trim(), status: "queued" }));
    memoryStore.alertDeliveries.unshift({
      id: `delivery-${nanoid(8)}`,
      projectId,
      alertRuleId: rule.id,
      channel: rule.notifyChannels,
      status: "queued",
      payloadJson: JSON.stringify({
        ruleId: rule.id,
        projectId,
        rule: rule.name,
        ruleType: rule.ruleType,
        threshold: rule.threshold,
        measured,
        endpoint: signal.endpoint ?? "unknown",
        evidence:
          signal.evidence ?? "Live telemetry exceeded the configured threshold",
        occurredAt: nowValue.toISOString(),
      }),
      errorMessage: null,
      createdAt: nowValue,
      deliveredAt: null,
    });
    triggered.push({ ruleId: rule.id, name: rule.name, channelStatuses });
  }
  return triggered;
}
