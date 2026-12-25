import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "./db";
import { aiInvestigations, issues, projects, spans, traces } from "../drizzle/schema";
import { evaluateAlertRules, getProjectBySlug, getIssue } from "./trevixData";
import { invokeLLM } from "./_core/llm";
import { hashProjectApiKey } from "./apiKey";
import { otlpLogsSchema, otlpMetricsSchema, otlpTracesSchema } from "./otlpValidation";
import { buildEndpointOptimization, getMemoryInvestigation, getMemoryProjectByApiKey, getMemoryTrace, investigateMemoryIssue, ingestMemoryOtlpTraces, listMemoryEndpointMetrics, listMemoryTraces } from "./memoryStore";

const SENSITIVE = /authorization|cookie|x-api-key|api-key|token|password|secret|client-secret|database-url|connection-string/i;
const maskValue = (key: string, value: unknown) => SENSITIVE.test(key) ? "[REDACTED]" : typeof value === "string" ? value.replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]").replace(/(https?:\/\/[^?]+)\?[^\s]+/gi, "$1?[REDACTED]") : value;
const maskSql = (value: string) => value.replace(/'(?:''|[^'])*'/g, "?").replace(/\b\d+(?:\.\d+)?\b/g, "?");
const sanitizeAttributes = (attributes: Record<string, unknown>) => Object.fromEntries(Object.entries(attributes).map(([key, value]) => [key, typeof value === "string" && /sql|query|statement/i.test(key) ? maskSql(value) : maskValue(key, value)]));
const attrValue = (attrs: Record<string, unknown>, key: string) => attrs[key] ?? attrs[`stringValue.${key}`] ?? attrs[`${key}`];
const normalizeAttrs = (attrs: any[] = []) => Object.fromEntries(attrs.map(item => { const key = item.key ?? "attribute"; const value = item.value ?? {}; return [key, value.stringValue ?? value.intValue ?? value.doubleValue ?? value.boolValue ?? value]; }));
const spanKind = (name: string, attrs: Record<string, unknown>, otelKind?: unknown): "application" | "database" | "external" | "cache" => {
  const value = `${name} ${attrValue(attrs, "db.system") ?? ""} ${attrValue(attrs, "http.host") ?? ""} ${attrValue(attrs, "url.full") ?? ""}`.toLowerCase();
  if (/redis|cache/.test(value)) return "cache";
  if (/select|insert|update|delete|postgres|mysql|mongo|db\./.test(value)) return "database";
  if (otelKind === 3 || /http|stripe|provider|external/.test(value)) return "external";
  return "application";
};
const numberValue = (value: unknown, fallback = 0) => { const n = Number(value); return Number.isFinite(n) ? n : fallback; };
const traceReadCache = new Map<string, { expiresAt: number; value: Promise<unknown> }>();

function cachedTraceRead<T>(key: string, loader: () => Promise<T>, ttlMs = 750): Promise<T> {
  const now = Date.now();
  const existing = traceReadCache.get(key);
  if (existing && existing.expiresAt > now) return existing.value as Promise<T>;
  const value = loader();
  traceReadCache.set(key, { expiresAt: now + ttlMs, value });
  value.catch(() => traceReadCache.delete(key));
  return value;
}

export type OtlpInput = { resourceSpans?: Array<{ resource?: { attributes?: any[] }; scopeSpans?: Array<{ spans?: Array<any> }> }> };

