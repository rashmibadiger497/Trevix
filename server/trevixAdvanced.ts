import { and, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "./db";
import { aiInvestigations, issues, projects, spans, traces } from "../drizzle/schema";
import { evaluateAlertRules, getProjectBySlug, getIssue } from "./trevixData";
import { invokeLLM } from "./_core/llm";

const SENSITIVE = /authorization|cookie|x-api-key|api-key|token|password|secret|client-secret|database-url|connection-string/i;
const maskValue = (key: string, value: unknown) => SENSITIVE.test(key) ? "[REDACTED]" : typeof value === "string" ? value.replace(/Bearer\s+[^\s]+/gi, "Bearer [REDACTED]").replace(/(https?:\/\/[^?]+)\?[^\s]+/gi, "$1?[REDACTED]") : value;
const maskSql = (value: string) => value.replace(/'(?:''|[^'])*'/g, "?").replace(/\b\d+(?:\.\d+)?\b/g, "?");
const sanitizeAttributes = (attributes: Record<string, unknown>) => Object.fromEntries(Object.entries(attributes).map(([key, value]) => [key, typeof value === "string" && /sql|query|statement/i.test(key) ? maskSql(value) : maskValue(key, value)]));
const attrValue = (attrs: Record<string, unknown>, key: string) => attrs[key] ?? attrs[`stringValue.${key}`] ?? attrs[`${key}`];
const normalizeAttrs = (attrs: any[] = []) => Object.fromEntries(attrs.map(item => { const key = item.key ?? "attribute"; const value = item.value ?? {}; return [key, value.stringValue ?? value.intValue ?? value.doubleValue ?? value.boolValue ?? value]; }));
const spanKind = (name: string, attrs: Record<string, unknown>): "application" | "database" | "external" | "cache" => { const value = `${name} ${attrValue(attrs, "db.system") ?? ""} ${attrValue(attrs, "http.host") ?? ""}`.toLowerCase(); if (/redis|cache/.test(value)) return "cache"; if (/select|insert|update|delete|postgres|mysql|mongo|db\./.test(value)) return "database"; if (/http|stripe|provider|external/.test(value)) return "external"; return "application"; };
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
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const matches = await db.select().from(projects).where(eq(projects.apiKeyPrefix, apiKey)).limit(1);
  const project = matches[0];
  if (!project) throw new Error("Invalid project API key");

  const inputSpans = (payload.resourceSpans ?? [])
    .flatMap(resource => (resource.scopeSpans ?? []).flatMap(scope => scope.spans ?? []).map(span => ({ ...span, resource })))
    .filter(span => span.traceId && span.spanId);
  if (inputSpans.length === 0) return { accepted: true, traces: 0, spans: 0, detectedIssues: 0 };

  const byTrace = new Map<string, any[]>();
  for (const item of inputSpans) byTrace.set(item.traceId, [...(byTrace.get(item.traceId) ?? []), item]);

  const traceRows: any[] = [];
  const spanRows: any[] = [];
  const detectionCandidates = new Map<string, { type: "N+1 query" | "Slow endpoint"; endpoint: string; items: any[]; durationMs: number; nPlusOneName?: string; nPlusOneCount?: number }>();
  let maxDurationMs = 0;
  let maxNPlusOneCount = 0;
  let maxErrorRatePercent = 0;

  for (const [traceId, items] of byTrace) {
    const durations = items.map(item => numberValue(item.durationMs ?? (numberValue(item.endTimeUnixNano) - numberValue(item.startTimeUnixNano)) / 1_000_000, 0));
    const durationMs = Math.max(...durations, 0);
    const root = items.find(item => !item.parentSpanId) ?? items[0];
    const rootAttrs = sanitizeAttributes(normalizeAttrs(root.attributes));
    const endpoint = String(attrValue(rootAttrs, "http.route") ?? attrValue(rootAttrs, "http.target") ?? root.name ?? "unknown");
    const trace = { id: traceId, projectId: project.id, environment: project.environment, serviceName: String(attrValue(rootAttrs, "service.name") ?? root.resource?.resource?.attributes?.[0]?.value?.stringValue ?? "unknown"), operationName: String(root.name ?? endpoint), endpoint, durationMs, statusCode: numberValue(attrValue(rootAttrs, "http.status_code"), 200), spanCount: items.length };
    traceRows.push(trace);

    const dbSpans = items.filter(item => spanKind(String(item.name ?? ""), normalizeAttrs(item.attributes)) === "database");
    const similar = new Map<string, number>();
    dbSpans.forEach(item => similar.set(String(item.name ?? "query"), (similar.get(String(item.name ?? "query")) ?? 0) + 1));
    const nPlusOne = [...similar.entries()].find(([, count]) => count >= 10);
    const nPlusOneCount = Math.max(0, ...similar.values());
    const errorRatePercent = items.length === 0 ? 0 : items.filter(item => numberValue(attrValue(sanitizeAttributes(normalizeAttrs(item.attributes)), "http.status_code"), 200) >= 500).length / items.length * 100;
    maxDurationMs = Math.max(maxDurationMs, durationMs);
    maxNPlusOneCount = Math.max(maxNPlusOneCount, nPlusOneCount);
    maxErrorRatePercent = Math.max(maxErrorRatePercent, errorRatePercent);

    for (const item of items) {
      const attrs = sanitizeAttributes(normalizeAttrs(item.attributes));
      const startOffsetMs = Math.max(0, Math.round((numberValue(item.startTimeUnixNano) - numberValue(root.startTimeUnixNano)) / 1_000_000));
      const duration = Math.max(1, Math.round(numberValue(item.durationMs ?? (numberValue(item.endTimeUnixNano) - numberValue(item.startTimeUnixNano)) / 1_000_000, 1)));
      spanRows.push({ id: item.spanId, traceId, projectId: project.id, parentSpanId: item.parentSpanId ?? null, serviceName: String(attrValue(attrs, "service.name") ?? "unknown"), name: String(item.name ?? "span"), kind: spanKind(String(item.name ?? ""), attrs), startOffsetMs, durationMs: duration, statusCode: numberValue(attrValue(attrs, "http.status_code"), 200), attributesJson: JSON.stringify(attrs) });
    }

    if (durationMs > 500 || nPlusOne) {
      const type = nPlusOne ? "N+1 query" : "Slow endpoint";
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
    await db.insert(issues).values({ id: issueId, projectId: project.id, type: candidate.type, severity: isNPlusOne ? "high" : candidate.durationMs > 1500 ? "critical" : "medium", status: "open", endpoint: candidate.endpoint, title: isNPlusOne ? `Repeated ${candidate.nPlusOneName} queries detected in ${candidate.endpoint}` : `Slow trace detected for ${candidate.endpoint}`, ageLabel: "Just now", impact: `trace ${candidate.durationMs}ms`, evidence: isNPlusOne ? `${candidate.nPlusOneCount} similar database spans` : `${candidate.durationMs}ms total duration`, owner: "Unassigned", summary: `Detected from an incoming OTLP batch with ${candidate.items.length} spans.`, rootCause: isNPlusOne ? `The trace contains ${candidate.nPlusOneCount} repeated database spans named ${candidate.nPlusOneName}.` : `The trace duration exceeded the configured bottleneck threshold.`, confidence: isNPlusOne ? 90 : 76 });
    detectedIssues += 1;
  }
  traceReadCache.clear();
  return { accepted: true, traces: byTrace.size, spans: inputSpans.length, detectedIssues };
}
export async function ingestOtlpMetrics(apiKey: string, payload: any) {
  const project = await (async () => { const db = await getDb(); if (!db) return undefined; return (await db.select().from(projects).where(eq(projects.apiKeyPrefix, apiKey)).limit(1))[0]; })();
  if (!project) throw new Error("Invalid project API key");
  const metrics = (payload.resourceMetrics ?? []).flatMap((resource: any) => (resource.scopeMetrics ?? []).flatMap((scope: any) => scope.metrics ?? []));
  const values = metrics.flatMap((metric: any) => [metric.gauge?.dataPoints?.at(-1)?.asDouble, metric.gauge?.dataPoints?.at(-1)?.asInt, metric.sum?.dataPoints?.at(-1)?.asDouble, metric.sum?.dataPoints?.at(-1)?.asInt]).map(Number).filter(Number.isFinite);
  return { accepted: true, metrics: metrics.length, numericValues: values.length, projectId: project.id };
}

