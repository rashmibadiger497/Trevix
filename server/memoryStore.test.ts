import { describe, expect, it } from "vitest";
import { hashProjectApiKey } from "./apiKey";
import {
  getMemoryProjectByApiKey,
  ingestMemoryOtlpTraces,
  ingestMemoryTelemetry,
  listMemoryEndpointMetrics,
  listMemoryTraces,
  memoryStore,
  rotateMemoryProjectApiKey,
} from "./memoryStore";

describe("memory backend", () => {
  it("turns live telemetry into bottleneck issues", () => {
    const before = memoryStore.issues.length;
    const result = ingestMemoryTelemetry({
      apiKeyPrefix: "tvx_prod_atlas",
      requests: 15_000_000,
      rps: 612,
      p95: 920,
      errorRateBps: 260,
    });

    expect(result.accepted).toBe(true);
    expect(memoryStore.issues.length).toBeGreaterThan(before);
    expect(
      memoryStore.issues.some(issue => issue.type === "Slow endpoint")
    ).toBe(true);
    expect(memoryStore.issues.some(issue => issue.type === "Error spike")).toBe(
      true
    );
  });

  it("captures OTLP endpoints and detects repeated database spans", () => {
    const spans = Array.from({ length: 12 }, (_, index) => ({
      traceId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      spanId: index.toString(16).padStart(16, "0"),
      name: "db.query",
      startTimeUnixNano: "1000000000",
      endTimeUnixNano: "1800000000",
      attributes: [
        { key: "db.system", value: { stringValue: "postgres" } },
        { key: "http.route", value: { stringValue: "/v1/orders" } },
        { key: "http.method", value: { stringValue: "GET" } },
        { key: "http.status_code", value: { intValue: "200" } },
      ],
    }));

    const result = ingestMemoryOtlpTraces("tvx_prod_atlas", {
      resourceSpans: [
        { resource: { attributes: [] }, scopeSpans: [{ spans }] },
      ],
    });

    expect(result).toMatchObject({
      accepted: true,
      traces: 1,
      spans: 12,
      detectedIssues: 2,
    });
    expect(listMemoryTraces("atlas-api")[0]).toMatchObject({
      operationName: "db.query",
      endpoint: "GET /v1/orders",
      spanCount: 12,
      durationMs: 800,
    });
    expect(listMemoryEndpointMetrics("atlas-api")[0]).toMatchObject({
      endpoint: "GET /v1/orders",
      sampleCount: 1,
      p95DurationMs: 800,
      databaseSpanCount: 12,
      bottleneck: "N+1 query",
      optimization: {
        title: "Batch repeated database calls",
      },
    });
  });

  it("isolates project API keys and preserves the old key only during rotation overlap", () => {
    const atlas = getMemoryProjectByApiKey("tvx_prod_atlas");
    const mercury = getMemoryProjectByApiKey("tvx_prod_mercury");
    expect(atlas?.id).toBe(1);
    expect(mercury?.id).toBe(2);
    expect(atlas?.id).not.toBe(mercury?.id);

    const rotated = rotateMemoryProjectApiKey("tvx_prod_atlas");
    expect(rotated.project.id).toBe(1);
    expect(rotated.apiKey).not.toBe("tvx_prod_atlas");
    expect(getMemoryProjectByApiKey("tvx_prod_atlas")?.id).toBe(1);
    expect(getMemoryProjectByApiKey(rotated.apiKey)?.id).toBe(1);
    expect(
      memoryStore.apiKeys.some(
        key => key.keyHash === hashProjectApiKey(rotated.apiKey)
      )
    ).toBe(true);

    const previousKey = memoryStore.apiKeys.find(
      key => key.projectId === 1 && key.keyPrefix === "tvx_prod_atlas"
    );
    expect(previousKey?.validUntil).toBeInstanceOf(Date);
    expect(previousKey!.validUntil!.getTime()).toBeGreaterThan(
      Date.now() + 14 * 60_000
    );
    if (previousKey) previousKey.validUntil = new Date(Date.now() - 1);
    expect(getMemoryProjectByApiKey("tvx_prod_atlas")).toBeUndefined();
  });
});
