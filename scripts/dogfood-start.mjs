import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const environment = { ...process.env };
if (!environment.TREVIX_API_KEY) {
  console.error(
    "Set TREVIX_API_KEY to a project/environment-scoped ingestion key before starting dogfood mode."
  );
  process.exit(1);
}

environment.NODE_ENV = environment.NODE_ENV ?? "development";
environment.OTEL_SERVICE_NAME = environment.OTEL_SERVICE_NAME ?? "trevix-self";
environment.TREVIX_OTLP_URL =
  environment.TREVIX_OTLP_URL ??
  "http://127.0.0.1:3000/api/ingest/otlp/v1/traces";
environment.TREVIX_PUBLIC_URL =
  environment.TREVIX_PUBLIC_URL ?? new URL(environment.TREVIX_OTLP_URL).origin;
if (environment.TREVIX_METRICS_ENABLED !== "true") {
  environment.OTEL_METRICS_EXPORTER = "none";
}

const instrumentationPath = fileURLToPath(
  new URL("../instrumentation.ts", import.meta.url)
);
console.info(
  `[Trevix dogfood] starting ${environment.OTEL_SERVICE_NAME} with OTLP ${environment.TREVIX_OTLP_URL}`
);
console.info(
  `[Trevix dogfood] metrics exporter: ${environment.OTEL_METRICS_EXPORTER ?? "configured by environment"}`
);

const child = spawn(
  process.execPath,
  ["--import", "tsx", "--import", instrumentationPath, "server/_core/index.ts"],
  { cwd: process.cwd(), env: environment, stdio: "inherit" }
);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}

child.once("error", error => {
  console.error("[Trevix dogfood] server failed to start.", error);
  process.exitCode = 1;
});
child.once("exit", (code, signal) => {
  if (signal) console.info(`[Trevix dogfood] server stopped on ${signal}.`);
  process.exitCode = code ?? 0;
});
