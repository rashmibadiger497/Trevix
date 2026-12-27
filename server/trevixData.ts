import { and, desc, eq, gt, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { nanoid } from "nanoid";
import { getDb } from "./db";
import { notifyOwner } from "./_core/notification";
import {
  alertDeliveries,
  alertRules,
  issues,
  projectApiKeys,
  projects,
  projectWebhooks,
  recommendations,
  retentionPolicies,
  spans,
  telemetryLogs,
  telemetryMetrics,
  telemetrySnapshots,
  traces,
  verificationRuns,
} from "../drizzle/schema";
import { createProjectApiKey, hashProjectApiKey } from "./apiKey";
import {
  createMemoryProject,
  createMemoryScopedApiKey,
  getMemoryApiKeyContext,
  getMemoryIssue,
  getMemoryOverview,
  getMemoryProjectBySlug,
  ingestMemoryTelemetry,
  listMemoryApiKeys,
  memoryStore,
  revokeMemoryApiKey,
  runMemoryVerification,
  setMemoryIssueStatus,
  setMemoryRecommendationStatus,
} from "./memoryStore";

const seedProjects = [
  {
    name: "Atlas API",
    slug: "atlas-api",
    framework: "Node.js · Fastify",
    environment: "production",
    requestCount: 14200000,
    status: "healthy" as const,
    apiKeyPrefix: "tvx_prod_atlas",
    apiKeyHash: hashProjectApiKey("tvx_prod_atlas"),
  },
  {
    name: "Mercury Checkout",
    slug: "mercury-checkout",
    framework: "Django · REST",
    environment: "production",
    requestCount: 8700000,
    status: "attention" as const,
    apiKeyPrefix: "tvx_prod_mercury",
    apiKeyHash: hashProjectApiKey("tvx_prod_mercury"),
  },
  {
    name: "Northstar Web",
    slug: "northstar-web",
    framework: "Go · chi",
    environment: "staging",
    requestCount: 5100000,
    status: "healthy" as const,
    apiKeyPrefix: "tvx_stg_northstar",
    apiKeyHash: hashProjectApiKey("tvx_stg_northstar"),
  },
];

const seedIssues = [
  {
    id: "issue-1842",
    type: "N+1 query",
    severity: "critical" as const,
    status: "investigating" as const,
    endpoint: "POST /v1/checkout/confirm",
    title: "Repeated product lookups are inflating checkout latency",
    ageLabel: "18 min ago",
    impact: "p95 +312%",
    evidence: "42 repeated SELECTs",
    owner: "A. Sharma",
    summary:
      "A single checkout trace performs the same product lookup once per line item. The pattern is consistent across 86% of slow traces after the 2.4.0 deploy.",
    rootCause:
      "The checkout handler issues one product query per line item instead of batching lookups. This creates a repeated database span that dominates 53% of total trace time.",
    confidence: 92,
  },
  {
    id: "issue-1837",
    type: "Slow database query",
    severity: "high" as const,
    status: "open" as const,
    endpoint: "GET /v1/catalog/search",
    title: "Search query scans 1.8M rows without the category index",
    ageLabel: "42 min ago",
    impact: "p95 742ms",
    evidence: "Full table scan",
    owner: "Unassigned",
    summary:
      "The search query filters by category and availability but the composite index is missing in production.",
    rootCause:
      "The catalog search plan scans the full table because the production schema lacks a composite index for category_id and is_available.",
    confidence: 88,
  },
  {
    id: "issue-1829",
    type: "Latency regression",
    severity: "medium" as const,
    status: "investigated" as const,
    endpoint: "POST /v1/payment/intents",
    title: "Payment provider latency rose after release 2.3.8",
    ageLabel: "2 hr ago",
    impact: "p95 +22%",
    evidence: "Deploy correlation",
    owner: "P. Nair",
    summary:
      "Stripe spans account for 61% of the regression. Application processing time is unchanged.",
    rootCause:
      "The payment provider accounts for most of the latency increase; internal processing time is stable across the deploy boundary.",
    confidence: 81,
  },
  {
    id: "issue-1811",
    type: "Error spike",
    severity: "low" as const,
    status: "resolved" as const,
    endpoint: "GET /v1/accounts/:id",
    title: "Transient 502s from the profile cache layer",
    ageLabel: "Yesterday",
    impact: "0.8% errors",
    evidence: "Cache timeout",
    owner: "R. Mehta",
    summary:
      "The error rate returned to baseline after the cache cluster recovered.",
    rootCause:
      "A short-lived cache timeout caused upstream profile reads to fail before the cluster recovered.",
    confidence: 96,
  },
];

const seedRecommendations = [
  {
    id: "rec-1",
    issueId: "issue-1842",
    issueType: "N+1 query",
    title: "Batch product lookups with a single JOIN",
    detail:
      "Replace the per-item product.findOne loop with a JOIN or ORM eager load on product_id.",
    impact: "High",
    effort: "2–4 hrs",
    risk: "Low",
    status: "recommended" as const,
    verification: "p95 checkout latency",
  },
  {
    id: "rec-2",
    issueId: "issue-1837",
    issueType: "Slow database query",
    title: "Add a composite index for catalog search",
    detail:
      "Create an index on (category_id, is_available) to avoid scanning the catalog table.",
    impact: "High",
    effort: "30 min",
    risk: "Low",
    status: "recommended" as const,
    verification: "DB time + rows scanned",
  },
  {
    id: "rec-3",
    issueId: "issue-1829",
    issueType: "External API",
    title: "Add a 700ms timeout and circuit breaker",
    detail:
      "Bound payment provider waits and return a recoverable pending state when the upstream is slow.",
    impact: "Medium",
    effort: "1–2 days",
    risk: "Medium",
    status: "needs investigation" as const,
    verification: "external span p95",
  },
  {
    id: "rec-4",
    issueId: "issue-1829",
    issueType: "Latency regression",
    title: "Keep provider calls parallel with fraud checks",
    detail:
      "The new fraud check can run concurrently with intent creation without changing the response contract.",
    impact: "Medium",
    effort: "4–8 hrs",
    risk: "Medium",
    status: "applied" as const,
    verification: "payment intent p95",
  },
];

const seedRuns = [
  {
    id: "run-028",
    endpoint: "/v1/checkout/confirm",
    createdLabel: "Today, 14:26",
    status: "Improved" as const,
    baselineP95: 1840,
    afterP95: 712,
    delta: "−61%",
    script: "checkout-smoke.js",
  },
  {
    id: "run-027",
    endpoint: "/v1/catalog/search",
    createdLabel: "Yesterday, 17:42",
    status: "Improved" as const,
    baselineP95: 742,
    afterP95: 298,
    delta: "−60%",
    script: "catalog-search.js",
  },
  {
    id: "run-026",
    endpoint: "/v1/payment/intents",
    createdLabel: "Oct 25, 11:08",
    status: "Unchanged" as const,
    baselineP95: 515,
    afterP95: 528,
    delta: "+3%",
    script: "payment-intent.js",
  },
];

let seedPromise: Promise<void> | null = null;
let projectsCache: {
  expiresAt: number;
  value: Promise<Awaited<ReturnType<typeof listProjectsFromDb>>>;
} | null = null;
const projectCache = new Map<
  string,
  {
    expiresAt: number;
    value: Promise<Awaited<ReturnType<typeof getProjectFromDb>>>;
  }
>();
const readCache = new Map<
  string,
  { expiresAt: number; value: Promise<unknown> }
>();

function cachedRead<T>(
  key: string,
  loader: () => Promise<T>,
  ttlMs = 750
): Promise<T> {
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
  const existing = await db
    .select({ count: sql<number>`count(*)` })
    .from(projects);
  if (Number(existing[0]?.count ?? 0) > 0) return;

  const insertedProjects = await db
    .insert(projects)
    .values(seedProjects)
    .$returningId();
  await db.insert(projectApiKeys).values(
    insertedProjects.map((created, index) => ({
      id: `seed-key-${created.id}`,
      projectId: created.id,
      environment: seedProjects[index].environment,
      name: `${seedProjects[index].environment} legacy key`,
      keyPrefix: seedProjects[index].apiKeyPrefix,
      keyHash: seedProjects[index].apiKeyHash,
      version: 1,
    }))
  );
  const atlasId = insertedProjects[0]?.id;
  if (!atlasId) return;
  await db.insert(telemetrySnapshots).values({
    projectId: atlasId,
    environment: "production",
    requests: 14200000,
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
  });
  await db
    .insert(issues)
    .values(seedIssues.map(issue => ({ ...issue, projectId: atlasId })));
  await db
    .insert(recommendations)
    .values(seedRecommendations.map(rec => ({ ...rec, projectId: atlasId })));
  await db
    .insert(verificationRuns)
    .values(seedRuns.map(run => ({ ...run, projectId: atlasId })));
}

export async function ensureTrevixSeeded() {
  if (!seedPromise) {
    seedPromise = seedTrevixIfNeeded().finally(() => {
      seedPromise = null;
    });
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
  if (projectsCache && projectsCache.expiresAt > now)
    return projectsCache.value;
  const value = listProjectsFromDb();
  projectsCache = { expiresAt: now + 1_000, value };
  return value;
}

async function getProjectFromDb(slug: string) {
  const db = await getDb();
  if (!db) return getMemoryProjectBySlug(slug);
  await ensureTrevixSeeded();
  const rows = await db
    .select()
    .from(projects)
    .where(eq(projects.slug, slug))
    .limit(1);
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
  return (await getProjectApiKeyContext(apiKey))?.project;
}

export async function getProjectApiKeyContext(apiKey: string) {
  const db = await getDb();
  if (!db) {
    const context = getMemoryApiKeyContext(apiKey);
    return context?.project ? { ...context, key: context.key } : undefined;
  }
  await ensureTrevixSeeded();
  const apiKeyHash = hashProjectApiKey(apiKey);
  const now = new Date();
  const key = (
    await db
      .select()
      .from(projectApiKeys)
      .where(
        and(
          eq(projectApiKeys.keyHash, apiKeyHash),
          isNull(projectApiKeys.revokedAt),
          or(
            isNull(projectApiKeys.validUntil),
            gt(projectApiKeys.validUntil, now)
          )
        )
      )
      .limit(1)
  )[0];
  if (key) {
    await db
      .update(projectApiKeys)
      .set({
        usageCount: sql`${projectApiKeys.usageCount} + 1`,
        lastUsedAt: now,
      })
      .where(eq(projectApiKeys.id, key.id));
    const project = (
      await db
        .select()
        .from(projects)
        .where(eq(projects.id, key.projectId))
        .limit(1)
    )[0];
    return project ? { project, environment: key.environment, key } : undefined;
  }
  const knownKey = (
    await db
      .select({ id: projectApiKeys.id })
      .from(projectApiKeys)
      .where(eq(projectApiKeys.keyHash, apiKeyHash))
      .limit(1)
  )[0];
  if (knownKey) return undefined;
  const project = (
    await db
      .select()
      .from(projects)
      .where(eq(projects.apiKeyHash, apiKeyHash))
      .limit(1)
  )[0];
  return project && project.apiKeyRevokedAt === null
    ? { project, environment: project.environment, key: null }
    : undefined;
}

export async function getOverview(slug: string, environment?: string) {
  return cachedRead(
    `overview:${slug}:${environment ?? "default"}`,
    async () => {
      const db = await getDb();
      if (!db) return getMemoryOverview(slug, environment);
      const project = await getProjectBySlug(slug);
      if (!project) return null;
      const selectedEnvironment = environment ?? project.environment;
      const snapshots = await db
        .select()
        .from(telemetrySnapshots)
        .where(
          and(
            eq(telemetrySnapshots.projectId, project.id),
            eq(telemetrySnapshots.environment, selectedEnvironment)
          )
        )
        .orderBy(desc(telemetrySnapshots.capturedAt))
        .limit(1);
      const activeIssues = await db
        .select()
        .from(issues)
        .where(
          and(
            eq(issues.projectId, project.id),
            eq(issues.environment, selectedEnvironment)
          )
        )
        .orderBy(desc(issues.createdAt));
      const trend = await db
        .select()
        .from(telemetrySnapshots)
        .where(
          and(
            eq(telemetrySnapshots.projectId, project.id),
            eq(telemetrySnapshots.environment, selectedEnvironment)
          )
        )
        .orderBy(desc(telemetrySnapshots.capturedAt))
        .limit(24);
      return {
        project,
        snapshot: snapshots[0],
        issues: activeIssues,
        trend: trend.reverse(),
      };
    }
  );
}

export async function listIssues(slug: string, environment?: string) {
  return cachedRead(`issues:${slug}:${environment ?? "default"}`, async () => {
    const db = await getDb();
    if (!db)
      return memoryStore.issues.filter(
        issue =>
          issue.projectId === getMemoryProjectBySlug(slug)?.id &&
          (!environment ||
            (issue.environment ?? getMemoryProjectBySlug(slug)?.environment) ===
              environment)
      );
    const project = await getProjectBySlug(slug);
    if (!project) return [];
    return db
      .select()
      .from(issues)
      .where(
        and(
          eq(issues.projectId, project.id),
          eq(issues.environment, environment ?? project.environment)
        )
      )
      .orderBy(desc(issues.createdAt));
  });
}

export async function getIssue(id: string, slug: string, environment: string) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(slug)
    : getMemoryProjectBySlug(slug);
  if (!project) return undefined;
  if (!db) {
    const issue = getMemoryIssue(id);
    return issue?.projectId === project.id &&
      (issue.environment ?? project.environment) === environment
      ? issue
      : undefined;
  }
  const rows = await db
    .select()
    .from(issues)
    .where(
      and(
        eq(issues.id, id),
        eq(issues.projectId, project.id),
        eq(issues.environment, environment)
      )
    )
    .limit(1);
  return rows[0];
}

export async function setIssueStatus(
  id: string,
  slug: string,
  environment: string,
  status: "open" | "investigating" | "investigated" | "resolved" | "ignored"
) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(slug)
    : getMemoryProjectBySlug(slug);
  if (!project) return undefined;
  if (!db) {
    const issue = getMemoryIssue(id);
    return issue?.projectId === project.id &&
      (issue.environment ?? project.environment) === environment
      ? setMemoryIssueStatus(id, status)
      : undefined;
  }
  await db
    .update(issues)
    .set({ status })
    .where(
      and(
        eq(issues.id, id),
        eq(issues.projectId, project.id),
        eq(issues.environment, environment)
      )
    );
  clearReadCache();
  return getIssue(id, slug, environment);
}

