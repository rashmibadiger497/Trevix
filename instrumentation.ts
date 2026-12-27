import { NodeSDK } from "@opentelemetry/sdk-node";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";

function isTrevixInternalPath(value?: string | null) {
  if (!value) return false;
  let pathname = value;
  try {
    pathname = new URL(value, "http://127.0.0.1").pathname;
  } catch {
    pathname = value.split("?")[0] ?? value;
  }
  return pathname.endsWith("/v1/traces") || pathname === "/health" || pathname.endsWith("/health");
}

const apiKey = process.env.TREVIX_API_KEY;

if (!apiKey) {
  console.warn(
    "[Trevix dogfood] TREVIX_API_KEY is missing; self-instrumentation is disabled."
  );
} else {
  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME ?? "trevix-self",
    traceExporter: new OTLPTraceExporter({
      url:
        process.env.TREVIX_OTLP_URL ??
        "http://127.0.0.1:3000/api/ingest/otlp/v1/traces",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "X-Trevix-Project-Key": apiKey,
      },
    }),
    instrumentations: [
      getNodeAutoInstrumentations({
        "@opentelemetry/instrumentation-http": {
          ignoreIncomingRequestHook: request =>
            isTrevixInternalPath(request.url),
          ignoreOutgoingRequestHook: request =>
            isTrevixInternalPath(request.path ?? request.href),
        },
      }),
    ],
  });

  sdk.start();
  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.info(`[Trevix dogfood] ${signal}: flushing trace exporter.`);
    void sdk
      .shutdown()
      .catch(error => {
        console.error("[Trevix dogfood] SDK shutdown failed.", error);
        process.exitCode = 1;
      })
      .finally(() => process.exit());
  };

  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}
