import { randomBytes } from "node:crypto";

const baseUrl = process.env.DOGFOOD_TARGET_URL ?? "http://127.0.0.1:3000";
const environment = process.env.TREVIX_ENVIRONMENT ?? "development";
const apiKey = process.env.TREVIX_API_KEY;
const traceEndpoint =
  process.env.TREVIX_OTLP_URL ??
  new URL("/api/ingest/otlp/v1/traces", baseUrl).toString();
const durationHours = Number(process.env.DOGFOOD_DURATION_HOURS ?? 36);
const intervalSeconds = Number(process.env.DOGFOOD_INTERVAL_SECONDS ?? 60);
const slowEvery = Number(process.env.DOGFOOD_SLOW_EVERY ?? 20);
const errorEvery = Number(process.env.DOGFOOD_ERROR_EVERY ?? 40);
const nPlusOneEvery = Number(process.env.DOGFOOD_NPLUSONE_EVERY ?? 12);
const routes = (process.env.DOGFOOD_ROUTES ?? "/api/health,/overview,/traces,/telemetry")
  .split(",")
  .map(route => route.trim())
  .filter(Boolean);

if (!apiKey) {
  console.error("Set TREVIX_API_KEY to an ingestion key scoped to the target environment.");
  process.exit(1);
}
if (environment === "production" && process.env.DOGFOOD_ALLOW_PRODUCTION !== "true") {
  console.error("Production traffic is disabled. Set DOGFOOD_ALLOW_PRODUCTION=true to opt in.");
  process.exit(1);
}
if (
  !Number.isFinite(durationHours) || durationHours < 1 || durationHours > 48 ||
  !Number.isFinite(intervalSeconds) || intervalSeconds < 1
) {
  console.error("Use DOGFOOD_DURATION_HOURS between 1 and 48 and a positive DOGFOOD_INTERVAL_SECONDS.");
  process.exit(1);
}

const counts = {
  requestsSent: 0,
  errorsGenerated: 0,
  requestFailures: 0,
  non2xxResponses: 0,
  tracesAccepted: 0,
};
const stopController = new AbortController();
let iteration = 0;
let stoppedBySignal = false;

function stop(signal) {
  if (stopController.signal.aborted) return;
  stoppedBySignal = true;
  console.info(`\n[dogfood] ${signal} received; stopping after the current request.`);
  stopController.abort();
}

process.once("SIGINT", () => stop("SIGINT"));
process.once("SIGTERM", () => stop("SIGTERM"));

function spanId() {
  return randomBytes(8).toString("hex");
}

function durationFor(index) {
  if (errorEvery > 0 && index % errorEvery === 0) return { mode: "error", durationMs: 720 };
  if (slowEvery > 0 && index % slowEvery === 0) return { mode: "slow", durationMs: 1250 };
  return { mode: "normal", durationMs: 140 };
}

function attr(key, value) {
  return {
    key,
    value: typeof value === "number" ? { intValue: value } : { stringValue: value },
  };
}