export async function listRecommendations(slug: string, environment?: string) {
  return cachedRead(
    `recommendations:${slug}:${environment ?? "default"}`,
    async () => {
      const db = await getDb();
      if (!db)
        return memoryStore.recommendations.filter(
          item =>
            item.projectId === getMemoryProjectBySlug(slug)?.id &&
            (!environment ||
              (item.environment ??
                getMemoryProjectBySlug(slug)?.environment) === environment)
        );
      const project = await getProjectBySlug(slug);
      if (!project) return [];
      return db
        .select()
        .from(recommendations)
        .where(
          and(
            eq(recommendations.projectId, project.id),
            eq(recommendations.environment, environment ?? project.environment)
          )
        )
        .orderBy(desc(recommendations.createdAt));
    }
  );
}

export async function setRecommendationStatus(
  id: string,
  slug: string,
  environment: string,
  status: "recommended" | "applied" | "ignored" | "needs investigation"
) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(slug)
    : getMemoryProjectBySlug(slug);
  if (!project) return undefined;
  if (!db) {
    const row = memoryStore.recommendations.find(
      item =>
        item.id === id &&
        item.projectId === project.id &&
        (item.environment ?? project.environment) === environment
    );
    return row ? setMemoryRecommendationStatus(id, status) : undefined;
  }
  await db
    .update(recommendations)
    .set({ status })
    .where(
      and(
        eq(recommendations.id, id),
        eq(recommendations.projectId, project.id),
        eq(recommendations.environment, environment)
      )
    );
  clearReadCache();
  const rows = await db
    .select()
    .from(recommendations)
    .where(
      and(
        eq(recommendations.id, id),
        eq(recommendations.projectId, project.id),
        eq(recommendations.environment, environment)
      )
    )
    .limit(1);
  return rows[0];
}