export async function ingestOtlpTraces(apiKey: string, payload: OtlpInput) {
  const parsedPayload = otlpTracesSchema.parse(payload);
  const db = await getDb();
  if (!db) return ingestMemoryOtlpTraces(apiKey, parsedPayload);
  const matches = await db.select().from(projects).where(eq(projects.apiKeyHash, hashProjectApiKey(apiKey))).limit(1);
  const project = matches[0];
  if (!project) throw new Error("Invalid project API key");

  const inputSpans = (parsedPayload.resourceSpans ?? [])
    .flatMap(resource => (resource.scopeSpans ?? []).flatMap(scope => scope.spans ?? []).map(span => ({ ...span, resource })))
    .filter(span => span.traceId && span.spanId);
  if (inputSpans.length === 0) return { accepted: true, traces: 0, spans: 0, detectedIssues: 0 };

  const byTrace = new Map<string, any[]>();
  for (const item of inputSpans) byTrace.set(item.traceId, [...(byTrace.get(item.traceId) ?? []), item]);

  const traceRows: any[] = [];
  const spanRows: any[] = [];
  const detectionCandidates = new Map<string, { type: "N+1 query" | "Slow endpoint" | "Error spike"; endpoint: string; items: any[]; durationMs: number; nPlusOneName?: string; nPlusOneCount?: number }>();
  let maxDurationMs = 0;
  let maxNPlusOneCount = 0;
  let maxErrorRatePercent = 0;

  for (const [traceId, items] of byTrace) {
    const durations = items.map(item => numberValue(item.durationMs ?? (numberValue(item.endTimeUnixNano) - numberValue(item.startTimeUnixNano)) / 1_000_000, 0));
    const durationMs = Math.max(...durations, 0);
    const root = items.find(item => !item.parentSpanId) ?? items[0];
    const rootAttrs = sanitizeAttributes(normalizeAttrs(root.attributes));
    const route = String(attrValue(rootAttrs, "http.route") ?? attrValue(rootAttrs, "url.path") ?? attrValue(rootAttrs, "http.target") ?? root.name ?? "unknown");
    const method = String(attrValue(rootAttrs, "http.method") ?? attrValue(rootAttrs, "http.request.method") ?? "GET");
    const endpoint = `${method} ${route}`;
    const statusCode = numberValue(attrValue(rootAttrs, "http.status_code") ?? attrValue(rootAttrs, "http.response.status_code"), 200);
    const trace = { id: traceId, projectId: project.id, environment: project.environment, serviceName: String(attrValue(rootAttrs, "service.name") ?? root.resource?.resource?.attributes?.[0]?.value?.stringValue ?? "unknown"), operationName: String(root.name ?? endpoint), endpoint, durationMs, statusCode, spanCount: items.length };
    traceRows.push(trace);

    const dbSpans = items.filter(item => spanKind(String(item.name ?? ""), normalizeAttrs(item.attributes), item.kind) === "database");
    const similar = new Map<string, number>();
    dbSpans.forEach(item => similar.set(String(item.name ?? "query"), (similar.get(String(item.name ?? "query")) ?? 0) + 1));
    const nPlusOne = [...similar.entries()].find(([, count]) => count >= 10);
    const nPlusOneCount = Math.max(0, ...similar.values());
    const errorRatePercent = items.length === 0 ? 0 : items.filter(item => {
      const attrs = sanitizeAttributes(normalizeAttrs(item.attributes));
      return numberValue(attrValue(attrs, "http.status_code") ?? attrValue(attrs, "http.response.status_code"), 200) >= 500;
    }).length / items.length * 100;
    maxDurationMs = Math.max(maxDurationMs, durationMs);
    maxNPlusOneCount = Math.max(maxNPlusOneCount, nPlusOneCount);
    maxErrorRatePercent = Math.max(maxErrorRatePercent, errorRatePercent);

    for (const item of items) {
      const attrs = sanitizeAttributes(normalizeAttrs(item.attributes));
      const startOffsetMs = Math.max(0, Math.round((numberValue(item.startTimeUnixNano) - numberValue(root.startTimeUnixNano)) / 1_000_000));
      const duration = Math.max(1, Math.round(numberValue(item.durationMs ?? (numberValue(item.endTimeUnixNano) - numberValue(item.startTimeUnixNano)) / 1_000_000, 1)));
      spanRows.push({ id: `${traceId}:${item.spanId}`, traceId, projectId: project.id, parentSpanId: item.parentSpanId ?? null, serviceName: String(attrValue(attrs, "service.name") ?? "unknown"), name: String(item.name ?? "span"), kind: spanKind(String(item.name ?? ""), attrs, item.kind), startOffsetMs, durationMs: duration, statusCode: numberValue(attrValue(attrs, "http.status_code") ?? attrValue(attrs, "http.response.status_code"), 200), attributesJson: JSON.stringify(attrs) });
    }

    if (durationMs > 500 || nPlusOne || statusCode >= 500) {
      const type = nPlusOne ? "N+1 query" : statusCode >= 500 ? "Error spike" : "Slow endpoint";
      const key = `${type}:${endpoint}`;
      if (!detectionCandidates.has(key)) detectionCandidates.set(key, { type, endpoint, items, durationMs, nPlusOneName: nPlusOne?.[0], nPlusOneCount: nPlusOne?.[1] });
    }
  }

  const writeChunks = async <T extends Record<string, unknown>>(rows: T[], writer: (chunk: T[]) => Promise<unknown>) => {
    for (let index = 0; index < rows.length; index += 100) await writer(rows.slice(index, index + 100));
  };
  await writeChunks(traceRows, chunk => db.insert(traces).values(chunk as any).onDuplicateKeyUpdate({ set: { durationMs: sql`VALUES(durationMs)`, spanCount: sql`VALUES(spanCount)`, statusCode: sql`VALUES(statusCode)` } }));
  await writeChunks(spanRows, chunk => db.insert(spans).values(chunk as any).onDuplicateKeyUpdate({ set: { durationMs: sql`VALUES(durationMs)`, attributesJson: sql`VALUES(attributesJson)` } }));

  await evaluateAlertRules(project.id, { durationMs: maxDurationMs, nPlusOneCount: maxNPlusOneCount, errorRatePercent: maxErrorRatePercent, endpoint: "OTLP batch", evidence: `${byTrace.size} trace(s), ${inputSpans.length} span(s)` });

  let detectedIssues = 0;
  for (const candidate of detectionCandidates.values()) {
    const recentDuplicate = (await db.select({ id: issues.id }).from(issues).where(and(eq(issues.projectId, project.id), eq(issues.type, candidate.type), eq(issues.endpoint, candidate.endpoint), sql`createdAt >= DATE_SUB(NOW(), INTERVAL 10 MINUTE)`)).limit(1))[0];
    if (recentDuplicate) continue;
    const issueId = `issue-${nanoid(8)}`;
    const isNPlusOne = candidate.type === "N+1 query";
    const isErrorSpike = candidate.type === "Error spike";
    await db.insert(issues).values({
      id: issueId,
      projectId: project.id,
      type: candidate.type,
      severity: isNPlusOne ? "high" : isErrorSpike ? "high" : candidate.durationMs > 1500 ? "critical" : "medium",
      status: "open",
      endpoint: candidate.endpoint,
      title: isNPlusOne ? `Repeated ${candidate.nPlusOneName} queries detected in ${candidate.endpoint}` : isErrorSpike ? `Server error detected for ${candidate.endpoint}` : `Slow trace detected for ${candidate.endpoint}`,
      ageLabel: "Just now",
      impact: isErrorSpike ? "HTTP 5xx" : `trace ${candidate.durationMs}ms`,
      evidence: isNPlusOne ? `${candidate.nPlusOneCount} similar database spans` : isErrorSpike ? "HTTP 5xx status" : `${candidate.durationMs}ms total duration`,
      owner: "Unassigned",
      summary: `Detected from an incoming OTLP batch with ${candidate.items.length} spans.`,
      rootCause: isNPlusOne ? `The trace contains ${candidate.nPlusOneCount} repeated database spans named ${candidate.nPlusOneName}.` : isErrorSpike ? "The endpoint returned a server error." : "The trace duration exceeded the configured bottleneck threshold.",
      confidence: isNPlusOne ? 90 : isErrorSpike ? 89 : 76,
    });
    detectedIssues += 1;
  }
  traceReadCache.clear();
  return { accepted: true, traces: byTrace.size, spans: inputSpans.length, detectedIssues };
}
export async function ingestOtlpMetrics(apiKey: string, payload: any) {
  const parsedPayload = otlpMetricsSchema.parse(payload);
  const project = await (async () => { const db = await getDb(); if (!db) return getMemoryProjectByApiKey(apiKey); return (await db.select().from(projects).where(eq(projects.apiKeyHash, hashProjectApiKey(apiKey))).limit(1))[0]; })();
  if (!project) throw new Error("Invalid project API key");
  const metrics = (parsedPayload.resourceMetrics ?? []).flatMap((resource: any) => (resource.scopeMetrics ?? []).flatMap((scope: any) => scope.metrics ?? []));
  const values = metrics.flatMap((metric: any) => [metric.gauge?.dataPoints?.at(-1)?.asDouble, metric.gauge?.dataPoints?.at(-1)?.asInt, metric.sum?.dataPoints?.at(-1)?.asDouble, metric.sum?.dataPoints?.at(-1)?.asInt]).map(Number).filter(Number.isFinite);
  return { accepted: true, metrics: metrics.length, numericValues: values.length, projectId: project.id };
}

