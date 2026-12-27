import {
  double,
  foreignKey,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const projects = mysqlTable(
  "projects",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 120 }).notNull().unique(),
    framework: varchar("framework", { length: 120 }).notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    requestCount: int("requestCount").notNull().default(0),
    status: mysqlEnum("status", ["healthy", "attention"])
      .notNull()
      .default("healthy"),
    apiKeyPrefix: varchar("apiKeyPrefix", { length: 32 }).notNull(),
    apiKeyHash: varchar("apiKeyHash", { length: 64 }).notNull(),
    apiKeyVersion: int("apiKeyVersion").notNull().default(1),
    apiKeyLastRotatedAt: timestamp("apiKeyLastRotatedAt")
      .defaultNow()
      .notNull(),
    apiKeyRevokedAt: timestamp("apiKeyRevokedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    projectUpdatedAt: index("projects_project_updated_at_idx").on(
      table.updatedAt
    ),
    apiKeyPrefixUnique: uniqueIndex("projects_api_key_prefix_unique").on(
      table.apiKeyPrefix
    ),
    apiKeyHashUnique: uniqueIndex("projects_api_key_hash_unique").on(
      table.apiKeyHash
    ),
  })
);

export const projectApiKeys = mysqlTable(
  "projectApiKeys",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    keyPrefix: varchar("keyPrefix", { length: 48 }).notNull(),
    keyHash: varchar("keyHash", { length: 64 }).notNull(),
    version: int("version").notNull().default(1),
    usageCount: int("usageCount").notNull().default(0),
    lastUsedAt: timestamp("lastUsedAt"),
    validUntil: timestamp("validUntil"),
    revokedAt: timestamp("revokedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    projectEnvironment: index("project_api_keys_project_env_idx").on(
      table.projectId,
      table.environment,
      table.createdAt
    ),
    keyHashUnique: uniqueIndex("project_api_keys_hash_unique").on(
      table.keyHash
    ),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "project_api_keys_project_fk",
    }).onDelete("cascade"),
  })
);

export const telemetrySnapshots = mysqlTable(
  "telemetrySnapshots",
  {
    id: int("id").autoincrement().primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    requests: int("requests").notNull(),
    rps: int("rps").notNull(),
    averageLatency: int("averageLatency").notNull(),
    p50: int("p50").notNull(),
    p95: int("p95").notNull(),
    p99: int("p99").notNull(),
    errorRateBps: int("errorRateBps").notNull(),
    successRateBps: int("successRateBps").notNull(),
    databaseTime: int("databaseTime").notNull(),
    externalTime: int("externalTime").notNull(),
    cpu: int("cpu").notNull(),
    memory: int("memory").notNull(),
    capturedAt: timestamp("capturedAt").defaultNow().notNull(),
  },
  table => ({
    projectCapturedAt: index("telemetry_snapshots_project_captured_idx").on(
      table.projectId,
      table.capturedAt
    ),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "telemetry_snapshots_project_fk",
    }).onDelete("cascade"),
  })
);

export const issues = mysqlTable(
  "issues",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    type: varchar("type", { length: 80 }).notNull(),
    severity: mysqlEnum("severity", [
      "critical",
      "high",
      "medium",
      "low",
    ]).notNull(),
    status: mysqlEnum("status", [
      "open",
      "investigating",
      "investigated",
      "resolved",
      "ignored",
    ])
      .notNull()
      .default("open"),
    endpoint: varchar("endpoint", { length: 180 }).notNull(),
    title: varchar("title", { length: 240 }).notNull(),
    ageLabel: varchar("ageLabel", { length: 80 }).notNull(),
    impact: varchar("impact", { length: 80 }).notNull(),
    evidence: varchar("evidence", { length: 180 }).notNull(),
    owner: varchar("owner", { length: 120 }).notNull(),
    summary: text("summary").notNull(),
    rootCause: text("rootCause").notNull(),
    confidence: int("confidence").notNull().default(80),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    projectCreatedAt: index("issues_project_created_idx").on(
      table.projectId,
      table.createdAt
    ),
    projectEndpointCreated: index("issues_project_endpoint_created_idx").on(
      table.projectId,
      table.endpoint,
      table.createdAt
    ),
    projectTypeEndpointCreated: index(
      "issues_project_type_endpoint_created_idx"
    ).on(table.projectId, table.type, table.endpoint, table.createdAt),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "issues_project_fk",
    }).onDelete("cascade"),
  })
);