export async function listVerificationRuns(slug: string, environment?: string) {
  return cachedRead(
    `verification:${slug}:${environment ?? "default"}`,
    async () => {
      const db = await getDb();
      if (!db)
        return memoryStore.verificationRuns.filter(
          item =>
            item.projectId === getMemoryProjectBySlug(slug)?.id &&
            (!environment ||
              (item.environment ??
                getMemoryProjectBySlug(slug)?.environment) === environment)
        );
      const project = await getProjectBySlug(slug);
      if (!project) return [];
      return db
        .select()
        .from(verificationRuns)
        .where(
          and(
            eq(verificationRuns.projectId, project.id),
            eq(verificationRuns.environment, environment ?? project.environment)
          )
        )
        .orderBy(desc(verificationRuns.createdAt));
    }
  );
}

export async function runVerification(
  slug: string,
  environment: string,
  endpoint: string
) {
  const db = await getDb();
  if (!db) return runMemoryVerification(slug, endpoint, environment);
  const project = await getProjectBySlug(slug);
  if (!project) return undefined;
  const baselineP95 = endpoint.includes("catalog") ? 742 : 1840;
  const afterP95 = endpoint.includes("catalog") ? 284 : 698;
  const delta = `−${Math.round((1 - afterP95 / baselineP95) * 100)}%`;
  const run = {
    id: `run-${nanoid(6)}`,
    projectId: project.id,
    environment,
    endpoint,
    createdLabel: "Just now",
    status: "Improved" as const,
    baselineP95,
    afterP95,
    delta,
    script: endpoint.includes("catalog")
      ? "catalog-search.js"
      : "checkout-smoke.js",
  };
  await db.insert(verificationRuns).values(run);
  clearReadCache();
  return run;
}

export async function createProject(input: {
  name: string;
  framework: string;
  environment: string;
}) {
  const db = await getDb();
  if (!db) return createMemoryProject(input);
  const slug = `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${nanoid(4).toLowerCase()}`;
  const apiKeyPrefix = `tvx_${input.environment}_${slug.slice(0, 10)}`;
  const apiKey = createProjectApiKey(apiKeyPrefix);
  const [created] = await db
    .insert(projects)
    .values({
      ...input,
      slug,
      requestCount: 0,
      status: "healthy",
      apiKeyPrefix,
      apiKeyHash: hashProjectApiKey(apiKey),
      apiKeyVersion: 1,
      apiKeyLastRotatedAt: new Date(),
    })
    .$returningId();
  if (!created?.id) return undefined;
  const rows = await db
    .select()
    .from(projects)
    .where(eq(projects.id, created.id))
    .limit(1);
  await db.insert(projectApiKeys).values({
    id: `key-${nanoid(8)}`,
    projectId: created.id,
    environment: input.environment,
    name: `${input.environment} ingest key`,
    keyPrefix: apiKeyPrefix,
    keyHash: hashProjectApiKey(apiKey),
    version: 1,
  });
  if (!rows[0]) return undefined;
  clearReadCache();
  return { project: rows[0], apiKey };
}

export async function rotateProjectApiKey(currentApiKey: string) {
  const context = await getProjectApiKeyContext(currentApiKey);
  if (!context) throw new Error("Invalid project API key");
  const result = await createScopedProjectApiKey(
    context.project.slug,
    context.environment,
    "Rotated ingest key",
    15
  );
  return { project: context.project, apiKey: result.apiKey };
}

export async function listProjectApiKeys(slug: string, environment?: string) {
  const db = await getDb();
  if (!db) return listMemoryApiKeys(slug, environment);
  const project = await getProjectBySlug(slug);
  if (!project) return [];
  const filters = [eq(projectApiKeys.projectId, project.id)];
  if (environment) filters.push(eq(projectApiKeys.environment, environment));
  return db
    .select({
      id: projectApiKeys.id,
      projectId: projectApiKeys.projectId,
      environment: projectApiKeys.environment,
      name: projectApiKeys.name,
      keyPrefix: projectApiKeys.keyPrefix,
      version: projectApiKeys.version,
      usageCount: projectApiKeys.usageCount,
      lastUsedAt: projectApiKeys.lastUsedAt,
      validUntil: projectApiKeys.validUntil,
      revokedAt: projectApiKeys.revokedAt,
      createdAt: projectApiKeys.createdAt,
    })
    .from(projectApiKeys)
    .where(and(...filters))
    .orderBy(desc(projectApiKeys.createdAt));
}

export async function createScopedProjectApiKey(
  slug: string,
  environment: string,
  name: string,
  overlapMinutes = 0
) {
  const db = await getDb();
  if (!db)
    return createMemoryScopedApiKey(slug, environment, name, overlapMinutes);
  const project = await getProjectBySlug(slug);
  if (!project) throw new Error("Project not found");
  const activeKeys = await db
    .select()
    .from(projectApiKeys)
    .where(
      and(
        eq(projectApiKeys.projectId, project.id),
        eq(projectApiKeys.environment, environment),
        isNull(projectApiKeys.revokedAt)
      )
    )
    .orderBy(desc(projectApiKeys.version));
  const version = (activeKeys[0]?.version ?? 0) + 1;
  const keyPrefix = `tvx_${environment}_${project.slug.slice(0, 10)}`;
  const apiKey = createProjectApiKey(keyPrefix);
  const now = new Date();
  if (overlapMinutes && activeKeys[0])
    await db
      .update(projectApiKeys)
      .set({ validUntil: new Date(now.getTime() + overlapMinutes * 60_000) })
      .where(eq(projectApiKeys.id, activeKeys[0].id));
  const id = `key-${nanoid(8)}`;
  await db.insert(projectApiKeys).values({
    id,
    projectId: project.id,
    environment,
    name: name.slice(0, 120),
    keyPrefix,
    keyHash: hashProjectApiKey(apiKey),
    version,
  });
  if (environment === project.environment) {
    await db
      .update(projects)
      .set({
        apiKeyPrefix: keyPrefix,
        apiKeyHash: hashProjectApiKey(apiKey),
        apiKeyVersion: version,
        apiKeyLastRotatedAt: now,
        apiKeyRevokedAt: null,
        updatedAt: now,
      })
      .where(eq(projects.id, project.id));
  }
  clearReadCache();
  return {
    apiKey,
    key: (await listProjectApiKeys(slug, environment)).find(
      row => row.id === id
    ),
  };
}

export async function revokeProjectApiKey(slug: string, id: string) {
  const db = await getDb();
  if (!db) return revokeMemoryApiKey(slug, id);
  const project = await getProjectBySlug(slug);
  if (!project) return undefined;
  const key = (
    await db
      .select()
      .from(projectApiKeys)
      .where(
        and(eq(projectApiKeys.id, id), eq(projectApiKeys.projectId, project.id))
      )
      .limit(1)
  )[0];
  if (!key) return undefined;
  await db
    .update(projectApiKeys)
    .set({ revokedAt: new Date(), validUntil: null })
    .where(eq(projectApiKeys.id, id));
  if (project.apiKeyHash === key.keyHash)
    await db
      .update(projects)
      .set({ apiKeyRevokedAt: new Date() })
      .where(eq(projects.id, project.id));
  return (await listProjectApiKeys(slug, key.environment)).find(
    row => row.id === id
  );
}

const SAMPLE_TRACE_TAG = "trevix-sample";
const SAMPLE_BASELINE_TAG = "trevix-sample-baseline";

