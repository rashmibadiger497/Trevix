import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "./db";
import {
  aiInvestigations,
  issues,
  spans,
  telemetryLogs,
  telemetryMetrics,
  traces,
} from "../drizzle/schema";
import {
  applyRetention,
  evaluateAlertRules,
  getProjectApiKeyContext,
  getProjectBySlug,
  getIssue,
} from "./trevixData";
import { invokeLLM } from "./_core/llm";
import {
  otlpLogsSchema,
  otlpMetricsSchema,
  otlpTracesSchema,
} from "./otlpValidation";
import {
  buildEndpointOptimization,
  getMemoryApiKeyContext,
  getMemoryInvestigation,
  getMemoryProjectBySlug,
  getMemoryTrace,
  investigateMemoryIssue,
  ingestMemoryOtlpTraces,
  listMemoryEndpointMetrics,
  listMemoryTraces,
  memoryStore,
} from "./memoryStore";

const SENSITIVE =
  /authorization|cookie|x-api-key|api-key|token|password|secret|client-secret|database-url|connection-string/i;
const maskValue = (key: string, value: unknown) =>
  SENSITIVE.test(key)
    ? "[REDACTED]"
    : typeof value === "string"
      ? value
          .replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]")
          .replace(/(https?:\/\/[^?]+)\?[^\s]+/gi, "$1?[REDACTED]")
      : value;
const maskSql = (value: string) =>
  value.replace(/'(?:''|[^'])*'/g, "?").replace(/\b\d+(?:\.\d+)?\b/g, "?");
const sanitizeAttributes = (attributes: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => [
      key,
      typeof value === "string" && /sql|query|statement/i.test(key)
        ? maskSql(value)
        : maskValue(key, value),
    ])
  );
const attrValue = (attrs: Record<string, unknown>, key: string) =>
  attrs[key] ?? attrs[`stringValue.${key}`] ?? attrs[`${key}`];