export async function ingestOtlpLogs(apiKey: string, payload: any) {
  const parsedPayload = otlpLogsSchema.parse(payload);
  const db = await getDb(); if (!db) {
    const project = getMemoryProjectByApiKey(apiKey);
    if (!project) throw new Error("Invalid project API key");
    const logs = (parsedPayload.resourceLogs ?? []).flatMap((resource: any) => (resource.scopeLogs ?? []).flatMap((scope: any) => scope.logRecords ?? []));
    return { accepted: true, logs: logs.length, projectId: project.id };
  }
  const project = (await db.select().from(projects).where(eq(projects.apiKeyHash, hashProjectApiKey(apiKey))).limit(1))[0];
  if (!project) throw new Error("Invalid project API key");
  const logs = (parsedPayload.resourceLogs ?? []).flatMap((resource: any) => (resource.scopeLogs ?? []).flatMap((scope: any) => scope.logRecords ?? []));
  return { accepted: true, logs: logs.length, projectId: project.id };
}

export async function listTraces(slug: string) {
  return cachedTraceRead(`list:${slug}`, async () => {
    const db = await getDb(); if (!db) return listMemoryTraces(slug);
    const project = await getProjectBySlug(slug); if (!project) return [];
    return db.select().from(traces).where(eq(traces.projectId, project.id)).orderBy(desc(traces.capturedAt)).limit(100);
  });
}
export async function getTrace(traceId: string) {
  return cachedTraceRead(`detail:${traceId}`, async () => {
    const db = await getDb(); if (!db) return getMemoryTrace(traceId);
    const trace = (await db.select().from(traces).where(eq(traces.id, traceId)).limit(1))[0];
    if (!trace) return null;
    const traceSpans = await db.select().from(spans).where(eq(spans.traceId, traceId)).orderBy(spans.startOffsetMs);
    return { trace, spans: traceSpans.map(span => ({ ...span, attributes: JSON.parse(span.attributesJson) })) };
  });
}