export async function loadSampleMultiServiceTrace(projectSlug: string) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(projectSlug)
    : getMemoryProjectBySlug(projectSlug);
  if (!project) throw new Error("Project not found");

  const environment = "development";
  const existingTrace = db
    ? (
        await db
          .select()
          .from(traces)
          .where(
            and(
              eq(traces.projectId, project.id),
              eq(traces.environment, environment),
              eq(traces.deploymentTag, SAMPLE_TRACE_TAG)
            )
          )
          .orderBy(desc(traces.capturedAt))
          .limit(1)
      )[0]
    : memoryStore.traces.find(
        trace =>
          trace.projectId === project.id &&
          trace.environment === environment &&
          trace.deploymentTag === SAMPLE_TRACE_TAG
      );

  const baselineRows = db
    ? await db
        .select({ id: traces.id })
        .from(traces)
        .where(
          and(
            eq(traces.projectId, project.id),
            eq(traces.environment, environment),
            eq(traces.deploymentTag, SAMPLE_BASELINE_TAG)
          )
        )
        .limit(5)
    : memoryStore.traces.filter(
        trace =>
          trace.projectId === project.id &&
          trace.environment === environment &&
          trace.deploymentTag === SAMPLE_BASELINE_TAG
      );
  const baselineDurations = [390, 410, 420, 435, 450];
  const missingBaselineRows = baselineDurations
    .slice(baselineRows.length)
    .map((durationMs, index) => {
      const capturedAt = new Date(
        Date.now() - (index + baselineRows.length + 1) * 60 * 60_000
      );
      return {
        id: randomBytes(16).toString("hex"),
        projectId: project.id,
        environment,
        deploymentTag: SAMPLE_BASELINE_TAG,
        serviceName: "api-gateway",
        operationName: "POST /api/orders/checkout baseline",
        endpoint: "POST /api/orders/checkout",
        durationMs,
        statusCode: 200,
        spanCount: 3,
        capturedAt,
      };
    });
  if (missingBaselineRows.length) {
    if (db) await db.insert(traces).values(missingBaselineRows);
    else memoryStore.traces.unshift(...missingBaselineRows);
  }

  const traceId = existingTrace?.id ?? randomBytes(16).toString("hex");
  if (!existingTrace) {
    const ids = Array.from({ length: 15 }, () =>
      randomBytes(8).toString("hex")
    );
    const [gatewayId, orderId, ...childIds] = ids;
    const now = new Date();
    const baggage = "trevix.sample=true,workflow=checkout,tenant=demo";
    const sharedAttributes = {
      "trevix.sample": true,
      "deployment.tag": SAMPLE_TRACE_TAG,
      baggage,
    };
    const spanRows = [
      {
        id: `${traceId}:${gatewayId}`,
        traceId,
        projectId: project.id,
        environment,
        parentSpanId: null,
        serviceName: "api-gateway",
        name: "POST /api/orders/checkout",
        kind: "application" as const,
        startOffsetMs: 0,
        durationMs: 980,
        statusCode: 500,
        attributes: {
          ...sharedAttributes,
          traceparent: `00-${traceId}-${gatewayId}-01`,
          "http.request.method": "POST",
          "http.route": "/api/orders/checkout",
          "http.response.status_code": 500,
        },
      },
      {
        id: `${traceId}:${orderId}`,
        traceId,
        projectId: project.id,
        environment,
        parentSpanId: gatewayId,
        serviceName: "orders-service",
        name: "orders.checkout",
        kind: "application" as const,
        startOffsetMs: 8,
        durationMs: 950,
        statusCode: 500,
        attributes: {
          ...sharedAttributes,
          traceparent: `00-${traceId}-${orderId}-01`,
          "http.route": "/api/orders/checkout",
        },
      },
      ...childIds.slice(0, 12).map((spanId, index) => ({
        id: `${traceId}:${spanId}`,
        traceId,
        projectId: project.id,
        environment,
        parentSpanId: orderId,
        serviceName: "payments-db",
        name: "SELECT order_items WHERE order_id = ?",
        kind: "database" as const,
        startOffsetMs: 70 + index * 32,
        durationMs: 32,
        statusCode: 200,
        attributes: {
          ...sharedAttributes,
          traceparent: `00-${traceId}-${spanId}-01`,
          "db.system": "postgresql",
          "db.operation.name": "SELECT",
          "db.collection.name": "order_items",
          "db.query.summary": "SELECT order_items WHERE order_id = ?",
        },
      })),
      {
        id: `${traceId}:${childIds[12]}`,
        traceId,
        projectId: project.id,
        environment,
        parentSpanId: orderId,
        serviceName: "payments-db",
        name: "POST /payments/charge",
        kind: "external" as const,
        startOffsetMs: 520,
        durationMs: 420,
        statusCode: 500,
        attributes: {
          ...sharedAttributes,
          traceparent: `00-${traceId}-${childIds[12]}-01`,
          "http.request.method": "POST",
          "http.route": "/payments/charge",
          "http.response.status_code": 500,
        },
      },
    ];
    const traceRow = {
      id: traceId,
      projectId: project.id,
      environment,
      deploymentTag: SAMPLE_TRACE_TAG,
      serviceName: "api-gateway",
      operationName: "POST /api/orders/checkout",
      endpoint: "POST /api/orders/checkout",
      durationMs: 980,
      statusCode: 500,
      spanCount: spanRows.length,
      capturedAt: now,
    };
    const errorSpanId = childIds[12];
    const logRow = {
      id: `sample-log-${nanoid(10)}`,
      projectId: project.id,
      environment,
      timestamp: now,
      severity: "ERROR",
      body: "[TREVIX SAMPLE] Downstream payment call returned HTTP 500",
      traceId,
      spanId: errorSpanId,
      attributes: {
        ...sharedAttributes,
        "service.name": "orders-service",
      },
    };
    const metricRow = {
      id: `sample-metric-${nanoid(10)}`,
      projectId: project.id,
      environment,
      metricName: "http.client.duration",
      value: 420,
      timestamp: now,
      traceId,
      spanId: errorSpanId,
      attributes: {
        ...sharedAttributes,
        "service.name": "orders-service",
        "http.response.status_code": 500,
      },
    };

    if (db) {
      await db.insert(traces).values(traceRow);
      await db.insert(spans).values(
        spanRows.map(({ attributes, ...row }) => ({
          ...row,
          attributesJson: JSON.stringify(attributes),
        }))
      );
      await db.insert(telemetryLogs).values({
        ...logRow,
        attributesJson: JSON.stringify(logRow.attributes),
      });
      await db.insert(telemetryMetrics).values({
        ...metricRow,
        attributesJson: JSON.stringify(metricRow.attributes),
      });
    } else {
      memoryStore.traces.unshift(traceRow);
      memoryStore.spans.unshift(
        ...spanRows.map(({ attributes, ...row }) => ({ ...row, attributes }))
      );
      memoryStore.logs.unshift({ ...logRow, capturedAt: now });
      memoryStore.metrics.unshift({ ...metricRow, capturedAt: now });
    }
  }

  await applyRetention(project.id, environment);
  clearReadCache();
  return {
    accepted: true,
    sample: true,
    traceId,
    projectId: project.id,
    environment,
    spans: existingTrace?.spanCount ?? 15,
    baselineSamples: Math.min(
      5,
      baselineRows.length + missingBaselineRows.length
    ),
    alertEvaluation: "skipped",
    webhookDelivery: "not triggered",
  };
}

export async function ingestTelemetry(input: {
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
  if (input.apiKeyPrefix.startsWith("trevix-sample:")) {
    if (input.environment !== "development")
      throw new Error("Sample traces are isolated to development");
    const projectSlug = input.apiKeyPrefix.slice("trevix-sample:".length);
    if (!projectSlug)
      throw new Error("Project slug is required for sample data");
    return loadSampleMultiServiceTrace(projectSlug);
  }
  const db = await getDb();
  if (!db) {
    const result = ingestMemoryTelemetry(input);
    await evaluateAlertRules(result.projectId, {
      environment: result.environment,
      durationMs: input.p95,
      errorRatePercent: (input.errorRateBps ?? 42) / 100,
      endpoint: "telemetry snapshot",
      evidence: `p95 ${input.p95}ms`,
    });
    await applyRetention(result.projectId, result.environment);
    return result;
  }
  const keyContext = await getProjectApiKeyContext(input.apiKeyPrefix);
  if (!keyContext) throw new Error("Invalid project API key");
  const { project, environment } = keyContext;
  const p99 = input.p99 ?? Math.round(input.p95 * 1.48);
  await db.insert(telemetrySnapshots).values({
    projectId: project.id,
    environment,
    requests: input.requests,
    rps: input.rps,
    averageLatency: Math.round(input.p95 * 0.52),
    p50: Math.round(input.p95 * 0.28),
    p95: input.p95,
    p99,
    errorRateBps: input.errorRateBps ?? 42,
    successRateBps: 10000 - (input.errorRateBps ?? 42),
    databaseTime: Math.round(input.p95 * 0.46),
    externalTime: Math.round(input.p95 * 0.18),
    cpu: input.cpu ?? 42,
    memory: input.memory ?? 61,
  });
  await db
    .update(projects)
    .set({ requestCount: input.requests, updatedAt: new Date() })
    .where(eq(projects.id, project.id));
  clearReadCache();
  await evaluateAlertRules(project.id, {
    environment,
    durationMs: input.p95,
    errorRatePercent: (input.errorRateBps ?? 42) / 100,
    endpoint: "telemetry snapshot",
    evidence: `p95 ${input.p95}ms`,
  });
  await applyRetention(project.id, environment);
  return {
    accepted: true,
    projectId: project.id,
    environment,
    capturedAt: new Date().toISOString(),
  };
}

export async function listProjectEnvironments(slug: string) {
  const project = await getProjectBySlug(slug);
  if (!project) return [];
  return ["development", "staging", "production"].map(name => ({
    name,
    isDefault: name === project.environment,
  }));
}

const defaultRetentionDays = (environment: string) =>
  environment === "production"
    ? { tracesDays: 90, metricsDays: 90, logsDays: 30 }
    : environment === "staging"
      ? { tracesDays: 14, metricsDays: 14, logsDays: 7 }
      : { tracesDays: 7, metricsDays: 7, logsDays: 3 };

export async function getRetentionPolicy(slug: string, environment: string) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(slug)
    : getMemoryProjectBySlug(slug);
  if (!project) return undefined;
  if (!db)
    return (
      memoryStore.retentionPolicies.find(
        row => row.projectId === project.id && row.environment === environment
      ) ?? {
        id: `default-${project.id}-${environment}`,
        projectId: project.id,
        environment,
        ...defaultRetentionDays(environment),
        updatedAt: new Date(0),
      }
    );
  const row = (
    await db
      .select()
      .from(retentionPolicies)
      .where(
        and(
          eq(retentionPolicies.projectId, project.id),
          eq(retentionPolicies.environment, environment)
        )
      )
      .limit(1)
  )[0];
  return (
    row ?? {
      id: `default-${project.id}-${environment}`,
      projectId: project.id,
      environment,
      ...defaultRetentionDays(environment),
      updatedAt: new Date(0),
    }
  );
}