function createTrace(index) {
  const scenario = durationFor(index);
  const traceId = randomBytes(16).toString("hex");
  const gatewaySpanId = spanId();
  const ordersSpanId = spanId();
  const nowNs = BigInt(Date.now()) * 1_000_000n;
  const shouldNPlusOne = nPlusOneEvery > 0 && index % nPlusOneEvery === 0;
  const rootStatus = scenario.mode === "error" ? 500 : 200;
  const gatewaySpan = {
    traceId,
    spanId: gatewaySpanId,
    name: "POST /api/orders/checkout",
    kind: 2,
    startTimeUnixNano: String(nowNs),
    endTimeUnixNano: String(nowNs + BigInt(scenario.durationMs) * 1_000_000n),
    attributes: [
      attr("http.request.method", "POST"),
      attr("http.route", "/api/orders/checkout"),
      attr("http.response.status_code", rootStatus),
      attr("deployment.tag", "trevix-dogfood"),
    ],
  };
  const orderSpan = {
    traceId,
    spanId: ordersSpanId,
    parentSpanId: gatewaySpanId,
    name: "orders.checkout",
    kind: 1,
    startTimeUnixNano: String(nowNs + 5_000_000n),
    endTimeUnixNano: String(
      nowNs + BigInt(Math.max(35, scenario.durationMs - 25)) * 1_000_000n
    ),
    attributes: [attr("http.route", "/api/orders/checkout")],
  };
  const dbSpans = Array.from({ length: shouldNPlusOne ? 12 : 1 }, (_, index) => {
    const childId = spanId();
    const childDuration =
      scenario.mode === "slow" ? 340 : scenario.mode === "error" ? 90 : 24;
    const childStart = nowNs + BigInt(20 + index * 26) * 1_000_000n;
    return {
      traceId,
      spanId: childId,
      parentSpanId: ordersSpanId,
      name: "SELECT order_items WHERE order_id = ?",
      kind: 3,
      startTimeUnixNano: String(childStart),
      endTimeUnixNano: String(childStart + BigInt(childDuration) * 1_000_000n),
      attributes: [
        attr("db.system", "postgresql"),
        attr("db.operation.name", "SELECT"),
        attr("db.collection.name", "order_items"),
      ],
    };
  });
  const errorSpan = scenario.mode === "error"
    ? {
        traceId,
        spanId: spanId(),
        parentSpanId: ordersSpanId,
        name: "POST /payments/charge",
        kind: 3,
        startTimeUnixNano: String(nowNs + 280_000_000n),
        endTimeUnixNano: String(nowNs + 720_000_000n),
        attributes: [
          attr("http.request.method", "POST"),
          attr("http.route", "/payments/charge"),
          attr("http.response.status_code", 500),
        ],
      }
    : null;
  const resourceSpan = (serviceName, spans) => ({
    resource: {
      attributes: [
        attr("service.name", serviceName),
        attr("deployment.environment", environment),
        attr("deployment.tag", "trevix-dogfood"),
      ],
    },
    scopeSpans: [{ spans }],
  });

  return {
    mode: scenario.mode,
    payload: {
      resourceSpans: [
        resourceSpan("api-gateway", [gatewaySpan]),
        resourceSpan("orders-service", [orderSpan]),
        resourceSpan("payments-db", errorSpan ? [...dbSpans, errorSpan] : dbSpans),
      ],
    },
  };
}

async function request(url, options) {
  counts.requestsSent += 1;
  try {
    const response = await fetch(url, options);
    if (response.status < 200 || response.status >= 300) {
      counts.non2xxResponses += 1;
      console.warn(`[dogfood] ${response.status} ${url}`);
    }
    return response;
  } catch (error) {
    counts.requestFailures += 1;
    console.warn(`[dogfood] request failed: ${error instanceof Error ? error.message : error}`);
    return undefined;
  }
}

function printSummary(label) {
  console.info(
    `[dogfood] ${label}: requests=${counts.requestsSent}, generated-error-traces=${counts.errorsGenerated}, request-failures=${counts.requestFailures}, non-2xx=${counts.non2xxResponses}, traces-accepted=${counts.tracesAccepted}`
  );
}

async function pause(ms) {
  if (stopController.signal.aborted) return;
  await new Promise(resolve => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      stopController.signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    stopController.signal.addEventListener(
      "abort",
      onAbort,
      { once: true }
    );
  });
}

const endAt = Date.now() + durationHours * 60 * 60_000;
console.info(
  `[dogfood] target=${baseUrl}; env=${environment}; duration=${durationHours}h; interval=${intervalSeconds}s; traces=${traceEndpoint}`
);
console.info("[dogfood] use Ctrl+C to stop; the sample generator does not print API keys.");

while (!stopController.signal.aborted && Date.now() < endAt) {
  iteration += 1;
  const route = routes[(iteration - 1) % routes.length] ?? "/api/health";
  await request(new URL(route, baseUrl), { method: "GET" });

  const trace = createTrace(iteration);
  const response = await request(traceEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "X-Trevix-Project-Key": apiKey,
    },
    body: JSON.stringify(trace.payload),
  });
  if (response?.ok) counts.tracesAccepted += 1;
  if (trace.mode === "error") counts.errorsGenerated += 1;
  if (iteration % 60 === 0) printSummary("hourly checkpoint");
  await pause(intervalSeconds * 1000);
}

printSummary(stoppedBySignal ? "stopped" : "finished");