const normalizeAttrs = (attrs: any[] = []) =>
  Object.fromEntries(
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
const spanKind = (
  name: string,
  attrs: Record<string, unknown>,
  otelKind?: unknown
): "application" | "database" | "external" | "cache" => {
  const value =
    `${name} ${attrValue(attrs, "db.system") ?? ""} ${attrValue(attrs, "http.host") ?? ""} ${attrValue(attrs, "url.full") ?? ""}`.toLowerCase();
  if (/redis|cache/.test(value)) return "cache";
  if (/select|insert|update|delete|postgres|mysql|mongo|db\./.test(value))
    return "database";
  if (otelKind === 3 || /http|stripe|provider|external/.test(value))
    return "external";
  return "application";
};
const numberValue = (value: unknown, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const traceReadCache = new Map<
  string,
  { expiresAt: number; value: Promise<unknown> }
>();

function cachedTraceRead<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = 750
): Promise<T> {
  const now = Date.now();
  const existing = traceReadCache.get(key);
  if (existing && existing.expiresAt > now) return existing.value as Promise<T>;
  const value = loader();
  traceReadCache.set(key, { expiresAt: now + ttlMs, value });
  value.catch(() => traceReadCache.delete(key));
  return value;
}

export type OtlpInput = {
  resourceSpans?: Array<{
    resource?: { attributes?: any[] };
    scopeSpans?: Array<{ spans?: Array<any> }>;
  }>;
};

export async function ingestOtlpTraces(apiKey: string, payload: OtlpInput) {
  const parsedPayload = otlpTracesSchema.parse(payload);
  const db = await getDb();
  if (!db) {
    const result = ingestMemoryOtlpTraces(apiKey, parsedPayload);
    const traceId = parsedPayload.resourceSpans
      ?.flatMap(resource => resource.scopeSpans ?? [])
      .flatMap(scope => scope.spans ?? [])
      .find(span => span.traceId)?.traceId;
    const projectSlug = memoryStore.projects.find(
      project => project.id === result.projectId
    )?.slug;
    await evaluateAlertRules(result.projectId, {
      environment: result.environment,
      projectSlug,
      traceId: traceId ? String(traceId) : undefined,
      durationMs: result.maxDurationMs,
      nPlusOneCount: result.maxNPlusOneCount,
      errorRatePercent: result.maxErrorRatePercent,
      regressionPercent: result.maxRegressionPercent,
      blockingIoCount: result.maxBlockingIoCount,
      middlewareLatencyCount: result.maxMiddlewareLatencyCount,
      endpoint: "OTLP batch",
      evidence: `${result.traces} trace(s), ${result.spans} span(s)`,
    });
    await applyRetention(result.projectId, result.environment);
    return result;
  }
  const keyContext = await getProjectApiKeyContext(apiKey);
  if (!keyContext) throw new Error("Invalid project API key");
  const { project, environment } = keyContext;

  const inputSpans = (parsedPayload.resourceSpans ?? [])
    .flatMap(resource =>
      (resource.scopeSpans ?? [])
        .flatMap(scope => scope.spans ?? [])
        .map(span => ({ ...span, resource }))
    )
    .filter(span => span.traceId && span.spanId);
  if (inputSpans.length === 0)
    return { accepted: true, traces: 0, spans: 0, detectedIssues: 0 };

  const byTrace = new Map<string, any[]>();
  for (const item of inputSpans)
    byTrace.set(item.traceId, [...(byTrace.get(item.traceId) ?? []), item]);

  const traceRows: any[] = [];
  const spanRows: any[] = [];
  const detectionCandidates = new Map<
    string,
    {
      type:
        | "N+1 query"
        | "Slow endpoint"
        | "Error spike"
        | "Blocking I/O"
        | "High-latency middleware"
        | "Latency regression";
      endpoint: string;
      items: any[];
      durationMs: number;
      nPlusOneName?: string;
      nPlusOneCount?: number;
      deploymentTag?: string;
      regressionPercent?: number;
      baselineP95?: number;
    }
  >();
  let maxDurationMs = 0;
  let maxNPlusOneCount = 0;
  let maxErrorRatePercent = 0;
  let maxBlockingIoCount = 0;
  let maxMiddlewareLatencyCount = 0;

  for (const [traceId, items] of byTrace) {
    const durations = items.map(item =>
      numberValue(
        item.durationMs ??
          (numberValue(item.endTimeUnixNano) -
            numberValue(item.startTimeUnixNano)) /
            1_000_000,
        0
      )
    );
    const durationMs = Math.max(...durations, 0);
    const root = items.find(item => !item.parentSpanId) ?? items[0];
    const rootAttrs = sanitizeAttributes(normalizeAttrs(root.attributes));
    const resourceAttrs = normalizeAttrs(
      root.resource?.resource?.attributes ?? []
    );
    const route = String(
      attrValue(rootAttrs, "http.route") ??
        attrValue(rootAttrs, "url.path") ??
        attrValue(rootAttrs, "http.target") ??
        root.name ??
        "unknown"
    );
    const method = String(
      attrValue(rootAttrs, "http.method") ??
        attrValue(rootAttrs, "http.request.method") ??
        "GET"
    );
    const endpoint = `${method} ${route}`;
    const statusCode = numberValue(
      attrValue(rootAttrs, "http.status_code") ??
        attrValue(rootAttrs, "http.response.status_code"),
      200
    );
    const deploymentTag =
      String(
        attrValue(resourceAttrs, "deployment.tag") ??
          attrValue(resourceAttrs, "deployment.id") ??
          attrValue(resourceAttrs, "service.version") ??
          attrValue(resourceAttrs, "git.commit.sha") ??
          ""
      ).slice(0, 120) || null;
    const trace = {
      id: traceId,
      projectId: project.id,
      environment,
      deploymentTag,
      serviceName: String(
        attrValue(rootAttrs, "service.name") ??
          attrValue(resourceAttrs, "service.name") ??
          "unknown"
      ),
      operationName: String(root.name ?? endpoint),
      endpoint,
      durationMs,
      statusCode,
      spanCount: items.length,
    };
    traceRows.push(trace);

    const dbSpans = items.filter(
      item =>
        spanKind(
          String(item.name ?? ""),
          normalizeAttrs(item.attributes),
          item.kind
        ) === "database"
    );
    const similar = new Map<string, number>();
    dbSpans.forEach(item =>
      similar.set(
        String(item.name ?? "query"),
        (similar.get(String(item.name ?? "query")) ?? 0) + 1
      )
    );
    const nPlusOne = [...similar.entries()].find(([, count]) => count >= 10);
    const nPlusOneCount = Math.max(0, ...similar.values());
    const errorRatePercent =
      items.length === 0
        ? 0
        : (items.filter(item => {
            const attrs = sanitizeAttributes(normalizeAttrs(item.attributes));
            return (
              numberValue(
                attrValue(attrs, "http.status_code") ??
                  attrValue(attrs, "http.response.status_code"),
                200
              ) >= 500
            );
          }).length /
            items.length) *
          100;
    maxDurationMs = Math.max(maxDurationMs, durationMs);
    maxNPlusOneCount = Math.max(maxNPlusOneCount, nPlusOneCount);
    maxErrorRatePercent = Math.max(maxErrorRatePercent, errorRatePercent);

    for (const item of items) {
      const attrs = sanitizeAttributes(normalizeAttrs(item.attributes));
      const itemResourceAttrs = normalizeAttrs(
        item.resource?.resource?.attributes ?? []
      );
      const startOffsetMs = Math.max(
        0,
        Math.round(
          (numberValue(item.startTimeUnixNano) -
            numberValue(root.startTimeUnixNano)) /
            1_000_000
        )
      );
      const duration = Math.max(
        1,
        Math.round(
          numberValue(
            item.durationMs ??
              (numberValue(item.endTimeUnixNano) -
                numberValue(item.startTimeUnixNano)) /
                1_000_000,
            1
          )
        )
      );
      spanRows.push({
        id: `${traceId}:${item.spanId}`,
        traceId,
        projectId: project.id,
        environment,
        parentSpanId: item.parentSpanId
          ? `${traceId}:${item.parentSpanId}`
          : null,
        serviceName: String(
          attrValue(attrs, "service.name") ??
            attrValue(itemResourceAttrs, "service.name") ??
            "unknown"
        ),
        name: String(item.name ?? "span"),
        kind: spanKind(String(item.name ?? ""), attrs, item.kind),
        startOffsetMs,
        durationMs: duration,
        statusCode: numberValue(
          attrValue(attrs, "http.status_code") ??
            attrValue(attrs, "http.response.status_code"),
          200
        ),
        attributesJson: JSON.stringify(attrs),
      });
    }

    if (durationMs > 500 || nPlusOne || statusCode >= 500) {
      const type = nPlusOne
        ? "N+1 query"
        : statusCode >= 500
          ? "Error spike"
          : "Slow endpoint";
      const key = `${type}:${endpoint}`;
      if (!detectionCandidates.has(key))
        detectionCandidates.set(key, {
          type,
          endpoint,
          items,
          durationMs,
          nPlusOneName: nPlusOne?.[0],
          nPlusOneCount: nPlusOne?.[1],
        });
    }
    const middlewareSpan = items
      .map(item => ({
        item,
        attrs: sanitizeAttributes(normalizeAttrs(item.attributes)),
        duration: numberValue(
          item.durationMs ??
            (numberValue(item.endTimeUnixNano) -
              numberValue(item.startTimeUnixNano)) /
              1_000_000
        ),
      }))
      .find(
        ({ item, attrs, duration }) =>
          duration >= 100 &&
          spanKind(String(item.name ?? ""), attrs, item.kind) ===
            "application" &&
          (/middleware|request hook|route hook/i.test(
            String(item.name ?? "")
          ) ||
            attrValue(attrs, "middleware.name"))
      );
    if (middlewareSpan)
      detectionCandidates.set(`High-latency middleware:${endpoint}`, {
        type: "High-latency middleware",
        endpoint,
        items: [middlewareSpan.item],
        durationMs: middlewareSpan.duration,
        deploymentTag: deploymentTag ?? undefined,
      });
    maxMiddlewareLatencyCount = Math.max(
      maxMiddlewareLatencyCount,
      middlewareSpan ? 1 : 0
    );
    const blockingSpan = items
      .map(item => ({
        item,
        attrs: sanitizeAttributes(normalizeAttrs(item.attributes)),
        duration: numberValue(
          item.durationMs ??
            (numberValue(item.endTimeUnixNano) -
              numberValue(item.startTimeUnixNano)) /
              1_000_000
        ),
      }))
      .find(
        ({ item, attrs, duration }) =>
          duration >= 25 &&
          (/^(true|1)$/i.test(
            String(
              attrValue(attrs, "trevix.blocking_io") ??
                attrValue(attrs, "blocking") ??
                ""
            )
          ) ||
            /sync|blocking|readFileSync|writeFileSync/i.test(
              String(item.name ?? "")
            ) ||
            /sync/i.test(
              String(attrValue(attrs, "nodejs.operation.type") ?? "")
            ))
      );
    if (blockingSpan)
      detectionCandidates.set(`Blocking I/O:${endpoint}`, {
        type: "Blocking I/O",
        endpoint,
        items: [blockingSpan.item],
        durationMs: blockingSpan.duration,
        deploymentTag: deploymentTag ?? undefined,
      });
    maxBlockingIoCount = Math.max(maxBlockingIoCount, blockingSpan ? 1 : 0);
  }

  const writeChunks = async <T extends Record<string, unknown>>(
    rows: T[],
    writer: (chunk: T[]) => Promise<unknown>
  ) => {
    for (let index = 0; index < rows.length; index += 100)
      await writer(rows.slice(index, index + 100));
  };
  await writeChunks(traceRows, chunk =>
    db
      .insert(traces)
      .values(chunk as any)
      .onDuplicateKeyUpdate({
        set: {
          durationMs: sql`VALUES(durationMs)`,
          spanCount: sql`VALUES(spanCount)`,
          statusCode: sql`VALUES(statusCode)`,
          deploymentTag: sql`VALUES(deploymentTag)`,
        },
      })
  );
  await writeChunks(spanRows, chunk =>
    db
      .insert(spans)
      .values(chunk as any)
      .onDuplicateKeyUpdate({
        set: {
          durationMs: sql`VALUES(durationMs)`,
          attributesJson: sql`VALUES(attributesJson)`,
          environment: sql`VALUES(environment)`,
        },
      })
  );

  const baselineSince = new Date(Date.now() - 7 * 86_400_000);
  const baselineUntil = new Date(Date.now() - 15 * 60_000);
  const history = await db
    .select({ endpoint: traces.endpoint, durationMs: traces.durationMs })
    .from(traces)
    .where(
      and(
        eq(traces.projectId, project.id),
        eq(traces.environment, environment),
        gte(traces.capturedAt, baselineSince),
        lte(traces.capturedAt, baselineUntil)
      )
    )
    .orderBy(desc(traces.capturedAt))
    .limit(2000);
  const historyByEndpoint = new Map<string, number[]>();
  for (const row of history)
    historyByEndpoint.set(row.endpoint, [
      ...(historyByEndpoint.get(row.endpoint) ?? []),
      row.durationMs,
    ]);
  const currentByEndpoint = new Map<string, number[]>();
  for (const row of traceRows)
    currentByEndpoint.set(row.endpoint, [
      ...(currentByEndpoint.get(row.endpoint) ?? []),
      row.durationMs,
    ]);
  let maxRegressionPercent = 0;
  for (const [endpoint, currentValues] of currentByEndpoint) {
    const prior = historyByEndpoint.get(endpoint) ?? [];
    if (prior.length < 5) continue;
    const baselineP95 = percentile(prior, 0.95);
    const currentP95 = percentile(currentValues, 0.95);
    const regressionPercent =
      baselineP95 > 0 ? Math.round((currentP95 / baselineP95 - 1) * 100) : 0;
    maxRegressionPercent = Math.max(maxRegressionPercent, regressionPercent);
    if (regressionPercent >= 10)
      detectionCandidates.set(`Latency regression:${endpoint}`, {
        type: "Latency regression",
        endpoint,
        items: [],
        durationMs: currentP95,
        baselineP95,
        regressionPercent,
        deploymentTag:
          traceRows.find(row => row.endpoint === endpoint)?.deploymentTag ??
          undefined,
      });
  }

  await evaluateAlertRules(project.id, {
    environment,
    projectSlug: project.slug,
    traceId: byTrace.keys().next().value,
    durationMs: maxDurationMs,
    nPlusOneCount: maxNPlusOneCount,
    errorRatePercent: maxErrorRatePercent,
    regressionPercent: maxRegressionPercent,
    blockingIoCount: maxBlockingIoCount,
    middlewareLatencyCount: maxMiddlewareLatencyCount,
    endpoint: "OTLP batch",
    evidence: `${byTrace.size} trace(s), ${inputSpans.length} span(s)`,
  });

  let detectedIssues = 0;
  for (const candidate of detectionCandidates.values()) {
    const recentDuplicate = (
      await db
        .select({ id: issues.id })
        .from(issues)
        .where(
          and(
            eq(issues.projectId, project.id),
            eq(issues.environment, environment),
            eq(issues.type, candidate.type),
            eq(issues.endpoint, candidate.endpoint),
            sql`createdAt >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)`
          )
        )
        .limit(1)
    )[0];
    if (recentDuplicate) continue;
    const issueId = `issue-${nanoid(8)}`;
    const isNPlusOne = candidate.type === "N+1 query";
    const isErrorSpike = candidate.type === "Error spike";
    await db.insert(issues).values({
      id: issueId,
      projectId: project.id,
      environment,
      type: candidate.type,
      severity: isNPlusOne
        ? "high"
        : isErrorSpike
          ? "high"
          : candidate.durationMs > 1500
            ? "critical"
            : "medium",
      status: "open",
      endpoint: candidate.endpoint,
      title: isNPlusOne
        ? `Repeated ${candidate.nPlusOneName} queries detected in ${candidate.endpoint}`
        : isErrorSpike
          ? `Server error detected for ${candidate.endpoint}`
          : candidate.type === "Blocking I/O"
            ? `Blocking I/O detected in ${candidate.endpoint}`
            : candidate.type === "High-latency middleware"
              ? `Slow middleware detected in ${candidate.endpoint}`
              : candidate.type === "Latency regression"
                ? `p95 regressed ${candidate.regressionPercent}% after ${candidate.deploymentTag ?? "recent deployment"}`
                : `Slow trace detected for ${candidate.endpoint}`,
      ageLabel: "Just now",
      impact: isErrorSpike
        ? "HTTP 5xx"
        : candidate.type === "Latency regression"
          ? `p95 +${candidate.regressionPercent}%`
          : `trace ${candidate.durationMs}ms`,
      evidence: isNPlusOne
        ? `${candidate.nPlusOneCount} similar database spans`
        : isErrorSpike
          ? "HTTP 5xx status"
          : candidate.type === "Latency regression"
            ? `Current p95 ${candidate.durationMs}ms vs. baseline ${candidate.baselineP95}ms`
            : `${candidate.durationMs}ms total duration`,
      owner: "Unassigned",
      summary:
        candidate.type === "Latency regression"
          ? `Current p95 is ${candidate.regressionPercent}% above the rolling seven-day baseline after deployment ${candidate.deploymentTag ?? "tag unavailable"}.`
          : `Detected from an incoming OTLP batch with ${candidate.items.length} spans.`,
      rootCause: isNPlusOne
        ? `The trace contains ${candidate.nPlusOneCount} repeated database spans named ${candidate.nPlusOneName}.`
        : isErrorSpike
          ? "The endpoint returned a server error."
          : candidate.type === "Blocking I/O"
            ? "A synchronous or explicitly blocking operation occupied the request path."
            : candidate.type === "High-latency middleware"
              ? "A middleware or request hook consumed over 100ms on the request path."
              : candidate.type === "Latency regression"
                ? `p95 rose ${candidate.regressionPercent}% compared with the rolling baseline.`
                : "The trace duration exceeded the configured bottleneck threshold.",
      confidence: isNPlusOne
        ? 90
        : isErrorSpike
          ? 89
          : candidate.type === "Latency regression"
            ? 88
            : 76,
    });
    detectedIssues += 1;
  }
  traceReadCache.clear();
  await applyRetention(project.id, environment);
  return {
    accepted: true,
    traces: byTrace.size,
    spans: inputSpans.length,
    detectedIssues,
    projectId: project.id,
    environment,
  };
}
function unixNanoDate(value: unknown) {
  try {
    const millis = BigInt(String(value ?? "0")) / 1_000_000n;
    const date = new Date(Number(millis));
    return Number.isFinite(date.getTime()) && date.getTime() > 0
      ? date
      : new Date();
  } catch {
    return new Date();
  }
}

export async function ingestOtlpMetrics(apiKey: string, payload: any) {
  const parsedPayload: any = otlpMetricsSchema.parse(payload);
  const db = await getDb();
  const keyContext = db
    ? await getProjectApiKeyContext(apiKey)
    : getMemoryApiKeyContext(apiKey);
  if (!keyContext?.project) throw new Error("Invalid project API key");
  const { project, environment } = keyContext;
  const resourceMetrics = parsedPayload.resourceMetrics ?? [];
  const rows: Array<{
    id: string;
    projectId: number;
    environment: string;
    metricName: string;
    value: number;
    timestamp: Date;
    traceId: string | null;
    spanId: string | null;
    attributesJson?: string;
    attributes?: Record<string, unknown>;
  }> = [];
  for (const resource of resourceMetrics) {
    const resourceAttrs = normalizeAttrs(resource.resource?.attributes ?? []);
    for (const scope of resource.scopeMetrics ?? []) {
      for (const metric of scope.metrics ?? []) {
        const dataPoints = [
          ...(metric.gauge?.dataPoints ?? []),
          ...(metric.sum?.dataPoints ?? []),
        ];
        for (const point of dataPoints) {
          const value = Number(point.asDouble ?? point.asInt);
          if (!Number.isFinite(value)) continue;
          const exemplar = (point.exemplars ?? []).find(
            (item: any) => item.traceId && item.spanId
          );
          rows.push({
            id: `metric-${nanoid(12)}`,
            projectId: project.id,
            environment,
            metricName: String(metric.name ?? "unknown").slice(0, 180),
            value,
            timestamp: unixNanoDate(point.timeUnixNano),
            traceId: exemplar?.traceId ? String(exemplar.traceId) : null,
            spanId: exemplar?.spanId ? String(exemplar.spanId) : null,
            attributes: sanitizeAttributes({
              ...resourceAttrs,
              ...normalizeAttrs(point.attributes ?? []),
            }),
          });
        }
      }
    }
  }
  if (!db)
    memoryStore.metrics.unshift(
      ...rows.map(({ attributesJson: _ignored, ...row }) => ({
        ...row,
        attributes: row.attributes ?? {},
        capturedAt: new Date(),
      }))
    );
  else if (rows.length)
    await db.insert(telemetryMetrics).values(
      rows.map(({ attributes, ...row }) => ({
        ...row,
        attributesJson: JSON.stringify(attributes ?? {}),
      }))
    );
  await applyRetention(project.id, environment);
  return {
    accepted: true,
    metrics: resourceMetrics.reduce(
      (total: number, resource: any) =>
        total +
        (resource.scopeMetrics ?? []).reduce(
          (sum: number, scope: any) => sum + (scope.metrics ?? []).length,
          0
        ),
      0
    ),
    numericValues: rows.length,
    projectId: project.id,
    environment,
  };
}

export async function listOtlpMetrics(
  slug: string,
  environment: string,
  limit = 100,
  traceId?: string,
  spanId?: string
) {
  const db = await getDb();
  if (!db) {
    const project = getMemoryProjectBySlug(slug);
    return project
      ? memoryStore.metrics
          .filter(
            row =>
              row.projectId === project.id &&
              row.environment === environment &&
              (!traceId || row.traceId === traceId) &&
              (!spanId || row.spanId === spanId)
          )
          .slice(-Math.min(limit, 500))
          .reverse()
      : [];
  }
  const project = await getProjectBySlug(slug);
  if (!project) return [];
  const rows = await db
    .select()
    .from(telemetryMetrics)
    .where(
      and(
        eq(telemetryMetrics.projectId, project.id),
        eq(telemetryMetrics.environment, environment),
        ...(traceId ? [eq(telemetryMetrics.traceId, traceId)] : []),
        ...(spanId ? [eq(telemetryMetrics.spanId, spanId)] : [])
      )
    )
    .orderBy(desc(telemetryMetrics.capturedAt))
    .limit(Math.min(Math.max(limit, 1), 500));
  return rows.map(({ attributesJson, ...row }) => ({
    ...row,
    attributes: JSON.parse(attributesJson),
  }));
}

export async function ingestOtlpLogs(apiKey: string, payload: any) {
  const parsedPayload: any = otlpLogsSchema.parse(payload);
  const db = await getDb();
  const keyContext = db
    ? await getProjectApiKeyContext(apiKey)
    : getMemoryApiKeyContext(apiKey);
  if (!keyContext?.project) throw new Error("Invalid project API key");
  const { project, environment } = keyContext;
  const rows: Array<{
    id: string;
    projectId: number;
    environment: string;
    timestamp: Date;
    severity: string;
    body: string;
    traceId: string | null;
    spanId: string | null;
    attributes: Record<string, unknown>;
  }> = [];
  for (const resource of parsedPayload.resourceLogs ?? []) {
    const resourceAttrs = normalizeAttrs(resource.resource?.attributes ?? []);
    for (const scope of resource.scopeLogs ?? []) {
      for (const record of scope.logRecords ?? []) {
        const attrs = sanitizeAttributes({
          ...resourceAttrs,
          ...normalizeAttrs(record.attributes ?? []),
        });
        const bodyValue =
          record.body?.stringValue ??
          record.body?.intValue ??
          record.body?.doubleValue ??
          record.body?.boolValue ??
          record.body ??
          "";
        const body = String(
          maskValue(
            "body",
            typeof bodyValue === "string"
              ? bodyValue
              : JSON.stringify(bodyValue)
          )
        ).slice(0, 4000);
        rows.push({
          id: `log-${nanoid(12)}`,
          projectId: project.id,
          environment,
          timestamp: unixNanoDate(
            record.timeUnixNano ?? record.observedTimeUnixNano
          ),
          severity: String(
            record.severityText ?? record.severityNumber ?? "INFO"
          ).slice(0, 32),
          body,
          traceId: record.traceId ? String(record.traceId) : null,
          spanId: record.spanId ? String(record.spanId) : null,
          attributes: attrs,
        });
      }
    }
  }
  if (!db)
    memoryStore.logs.unshift(
      ...rows.map(row => ({ ...row, capturedAt: new Date() }))
    );
  else if (rows.length)
    await db.insert(telemetryLogs).values(
      rows.map(({ attributes, ...row }) => ({
        ...row,
        attributesJson: JSON.stringify(attributes),
      }))
    );
  await applyRetention(project.id, environment);
  return {
    accepted: true,
    logs: rows.length,
    projectId: project.id,
    environment,
  };
}

export async function listTraces(slug: string, environment?: string) {
  const project = await getProjectBySlug(slug);
  const selectedEnvironment =
    environment ?? project?.environment ?? "production";
  return cachedTraceRead(`list:${slug}:${selectedEnvironment}`, async () => {
    const db = await getDb();
    if (!db)
      return listMemoryTraces(slug, selectedEnvironment).filter(
        trace => trace.deploymentTag !== "trevix-sample-baseline"
      );
    if (!project) return [];
    const rows = await db
      .select()
      .from(traces)
      .where(
        and(
          eq(traces.projectId, project.id),
          eq(traces.environment, selectedEnvironment)
        )
      )
      .orderBy(desc(traces.capturedAt))
      .limit(100);
    return rows.filter(row => row.deploymentTag !== "trevix-sample-baseline");
  });
}
export async function getTrace(
  traceId: string,
  slug: string,
  environment: string
) {
  const project = await getProjectBySlug(slug);
  return cachedTraceRead(
    `detail:${slug}:${environment}:${traceId}`,
    async () => {
      const db = await getDb();
      if (!db) return getMemoryTrace(traceId, project?.id, environment);
      if (!project) return null;
      const trace = (
        await db
          .select()
          .from(traces)
          .where(
            and(
              eq(traces.id, traceId),
              eq(traces.projectId, project.id),
              eq(traces.environment, environment)
            )
          )
          .limit(1)
      )[0];
      if (!trace) return null;
      const traceSpans = await db
        .select()
        .from(spans)
        .where(
          and(
            eq(spans.traceId, traceId),
            eq(spans.projectId, project.id),
            eq(spans.environment, environment)
          )
        )
        .orderBy(spans.startOffsetMs);
      return {
        trace,
        spans: traceSpans.map(span => ({
          ...span,
          attributes: JSON.parse(span.attributesJson),
        })),
      };
    }
  );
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

export async function listEndpointMetrics(slug: string, environment?: string) {
  const db = await getDb();
  if (!db) return listMemoryEndpointMetrics(slug, environment);
  const project = await getProjectBySlug(slug);
  if (!project) return [];
  const selectedEnvironment = environment ?? project.environment;
  const projectTraces = await db
    .select()
    .from(traces)
    .where(
      and(
        eq(traces.projectId, project.id),
        eq(traces.environment, selectedEnvironment)
      )
    )
    .orderBy(desc(traces.capturedAt))
    .limit(2000);
  if (projectTraces.length === 0) return [];
  const traceIds = projectTraces.map(trace => trace.id);
  const projectSpans = await db
    .select()
    .from(spans)
    .where(
      and(
        eq(spans.projectId, project.id),
        eq(spans.environment, selectedEnvironment),
        inArray(spans.traceId, traceIds)
      )
    );
  const spansByTrace = new Map<
    string,
    Array<{
      kind: string;
      name: string;
      durationMs: number;
      attributesJson: string;
    }>
  >();
  for (const span of projectSpans) {
    spansByTrace.set(span.traceId, [
      ...(spansByTrace.get(span.traceId) ?? []),
      span,
    ]);
  }
  const grouped = new Map<
    string,
    Array<{
      durationMs: number;
      statusCode: number;
      databaseSpans: number;
      externalSpans: number;
      blockingSpans: number;
      middlewareSpans: number;
      capturedAt: Date;
      deploymentTag: string | null;
    }>
  >();
  for (const trace of projectTraces) {
    const traceSpans = spansByTrace.get(trace.id) ?? [];
    const row = {
      durationMs: trace.durationMs,
      statusCode: trace.statusCode,
      databaseSpans: traceSpans.filter(span => span.kind === "database").length,
      externalSpans: traceSpans.filter(span => span.kind === "external").length,
      blockingSpans: traceSpans.filter(span => {
        const attrs = JSON.parse(span.attributesJson) as Record<
          string,
          unknown
        >;
        return (
          /^(true|1)$/i.test(
            String(attrs["trevix.blocking_io"] ?? attrs.blocking ?? "")
          ) || /sync|blocking|readFileSync|writeFileSync/i.test(span.name)
        );
      }).length,
      middlewareSpans: traceSpans.filter(span =>
        /middleware|request hook|route hook/i.test(span.name)
      ).length,
      capturedAt: trace.capturedAt,
      deploymentTag: trace.deploymentTag,
    };
    grouped.set(trace.endpoint, [...(grouped.get(trace.endpoint) ?? []), row]);
  }
  return [...grouped.entries()]
    .map(([endpoint, rows]) => {
      const durations = rows.map(row => row.durationMs);
      const cutoff = Date.now() - 15 * 60_000;
      const currentDurations = rows
        .filter(row => row.capturedAt.getTime() > cutoff)
        .map(row => row.durationMs);
      const baselineDurations = rows
        .filter(
          row =>
            row.capturedAt.getTime() <= cutoff &&
            row.capturedAt.getTime() > Date.now() - 7 * 86_400_000
        )
        .map(row => row.durationMs);
      const measuredDurations = currentDurations.length
        ? currentDurations
        : durations;
      const baselineP95DurationMs = percentile(baselineDurations, 0.95);
      const baselineP99DurationMs = percentile(baselineDurations, 0.99);
      const p95DurationMs = percentile(measuredDurations, 0.95);
      const p99DurationMs = percentile(measuredDurations, 0.99);
      const regressionPercent = baselineP95DurationMs
        ? Math.round((p95DurationMs / baselineP95DurationMs - 1) * 100)
        : 0;
      const anomalyScore =
        baselineDurations.length >= 5
          ? Math.min(100, Math.max(0, Math.round(regressionPercent * 2)))
          : 0;
      const statusCodes = rows.map(row => row.statusCode);
      const databaseSpanCount = rows.reduce(
        (sum, row) => sum + row.databaseSpans,
        0
      );
      const externalSpanCount = rows.reduce(
        (sum, row) => sum + row.externalSpans,
        0
      );
      const slowTraceCount = rows.filter(row => row.durationMs > 500).length;
      const nPlusOneTraceCount = rows.filter(
        row => row.databaseSpans >= 10
      ).length;
      const blockingSpanCount = rows.reduce(
        (sum, row) => sum + row.blockingSpans,
        0
      );
      const middlewareSpanCount = rows.reduce(
        (sum, row) => sum + row.middlewareSpans,
        0
      );
      const errorRateBps = Math.round(
        (statusCodes.filter(status => status >= 500).length /
          statusCodes.length) *
          10_000
      );
      const bottleneck =
        nPlusOneTraceCount > 0
          ? "N+1 query"
          : errorRateBps / 100 > 2
            ? "Error spike"
            : blockingSpanCount > 0
              ? "Blocking I/O"
              : middlewareSpanCount > 0
                ? "High-latency middleware"
                : regressionPercent >= 10 && baselineDurations.length >= 5
                  ? "Latency regression"
                  : p95DurationMs > 500
                    ? "Slow endpoint"
                    : "Healthy";
      const method = endpoint.split(" ")[0] || "GET";
      const route = endpoint.slice(method.length).trim() || endpoint;
      const metric = {
        projectId: project.id,
        environment: selectedEnvironment,
        endpoint,
        method,
        route,
        sampleCount: rows.length,
        averageDurationMs: Math.round(
          durations.reduce((sum, value) => sum + value, 0) / rows.length
        ),
        p50DurationMs: percentile(durations, 0.5),
        p95DurationMs,
        p99DurationMs,
        baselineP95DurationMs,
        baselineP99DurationMs,
        regressionPercent,
        anomalyScore,
        baselineSamples: baselineDurations.length,
        blockingSpanCount,
        middlewareSpanCount,
        errorRateBps,
        databaseSpanCount,
        externalSpanCount,
        slowTraceCount,
        nPlusOneTraceCount,
        bottleneck,
        confidence:
          bottleneck === "N+1 query"
            ? 94
            : bottleneck === "Error spike"
              ? 90
              : bottleneck === "Slow endpoint"
                ? 91
                : 0,
        lastSeen:
          projectTraces.find(trace => trace.endpoint === endpoint)
            ?.capturedAt ?? new Date(),
        deploymentTag:
          rows.find(row => row.deploymentTag)?.deploymentTag ?? null,
        durations,
        statusCodes,
      } as const;
      return { ...metric, optimization: buildEndpointOptimization(metric) };
    })
    .sort((a, b) => b.p95DurationMs - a.p95DurationMs);
}

export async function listServiceDependencies(
  slug: string,
  environment?: string
) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(slug)
    : getMemoryProjectBySlug(slug);
  if (!project) return { nodes: [], edges: [] };
  const selectedEnvironment = environment ?? project.environment;
  const traceRows = db
    ? await db
        .select()
        .from(traces)
        .where(
          and(
            eq(traces.projectId, project.id),
            eq(traces.environment, selectedEnvironment)
          )
        )
        .orderBy(desc(traces.capturedAt))
        .limit(500)
    : memoryStore.traces
        .filter(
          trace =>
            trace.projectId === project.id &&
            trace.environment === selectedEnvironment
        )
        .slice(0, 500);
  const traceIds = traceRows.map(row => row.id);
  const spanRows = db
    ? traceIds.length
      ? await db
          .select()
          .from(spans)
          .where(
            and(
              eq(spans.projectId, project.id),
              eq(spans.environment, selectedEnvironment),
              inArray(spans.traceId, traceIds)
            )
          )
      : []
    : memoryStore.spans.filter(
        span =>
          span.projectId === project.id &&
          span.environment === selectedEnvironment &&
          traceIds.includes(span.traceId)
      );
  const traceById = new Map(traceRows.map(row => [row.id, row]));
  const spansByTrace = new Map<string, any[]>();
  for (const row of spanRows) {
    const span = db
      ? {
          ...row,
          attributes: JSON.parse(
            (row as typeof spans.$inferSelect).attributesJson
          ),
        }
      : row;
    spansByTrace.set(row.traceId, [
      ...(spansByTrace.get(row.traceId) ?? []),
      span,
    ]);
  }
  const edgeSamples = new Map<
    string,
    Array<{ durationMs: number; failed: boolean }>
  >();
  const nodeSamples = new Map<
    string,
    Array<{ durationMs: number; failed: boolean }>
  >();
  for (const trace of traceRows) {
    const sampleSpans = spansByTrace.get(trace.id) ?? [];
    const spanMap = new Map(sampleSpans.map(span => [span.id, span]));
    for (const span of sampleSpans) {
      const service = String(span.serviceName || "unknown");
      nodeSamples.set(service, [
        ...(nodeSamples.get(service) ?? []),
        { durationMs: span.durationMs, failed: span.statusCode >= 500 },
      ]);
      const parentId = span.parentSpanId ? String(span.parentSpanId) : "";
      const parent =
        spanMap.get(parentId) ?? spanMap.get(`${trace.id}:${parentId}`);
      if (!parent || parent.serviceName === service) continue;
      const key = `${parent.serviceName}\u0000${service}`;
      edgeSamples.set(key, [
        ...(edgeSamples.get(key) ?? []),
        { durationMs: span.durationMs, failed: span.statusCode >= 500 },
      ]);
    }
  }
  const summarize = (
    samples: Array<{ durationMs: number; failed: boolean }>
  ) => ({
    requests: samples.length,
    averageLatencyMs: samples.length
      ? Math.round(
          samples.reduce((sum, row) => sum + row.durationMs, 0) / samples.length
        )
      : 0,
    p95LatencyMs: percentile(
      samples.map(row => row.durationMs),
      0.95
    ),
    errorRateBps: samples.length
      ? Math.round(
          (samples.filter(row => row.failed).length / samples.length) * 10_000
        )
      : 0,
  });
  return {
    nodes: [...nodeSamples]
      .map(([serviceName, samples]) => ({ serviceName, ...summarize(samples) }))
      .sort((a, b) => b.requests - a.requests),
    edges: [...edgeSamples]
      .map(([key, samples]) => {
        const [source, target] = key.split("\u0000");
        return { source, target, ...summarize(samples) };
      })
      .sort((a, b) => b.p95LatencyMs - a.p95LatencyMs),
  };
}

const reportSchema = {
  name: "trevix_investigation",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      likely_root_cause: { type: "string" },
      confidence: { type: "integer" },
      reasoning: { type: "string" },
      evidence_used: { type: "array", items: { type: "string" } },
      alternative_hypotheses: { type: "array", items: { type: "string" } },
      recommended_actions: { type: "array", items: { type: "string" } },
      additional_data_needed: { type: "array", items: { type: "string" } },
      limitations: { type: "array", items: { type: "string" } },
    },
    required: [
      "likely_root_cause",
      "confidence",
      "reasoning",
      "evidence_used",
      "alternative_hypotheses",
      "recommended_actions",
      "additional_data_needed",
      "limitations",
    ],
  },
};
const safeJson = (value: unknown) => JSON.stringify(value ?? []);