export async function updateRetentionPolicy(input: {
  projectSlug: string;
  environment: string;
  tracesDays: number;
  metricsDays: number;
  logsDays: number;
}) {
  for (const value of [input.tracesDays, input.metricsDays, input.logsDays])
    if (!Number.isInteger(value) || value < 1 || value > 3650)
      throw new Error("Retention must be between 1 and 3650 days");
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(input.projectSlug)
    : getMemoryProjectBySlug(input.projectSlug);
  if (!project) throw new Error("Project not found");
  const values = {
    tracesDays: input.tracesDays,
    metricsDays: input.metricsDays,
    logsDays: input.logsDays,
  };
  if (!db) {
    let row = memoryStore.retentionPolicies.find(
      item =>
        item.projectId === project.id && item.environment === input.environment
    );
    if (!row) {
      row = {
        id: `retention-${nanoid(8)}`,
        projectId: project.id,
        environment: input.environment,
        ...values,
        updatedAt: new Date(),
      };
      memoryStore.retentionPolicies.push(row);
    } else Object.assign(row, values, { updatedAt: new Date() });
    await applyRetention(project.id, input.environment);
    return row;
  }
  const existing = (
    await db
      .select()
      .from(retentionPolicies)
      .where(
        and(
          eq(retentionPolicies.projectId, project.id),
          eq(retentionPolicies.environment, input.environment)
        )
      )
      .limit(1)
  )[0];
  if (existing)
    await db
      .update(retentionPolicies)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(retentionPolicies.id, existing.id));
  else
    await db.insert(retentionPolicies).values({
      id: `retention-${nanoid(8)}`,
      projectId: project.id,
      environment: input.environment,
      ...values,
    });
  await applyRetention(project.id, input.environment);
  return getRetentionPolicy(input.projectSlug, input.environment);
}

export async function applyRetention(projectId: number, environment: string) {
  const db = await getDb();
  if (!db) {
    const project = memoryStore.projects.find(row => row.id === projectId);
    if (!project) return;
    const policy =
      memoryStore.retentionPolicies.find(
        row => row.projectId === projectId && row.environment === environment
      ) ?? defaultRetentionDays(environment);
    const now = Date.now();
    memoryStore.traces = memoryStore.traces.filter(
      row =>
        row.projectId !== projectId ||
        row.environment !== environment ||
        now - row.capturedAt.getTime() <= policy.tracesDays * 86_400_000
    );
    const traceIds = new Set(memoryStore.traces.map(row => row.id));
    memoryStore.spans = memoryStore.spans.filter(
      row =>
        row.projectId !== projectId ||
        row.environment !== environment ||
        traceIds.has(row.traceId)
    );
    memoryStore.snapshots = memoryStore.snapshots.filter(
      row =>
        row.projectId !== projectId ||
        row.environment !== environment ||
        now - row.capturedAt.getTime() <= policy.metricsDays * 86_400_000
    );
    memoryStore.logs = memoryStore.logs.filter(
      row =>
        row.projectId !== projectId ||
        row.environment !== environment ||
        now - row.capturedAt.getTime() <= policy.logsDays * 86_400_000
    );
    memoryStore.metrics = memoryStore.metrics.filter(
      row =>
        row.projectId !== projectId ||
        row.environment !== environment ||
        now - row.capturedAt.getTime() <= policy.metricsDays * 86_400_000
    );
    return;
  }
  const policy =
    (
      await db
        .select()
        .from(retentionPolicies)
        .where(
          and(
            eq(retentionPolicies.projectId, projectId),
            eq(retentionPolicies.environment, environment)
          )
        )
        .limit(1)
    )[0] ?? defaultRetentionDays(environment);
  const now = Date.now();
  await db
    .delete(traces)
    .where(
      and(
        eq(traces.projectId, projectId),
        eq(traces.environment, environment),
        lt(traces.capturedAt, new Date(now - policy.tracesDays * 86_400_000))
      )
    );
  await db
    .delete(telemetrySnapshots)
    .where(
      and(
        eq(telemetrySnapshots.projectId, projectId),
        eq(telemetrySnapshots.environment, environment),
        lt(
          telemetrySnapshots.capturedAt,
          new Date(now - policy.metricsDays * 86_400_000)
        )
      )
    );
  await db
    .delete(telemetryLogs)
    .where(
      and(
        eq(telemetryLogs.projectId, projectId),
        eq(telemetryLogs.environment, environment),
        lt(
          telemetryLogs.capturedAt,
          new Date(now - policy.logsDays * 86_400_000)
        )
      )
    );
  await db
    .delete(telemetryMetrics)
    .where(
      and(
        eq(telemetryMetrics.projectId, projectId),
        eq(telemetryMetrics.environment, environment),
        lt(
          telemetryMetrics.capturedAt,
          new Date(now - policy.metricsDays * 86_400_000)
        )
      )
    );
}

export async function listTelemetryLogs(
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
      ? memoryStore.logs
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
  return db
    .select()
    .from(telemetryLogs)
    .where(
      and(
        eq(telemetryLogs.projectId, project.id),
        eq(telemetryLogs.environment, environment),
        ...(traceId ? [eq(telemetryLogs.traceId, traceId)] : []),
        ...(spanId ? [eq(telemetryLogs.spanId, spanId)] : [])
      )
    )
    .orderBy(desc(telemetryLogs.capturedAt))
    .limit(Math.min(Math.max(limit, 1), 500));
}

function validateWebhookUrl(rawUrl: string) {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error(
      "Webhook URLs must use HTTPS and cannot include credentials"
    );
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const privateIpv4 =
    /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host === "metadata.google.internal" ||
    privateIpv4.test(host) ||
    host === "::1" ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:")
  ) {
    throw new Error("Webhook URLs must point to a public HTTPS host");
  }
  return url.toString();
}

export async function listProjectWebhooks(slug: string, environment: string) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(slug)
    : getMemoryProjectBySlug(slug);
  if (!project) return [];
  if (!db)
    return memoryStore.webhooks
      .filter(
        row => row.projectId === project.id && row.environment === environment
      )
      .map(({ signingKeyHash: _secret, ...row }) => row);
  const rows = await db
    .select()
    .from(projectWebhooks)
    .where(
      and(
        eq(projectWebhooks.projectId, project.id),
        eq(projectWebhooks.environment, environment)
      )
    )
    .orderBy(desc(projectWebhooks.createdAt));
  return rows.map(({ signingKeyHash: _secret, ...row }) => row);
}

