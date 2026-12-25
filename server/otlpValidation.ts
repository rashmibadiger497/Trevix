import { z } from "zod";

const attributeValueSchema = z.object({
  stringValue: z.string().optional(),
  intValue: z.union([z.string(), z.number()]).optional(),
  doubleValue: z.number().optional(),
  boolValue: z.boolean().optional(),
}).passthrough();

const attributeSchema = z.object({
  key: z.string().min(1).max(180),
  value: attributeValueSchema,
});

const spanSchema = z.object({
  traceId: z.string().min(16).max(64),
  spanId: z.string().min(8).max(64),
  parentSpanId: z.string().max(64).optional(),
  name: z.string().min(1).max(180),
  kind: z.number().int().optional(),
  startTimeUnixNano: z.union([z.string(), z.number()]).optional(),
  endTimeUnixNano: z.union([z.string(), z.number()]).optional(),
  durationMs: z.number().finite().nonnegative().optional(),
  attributes: z.array(attributeSchema).max(100).optional(),
}).passthrough();

const resourceSpansSchema = z.object({
  resource: z.object({
    attributes: z.array(attributeSchema).max(100).optional(),
  }).passthrough().optional(),
  scopeSpans: z.array(z.object({
    spans: z.array(spanSchema).max(1000).optional(),
  }).passthrough()).max(50),
}).passthrough();

export const otlpTracesSchema = z.object({
  resourceSpans: z.array(resourceSpansSchema).max(100),
}).passthrough();

const metricSchema = z.object({
  name: z.string().min(1).max(180),
}).passthrough();

export const otlpMetricsSchema = z.object({
  resourceMetrics: z.array(z.object({
    scopeMetrics: z.array(z.object({
      metrics: z.array(metricSchema).max(1000).optional(),
    }).passthrough()).max(50),
  }).passthrough()).max(100),
}).passthrough();

const logRecordSchema = z.object({
  timeUnixNano: z.union([z.string(), z.number()]).optional(),
  body: z.unknown().optional(),
}).passthrough();

export const otlpLogsSchema = z.object({
  resourceLogs: z.array(z.object({
    scopeLogs: z.array(z.object({
      logRecords: z.array(logRecordSchema).max(1000).optional(),
    }).passthrough()).max(50),
  }).passthrough()).max(100),
}).passthrough();
