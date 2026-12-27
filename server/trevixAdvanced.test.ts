import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildTraceDeepLink,
  evaluateAlertRules,
  ingestTelemetry,
  loadSampleMultiServiceTrace,
} from "./trevixData";
import { listServiceDependencies, listTraces } from "./trevixAdvanced";
import { memoryStore } from "./memoryStore";

vi.mock("./db", () => ({
  getDb: vi.fn(async () => null),
}));

describe("sample trace and alert lineage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("loads a connected multi-service OTLP sample with accurate dependency latency and errors", async () => {
    const beforeDeliveries = memoryStore.alertDeliveries.length;
    const result = await ingestTelemetry({
      apiKeyPrefix: "trevix-sample:atlas-api",
      environment: "development",
      requests: 1,
      rps: 1,
      p95: 980,
    });
    expect(result).toMatchObject({
      accepted: true,
      sample: true,
      environment: "development",
      spans: 15,
      baselineSamples: 5,
      alertEvaluation: "skipped",
      webhookDelivery: "not triggered",
    });
    expect(result.traceId).toMatch(/^[0-9a-f]{32}$/);

    const dependencies = await listServiceDependencies(
      "atlas-api",
      "development"
    );
    expect(dependencies.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "api-gateway",
          target: "orders-service",
          requests: 1,
          errorRateBps: 10_000,
        }),
        expect.objectContaining({
          source: "orders-service",
          target: "payments-db",
          requests: 13,
          p95LatencyMs: 420,
          errorRateBps: 769,
        }),
      ])
    );

    const repeatedQueries = memoryStore.spans.filter(
      span =>
        span.traceId === result.traceId &&
        span.serviceName === "payments-db" &&
        span.name === "SELECT order_items WHERE order_id = ?"
    );
    expect(repeatedQueries).toHaveLength(12);
    const failedCall = memoryStore.spans.find(
      span =>
        span.traceId === result.traceId &&
        span.serviceName === "payments-db" &&
        span.statusCode === 500
    );
    expect(failedCall).toBeDefined();
    const log = memoryStore.logs.find(row => row.traceId === result.traceId);
    const exemplar = memoryStore.metrics.find(
      row => row.traceId === result.traceId
    );
    expect(log?.spanId).toBe(failedCall?.id.split(":")[1]);
    expect(exemplar?.spanId).toBe(log?.spanId);
    expect(log?.attributes.baggage).toContain("trevix.sample=true");
    expect(exemplar?.attributes["trevix.sample"]).toBe(true);
    expect(memoryStore.alertDeliveries).toHaveLength(beforeDeliveries);

    const repeatedLoad = await loadSampleMultiServiceTrace("atlas-api");
    expect(repeatedLoad.traceId).toBe(result.traceId);
  });

  it("scopes the latest ingestion timestamp to the selected project and environment", async () => {
    const now = Date.now();
    memoryStore.traces.unshift(
      {
        id: "status-atlas-development-latest",
        projectId: 1,
        environment: "development",
        operationName: "GET /status/dev",
        endpoint: "GET /status/dev",
        spanCount: 1,
        durationMs: 20,
        statusCode: 200,
        capturedAt: new Date(now + 3_000),
      },
      {
        id: "status-atlas-production-newer",
        projectId: 1,
        environment: "production",
        operationName: "GET /status/prod",
        endpoint: "GET /status/prod",
        spanCount: 1,
        durationMs: 25,
        statusCode: 200,
        capturedAt: new Date(now + 5_000),
      },
      {
        id: "status-northstar-development-newest",
        projectId: 3,
        environment: "development",
        operationName: "GET /status/other-project",
        endpoint: "GET /status/other-project",
        spanCount: 1,
        durationMs: 30,
        statusCode: 200,
        capturedAt: new Date(now + 7_000),
      }
    );

    const atlasDevelopment = await listTraces("atlas-api", "development");
    const atlasProduction = await listTraces("atlas-api", "production");
    expect(atlasDevelopment[0]).toMatchObject({
      id: "status-atlas-development-latest",
      environment: "development",
    });
    expect(atlasDevelopment.some(trace => trace.id.includes("production"))).toBe(
      false
    );
    expect(atlasProduction[0]).toMatchObject({
      id: "status-atlas-production-newer",
      environment: "production",
    });
    expect(atlasDevelopment.some(trace => trace.id.includes("northstar"))).toBe(
      false
    );
  });

  it("suppresses duplicate alerts through cooldown and delivers recovery", async () => {
    const ruleId = "test-webhook-cooldown-rule";
    const webhookId = "test-webhook-cooldown-hook";
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("TREVIX_PUBLIC_URL", "https://app.trevix.test");

    memoryStore.alertRules.push({
      id: ruleId,
      projectId: 1,
      environment: "staging",
      name: "Test slow endpoint",
      ruleType: "slow_endpoint",
      threshold: 100,
      windowMinutes: 15,
      severity: "high",
      enabled: 1,
      notifyChannels: "webhook",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastTriggeredAt: null,
      active: 0,
    });
    memoryStore.webhooks.push({
      id: webhookId,
      projectId: 1,
      environment: "staging",
      name: "Test destination",
      url: "https://hooks.example.test/trevix",
      signingKeyHash: "ab".repeat(32),
      enabled: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    try {
      await evaluateAlertRules(1, {
        environment: "staging",
        projectSlug: "atlas-api",
        traceId: "d7f21c9a4bcb4d21a6540b5ea3ad71f0",
        durationMs: 250,
        endpoint: "POST /orders",
      });
      await vi.waitFor(() => {
        expect(
          memoryStore.alertDeliveries.filter(row => row.alertRuleId === ruleId)
        ).toHaveLength(1);
        expect(
          memoryStore.alertDeliveries.find(row => row.alertRuleId === ruleId)
            ?.status
        ).toBe("sent");
      });
      const alertPayload = JSON.parse(
        memoryStore.alertDeliveries.find(row => row.alertRuleId === ruleId)!
          .payloadJson
      );
      expect(alertPayload.traceUrl).toBe(
        buildTraceDeepLink(
          "atlas-api",
          "staging",
          "d7f21c9a4bcb4d21a6540b5ea3ad71f0",
          "https://app.trevix.test"
        )
      );
      expect(alertPayload.traceUrl).toContain("env=staging");
      expect(alertPayload.traceUrl).toContain(
        "trace=d7f21c9a4bcb4d21a6540b5ea3ad71f0"
      );

      await evaluateAlertRules(1, {
        environment: "staging",
        durationMs: 250,
        endpoint: "POST /orders",
      });
      expect(
        memoryStore.alertDeliveries.filter(row => row.alertRuleId === ruleId)
      ).toHaveLength(1);

      await evaluateAlertRules(1, {
        environment: "staging",
        projectSlug: "atlas-api",
        traceId: "d7f21c9a4bcb4d21a6540b5ea3ad71f0",
        durationMs: 50,
        endpoint: "POST /orders",
      });
      await vi.waitFor(() => {
        expect(
          memoryStore.alertDeliveries.filter(row => row.alertRuleId === ruleId)
        ).toHaveLength(2);
        expect(
          memoryStore.alertDeliveries.find(
            row => row.alertRuleId === ruleId && row.eventType === "resolved"
          )?.status
        ).toBe("sent");
      });

      await evaluateAlertRules(1, {
        environment: "staging",
        durationMs: 250,
        endpoint: "POST /orders",
      });
      expect(
        memoryStore.alertDeliveries.filter(row => row.alertRuleId === ruleId)
      ).toHaveLength(2);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      memoryStore.alertRules = memoryStore.alertRules.filter(
        rule => rule.id !== ruleId
      );
      memoryStore.webhooks = memoryStore.webhooks.filter(
        webhook => webhook.id !== webhookId
      );
      memoryStore.alertDeliveries = memoryStore.alertDeliveries.filter(
        delivery => delivery.alertRuleId !== ruleId
      );
    }
  });
});