export async function createProjectWebhook(input: {
  projectSlug: string;
  environment: string;
  name: string;
  url: string;
}) {
  const url = validateWebhookUrl(input.url);
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(input.projectSlug)
    : getMemoryProjectBySlug(input.projectSlug);
  if (!project) throw new Error("Project not found");
  const signingSecret = randomBytes(32).toString("base64url");
  const signingKeyHash = createHash("sha256")
    .update(signingSecret, "utf8")
    .digest("hex");
  const row = {
    id: `webhook-${nanoid(8)}`,
    projectId: project.id,
    environment: input.environment,
    name: input.name.trim().slice(0, 120),
    url,
    signingKeyHash,
    enabled: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  if (!db) memoryStore.webhooks.unshift(row);
  else await db.insert(projectWebhooks).values(row);
  const rules = await listAlertRules(input.projectSlug, input.environment);
  for (const rule of rules) {
    if (
      !rule.notifyChannels
        .split(",")
        .map((value: string) => value.trim())
        .includes("webhook")
    ) {
      await updateAlertRule({
        id: rule.id,
        projectSlug: input.projectSlug,
        environment: input.environment,
        notifyChannels: `${rule.notifyChannels}, webhook`,
      });
    }
  }
  const { signingKeyHash: _hidden, ...safeRow } = row;
  return { webhook: safeRow, signingSecret };
}

export async function setProjectWebhookEnabled(input: {
  projectSlug: string;
  environment: string;
  webhookId: string;
  enabled: boolean;
}) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(input.projectSlug)
    : getMemoryProjectBySlug(input.projectSlug);
  if (!project) return undefined;
  if (!db) {
    const row = memoryStore.webhooks.find(
      item =>
        item.id === input.webhookId &&
        item.projectId === project.id &&
        item.environment === input.environment
    );
    if (!row) return undefined;
    row.enabled = input.enabled ? 1 : 0;
    row.updatedAt = new Date();
    const { signingKeyHash: _secret, ...safeRow } = row;
    return safeRow;
  }
  await db
    .update(projectWebhooks)
    .set({ enabled: input.enabled ? 1 : 0, updatedAt: new Date() })
    .where(
      and(
        eq(projectWebhooks.id, input.webhookId),
        eq(projectWebhooks.projectId, project.id),
        eq(projectWebhooks.environment, input.environment)
      )
    );
  return (await listProjectWebhooks(input.projectSlug, input.environment)).find(
    row => row.id === input.webhookId
  );
}

type WebhookDelivery = {
  id: string;
  projectId: number;
  webhookId: string;
  alertRuleId: string;
  environment: string;
  payload: unknown;
  eventType: "triggered" | "resolved" | "test";
};

async function setWebhookDeliveryState(
  deliveryId: string,
  patch: {
    status: "queued" | "sent" | "failed";
    attemptCount: number;
    responseStatus?: number | null;
    responseMs?: number | null;
    errorMessage?: string | null;
    deliveredAt?: Date | null;
  }
) {
  const db = await getDb();
  if (!db) {
    const row = memoryStore.alertDeliveries.find(
      item => item.id === deliveryId
    );
    if (row) Object.assign(row, patch, { lastAttemptAt: new Date() });
    return;
  }
  await db
    .update(alertDeliveries)
    .set({ ...patch, errorMessage: patch.errorMessage?.slice(0, 500) ?? null })
    .where(eq(alertDeliveries.id, deliveryId));
}

async function sendWebhookDelivery(
  delivery: WebhookDelivery,
  signingKeyHash: string
) {
  const db = await getDb();
  const webhook = db
    ? (
        await db
          .select()
          .from(projectWebhooks)
          .where(
            and(
              eq(projectWebhooks.id, delivery.webhookId),
              eq(projectWebhooks.projectId, delivery.projectId),
              eq(projectWebhooks.environment, delivery.environment),
              eq(projectWebhooks.enabled, 1)
            )
          )
          .limit(1)
      )[0]
    : memoryStore.webhooks.find(
        row =>
          row.id === delivery.webhookId &&
          row.projectId === delivery.projectId &&
          row.environment === delivery.environment &&
          row.enabled === 1
      );
  if (!webhook) {
    await setWebhookDeliveryState(delivery.id, {
      status: "failed",
      attemptCount: 0,
      errorMessage: "Webhook is disabled or unavailable",
    });
    return {
      status: "failed",
      attempts: 0,
      responseStatus: null,
      responseMs: null,
    };
  }
  const body = JSON.stringify(delivery.payload);
  let lastError = "Webhook delivery failed";
  let responseStatus: number | null = null;
  let responseMs: number | null = null;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    if (attempt > 1)
      await new Promise(resolve =>
        setTimeout(resolve, 1000 * 2 ** (attempt - 2))
      );
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", Buffer.from(signingKeyHash, "hex"))
      .update(`${timestamp}.${body}`, "utf8")
      .digest("hex");
    const started = Date.now();
    try {
      const response = await fetch(webhook.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Trevix-Delivery": delivery.id,
          "X-Trevix-Timestamp": timestamp,
          "X-Trevix-Signature": `sha256=${signature}`,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      responseStatus = response.status;
      responseMs = Date.now() - started;
      if (response.ok) {
        await setWebhookDeliveryState(delivery.id, {
          status: "sent",
          attemptCount: attempt,
          responseStatus,
          responseMs,
          errorMessage: null,
          deliveredAt: new Date(),
        });
        return {
          status: "sent",
          attempts: attempt,
          responseStatus,
          responseMs,
        };
      }
      lastError = `Webhook returned HTTP ${response.status}`;
    } catch (error) {
      responseMs = Date.now() - started;
      lastError =
        error instanceof Error
          ? error.message.slice(0, 500)
          : "Webhook request failed";
    }
    await setWebhookDeliveryState(delivery.id, {
      status: "queued",
      attemptCount: attempt,
      responseStatus,
      responseMs,
      errorMessage: lastError,
    });
  }
  await setWebhookDeliveryState(delivery.id, {
    status: "failed",
    attemptCount: 4,
    responseStatus,
    responseMs,
    errorMessage: lastError,
  });
  return {
    status: "failed",
    attempts: 4,
    responseStatus,
    responseMs,
    errorMessage: lastError,
  };
}

async function createWebhookDelivery(
  input: WebhookDelivery,
  waitForDelivery = true
) {
  const db = await getDb();
  const webhook = db
    ? (
        await db
          .select()
          .from(projectWebhooks)
          .where(
            and(
              eq(projectWebhooks.id, input.webhookId),
              eq(projectWebhooks.projectId, input.projectId),
              eq(projectWebhooks.environment, input.environment),
              eq(projectWebhooks.enabled, 1)
            )
          )
          .limit(1)
      )[0]
    : memoryStore.webhooks.find(
        row =>
          row.id === input.webhookId &&
          row.projectId === input.projectId &&
          row.environment === input.environment &&
          row.enabled === 1
      );
  if (!webhook)
    return {
      status: "failed",
      errorMessage: "Webhook is disabled or unavailable",
    };
  const now = new Date();
  if (!db)
    memoryStore.alertDeliveries.unshift({
      id: input.id,
      projectId: input.projectId,
      alertRuleId: input.alertRuleId,
      webhookId: input.webhookId,
      environment: input.environment,
      channel: "webhook",
      eventType: input.eventType,
      status: "queued",
      payloadJson: JSON.stringify(input.payload),
      errorMessage: null,
      attemptCount: 0,
      responseStatus: null,
      responseMs: null,
      createdAt: now,
      deliveredAt: null,
    });
  else
    await db.insert(alertDeliveries).values({
      id: input.id,
      projectId: input.projectId,
      alertRuleId: input.alertRuleId,
      webhookId: input.webhookId,
      channel: "webhook",
      eventType: input.eventType,
      status: "queued",
      payloadJson: JSON.stringify(input.payload),
    });
  const delivery = { ...input, id: input.id };
  if (waitForDelivery)
    return await sendWebhookDelivery(delivery, webhook.signingKeyHash);
  void sendWebhookDelivery(delivery, webhook.signingKeyHash).catch(error =>
    setWebhookDeliveryState(input.id, {
      status: "failed",
      attemptCount: 0,
      errorMessage:
        error instanceof Error ? error.message : "Webhook delivery failed",
    })
  );
  return {
    status: "queued",
    attempts: 0,
    responseStatus: null,
    responseMs: null,
  };
}

