import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";

const projectKey = process.env.TREVIX_PROJECT_KEY;
if (!projectKey) throw new Error("TREVIX_PROJECT_KEY is required");
const exporterEndpoint =
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT ??
  "http://127.0.0.1:3000/api/ingest/otlp/v1/traces";

const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME ?? "trevix-node-example",
    "deployment.tag": process.env.TREVIX_DEPLOYMENT_TAG ?? "local-dev",
  }),
  traceExporter: new OTLPTraceExporter({
    url: exporterEndpoint,
    headers: {
      "X-Trevix-Project-Key": projectKey,
    },
  }),
  instrumentations: [
    getNodeAutoInstrumentations({
      "@opentelemetry/instrumentation-http": { enabled: true },
      "@opentelemetry/instrumentation-express": { enabled: true },
      "@opentelemetry/instrumentation-mysql2": { enabled: true },
    }),
  ],
});

sdk.start();
