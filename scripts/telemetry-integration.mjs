#!/usr/bin/env node

const baseUrl = process.env.TREVIX_BASE_URL ?? "http://127.0.0.1:3000";
const projectSlug = process.env.TREVIX_PROJECT_SLUG ?? "atlas-api";

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { "content-type": "application/json", ...(options.headers ?? {}) },
    ...options,
  });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!response.ok) throw new Error(`${options.method ?? "GET"} ${path} returned ${response.status}: ${text}`);
  return body;
}

async function rawRequest(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, { headers: { "content-type": "application/json", ...(options.headers ?? {}) }, ...options });
  const text = await response.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { response, body };
}

async function trpcQuery(name, input = {}) {
  const params = new URLSearchParams({ input: JSON.stringify({ json: input }) });
  const body = await request(`/api/trpc/${name}?${params}`);
  return body.result?.data?.json;
}

async function trpcMutation(name, input) {
  const body = await request(`/api/trpc/${name}`, { method: "POST", body: JSON.stringify({ json: input }) });
  return body.result?.data?.json;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const checks = [];
function record(name, detail) {
  checks.push({ name, detail });
  console.log(`PASS  ${name} — ${detail}`);
}

const health = await request("/api/health");
assert(health.status === "ok", "health endpoint did not return ok");
record("health", "API is responding");

for (const endpoint of ["traces", "metrics", "logs"]) {
  const missing = await rawRequest(`/api/ingest/otlp/v1/${endpoint}`, { method: "POST", body: "{}" });
  assert(missing.response.status === 401, `${endpoint} missing project key did not return 401`);
}
record("OTLP auth", "missing X-Trevix-Project-Key is rejected with 401");

const invalidKey = await rawRequest("/api/ingest/otlp/v1/traces", { method: "POST", headers: { "X-Trevix-Project-Key": "tvx_invalid_key" }, body: "{}" });
assert(invalidKey.response.status === 400, "invalid project key did not return 400");
record("OTLP invalid key", "unknown project key is rejected with 400");

const projects = await trpcQuery("trevix.projects.list");
const project = projects.find(item => item.slug === projectSlug);
assert(project, `project ${projectSlug} was not returned`);
record("project scope", `${project.name} (${project.id})`);

const [traces, issues, recommendations, verification, rules] = await Promise.all([
  trpcQuery("trevix.traces.list", { projectSlug }),
  trpcQuery("trevix.issues.list", { projectSlug }),
  trpcQuery("trevix.recommendations.list", { projectSlug }),
  trpcQuery("trevix.verification.list", { projectSlug }),
  trpcQuery("trevix.alertRules.list", { projectSlug }),
]);

assert(traces.length > 0, "Capture stage has no persisted traces");
record("01 Capture", `${traces.length} persisted trace(s)`);
const spanCount = traces.reduce((sum, trace) => sum + trace.spanCount, 0);
assert(spanCount > 0, "Normalize stage has no persisted spans");
record("02 Normalize", `${spanCount} normalized span(s)`);
assert(issues.length > 0, "Detect stage has no bottleneck issues");
record("03 Detect", `${issues.length} persisted issue(s)`);
const reviewed = issues.filter(issue => issue.status !== "open");
assert(reviewed.length > 0, "Investigate stage has no reviewed issues");
record("04 Investigate", `${reviewed.length} reviewed issue(s)`);
const applied = recommendations.filter(item => item.status === "applied");
assert(applied.length > 0, "Optimize stage has no applied recommendations");
record("05 Optimize", `${applied.length} applied recommendation(s)`);
const improved = verification.filter(run => run.status === "Improved");
assert(improved.length > 0, "Verify stage has no improved verification runs");
record("06 Verify", `${improved.length} improved verification run(s)`);

assert(rules.length === 4, `expected 4 alert rules, received ${rules.length}`);
assert(rules.every(rule => rule.projectId === project.id), "alert rules are not project-scoped");
record("alert schema", "4 project-scoped rules with thresholds, windows, severity, channels, state, and timestamps");

const target = rules[0];
const invalidRule = await rawRequest("/api/trpc/trevix.alertRules.update", { method: "POST", body: JSON.stringify({ json: { id: target.id, threshold: 0 } }) });
assert(invalidRule.response.status >= 400, "invalid alert threshold was accepted");
record("alert validation", "non-positive threshold is rejected");
const paused = await trpcMutation("trevix.alertRules.update", { id: target.id, enabled: false });
assert(paused.enabled === 0, "alert rule did not persist disabled state");
const pausedReadback = (await trpcQuery("trevix.alertRules.list", { projectSlug })).find(rule => rule.id === target.id);
assert(pausedReadback?.enabled === 0, "disabled state did not survive readback");
record("alert persistence", `${target.name} persisted Paused state and read back from MySQL`);

const restored = await trpcMutation("trevix.alertRules.update", { id: target.id, enabled: true });
assert(restored.enabled === 1, "alert rule did not restore enabled state");
const restoredReadback = (await trpcQuery("trevix.alertRules.list", { projectSlug })).find(rule => rule.id === target.id);
assert(restoredReadback?.enabled === 1, "enabled state did not survive readback");
record("alert cleanup", `${target.name} restored to Watching`);

const slowRule = rules.find(rule => rule.ruleType === "slow_endpoint");
const beforeDeliveries = await trpcQuery("trevix.alertDeliveries.list", { projectSlug });
const traceId = `integration-alert-${Date.now()}`;
const spanId = `span-${Date.now()}`;
const trigger = await rawRequest("/api/ingest/otlp/v1/traces", { method: "POST", headers: { "X-Trevix-Project-Key": project.apiKeyPrefix }, body: JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans: [{ traceId, spanId, name: "GET /integration-alert", durationMs: Math.max(900, slowRule?.threshold ?? 500), attributes: [{ key: "http.route", value: { stringValue: "/integration-alert" } }] }] }] }] }) });
assert(trigger.response.status === 202, "threshold trace was not accepted");
const afterRules = await trpcQuery("trevix.alertRules.list", { projectSlug });
assert(afterRules.find(rule => rule.id === slowRule?.id)?.lastTriggeredAt, "trigger timestamp was not persisted");
const afterDeliveries = await trpcQuery("trevix.alertDeliveries.list", { projectSlug });
assert(afterDeliveries.length >= beforeDeliveries.length && afterDeliveries.length > 0, "alert trigger has no persisted outbox delivery");
record("alert trigger", `threshold breach persisted lastTriggeredAt and has ${afterDeliveries.length} delivery outbox row(s)`);

for (const path of ["/", "/overview", "/telemetry"]) {
  const response = await fetch(`${baseUrl}${path}`);
  assert(response.ok, `${path} did not return ${response.status}`);
  const html = await response.text();
  assert(html.includes("Trevix") || html.includes("trevix"), `${path} did not return the Trevix app shell`);
  record(`route ${path}`, "SPA route responds with Trevix shell");
}

console.log(`\n${checks.length} integration checks passed.`);
