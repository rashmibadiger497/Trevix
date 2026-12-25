import { index, int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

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

export const projects = mysqlTable("projects", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  framework: varchar("framework", { length: 120 }).notNull(),
  environment: varchar("environment", { length: 32 }).notNull().default("production"),
  requestCount: int("requestCount").notNull().default(0),
  status: mysqlEnum("status", ["healthy", "attention"]).notNull().default("healthy"),
  apiKeyPrefix: varchar("apiKeyPrefix", { length: 32 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  projectUpdatedAt: index("projects_project_updated_at_idx").on(table.updatedAt),
}));

export const telemetrySnapshots = mysqlTable("telemetrySnapshots", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull(),
  environment: varchar("environment", { length: 32 }).notNull().default("production"),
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
}, (table) => ({
  projectCapturedAt: index("telemetry_snapshots_project_captured_idx").on(table.projectId, table.capturedAt),
}));

export const issues = mysqlTable("issues", {
  id: varchar("id", { length: 40 }).primaryKey(),
  projectId: int("projectId").notNull(),
  type: varchar("type", { length: 80 }).notNull(),
  severity: mysqlEnum("severity", ["critical", "high", "medium", "low"]).notNull(),
  status: mysqlEnum("status", ["open", "investigating", "investigated", "resolved", "ignored"]).notNull().default("open"),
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
}, (table) => ({
  projectCreatedAt: index("issues_project_created_idx").on(table.projectId, table.createdAt),
  projectEndpointCreated: index("issues_project_endpoint_created_idx").on(table.projectId, table.endpoint, table.createdAt),
}));

export const recommendations = mysqlTable("recommendations", {
  id: varchar("id", { length: 40 }).primaryKey(),
  projectId: int("projectId").notNull(),
  issueId: varchar("issueId", { length: 40 }).notNull(),
  issueType: varchar("issueType", { length: 80 }).notNull(),
  title: varchar("title", { length: 240 }).notNull(),
  detail: text("detail").notNull(),
  impact: varchar("impact", { length: 40 }).notNull(),
  effort: varchar("effort", { length: 80 }).notNull(),
  risk: varchar("risk", { length: 40 }).notNull(),
  status: mysqlEnum("status", ["recommended", "applied", "ignored", "needs investigation"]).notNull().default("recommended"),
  verification: varchar("verification", { length: 120 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  projectCreatedAt: index("recommendations_project_created_idx").on(table.projectId, table.createdAt),
}));

export const verificationRuns = mysqlTable("verificationRuns", {
  id: varchar("id", { length: 40 }).primaryKey(),
  projectId: int("projectId").notNull(),
  endpoint: varchar("endpoint", { length: 180 }).notNull(),
  createdLabel: varchar("createdLabel", { length: 80 }).notNull(),
  status: mysqlEnum("status", ["Improved", "Unchanged", "Regression"]).notNull(),
  baselineP95: int("baselineP95").notNull(),
  afterP95: int("afterP95").notNull(),
  delta: varchar("delta", { length: 40 }).notNull(),
  script: varchar("script", { length: 120 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  projectCreatedAt: index("verification_project_created_idx").on(table.projectId, table.createdAt),
}));

export const traces = mysqlTable("traces", {
  id: varchar("id", { length: 64 }).primaryKey(),
  projectId: int("projectId").notNull(),
  environment: varchar("environment", { length: 32 }).notNull().default("production"),
  serviceName: varchar("serviceName", { length: 120 }).notNull(),
  operationName: varchar("operationName", { length: 180 }).notNull(),
  endpoint: varchar("endpoint", { length: 180 }).notNull(),
  durationMs: int("durationMs").notNull(),
  statusCode: int("statusCode").notNull().default(200),
  spanCount: int("spanCount").notNull().default(0),
  capturedAt: timestamp("capturedAt").defaultNow().notNull(),
}, (table) => ({
  projectCapturedAt: index("traces_project_captured_idx").on(table.projectId, table.capturedAt),
}));

export const spans = mysqlTable("spans", {
  id: varchar("id", { length: 64 }).primaryKey(),
  traceId: varchar("traceId", { length: 64 }).notNull(),
  projectId: int("projectId").notNull(),
  parentSpanId: varchar("parentSpanId", { length: 64 }),
  serviceName: varchar("serviceName", { length: 120 }).notNull(),
  name: varchar("name", { length: 180 }).notNull(),
  kind: mysqlEnum("kind", ["application", "database", "external", "cache"]).notNull().default("application"),
  startOffsetMs: int("startOffsetMs").notNull().default(0),
  durationMs: int("durationMs").notNull(),
  statusCode: int("statusCode").notNull().default(200),
  attributesJson: text("attributesJson").notNull(),
  capturedAt: timestamp("capturedAt").defaultNow().notNull(),
}, (table) => ({
  traceStartOffset: index("spans_trace_start_idx").on(table.traceId, table.startOffsetMs),
  projectCapturedAt: index("spans_project_captured_idx").on(table.projectId, table.capturedAt),
}));

export const aiInvestigations = mysqlTable("aiInvestigations", {
  id: varchar("id", { length: 40 }).primaryKey(),
  issueId: varchar("issueId", { length: 40 }).notNull(),
  projectId: int("projectId").notNull(),
  status: mysqlEnum("status", ["completed", "failed", "running"]).notNull().default("running"),
  likelyRootCause: text("likelyRootCause").notNull(),
  confidence: int("confidence").notNull(),
  reasoning: text("reasoning").notNull(),
  evidenceUsedJson: text("evidenceUsedJson").notNull(),
  alternativeHypothesesJson: text("alternativeHypothesesJson").notNull(),
  recommendedActionsJson: text("recommendedActionsJson").notNull(),
  additionalDataNeededJson: text("additionalDataNeededJson").notNull(),
  limitationsJson: text("limitationsJson").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  issueCreatedAt: index("ai_investigations_issue_created_idx").on(table.issueId, table.createdAt),
}));

export const alertRules = mysqlTable("alertRules", {
  id: varchar("id", { length: 40 }).primaryKey(),
  projectId: int("projectId").notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  ruleType: mysqlEnum("ruleType", ["slow_endpoint", "n_plus_one", "error_spike", "regression"]).notNull(),
  threshold: int("threshold").notNull(),
  windowMinutes: int("windowMinutes").notNull().default(5),
  severity: mysqlEnum("severity", ["critical", "high", "medium", "low"]).notNull().default("high"),
  enabled: int("enabled").notNull().default(1),
  notifyChannels: varchar("notifyChannels", { length: 180 }).notNull().default("in-app"),
  lastTriggeredAt: timestamp("lastTriggeredAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  projectUpdatedAt: index("alert_rules_project_updated_idx").on(table.projectId, table.updatedAt),
}));

export const alertDeliveries = mysqlTable("alertDeliveries", {
  id: varchar("id", { length: 40 }).primaryKey(),
  projectId: int("projectId").notNull(),
  alertRuleId: varchar("alertRuleId", { length: 40 }).notNull(),
  channel: varchar("channel", { length: 40 }).notNull(),
  status: mysqlEnum("status", ["queued", "sent", "failed"]).notNull().default("queued"),
  payloadJson: text("payloadJson").notNull(),
  errorMessage: varchar("errorMessage", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  deliveredAt: timestamp("deliveredAt"),
}, (table) => ({
  projectCreatedAt: index("alert_deliveries_project_created_idx").on(table.projectId, table.createdAt),
  queuedByChannel: index("alert_deliveries_status_channel_idx").on(table.status, table.channel, table.createdAt),
}));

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
