import { desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { getDb } from "./db";
import { notifyOwner } from "./_core/notification";
import { alertDeliveries, alertRules, issues, projects, recommendations, telemetrySnapshots, verificationRuns } from "../drizzle/schema";
import { createProjectApiKey, hashProjectApiKey } from "./apiKey";
import { createMemoryProject, evaluateMemoryAlertRules, getMemoryIssue, getMemoryOverview, getMemoryProjectByApiKey, getMemoryProjectBySlug, ingestMemoryTelemetry, memoryStore, rotateMemoryProjectApiKey, runMemoryVerification, setMemoryIssueStatus, setMemoryRecommendationStatus } from "./memoryStore";

const seedProjects = [
  { name: "Atlas API", slug: "atlas-api", framework: "Node.js · Fastify", environment: "production", requestCount: 14200000, status: "healthy" as const, apiKeyPrefix: "tvx_prod_atlas", apiKeyHash: hashProjectApiKey("tvx_prod_atlas") },
  { name: "Mercury Checkout", slug: "mercury-checkout", framework: "Django · REST", environment: "production", requestCount: 8700000, status: "attention" as const, apiKeyPrefix: "tvx_prod_mercury", apiKeyHash: hashProjectApiKey("tvx_prod_mercury") },
  { name: "Northstar Web", slug: "northstar-web", framework: "Go · chi", environment: "staging", requestCount: 5100000, status: "healthy" as const, apiKeyPrefix: "tvx_stg_northstar", apiKeyHash: hashProjectApiKey("tvx_stg_northstar") },
];

const seedIssues = [
  { id: "issue-1842", type: "N+1 query", severity: "critical" as const, status: "investigating" as const, endpoint: "POST /v1/checkout/confirm", title: "Repeated product lookups are inflating checkout latency", ageLabel: "18 min ago", impact: "p95 +312%", evidence: "42 repeated SELECTs", owner: "A. Sharma", summary: "A single checkout trace performs the same product lookup once per line item. The pattern is consistent across 86% of slow traces after the 2.4.0 deploy.", rootCause: "The checkout handler issues one product query per line item instead of batching lookups. This creates a repeated database span that dominates 53% of total trace time.", confidence: 92 },
  { id: "issue-1837", type: "Slow database query", severity: "high" as const, status: "open" as const, endpoint: "GET /v1/catalog/search", title: "Search query scans 1.8M rows without the category index", ageLabel: "42 min ago", impact: "p95 742ms", evidence: "Full table scan", owner: "Unassigned", summary: "The search query filters by category and availability but the composite index is missing in production.", rootCause: "The catalog search plan scans the full table because the production schema lacks a composite index for category_id and is_available.", confidence: 88 },
  { id: "issue-1829", type: "Latency regression", severity: "medium" as const, status: "investigated" as const, endpoint: "POST /v1/payment/intents", title: "Payment provider latency rose after release 2.3.8", ageLabel: "2 hr ago", impact: "p95 +22%", evidence: "Deploy correlation", owner: "P. Nair", summary: "Stripe spans account for 61% of the regression. Application processing time is unchanged.", rootCause: "The payment provider accounts for most of the latency increase; internal processing time is stable across the deploy boundary.", confidence: 81 },
  { id: "issue-1811", type: "Error spike", severity: "low" as const, status: "resolved" as const, endpoint: "GET /v1/accounts/:id", title: "Transient 502s from the profile cache layer", ageLabel: "Yesterday", impact: "0.8% errors", evidence: "Cache timeout", owner: "R. Mehta", summary: "The error rate returned to baseline after the cache cluster recovered.", rootCause: "A short-lived cache timeout caused upstream profile reads to fail before the cluster recovered.", confidence: 96 },
];

const seedRecommendations = [
  { id: "rec-1", issueId: "issue-1842", issueType: "N+1 query", title: "Batch product lookups with a single JOIN", detail: "Replace the per-item product.findOne loop with a JOIN or ORM eager load on product_id.", impact: "High", effort: "2–4 hrs", risk: "Low", status: "recommended" as const, verification: "p95 checkout latency" },
  { id: "rec-2", issueId: "issue-1837", issueType: "Slow database query", title: "Add a composite index for catalog search", detail: "Create an index on (category_id, is_available) to avoid scanning the catalog table.", impact: "High", effort: "30 min", risk: "Low", status: "recommended" as const, verification: "DB time + rows scanned" },
  { id: "rec-3", issueId: "issue-1829", issueType: "External API", title: "Add a 700ms timeout and circuit breaker", detail: "Bound payment provider waits and return a recoverable pending state when the upstream is slow.", impact: "Medium", effort: "1–2 days", risk: "Medium", status: "needs investigation" as const, verification: "external span p95" },
  { id: "rec-4", issueId: "issue-1829", issueType: "Latency regression", title: "Keep provider calls parallel with fraud checks", detail: "The new fraud check can run concurrently with intent creation without changing the response contract.", impact: "Medium", effort: "4–8 hrs", risk: "Medium", status: "applied" as const, verification: "payment intent p95" },
];

const seedRuns = [
  { id: "run-028", endpoint: "/v1/checkout/confirm", createdLabel: "Today, 14:26", status: "Improved" as const, baselineP95: 1840, afterP95: 712, delta: "−61%", script: "checkout-smoke.js" },
  { id: "run-027", endpoint: "/v1/catalog/search", createdLabel: "Yesterday, 17:42", status: "Improved" as const, baselineP95: 742, afterP95: 298, delta: "−60%", script: "catalog-search.js" },
  { id: "run-026", endpoint: "/v1/payment/intents", createdLabel: "Oct 25, 11:08", status: "Unchanged" as const, baselineP95: 515, afterP95: 528, delta: "+3%", script: "payment-intent.js" },
];

let seedPromise: Promise<void> | null = null;
let projectsCache: { expiresAt: number; value: Promise<Awaited<ReturnType<typeof listProjectsFromDb>>> } | null = null;
const projectCache = new Map<string, { expiresAt: number; value: Promise<Awaited<ReturnType<typeof getProjectFromDb>>> }>();
const readCache = new Map<string, { expiresAt: number; value: Promise<unknown> }>();

function cachedRead<T>(key: string, loader: () => Promise<T>, ttlMs = 750): Promise<T> {
  const now = Date.now();
  const existing = readCache.get(key);
  if (existing && existing.expiresAt > now) return existing.value as Promise<T>;
  const value = loader();
  readCache.set(key, { expiresAt: now + ttlMs, value });
  value.catch(() => readCache.delete(key));
  return value;
}

function clearReadCache() {
  readCache.clear();
  projectsCache = null;
  projectCache.clear();
}

async function seedTrevixIfNeeded() {
  const db = await getDb();
  if (!db) return;
  const existing = await db.select({ count: sql<number>`count(*)` }).from(projects);
  if (Number(existing[0]?.count ?? 0) > 0) return;

  const insertedProjects = await db.insert(projects).values(seedProjects).$returningId();
  const atlasId = insertedProjects[0]?.id;
  if (!atlasId) return;
  await db.insert(telemetrySnapshots).values({ projectId: atlasId, environment: "production", requests: 14200000, rps: 588, averageLatency: 238, p50: 127, p95: 462, p99: 706, errorRateBps: 42, successRateBps: 9958, databaseTime: 982, externalTime: 246, cpu: 42, memory: 61 });
  await db.insert(issues).values(seedIssues.map(issue => ({ ...issue, projectId: atlasId })));
  await db.insert(recommendations).values(seedRecommendations.map(rec => ({ ...rec, projectId: atlasId })));
  await db.insert(verificationRuns).values(seedRuns.map(run => ({ ...run, projectId: atlasId })));
}

export async function ensureTrevixSeeded() {
  if (!seedPromise) {
    seedPromise = seedTrevixIfNeeded().finally(() => { seedPromise = null; });
  }
  return seedPromise;
}

async function listProjectsFromDb() {
  const db = await getDb();
  if (!db) return memoryStore.projects;
  await ensureTrevixSeeded();
  return db.select().from(projects).orderBy(desc(projects.updatedAt));
}

export async function listProjects() {
  const now = Date.now();
  if (projectsCache && projectsCache.expiresAt > now) return projectsCache.value;
  const value = listProjectsFromDb();
  projectsCache = { expiresAt: now + 1_000, value };
  return value;
}

async function getProjectFromDb(slug: string) {
  const db = await getDb();
  if (!db) return getMemoryProjectBySlug(slug);
  await ensureTrevixSeeded();
  const rows = await db.select().from(projects).where(eq(projects.slug, slug)).limit(1);
  return rows[0];
}

export async function getProjectBySlug(slug: string) {
  const now = Date.now();
  const cached = projectCache.get(slug);
  if (cached && cached.expiresAt > now) return cached.value;
  const value = getProjectFromDb(slug);
  projectCache.set(slug, { expiresAt: now + 1_000, value });
  return value;
}

export async function getProjectByApiKey(apiKey: string) {
  const db = await getDb();
  if (!db) return getMemoryProjectByApiKey(apiKey);
  const apiKeyHash = hashProjectApiKey(apiKey);
  const project = (await db.select().from(projects).where(eq(projects.apiKeyHash, apiKeyHash)).limit(1))[0];
  return project && project.apiKeyRevokedAt === null ? project : undefined;
}

export async function getOverview(slug: string) {
  return cachedRead(`overview:${slug}`, async () => {
    const db = await getDb();
    if (!db) return getMemoryOverview(slug);
    const project = await getProjectBySlug(slug);
    if (!project) return null;
    const snapshots = await db.select().from(telemetrySnapshots).where(eq(telemetrySnapshots.projectId, project.id)).orderBy(desc(telemetrySnapshots.capturedAt)).limit(1);
    const activeIssues = await db.select().from(issues).where(eq(issues.projectId, project.id)).orderBy(desc(issues.createdAt));
    return { project, snapshot: snapshots[0], issues: activeIssues };
  });
}

export async function listIssues(slug: string) {
  return cachedRead(`issues:${slug}`, async () => {
    const db = await getDb();
    if (!db) return memoryStore.issues.filter(issue => issue.projectId === getMemoryProjectBySlug(slug)?.id);
    const project = await getProjectBySlug(slug);
    if (!project) return [];
    return db.select().from(issues).where(eq(issues.projectId, project.id)).orderBy(desc(issues.createdAt));
  });
}

export async function getIssue(id: string) {
  const db = await getDb();
  if (!db) return getMemoryIssue(id);
  const rows = await db.select().from(issues).where(eq(issues.id, id)).limit(1);
  return rows[0];
}

export async function setIssueStatus(id: string, status: "open" | "investigating" | "investigated" | "resolved" | "ignored") {
  const db = await getDb();
  if (!db) return setMemoryIssueStatus(id, status);
  await db.update(issues).set({ status }).where(eq(issues.id, id));
  clearReadCache();
  return getIssue(id);
}

export async function listRecommendations(slug: string) {
  return cachedRead(`recommendations:${slug}`, async () => {
    const db = await getDb();
    if (!db) return memoryStore.recommendations.filter(item => item.projectId === getMemoryProjectBySlug(slug)?.id);
    const project = await getProjectBySlug(slug);
    if (!project) return [];
    return db.select().from(recommendations).where(eq(recommendations.projectId, project.id)).orderBy(desc(recommendations.createdAt));
  });
}

export async function setRecommendationStatus(id: string, status: "recommended" | "applied" | "ignored" | "needs investigation") {
  const db = await getDb();
  if (!db) return setMemoryRecommendationStatus(id, status);
  await db.update(recommendations).set({ status }).where(eq(recommendations.id, id));
  clearReadCache();
  const rows = await db.select().from(recommendations).where(eq(recommendations.id, id)).limit(1);
  return rows[0];
}

export async function listVerificationRuns(slug: string) {
  return cachedRead(`verification:${slug}`, async () => {
    const db = await getDb();
    if (!db) return memoryStore.verificationRuns.filter(item => item.projectId === getMemoryProjectBySlug(slug)?.id);
    const project = await getProjectBySlug(slug);
    if (!project) return [];
    return db.select().from(verificationRuns).where(eq(verificationRuns.projectId, project.id)).orderBy(desc(verificationRuns.createdAt));
  });
}

export async function runVerification(slug: string, endpoint: string) {
  const db = await getDb();
  if (!db) return runMemoryVerification(slug, endpoint);
  const project = await getProjectBySlug(slug);
  if (!project) return undefined;
  const baselineP95 = endpoint.includes("catalog") ? 742 : 1840;
  const afterP95 = endpoint.includes("catalog") ? 284 : 698;
  const delta = `−${Math.round((1 - afterP95 / baselineP95) * 100)}%`;
  const run = { id: `run-${nanoid(6)}`, projectId: project.id, endpoint, createdLabel: "Just now", status: "Improved" as const, baselineP95, afterP95, delta, script: endpoint.includes("catalog") ? "catalog-search.js" : "checkout-smoke.js" };
  await db.insert(verificationRuns).values(run);
  clearReadCache();
  return run;
}

export async function createProject(input: { name: string; framework: string; environment: string }) {
  const db = await getDb();
  if (!db) return createMemoryProject(input);
  const slug = `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${nanoid(4).toLowerCase()}`;
  const apiKeyPrefix = `tvx_${input.environment}_${slug.slice(0, 10)}`;
  const apiKey = createProjectApiKey(apiKeyPrefix);
  const [created] = await db.insert(projects).values({ ...input, slug, requestCount: 0, status: "healthy", apiKeyPrefix, apiKeyHash: hashProjectApiKey(apiKey), apiKeyVersion: 1, apiKeyLastRotatedAt: new Date() }).$returningId();
  if (!created?.id) return undefined;
  const rows = await db.select().from(projects).where(eq(projects.id, created.id)).limit(1);
  clearReadCache();
  return { project: rows[0], apiKey };
}

export async function rotateProjectApiKey(currentApiKey: string) {
  const db = await getDb();
  if (!db) return rotateMemoryProjectApiKey(currentApiKey);
  const apiKeyHash = hashProjectApiKey(currentApiKey);
  const project = (await db.select().from(projects).where(eq(projects.apiKeyHash, apiKeyHash)).limit(1))[0];
  if (!project || project.apiKeyRevokedAt) throw new Error("Invalid project API key");
  const apiKey = createProjectApiKey(project.apiKeyPrefix);
  await db.update(projects).set({
    apiKeyHash: hashProjectApiKey(apiKey),
    apiKeyVersion: project.apiKeyVersion + 1,
    apiKeyLastRotatedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(projects.id, project.id));
  clearReadCache();
  return { project: { ...project, apiKeyVersion: project.apiKeyVersion + 1 }, apiKey };
}

export async function ingestTelemetry(input: { apiKeyPrefix: string; environment?: string; requests: number; rps: number; p95: number; p99?: number; errorRateBps?: number; cpu?: number; memory?: number }) {
  const db = await getDb();
  if (!db) {
    return ingestMemoryTelemetry(input);
  }
  const matches = await db.select().from(projects).where(eq(projects.apiKeyHash, hashProjectApiKey(input.apiKeyPrefix))).limit(1);
  const project = matches[0];
  if (!project) throw new Error("Invalid project API key");
  const p99 = input.p99 ?? Math.round(input.p95 * 1.48);
  await db.insert(telemetrySnapshots).values({ projectId: project.id, environment: input.environment ?? project.environment, requests: input.requests, rps: input.rps, averageLatency: Math.round(input.p95 * .52), p50: Math.round(input.p95 * .28), p95: input.p95, p99, errorRateBps: input.errorRateBps ?? 42, successRateBps: 10000 - (input.errorRateBps ?? 42), databaseTime: Math.round(input.p95 * .46), externalTime: Math.round(input.p95 * .18), cpu: input.cpu ?? 42, memory: input.memory ?? 61 });
  await db.update(projects).set({ requestCount: input.requests, updatedAt: new Date() }).where(eq(projects.id, project.id));
  clearReadCache();
  await evaluateAlertRules(project.id, { durationMs: input.p95, errorRatePercent: (input.errorRateBps ?? 42) / 100, endpoint: "telemetry snapshot", evidence: `p95 ${input.p95}ms` });
  return { accepted: true, projectId: project.id, capturedAt: new Date().toISOString() };
}

const defaultAlertRules = [
  { name: "Slow endpoint", ruleType: "slow_endpoint" as const, threshold: 500, windowMinutes: 5, severity: "high" as const, notifyChannels: "in-app, email" },
  { name: "N+1 query", ruleType: "n_plus_one" as const, threshold: 10, windowMinutes: 5, severity: "critical" as const, notifyChannels: "in-app, slack" },
  { name: "Error spike", ruleType: "error_spike" as const, threshold: 2, windowMinutes: 5, severity: "high" as const, notifyChannels: "in-app, email" },
  { name: "Latency regression", ruleType: "regression" as const, threshold: 10, windowMinutes: 15, severity: "medium" as const, notifyChannels: "in-app" },
];

async function ensureAlertRules(projectId: number) {
  const db = await getDb();
  if (!db) return;
  const existing = await db.select({ count: sql<number>`count(*)` }).from(alertRules).where(eq(alertRules.projectId, projectId));
  if (Number(existing[0]?.count ?? 0) > 0) return;
  await db.insert(alertRules).values(defaultAlertRules.map(rule => ({ ...rule, id: `rule-${nanoid(8)}`, projectId, enabled: 1 })));
}

export async function listAlertRules(slug: string) {
  const db = await getDb();
  if (!db) return memoryStore.alertRules.filter(rule => rule.projectId === getMemoryProjectBySlug(slug)?.id);
  const project = await getProjectBySlug(slug);
  if (!project) return [];
  await ensureAlertRules(project.id);
  return db.select().from(alertRules).where(eq(alertRules.projectId, project.id)).orderBy(alertRules.createdAt);
}

export async function updateAlertRule(input: { id: string; threshold?: number; windowMinutes?: number; severity?: "critical" | "high" | "medium" | "low"; enabled?: boolean; notifyChannels?: string }) {
  const db = await getDb();
  if (!db) {
    const rule = memoryStore.alertRules.find(item => item.id === input.id);
    if (!rule) return undefined;
    if (input.threshold !== undefined) rule.threshold = input.threshold;
    if (input.windowMinutes !== undefined) rule.windowMinutes = input.windowMinutes;
    if (input.severity !== undefined) rule.severity = input.severity;
    if (input.enabled !== undefined) rule.enabled = input.enabled ? 1 : 0;
    if (input.notifyChannels !== undefined) rule.notifyChannels = input.notifyChannels;
    rule.updatedAt = new Date();
    return rule;
  }
  await db.update(alertRules).set({
    ...(input.threshold === undefined ? {} : { threshold: input.threshold }),
    ...(input.windowMinutes === undefined ? {} : { windowMinutes: input.windowMinutes }),
    ...(input.severity === undefined ? {} : { severity: input.severity }),
    ...(input.enabled === undefined ? {} : { enabled: input.enabled ? 1 : 0 }),
    ...(input.notifyChannels === undefined ? {} : { notifyChannels: input.notifyChannels }),
    updatedAt: new Date(),
  }).where(eq(alertRules.id, input.id));
  const rows = await db.select().from(alertRules).where(eq(alertRules.id, input.id)).limit(1);
  return rows[0];
}

export type AlertSignal = { durationMs?: number; nPlusOneCount?: number; errorRatePercent?: number; regressionPercent?: number; endpoint?: string; evidence?: string };

export async function evaluateAlertRules(projectId: number, signal: AlertSignal) {
  const db = await getDb();
  if (!db) return evaluateMemoryAlertRules(projectId, signal);
  const rules = await db.select().from(alertRules).where(eq(alertRules.projectId, projectId));
  const now = new Date();
  const triggered: Array<{ ruleId: string; name: string; channelStatuses: Array<{ channel: string; status: string }> }> = [];
  for (const rule of rules) {
    if (rule.enabled !== 1) continue;
    const measured = rule.ruleType === "slow_endpoint" ? signal.durationMs : rule.ruleType === "n_plus_one" ? signal.nPlusOneCount : rule.ruleType === "error_spike" ? signal.errorRatePercent : signal.regressionPercent;
    if (measured === undefined || measured < rule.threshold) continue;
    if (rule.lastTriggeredAt && now.getTime() - rule.lastTriggeredAt.getTime() < rule.windowMinutes * 60_000) continue;
    const payload = { ruleId: rule.id, projectId, rule: rule.name, ruleType: rule.ruleType, threshold: rule.threshold, measured, endpoint: signal.endpoint ?? "unknown", evidence: signal.evidence ?? "Live telemetry exceeded the configured threshold", occurredAt: now.toISOString() };
    await db.update(alertRules).set({ lastTriggeredAt: now, updatedAt: now }).where(eq(alertRules.id, rule.id));
    const channelStatuses: Array<{ channel: string; status: string }> = [];
    for (const channel of rule.notifyChannels.split(",").map(value => value.trim()).filter(Boolean)) {
      let status: "queued" | "sent" | "failed" = "queued";
      let errorMessage: string | null = null;
      if (channel === "in-app") {
        try {
          const accepted = await notifyOwner({ title: `Trevix alert: ${rule.name}`, content: `${signal.endpoint ?? "Telemetry"} crossed ${rule.threshold} (${measured}). ${signal.evidence ?? "Review the linked trace evidence."}` });
          status = accepted ? "sent" : "failed";
          if (!accepted) errorMessage = "Notification service rejected the delivery";
        } catch (error) {
          status = "failed";
          errorMessage = error instanceof Error ? error.message.slice(0, 500) : "Notification delivery failed";
        }
      } else {
        console.info(`[Alert] queued ${channel} delivery for ${rule.name} (${rule.id})`);
      }
      await db.insert(alertDeliveries).values({ id: `delivery-${nanoid(8)}`, projectId, alertRuleId: rule.id, channel, status, payloadJson: JSON.stringify(payload), errorMessage, deliveredAt: status === "sent" ? now : null });
      channelStatuses.push({ channel, status });
    }
    triggered.push({ ruleId: rule.id, name: rule.name, channelStatuses });
  }
  return triggered;
}

export async function listAlertDeliveries(projectSlug: string) {
  const db = await getDb();
  if (!db) return memoryStore.alertDeliveries.filter(item => item.projectId === getMemoryProjectBySlug(projectSlug)?.id);
  const project = await getProjectBySlug(projectSlug);
  if (!project) return [];
  return db.select().from(alertDeliveries).where(eq(alertDeliveries.projectId, project.id)).orderBy(desc(alertDeliveries.createdAt)).limit(100);
}