export async function testProjectWebhook(input: {
  projectSlug: string;
  environment: string;
  webhookId: string;
}) {
  const db = await getDb();
  const project = db
    ? await getProjectBySlug(input.projectSlug)
    : getMemoryProjectBySlug(input.projectSlug);
  if (!project) throw new Error("Project not found");
  const webhook = db
    ? (
        await db
          .select()
          .from(projectWebhooks)
          .where(
            and(
              eq(projectWebhooks.id, input.webhookId),
              eq(projectWebhooks.projectId, project.id),
              eq(projectWebhooks.environment, input.environment),
              eq(projectWebhooks.enabled, 1)
            )
          )
          .limit(1)
      )[0]
    : memoryStore.webhooks.find(
        row =>
          row.id === input.webhookId &&
          row.projectId === project.id &&
          row.environment === input.environment &&
          row.enabled === 1
      );
  if (!webhook)
    throw new Error("Enabled webhook not found in this environment");
  const rules = await listAlertRules(input.projectSlug, input.environment);
  const testRuleId = rules[0]?.id;
  if (!testRuleId)
    throw new Error("No alert rule is available for webhook delivery auditing");
  const payload = {
    event: "webhook.test",
    projectId: project.id,
    projectSlug: project.slug,
    environment: input.environment,
    occurredAt: new Date().toISOString(),
    message: "Trevix webhook test delivery",
  };
  return createWebhookDelivery({
    id: `delivery-${nanoid(8)}`,
    projectId: project.id,
    webhookId: webhook.id,
    alertRuleId: testRuleId,
    environment: input.environment,
    payload,
    eventType: "test",
  });
}

const defaultAlertRules = [
  {
    name: "Slow endpoint",
    ruleType: "slow_endpoint" as const,
    threshold: 500,
    windowMinutes: 5,
    severity: "high" as const,
    notifyChannels: "in-app, email",
  },
  {
    name: "N+1 query",
    ruleType: "n_plus_one" as const,
    threshold: 10,
    windowMinutes: 5,
    severity: "critical" as const,
    notifyChannels: "in-app, slack",
  },
  {
    name: "Error spike",
    ruleType: "error_spike" as const,
    threshold: 2,
    windowMinutes: 5,
    severity: "high" as const,
    notifyChannels: "in-app, email",
  },
  {
    name: "Latency regression",
    ruleType: "regression" as const,
    threshold: 10,
    windowMinutes: 15,
    severity: "medium" as const,
    notifyChannels: "in-app",
  },
  {
    name: "Blocking I/O",
    ruleType: "blocking_io" as const,
    threshold: 1,
    windowMinutes: 5,
    severity: "high" as const,
    notifyChannels: "in-app",
  },
  {
    name: "High-latency middleware",
    ruleType: "middleware_latency" as const,
    threshold: 1,
    windowMinutes: 5,
    severity: "high" as const,
    notifyChannels: "in-app",
  },
];

async function ensureAlertRules(projectId: number, environment: string) {
  const db = await getDb();
  if (!db) return;
  const existing = await db
    .select({ ruleType: alertRules.ruleType })
    .from(alertRules)
    .where(
      and(
        eq(alertRules.projectId, projectId),
        eq(alertRules.environment, environment)
      )
    );
  const existingTypes = new Set(existing.map(row => row.ruleType));
  const missingRules = defaultAlertRules.filter(
    rule => !existingTypes.has(rule.ruleType)
  );
  if (!missingRules.length) return;
  await db.insert(alertRules).values(
    missingRules.map(rule => ({
      ...rule,
      id: `rule-${nanoid(8)}`,
      projectId,
      environment,
      enabled: 1,
    }))
  );
}

export async function listAlertRules(slug: string, environment?: string) {
  const db = await getDb();
  if (!db) {
    const project = getMemoryProjectBySlug(slug);
    if (!project) return [];
    const selectedEnvironment = environment ?? project.environment;
    let rows = memoryStore.alertRules.filter(
      rule =>
        rule.projectId === project.id &&
        (rule.environment ?? project.environment) === selectedEnvironment
    );
    const existingTypes = new Set(rows.map(rule => rule.ruleType));
    const missingRules = defaultAlertRules.filter(
      rule => !existingTypes.has(rule.ruleType)
    );
    if (missingRules.length) {
      const added = missingRules.map(rule => ({
        ...rule,
        id: `rule-${nanoid(8)}`,
        projectId: project.id,
        environment: selectedEnvironment,
        enabled: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastTriggeredAt: null,
        active: 0,
      }));
      memoryStore.alertRules.push(...added);
      rows = [...rows, ...added];
    }
    return rows;
  }
  const project = await getProjectBySlug(slug);
  if (!project) return [];
  const selectedEnvironment = environment ?? project.environment;
  await ensureAlertRules(project.id, selectedEnvironment);
  return db
    .select()
    .from(alertRules)
    .where(
      and(
        eq(alertRules.projectId, project.id),
        eq(alertRules.environment, selectedEnvironment)
      )
    )
    .orderBy(alertRules.createdAt);
}

export async function updateAlertRule(input: {
  id: string;
  projectSlug: string;
  environment: string;
  threshold?: number;
  windowMinutes?: number;
  severity?: "critical" | "high" | "medium" | "low";
  enabled?: boolean;
  notifyChannels?: string;
}) {
  const db = await getDb();
  if (!db) {
    const projectId = getMemoryProjectBySlug(input.projectSlug)?.id;
    const rule = memoryStore.alertRules.find(
      item =>
        item.id === input.id &&
        item.projectId === projectId &&
        (item.environment ?? input.environment) === input.environment
    );
    if (!rule) return undefined;
    if (input.threshold !== undefined) rule.threshold = input.threshold;
    if (input.windowMinutes !== undefined)
      rule.windowMinutes = input.windowMinutes;
    if (input.severity !== undefined) rule.severity = input.severity;
    if (input.enabled !== undefined) rule.enabled = input.enabled ? 1 : 0;
    if (input.notifyChannels !== undefined)
      rule.notifyChannels = input.notifyChannels;
    rule.updatedAt = new Date();
    return rule;
  }
  const project = await getProjectBySlug(input.projectSlug);
  if (!project) return undefined;
  await db
    .update(alertRules)
    .set({
      ...(input.threshold === undefined ? {} : { threshold: input.threshold }),
      ...(input.windowMinutes === undefined
        ? {}
        : { windowMinutes: input.windowMinutes }),
      ...(input.severity === undefined ? {} : { severity: input.severity }),
      ...(input.enabled === undefined
        ? {}
        : { enabled: input.enabled ? 1 : 0 }),
      ...(input.notifyChannels === undefined
        ? {}
        : { notifyChannels: input.notifyChannels }),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(alertRules.id, input.id),
        eq(alertRules.projectId, project.id),
        eq(alertRules.environment, input.environment)
      )
    );
  const rows = await db
    .select()
    .from(alertRules)
    .where(
      and(
        eq(alertRules.id, input.id),
        eq(alertRules.projectId, project.id),
        eq(alertRules.environment, input.environment)
      )
    )
    .limit(1);
  return rows[0];
}

export type AlertSignal = {
  environment?: string;
  deploymentTag?: string;
  projectSlug?: string;
  traceId?: string;
  durationMs?: number;
  nPlusOneCount?: number;
  errorRatePercent?: number;
  regressionPercent?: number;
  blockingIoCount?: number;
  middlewareLatencyCount?: number;
  endpoint?: string;
  evidence?: string;
};

export function buildTraceDeepLink(
  projectSlug: string,
  environment: string,
  traceId: string,
  baseUrl =
    process.env.TREVIX_PUBLIC_URL ??
    process.env.APP_URL ??
    process.env.PUBLIC_URL ??
    "http://127.0.0.1:3000"
) {
  const url = new URL("/traces", baseUrl);
  url.searchParams.set("project", projectSlug);
  url.searchParams.set("env", environment);
  url.searchParams.set("trace", traceId);
  return url.toString();
}