function percentile(values: number[], percentileValue: number) {
  if (values.length === 0) return 0;
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.min(ordered.length - 1, Math.max(0, Math.ceil(ordered.length * percentileValue) - 1))];
}

export async function listEndpointMetrics(slug: string) {
  const db = await getDb();
  if (!db) return listMemoryEndpointMetrics(slug);
  const project = await getProjectBySlug(slug);
  if (!project) return [];
  const projectTraces = await db.select().from(traces).where(eq(traces.projectId, project.id)).orderBy(desc(traces.capturedAt)).limit(500);
  if (projectTraces.length === 0) return [];
  const traceIds = projectTraces.map(trace => trace.id);
  const projectSpans = await db.select().from(spans).where(inArray(spans.traceId, traceIds));
  const spansByTrace = new Map<string, Array<{ kind: string }>>();
  for (const span of projectSpans) {
    spansByTrace.set(span.traceId, [...(spansByTrace.get(span.traceId) ?? []), span]);
  }
  const grouped = new Map<string, Array<{ durationMs: number; statusCode: number; databaseSpans: number; externalSpans: number }>>();
  for (const trace of projectTraces) {
    const traceSpans = spansByTrace.get(trace.id) ?? [];
    const row = {
      durationMs: trace.durationMs,
      statusCode: trace.statusCode,
      databaseSpans: traceSpans.filter(span => span.kind === "database").length,
      externalSpans: traceSpans.filter(span => span.kind === "external").length,
    };
    grouped.set(trace.endpoint, [...(grouped.get(trace.endpoint) ?? []), row]);
  }
  return [...grouped.entries()].map(([endpoint, rows]) => {
    const durations = rows.map(row => row.durationMs);
    const statusCodes = rows.map(row => row.statusCode);
    const databaseSpanCount = rows.reduce((sum, row) => sum + row.databaseSpans, 0);
    const externalSpanCount = rows.reduce((sum, row) => sum + row.externalSpans, 0);
    const slowTraceCount = rows.filter(row => row.durationMs > 500).length;
    const nPlusOneTraceCount = rows.filter(row => row.databaseSpans >= 10).length;
    const errorRateBps = Math.round(statusCodes.filter(status => status >= 500).length / statusCodes.length * 10_000);
    const bottleneck = nPlusOneTraceCount > 0 ? "N+1 query" : errorRateBps / 100 > 2 ? "Error spike" : percentile(durations, .95) > 500 ? "Slow endpoint" : "Healthy";
    const method = endpoint.split(" ")[0] || "GET";
    const route = endpoint.slice(method.length).trim() || endpoint;
    const metric = {
      projectId: project.id,
      endpoint,
      method,
      route,
      sampleCount: rows.length,
      averageDurationMs: Math.round(durations.reduce((sum, value) => sum + value, 0) / rows.length),
      p50DurationMs: percentile(durations, .50),
      p95DurationMs: percentile(durations, .95),
      p99DurationMs: percentile(durations, .99),
      errorRateBps,
      databaseSpanCount,
      externalSpanCount,
      slowTraceCount,
      nPlusOneTraceCount,
      bottleneck,
      confidence: bottleneck === "N+1 query" ? 94 : bottleneck === "Error spike" ? 90 : bottleneck === "Slow endpoint" ? 91 : 0,
      lastSeen: projectTraces.find(trace => trace.endpoint === endpoint)?.capturedAt ?? new Date(),
      durations,
      statusCodes,
    } as const;
    return { ...metric, optimization: buildEndpointOptimization(metric) };
  }).sort((a, b) => b.p95DurationMs - a.p95DurationMs);
}