export const recommendations = mysqlTable(
  "recommendations",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    issueId: varchar("issueId", { length: 40 }).notNull(),
    issueType: varchar("issueType", { length: 80 }).notNull(),
    title: varchar("title", { length: 240 }).notNull(),
    detail: text("detail").notNull(),
    impact: varchar("impact", { length: 40 }).notNull(),
    effort: varchar("effort", { length: 80 }).notNull(),
    risk: varchar("risk", { length: 40 }).notNull(),
    status: mysqlEnum("status", [
      "recommended",
      "applied",
      "ignored",
      "needs investigation",
    ])
      .notNull()
      .default("recommended"),
    verification: varchar("verification", { length: 120 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    projectCreatedAt: index("recommendations_project_created_idx").on(
      table.projectId,
      table.createdAt
    ),
    issueForeignKey: foreignKey({
      columns: [table.issueId],
      foreignColumns: [issues.id],
      name: "recommendations_issue_fk",
    }).onDelete("cascade"),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "recommendations_project_fk",
    }).onDelete("cascade"),
  })
);

export const verificationRuns = mysqlTable(
  "verificationRuns",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    endpoint: varchar("endpoint", { length: 180 }).notNull(),
    createdLabel: varchar("createdLabel", { length: 80 }).notNull(),
    status: mysqlEnum("status", [
      "Improved",
      "Unchanged",
      "Regression",
    ]).notNull(),
    baselineP50: int("baselineP50").notNull().default(0),
    baselineP95: int("baselineP95").notNull(),
    baselineP99: int("baselineP99").notNull().default(0),
    afterP50: int("afterP50").notNull().default(0),
    afterP95: int("afterP95").notNull(),
    afterP99: int("afterP99").notNull().default(0),
    baselineErrorRateBps: int("baselineErrorRateBps").notNull().default(0),
    afterErrorRateBps: int("afterErrorRateBps").notNull().default(0),
    baselineRps: int("baselineRps").notNull().default(0),
    afterRps: int("afterRps").notNull().default(0),
    baselineSamples: int("baselineSamples").notNull().default(0),
    afterSamples: int("afterSamples").notNull().default(0),
    delta: varchar("delta", { length: 40 }).notNull(),
    script: varchar("script", { length: 120 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    projectCreatedAt: index("verification_project_created_idx").on(
      table.projectId,
      table.createdAt
    ),
    projectEndpointCreated: index(
      "verification_project_endpoint_created_idx"
    ).on(table.projectId, table.endpoint, table.createdAt),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "verification_runs_project_fk",
    }).onDelete("cascade"),
  })
);

export const traces = mysqlTable(
  "traces",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    deploymentTag: varchar("deploymentTag", { length: 120 }),
    serviceName: varchar("serviceName", { length: 120 }).notNull(),
    operationName: varchar("operationName", { length: 180 }).notNull(),
    endpoint: varchar("endpoint", { length: 180 }).notNull(),
    durationMs: int("durationMs").notNull(),
    statusCode: int("statusCode").notNull().default(200),
    spanCount: int("spanCount").notNull().default(0),
    capturedAt: timestamp("capturedAt").defaultNow().notNull(),
  },
  table => ({
    projectCapturedAt: index("traces_project_captured_idx").on(
      table.projectId,
      table.capturedAt
    ),
    projectEndpointCaptured: index("traces_project_endpoint_captured_idx").on(
      table.projectId,
      table.endpoint,
      table.capturedAt
    ),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "traces_project_fk",
    }).onDelete("cascade"),
  })
);