export async function evaluateAlertRules(
  projectId: number,
  signal: AlertSignal
) {
  const db = await getDb();
  const environment = signal.environment ?? "production";
  const rules = db
    ? await db
        .select()
        .from(alertRules)
        .where(
          and(
            eq(alertRules.projectId, projectId),
            eq(alertRules.environment, environment)
          )
        )
    : memoryStore.alertRules.filter(
        rule =>
          rule.projectId === projectId &&
          (rule.environment ?? "production") === environment
      );
  const now = new Date();
  const triggered: Array<{
    ruleId: string;
    name: string;
    channelStatuses: Array<{ channel: string; status: string }>;
  }> = [];
  for (const rule of rules) {
    if (rule.enabled !== 1) continue;
    const measured =
      rule.ruleType === "slow_endpoint"
        ? signal.durationMs
        : rule.ruleType === "n_plus_one"
          ? signal.nPlusOneCount
          : rule.ruleType === "error_spike"
            ? signal.errorRatePercent
            : rule.ruleType === "regression"
              ? signal.regressionPercent
              : rule.ruleType === "blocking_io"
                ? signal.blockingIoCount
                : signal.middlewareLatencyCount;
    if (measured === undefined) continue;
    const shouldTrigger = measured >= rule.threshold;
    const wasActive = rule.active === 1;
    if (
      shouldTrigger &&
      !wasActive &&
      rule.lastTriggeredAt &&
      now.getTime() - rule.lastTriggeredAt.getTime() <
        rule.windowMinutes * 60_000
    )
      continue;
    if (shouldTrigger === wasActive) continue;
    const eventType = shouldTrigger
      ? ("triggered" as const)
      : ("resolved" as const);
    const payload = {
      event: shouldTrigger ? "alert.triggered" : "alert.resolved",
      eventType,
      ruleId: rule.id,
      projectId,
      environment,
      rule: rule.name,
      ruleType: rule.ruleType,
      threshold: rule.threshold,
      measured,
      endpoint: signal.endpoint ?? "unknown",
      traceId: signal.traceId,
      traceUrl:
        signal.traceId && signal.projectSlug
          ? buildTraceDeepLink(
              signal.projectSlug,
              environment,
              signal.traceId
            )
          : undefined,
      evidence:
        signal.evidence ??
        (shouldTrigger
          ? "Live telemetry exceeded the configured threshold"
          : "Live telemetry returned within the configured threshold"),
      deploymentTag: signal.deploymentTag,
      occurredAt: now.toISOString(),
    };
    if (db)
      await db
        .update(alertRules)
        .set({
          active: shouldTrigger ? 1 : 0,
          ...(shouldTrigger ? { lastTriggeredAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(alertRules.id, rule.id));
    else {
      rule.active = shouldTrigger ? 1 : 0;
      if (shouldTrigger) rule.lastTriggeredAt = now;
      rule.updatedAt = now;
    }
    const channelStatuses: Array<{ channel: string; status: string }> = [];
    for (const channel of rule.notifyChannels
      .split(",")
      .map(value => value.trim())
      .filter(Boolean)) {
      let status: "queued" | "sent" | "failed" = "queued";
      let errorMessage: string | null = null;
      if (channel === "in-app") {
        try {
          const accepted = await notifyOwner({
            title: `Trevix alert ${shouldTrigger ? "triggered" : "resolved"}: ${rule.name}`,
            content: `${signal.endpoint ?? "Telemetry"} measured ${measured} (threshold ${rule.threshold}). ${payload.evidence}`,
          });
          status = accepted ? "sent" : "failed";
          if (!accepted)
            errorMessage = "Notification service rejected the delivery";
        } catch (error) {
          status = "failed";
          errorMessage =
            error instanceof Error
              ? error.message.slice(0, 500)
              : "Notification delivery failed";
        }
      } else if (channel === "webhook") {
        const webhooks = db
          ? await db
              .select()
              .from(projectWebhooks)
              .where(
                and(
                  eq(projectWebhooks.projectId, projectId),
                  eq(projectWebhooks.environment, environment),
                  eq(projectWebhooks.enabled, 1)
                )
              )
          : memoryStore.webhooks.filter(
              item =>
                item.projectId === projectId &&
                item.environment === environment &&
                item.enabled === 1
            );
        if (!webhooks.length) {
          status = "failed";
          errorMessage =
            "No enabled webhook is configured for this environment";
        } else {
          for (const webhook of webhooks) {
            const deliveryResult = await createWebhookDelivery(
              {
                id: `delivery-${nanoid(8)}`,
                projectId,
                webhookId: webhook.id,
                alertRuleId: rule.id,
                environment,
                payload,
                eventType,
              },
              false
            );
            status = deliveryResult.status as typeof status;
            errorMessage = deliveryResult.errorMessage ?? null;
          }
        }
      } else {
        console.info(
          `[Alert] queued ${channel} delivery for ${rule.name} (${rule.id})`
        );
      }
      if (channel !== "webhook") {
        const delivery = {
          id: `delivery-${nanoid(8)}`,
          projectId,
          alertRuleId: rule.id,
          environment,
          channel,
          eventType,
          status,
          payloadJson: JSON.stringify(payload),
          errorMessage,
          attemptCount: 0,
          responseStatus: null,
          responseMs: null,
          createdAt: now,
          deliveredAt: status === "sent" ? now : null,
        };
        if (db) await db.insert(alertDeliveries).values(delivery);
        else memoryStore.alertDeliveries.unshift(delivery);
      }
      channelStatuses.push({ channel, status });
    }
    triggered.push({ ruleId: rule.id, name: rule.name, channelStatuses });
  }
  return triggered;
}

export async function listAlertDeliveries(
  projectSlug: string,
  environment?: string
) {
  const db = await getDb();
  const projectInMemory = !db ? getMemoryProjectBySlug(projectSlug) : undefined;
  if (!db)
    return memoryStore.alertDeliveries.filter(
      item =>
        item.projectId === projectInMemory?.id &&
        (!environment || item.environment === environment)
    );
  const project = await getProjectBySlug(projectSlug);
  if (!project) return [];
  return db
    .select()
    .from(alertDeliveries)
    .where(
      and(
        eq(alertDeliveries.projectId, project.id),
        ...(environment ? [eq(alertDeliveries.environment, environment)] : [])
      )
    )
    .orderBy(desc(alertDeliveries.createdAt))
    .limit(100);
}

export async function enforceRetentionPolicies() {
  const projectRows = await listProjects();
  for (const project of projectRows) {
    for (const environment of ["development", "staging", "production"]) {
      await applyRetention(project.id, environment);
    }
  }
}

export async function resumeQueuedWebhookDeliveries() {
  const db = await getDb();
  if (!db) {
    for (const row of memoryStore.alertDeliveries.filter(
      item => item.status === "queued" && typeof item.webhookId === "string"
    )) {
      const webhook = memoryStore.webhooks.find(
        item => item.id === row.webhookId && item.enabled === 1
      );
      if (!webhook) continue;
      const delivery: WebhookDelivery = {
        id: String(row.id),
        projectId: Number(row.projectId),
        webhookId: webhook.id,
        alertRuleId: String(row.alertRuleId),
        environment: String(row.environment),
        payload: JSON.parse(String(row.payloadJson)),
        eventType: row.eventType as WebhookDelivery["eventType"],
      };
      void sendWebhookDelivery(delivery, webhook.signingKeyHash).catch(error =>
        setWebhookDeliveryState(delivery.id, {
          status: "failed",
          attemptCount: 0,
          errorMessage:
            error instanceof Error ? error.message : "Webhook delivery failed",
        })
      );
    }
    return;
  }
  const queued = await db
    .select()
    .from(alertDeliveries)
    .where(
      and(
        eq(alertDeliveries.status, "queued"),
        isNotNull(alertDeliveries.webhookId)
      )
    )
    .orderBy(alertDeliveries.createdAt)
    .limit(100);
  for (const row of queued) {
    if (!row.webhookId) continue;
    const webhook = (
      await db
        .select()
        .from(projectWebhooks)
        .where(
          and(
            eq(projectWebhooks.id, row.webhookId),
            eq(projectWebhooks.projectId, row.projectId),
            eq(projectWebhooks.environment, row.environment),
            eq(projectWebhooks.enabled, 1)
          )
        )
        .limit(1)
    )[0];
    if (!webhook) continue;
    const delivery: WebhookDelivery = {
      id: row.id,
      projectId: row.projectId,
      webhookId: row.webhookId,
      alertRuleId: row.alertRuleId,
      environment: row.environment,
      payload: JSON.parse(row.payloadJson),
      eventType: row.eventType,
    };
    void sendWebhookDelivery(delivery, webhook.signingKeyHash).catch(error =>
      setWebhookDeliveryState(delivery.id, {
        status: "failed",
        attemptCount: row.attemptCount,
        errorMessage:
          error instanceof Error ? error.message : "Webhook delivery failed",
      })
    );
  }
}