const reportSchema = { name: "trevix_investigation", strict: true, schema: { type: "object", additionalProperties: false, properties: { likely_root_cause: { type: "string" }, confidence: { type: "integer" }, reasoning: { type: "string" }, evidence_used: { type: "array", items: { type: "string" } }, alternative_hypotheses: { type: "array", items: { type: "string" } }, recommended_actions: { type: "array", items: { type: "string" } }, additional_data_needed: { type: "array", items: { type: "string" } }, limitations: { type: "array", items: { type: "string" } } }, required: ["likely_root_cause", "confidence", "reasoning", "evidence_used", "alternative_hypotheses", "recommended_actions", "additional_data_needed", "limitations"] } };
const safeJson = (value: unknown) => JSON.stringify(value ?? []);

export async function investigateIssue(issueId: string) {
  const db = await getDb();
  const issue = await getIssue(issueId); if (!issue) throw new Error("Issue not found");
  if (!db) return investigateMemoryIssue(issueId);
  const evidence = await db.select().from(traces).where(eq(traces.projectId, issue.projectId)).orderBy(desc(traces.capturedAt)).limit(12);
  const system = "You are Trevix, an evidence-constrained API performance investigator. Use only the supplied evidence. Do not invent facts. Return valid JSON only.";
  const prompt = JSON.stringify({ issue: { type: issue.type, title: issue.title, endpoint: issue.endpoint, summary: issue.summary, rootCause: issue.rootCause, confidence: issue.confidence }, relatedTraces: evidence.map(item => ({ id: item.id, durationMs: item.durationMs, endpoint: item.endpoint, spanCount: item.spanCount, statusCode: item.statusCode })) });
  let report: any;
  try {
    const result = await invokeLLM({ model: "gemini-3.8-flash", maxTokens: 3000, messages: [{ role: "system", content: system }, { role: "user", content: prompt }], responseFormat: { type: "json_schema", json_schema: reportSchema } });
    const content = result.choices?.[0]?.message?.content;
    report = JSON.parse(typeof content === "string" ? content.replace(/^```json\s*|\s*```$/g, "") : "{}");
  } catch (error) {
    report = { likely_root_cause: issue.rootCause, confidence: issue.confidence, reasoning: issue.summary, evidence_used: [issue.evidence, issue.impact], alternative_hypotheses: ["The issue may be amplified by a concurrent deploy or traffic shift."], recommended_actions: ["Capture a representative trace after the next fix and compare p95."], additional_data_needed: ["A wider trace sample and query plan."], limitations: [error instanceof Error ? "Managed AI investigation failed; showing evidence-only fallback." : "AI provider returned no usable output."] };
  }
  const row = { id: `ai-${nanoid(8)}`, issueId, projectId: issue.projectId, status: "completed" as const, likelyRootCause: String(report.likely_root_cause ?? issue.rootCause), confidence: Math.max(0, Math.min(100, numberValue(report.confidence, issue.confidence))), reasoning: String(report.reasoning ?? issue.summary), evidenceUsedJson: safeJson(report.evidence_used), alternativeHypothesesJson: safeJson(report.alternative_hypotheses), recommendedActionsJson: safeJson(report.recommended_actions), additionalDataNeededJson: safeJson(report.additional_data_needed), limitationsJson: safeJson(report.limitations) };
  await db.insert(aiInvestigations).values(row);
  await db.update(issues).set({ status: "investigated" }).where(eq(issues.id, issueId));
  return { ...row, evidenceUsed: report.evidence_used, alternativeHypotheses: report.alternative_hypotheses, recommendedActions: report.recommended_actions, additionalDataNeeded: report.additional_data_needed, limitations: report.limitations };
}

export async function getInvestigation(issueId: string) {
  const db = await getDb(); if (!db) return getMemoryInvestigation(issueId);
  const row = (await db.select().from(aiInvestigations).where(eq(aiInvestigations.issueId, issueId)).orderBy(desc(aiInvestigations.createdAt)).limit(1))[0];
  if (!row) return null;
  return { ...row, evidenceUsed: JSON.parse(row.evidenceUsedJson), alternativeHypotheses: JSON.parse(row.alternativeHypothesesJson), recommendedActions: JSON.parse(row.recommendedActionsJson), additionalDataNeeded: JSON.parse(row.additionalDataNeededJson), limitations: JSON.parse(row.limitationsJson) };
}
