import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDirectory = resolve(fileURLToPath(new URL(".", import.meta.url)));
const trevixUrl = process.env.TREVIX_URL ?? "http://127.0.0.1:3000";
const appUrl = process.env.TEST_APP_URL ?? "http://127.0.0.1:3100";
const externalUrl = process.env.EXTERNAL_SERVICE_URL ?? "http://127.0.0.1:3101/slow";
const projectKey = process.env.TREVIX_PROJECT_KEY;
if (!projectKey) throw new Error("TREVIX_PROJECT_KEY is required");
const mysqlUser = process.env.MYSQL_USER;
const mysqlPassword = process.env.MYSQL_PASSWORD;
if (!mysqlUser || !mysqlPassword) throw new Error("MYSQL_USER and MYSQL_PASSWORD are required");

const commonEnv = {
  ...process.env,
  TREVIX_PROJECT_KEY: projectKey,
  OTEL_EXPORTER_OTLP_ENDPOINT: `${trevixUrl}/api/ingest/otlp/v1/traces`,
  MYSQL_HOST: process.env.MYSQL_HOST ?? "127.0.0.1",
  MYSQL_PORT: process.env.MYSQL_PORT ?? "3306",
  MYSQL_USER: mysqlUser,
  MYSQL_PASSWORD: mysqlPassword,
  MYSQL_DATABASE: process.env.MYSQL_DATABASE ?? "trevix",
};

const processes = [];

function startNode(name, script, env) {
  const child = spawn(process.execPath, ["--import", "./instrumentation.js", script], {
    cwd: appDirectory,
    env,
    stdio: ["ignore", "inherit", "inherit"],
  });
  processes.push(child);
  child.on("error", error => console.error(`${name} failed to start`, error));
  return child;
}

async function waitFor(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise(resolveDelay => setTimeout(resolveDelay, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function request(path) {
  const response = await fetch(`${appUrl}${path}`);
  const body = await response.json();
  return { path, status: response.status, body };
}

function trpcInput(procedure, input) {
  return `${trevixUrl}/api/trpc/${procedure}?batch=1&input=${encodeURIComponent(JSON.stringify({ 0: { json: input } }))}`;
}

async function readTrpc(procedure, input) {
  const response = await fetch(trpcInput(procedure, input));
  if (!response.ok) throw new Error(`${procedure} failed with ${response.status}`);
  const result = await response.json();
  return result[0]?.result?.data?.json;
}

async function main() {
  const external = startNode("external service", "external-service.js", {
    ...commonEnv,
    OTEL_SERVICE_NAME: "trevix-slow-dependency",
    EXTERNAL_PORT: "3101",
  });
  const app = startNode("test app", "server.js", {
    ...commonEnv,
    OTEL_SERVICE_NAME: "trevix-node-e2e",
    PORT: "3100",
    EXTERNAL_SERVICE_URL: externalUrl,
  });

  await waitFor(`${appUrl}/health`);
  await waitFor(externalUrl);

  const requests = [];
  for (let index = 0; index < 3; index += 1) requests.push(await request("/fast"));
  for (let index = 0; index < 3; index += 1) requests.push(await request("/slow"));
  for (let index = 0; index < 3; index += 1) requests.push(await request("/orders"));
  for (let index = 0; index < 3; index += 1) requests.push(await request("/error"));
  for (let index = 0; index < 3; index += 1) requests.push(await request("/external-slow"));

  await new Promise(resolveDelay => setTimeout(resolveDelay, 10_000));

  const projectSlug = process.env.TREVIX_PROJECT_SLUG ?? "atlas-api";
  const traces = await readTrpc("trevix.traces.list", { projectSlug });
  const issues = await readTrpc("trevix.issues.list", { projectSlug });
  const endpointMetrics = await readTrpc("trevix.endpointMetrics.list", { projectSlug });

  const traceEndpoints = new Set(traces.map(trace => trace.endpoint));
  const expectedEndpoints = ["GET /fast", "GET /slow", "GET /orders", "GET /error", "GET /external-slow"];
  const missingEndpoints = expectedEndpoints.filter(endpoint => !traceEndpoints.has(endpoint));
  const issueTypes = new Set(issues.map(issue => issue.type));
  const requiredIssueTypes = ["Slow endpoint", "N+1 query", "Error spike"];
  const missingIssueTypes = requiredIssueTypes.filter(type => !issueTypes.has(type));

  const report = {
    requests,
    traceCount: traces.length,
    traceEndpoints: [...traceEndpoints],
    missingEndpoints,
    issueTypes: [...issueTypes],
    missingIssueTypes,
    endpointMetrics: endpointMetrics.map(metric => ({
      endpoint: metric.endpoint,
      sampleCount: metric.sampleCount,
      p95DurationMs: metric.p95DurationMs,
      errorRateBps: metric.errorRateBps,
      bottleneck: metric.bottleneck,
    })),
  };

  console.log(JSON.stringify(report, null, 2));
  if (missingEndpoints.length || missingIssueTypes.length) {
    throw new Error("Actual E2E telemetry verification failed");
  }
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const child of processes) child.kill("SIGTERM");
  });