export const spans = mysqlTable(
  "spans",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    traceId: varchar("traceId", { length: 64 }).notNull(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    parentSpanId: varchar("parentSpanId", { length: 64 }),
    serviceName: varchar("serviceName", { length: 120 }).notNull(),
    name: varchar("name", { length: 180 }).notNull(),
    kind: mysqlEnum("kind", ["application", "database", "external", "cache"])
      .notNull()
      .default("application"),
    startOffsetMs: int("startOffsetMs").notNull().default(0),
    durationMs: int("durationMs").notNull(),
    statusCode: int("statusCode").notNull().default(200),
    attributesJson: text("attributesJson").notNull(),
    capturedAt: timestamp("capturedAt").defaultNow().notNull(),
  },
  table => ({
    traceStartOffset: index("spans_trace_start_idx").on(
      table.traceId,
      table.startOffsetMs
    ),
    projectCapturedAt: index("spans_project_captured_idx").on(
      table.projectId,
      table.capturedAt
    ),
    projectTraceKindCaptured: index("spans_project_trace_kind_captured_idx").on(
      table.projectId,
      table.traceId,
      table.kind,
      table.capturedAt
    ),
    traceForeignKey: foreignKey({
      columns: [table.traceId],
      foreignColumns: [traces.id],
      name: "spans_trace_fk",
    }).onDelete("cascade"),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "spans_project_fk",
    }).onDelete("cascade"),
  })
);

export const aiInvestigations = mysqlTable(
  "aiInvestigations",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    issueId: varchar("issueId", { length: 40 }).notNull(),
    projectId: int("projectId").notNull(),
    status: mysqlEnum("status", ["completed", "failed", "running"])
      .notNull()
      .default("running"),
    likelyRootCause: text("likelyRootCause").notNull(),
    confidence: int("confidence").notNull(),
    reasoning: text("reasoning").notNull(),
    evidenceUsedJson: text("evidenceUsedJson").notNull(),
    alternativeHypothesesJson: text("alternativeHypothesesJson").notNull(),
    recommendedActionsJson: text("recommendedActionsJson").notNull(),
    additionalDataNeededJson: text("additionalDataNeededJson").notNull(),
    limitationsJson: text("limitationsJson").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    issueCreatedAt: index("ai_investigations_issue_created_idx").on(
      table.issueId,
      table.createdAt
    ),
    projectIssueCreated: index(
      "ai_investigations_project_issue_created_idx"
    ).on(table.projectId, table.issueId, table.createdAt),
    issueForeignKey: foreignKey({
      columns: [table.issueId],
      foreignColumns: [issues.id],
      name: "ai_investigations_issue_fk",
    }).onDelete("cascade"),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "ai_investigations_project_fk",
    }).onDelete("cascade"),
  })
);

export const alertRules = mysqlTable(
  "alertRules",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    name: varchar("name", { length: 120 }).notNull(),
    ruleType: mysqlEnum("ruleType", [
      "slow_endpoint",
      "n_plus_one",
      "error_spike",
      "regression",
      "blocking_io",
      "middleware_latency",
    ]).notNull(),
    threshold: int("threshold").notNull(),
    windowMinutes: int("windowMinutes").notNull().default(5),
    severity: mysqlEnum("severity", ["critical", "high", "medium", "low"])
      .notNull()
      .default("high"),
    enabled: int("enabled").notNull().default(1),
    notifyChannels: varchar("notifyChannels", { length: 180 })
      .notNull()
      .default("in-app"),
    lastTriggeredAt: timestamp("lastTriggeredAt"),
    active: int("active").notNull().default(0),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    projectUpdatedAt: index("alert_rules_project_updated_idx").on(
      table.projectId,
      table.updatedAt
    ),
    projectTypeEnabled: index("alert_rules_project_type_enabled_idx").on(
      table.projectId,
      table.ruleType,
      table.enabled
    ),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "alert_rules_project_fk",
    }).onDelete("cascade"),
  })
);

export const alertDeliveries = mysqlTable(
  "alertDeliveries",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 })
      .notNull()
      .default("production"),
    alertRuleId: varchar("alertRuleId", { length: 40 }).notNull(),
    webhookId: varchar("webhookId", { length: 40 }),
    channel: varchar("channel", { length: 40 }).notNull(),
    eventType: mysqlEnum("eventType", ["triggered", "resolved", "test"])
      .notNull()
      .default("triggered"),
    status: mysqlEnum("status", ["queued", "sent", "failed"])
      .notNull()
      .default("queued"),
    payloadJson: text("payloadJson").notNull(),
    errorMessage: varchar("errorMessage", { length: 500 }),
    attemptCount: int("attemptCount").notNull().default(0),
    responseStatus: int("responseStatus"),
    responseMs: int("responseMs"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    deliveredAt: timestamp("deliveredAt"),
  },
  table => ({
    projectCreatedAt: index("alert_deliveries_project_created_idx").on(
      table.projectId,
      table.createdAt
    ),
    queuedByChannel: index("alert_deliveries_status_channel_idx").on(
      table.status,
      table.channel,
      table.createdAt
    ),
    projectRuleCreated: index("alert_deliveries_project_rule_created_idx").on(
      table.projectId,
      table.alertRuleId,
      table.createdAt
    ),
    ruleForeignKey: foreignKey({
      columns: [table.alertRuleId],
      foreignColumns: [alertRules.id],
      name: "alert_deliveries_rule_fk",
    }).onDelete("cascade"),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "alert_deliveries_project_fk",
    }).onDelete("cascade"),
  })
);