export async function ingestOtlpLogs(apiKey: string, payload: any) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const project = (await db.select().from(projects).where(eq(projects.apiKeyPrefix, apiKey)).limit(1))[0];
  if (!project) throw new Error("Invalid project API key");
  const logs = (payload.resourceLogs ?? []).flatMap((resource: any) => (resource.scopeLogs ?? []).flatMap((scope: any) => scope.logRecords ?? []));
  return { accepted: true, logs: logs.length, projectId: project.id };
}

export async function listTraces(slug: string) {
  return cachedTraceRead(`list:${slug}`, async () => {
    const db = await getDb(); if (!db) return [];
    const project = await getProjectBySlug(slug); if (!project) return [];
    return db.select().from(traces).where(eq(traces.projectId, project.id)).orderBy(desc(traces.capturedAt)).limit(100);
  });
}
export async function getTrace(traceId: string) {
  return cachedTraceRead(`detail:${traceId}`, async () => {
    const db = await getDb(); if (!db) return null;
    const trace = (await db.select().from(traces).where(eq(traces.id, traceId)).limit(1))[0];
    if (!trace) return null;
    const traceSpans = await db.select().from(spans).where(eq(spans.traceId, traceId)).orderBy(spans.startOffsetMs);
    return { trace, spans: traceSpans.map(span => ({ ...span, attributes: JSON.parse(span.attributesJson) })) };
  });
}

const reportSchema = { name: "trevix_investigation", strict: true, schema: { type: "object", additionalProperties: false, properties: { likely_root_cause: { type: "string" }, confidence: { type: "integer" }, reasoning: { type: "string" }, evidence_used: { type: "array", items: { type: "string" } }, alternative_hypotheses: { type: "array", items: { type: "string" } }, recommended_actions: { type: "array", items: { type: "string" } }, additional_data_needed: { type: "array", items: { type: "string" } }, limitations: { type: "array", items: { type: "string" } } }, required: ["likely_root_cause", "confidence", "reasoning", "evidence_used", "alternative_hypotheses", "recommended_actions", "additional_data_needed", "limitations"] } };
const safeJson = (value: unknown) => JSON.stringify(value ?? []);

export async function investigateIssue(issueId: string) {
  const db = await getDb(); if (!db) throw new Error("Database is not available");
  const issue = await getIssue(issueId); if (!issue) throw new Error("Issue not found");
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
  const db = await getDb(); if (!db) return null;
  const row = (await db.select().from(aiInvestigations).where(eq(aiInvestigations.issueId, issueId)).orderBy(desc(aiInvestigations.createdAt)).limit(1))[0];
  if (!row) return null;
  return { ...row, evidenceUsed: JSON.parse(row.evidenceUsedJson), alternativeHypotheses: JSON.parse(row.alternativeHypothesesJson), recommendedActions: JSON.parse(row.recommendedActionsJson), additionalDataNeeded: JSON.parse(row.additionalDataNeededJson), limitations: JSON.parse(row.limitationsJson) };
}
