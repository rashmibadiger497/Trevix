import { describe, expect, it } from "vitest";
import { otlpLogsSchema, otlpMetricsSchema, otlpTracesSchema } from "./otlpValidation";

describe("OTLP validation", () => {
  it("accepts a valid trace payload", () => {
    expect(otlpTracesSchema.parse({
      resourceSpans: [{
        resource: { attributes: [] },
        scopeSpans: [{
          spans: [{
            traceId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            spanId: "bbbbbbbbbbbbbbbb",
            name: "GET",
            startTimeUnixNano: "1000000000",
            endTimeUnixNano: "1800000000",
            attributes: [{ key: "url.path", value: { stringValue: "/orders" } }],
          }],
        }],
      }],
    }).resourceSpans).toHaveLength(1);
  });

  it("rejects invalid trace IDs and oversized spans", () => {
    expect(() => otlpTracesSchema.parse({
      resourceSpans: [{
        scopeSpans: [{
          spans: [{
            traceId: "short",
            spanId: "bbbbbbbbbbbbbbbb",
            name: "GET",
          }],
        }],
      }],
    })).toThrow();

    expect(() => otlpTracesSchema.parse({
      resourceSpans: [{
        scopeSpans: [{
          spans: Array.from({ length: 1001 }, (_, index) => ({
            traceId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            spanId: index.toString(16).padStart(16, "0"),
            name: "span",
          })),
        }],
      }],
    })).toThrow();
  });

  it("accepts metrics and logs payload shapes", () => {
    expect(otlpMetricsSchema.parse({
      resourceMetrics: [{ scopeMetrics: [{ metrics: [{ name: "http.requests" }] }] }],
    }).resourceMetrics).toHaveLength(1);
    expect(otlpLogsSchema.parse({
      resourceLogs: [{ scopeLogs: [{ logRecords: [{ body: "synthetic" }] }] }],
    }).resourceLogs).toHaveLength(1);
  });
});