export const projectWebhooks = mysqlTable(
  "projectWebhooks",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    url: varchar("url", { length: 2048 }).notNull(),
    signingKeyHash: varchar("signingKeyHash", { length: 64 }).notNull(),
    enabled: int("enabled").notNull().default(1),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    projectEnvironment: index("project_webhooks_project_env_idx").on(
      table.projectId,
      table.environment,
      table.enabled
    ),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "project_webhooks_project_fk",
    }).onDelete("cascade"),
  })
);

export const retentionPolicies = mysqlTable(
  "retentionPolicies",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 }).notNull(),
    tracesDays: int("tracesDays").notNull(),
    metricsDays: int("metricsDays").notNull(),
    logsDays: int("logsDays").notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    projectEnvironmentUnique: uniqueIndex(
      "retention_project_environment_unique"
    ).on(table.projectId, table.environment),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "retention_project_fk",
    }).onDelete("cascade"),
  })
);

export const telemetryLogs = mysqlTable(
  "telemetryLogs",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 }).notNull(),
    timestamp: timestamp("timestamp").notNull(),
    severity: varchar("severity", { length: 32 }).notNull().default("INFO"),
    body: text("body").notNull(),
    traceId: varchar("traceId", { length: 64 }),
    spanId: varchar("spanId", { length: 32 }),
    attributesJson: text("attributesJson").notNull(),
    capturedAt: timestamp("capturedAt").defaultNow().notNull(),
  },
  table => ({
    projectEnvironmentCaptured: index(
      "telemetry_logs_project_env_captured_idx"
    ).on(table.projectId, table.environment, table.capturedAt),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "telemetry_logs_project_fk",
    }).onDelete("cascade"),
  })
);

export const telemetryMetrics = mysqlTable(
  "telemetryMetrics",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    projectId: int("projectId").notNull(),
    environment: varchar("environment", { length: 32 }).notNull(),
    metricName: varchar("metricName", { length: 180 }).notNull(),
    value: double("value").notNull(),
    timestamp: timestamp("timestamp").notNull(),
    traceId: varchar("traceId", { length: 64 }),
    spanId: varchar("spanId", { length: 32 }),
    attributesJson: text("attributesJson").notNull(),
    capturedAt: timestamp("capturedAt").defaultNow().notNull(),
  },
  table => ({
    projectEnvironmentCaptured: index(
      "telemetry_metrics_project_env_captured_idx"
    ).on(table.projectId, table.environment, table.capturedAt),
    projectMetricCaptured: index(
      "telemetry_metrics_project_metric_captured_idx"
    ).on(table.projectId, table.metricName, table.capturedAt),
    projectTrace: index("telemetry_metrics_project_trace_idx").on(
      table.projectId,
      table.environment,
      table.traceId
    ),
    projectForeignKey: foreignKey({
      columns: [table.projectId],
      foreignColumns: [projects.id],
      name: "telemetry_metrics_project_fk",
    }).onDelete("cascade"),
  })
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type Issue = typeof issues.$inferSelect;
export type Recommendation = typeof recommendations.$inferSelect;
export type VerificationRun = typeof verificationRuns.$inferSelect;
export type Trace = typeof traces.$inferSelect;
export type Span = typeof spans.$inferSelect;
export type AiInvestigation = typeof aiInvestigations.$inferSelect;
export type AlertRule = typeof alertRules.$inferSelect;
export type AlertDelivery = typeof alertDeliveries.$inferSelect;
