import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { publicPlatformScript } from "./publicConfig";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { closeDb } from "../db";
import {
  enforceRetentionPolicies,
  getProjectApiKeyContext,
  ingestTelemetry,
  listIssues,
  resumeQueuedWebhookDeliveries,
  rotateProjectApiKey,
} from "../trevixData";
import {
  ingestOtlpLogs,
  ingestOtlpMetrics,
  ingestOtlpTraces,
  listEndpointMetrics,
  listTraces,
} from "../trevixAdvanced";
import { createRateLimiter } from "./rateLimit";

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Keep request memory bounded under concurrent ingestion. OTLP batches are
  // intentionally capped; clients should flush smaller batches rather than
  // making one request large enough to starve other users.
  app.use(express.json({ limit: process.env.JSON_BODY_LIMIT ?? "2mb" }));
  app.use(express.urlencoded({ limit: "512kb", extended: true }));
  const telemetryLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 60,
  });
  const otlpLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120 });
  const projectKeyLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 10,
  });
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/telemetry/ingest", telemetryLimiter);
  app.post("/api/telemetry/ingest", async (req, res) => {
    try {
      const result = await ingestTelemetry(req.body);
      res.status(202).json(result);
    } catch (error) {
      res
        .status(400)
        .json({
          accepted: false,
          error: error instanceof Error ? error.message : "Telemetry rejected",
        });
    }
  });
  app.use("/api/projects/rotate-key", projectKeyLimiter);
  app.post("/api/projects/rotate-key", async (req, res) => {
    try {
      const apiKey = String(req.header("X-Trevix-Project-Key") ?? "");
      if (!apiKey)
        return res
          .status(401)
          .json({ accepted: false, error: "X-Trevix-Project-Key is required" });
      const result = await rotateProjectApiKey(apiKey);
      res
        .status(201)
        .json({
          accepted: true,
          projectId: result.project.id,
          apiKey: result.apiKey,
          apiKeyVersion: result.project.apiKeyVersion,
        });
    } catch (error) {
      res
        .status(400)
        .json({
          accepted: false,
          error:
            error instanceof Error ? error.message : "API key rotation failed",
        });
    }
  });
  app.get("/api/project/data", async (req, res) => {
    try {
      const apiKey = String(req.header("X-Trevix-Project-Key") ?? "");
      if (!apiKey)
        return res
          .status(401)
          .json({ accepted: false, error: "X-Trevix-Project-Key is required" });
      const context = await getProjectApiKeyContext(apiKey);
      if (!context)
        return res
          .status(401)
          .json({ accepted: false, error: "Invalid project API key" });
      const { project, environment } = context;
      const [issues, traces, endpointMetrics] = await Promise.all([
        listIssues(project.slug, environment),
        listTraces(project.slug, environment),
        listEndpointMetrics(project.slug, environment),
      ]);
      const { apiKeyHash: _apiKeyHash, ...safeProject } = project;
      res.json({
        project: safeProject,
        environment,
        issues,
        traces,
        endpointMetrics,
      });
    } catch (error) {
      res
        .status(400)
        .json({
          accepted: false,
          error:
            error instanceof Error ? error.message : "Project data unavailable",
        });
    }
  });
  app.use("/api/ingest/otlp/v1", otlpLimiter);
  app.post("/api/ingest/otlp/v1/traces", async (req, res) => {
    try {
      const apiKey = String(req.header("X-Trevix-Project-Key") ?? "");
      if (!apiKey)
        return res
          .status(401)
          .json({ accepted: false, error: "X-Trevix-Project-Key is required" });
      const result = await ingestOtlpTraces(apiKey, req.body);
      res.status(202).json(result);
    } catch (error) {
      res
        .status(400)
        .json({
          accepted: false,
          error:
            error instanceof Error ? error.message : "OTLP payload rejected",
        });
    }
  });
  app.post("/api/ingest/otlp/v1/metrics", async (req, res) => {
    try {
      const apiKey = String(req.header("X-Trevix-Project-Key") ?? "");
      if (!apiKey)
        return res
          .status(401)
          .json({ accepted: false, error: "X-Trevix-Project-Key is required" });
      res.status(202).json(await ingestOtlpMetrics(apiKey, req.body));
    } catch (error) {
      res
        .status(400)
        .json({
          accepted: false,
          error:
            error instanceof Error ? error.message : "OTLP metrics rejected",
        });
    }
  });
  app.post("/api/ingest/otlp/v1/logs", async (req, res) => {
    try {
      const apiKey = String(req.header("X-Trevix-Project-Key") ?? "");
      if (!apiKey)
        return res
          .status(401)
          .json({ accepted: false, error: "X-Trevix-Project-Key is required" });
      res.status(202).json(await ingestOtlpLogs(apiKey, req.body));
    } catch (error) {
      res
        .status(400)
        .json({
          accepted: false,
          error: error instanceof Error ? error.message : "OTLP logs rejected",
        });
    }
  });
  app.get("/api/platform/config.js", (_req, res) => {
    res
      .set("Cache-Control", "no-store")
      .type("application/javascript")
      .send(publicPlatformScript());
  });
  registerOAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 30_000;
  void Promise.all([
    enforceRetentionPolicies(),
    resumeQueuedWebhookDeliveries(),
  ]).catch(error =>
    console.error("[Telemetry maintenance] Startup maintenance failed:", error)
  );
  const maintenanceTimer = setInterval(() => {
    void Promise.all([
      enforceRetentionPolicies(),
      resumeQueuedWebhookDeliveries(),
    ]).catch(error =>
      console.error(
        "[Telemetry maintenance] Scheduled maintenance failed:",
        error
      )
    );
  }, 30 * 60_000);
  maintenanceTimer.unref();
  server.on("error", error => {
    console.error("Server failed:", error.message);
    process.exit(1);
  });
  server.listen(port, "0.0.0.0", () =>
    console.log(`Server listening on port ${port}`)
  );

  const shutdown = (signal: string) => {
    console.log(`[Server] ${signal} received; draining connections`);
    server.close(() =>
      closeDb().catch(error => console.error("[Database] Close failed:", error))
    );
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}

startServer().catch(error => {
  console.error(error);
  process.exit(1);
});