export async function investigateIssue(
  issueId: string,
  projectSlug: string,
  environment: string
) {
  const db = await getDb();
  const issue = await getIssue(issueId, projectSlug, environment);
  if (!issue)
    throw new Error("Issue not found in this project and environment");
  if (!db) return investigateMemoryIssue(issueId);
  const evidence = await db
    .select()
    .from(traces)
    .where(
      and(
        eq(traces.projectId, issue.projectId),
        eq(traces.environment, environment)
      )
    )
    .orderBy(desc(traces.capturedAt))
    .limit(12);
  const system =
    "You are Trevix, an evidence-constrained API performance investigator. Use only the supplied evidence. Do not invent facts. Return valid JSON only.";
  const prompt = JSON.stringify({
    issue: {
      type: issue.type,
      title: issue.title,
      endpoint: issue.endpoint,
      summary: issue.summary,
      rootCause: issue.rootCause,
      confidence: issue.confidence,
    },
    relatedTraces: evidence.map(item => ({
      id: item.id,
      durationMs: item.durationMs,
      endpoint: item.endpoint,
      spanCount: item.spanCount,
      statusCode: item.statusCode,
    })),
  });
  let report: any;
  try {
    const result = await invokeLLM({
      model: "gemini-3.8-flash",
      maxTokens: 3000,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      responseFormat: { type: "json_schema", json_schema: reportSchema },
    });
    const content = result.choices?.[0]?.message?.content;
    report = JSON.parse(
      typeof content === "string"
        ? content.replace(/^```json\s*|\s*```$/g, "")
        : "{}"
    );
  } catch (error) {
    report = {
      likely_root_cause: issue.rootCause,
      confidence: issue.confidence,
      reasoning: issue.summary,
      evidence_used: [issue.evidence, issue.impact],
      alternative_hypotheses: [
        "The issue may be amplified by a concurrent deploy or traffic shift.",
      ],
      recommended_actions: [
        "Capture a representative trace after the next fix and compare p95.",
      ],
      additional_data_needed: ["A wider trace sample and query plan."],
      limitations: [
        error instanceof Error
          ? "Managed AI investigation failed; showing evidence-only fallback."
          : "AI provider returned no usable output.",
      ],
    };
  }
  const row = {
    id: `ai-${nanoid(8)}`,
    issueId,
    projectId: issue.projectId,
    status: "completed" as const,
    likelyRootCause: String(report.likely_root_cause ?? issue.rootCause),
    confidence: Math.max(
      0,
      Math.min(100, numberValue(report.confidence, issue.confidence))
    ),
    reasoning: String(report.reasoning ?? issue.summary),
    evidenceUsedJson: safeJson(report.evidence_used),
    alternativeHypothesesJson: safeJson(report.alternative_hypotheses),
    recommendedActionsJson: safeJson(report.recommended_actions),
    additionalDataNeededJson: safeJson(report.additional_data_needed),
    limitationsJson: safeJson(report.limitations),
  };
  await db.insert(aiInvestigations).values(row);
  await db
    .update(issues)
    .set({ status: "investigated" })
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.projectId, issue.projectId),
        eq(issues.environment, environment)
      )
    );
  return {
    ...row,
    evidenceUsed: report.evidence_used,
    alternativeHypotheses: report.alternative_hypotheses,
    recommendedActions: report.recommended_actions,
    additionalDataNeeded: report.additional_data_needed,
    limitations: report.limitations,
  };
}

export async function getInvestigation(
  issueId: string,
  projectSlug: string,
  environment: string
) {
  const db = await getDb();
  const issue = await getIssue(issueId, projectSlug, environment);
  if (!issue) return null;
  if (!db) return getMemoryInvestigation(issueId);
  const row = (
    await db
      .select()
      .from(aiInvestigations)
      .where(
        and(
          eq(aiInvestigations.issueId, issueId),
          eq(aiInvestigations.projectId, issue.projectId)
        )
      )
      .orderBy(desc(aiInvestigations.createdAt))
      .limit(1)
  )[0];
  if (!row) return null;
  return {
    ...row,
    evidenceUsed: JSON.parse(row.evidenceUsedJson),
    alternativeHypotheses: JSON.parse(row.alternativeHypothesesJson),
    recommendedActions: JSON.parse(row.recommendedActionsJson),
    additionalDataNeeded: JSON.parse(row.additionalDataNeededJson),
    limitations: JSON.parse(row.limitationsJson),
  };
}
