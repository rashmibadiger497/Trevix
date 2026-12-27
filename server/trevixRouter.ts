import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import {
  createProject,
  createProjectWebhook,
  createScopedProjectApiKey,
  ensureTrevixSeeded,
  getIssue,
  getOverview,
  getRetentionPolicy,
  ingestTelemetry,
  listAlertDeliveries,
  listAlertRules,
  listProjectApiKeys,
  listProjectEnvironments,
  listProjectWebhooks,
  listIssues,
  listTelemetryLogs,
  listProjects,
  listRecommendations,
  listVerificationRuns,
  revokeProjectApiKey,
  runVerification,
  setIssueStatus,
  setProjectWebhookEnabled,
  setRecommendationStatus,
  testProjectWebhook,
  updateAlertRule,
  updateRetentionPolicy,
} from "./trevixData";
import {
  getInvestigation,
  getTrace,
  ingestOtlpTraces,
  listEndpointMetrics,
  listOtlpMetrics,
  listServiceDependencies,
  listTraces,
  investigateIssue,
} from "./trevixAdvanced";

const environmentInput = z
  .enum(["development", "staging", "production"])
  .default("production");
const projectInput = z.object({
  projectSlug: z.string().default("atlas-api"),
  environment: environmentInput,
});
const scopedIdInput = z.object({
  projectSlug: z.string(),
  environment: environmentInput,
  id: z.string(),
});

export const trevixRouter = router({
  bootstrap: publicProcedure.mutation(async () => {
    await ensureTrevixSeeded();
    return { ready: true };
  }),
  projects: router({
    list: publicProcedure.query(() => listProjects()),
    environments: publicProcedure
      .input(z.object({ projectSlug: z.string() }))
      .query(({ input }) => listProjectEnvironments(input.projectSlug)),
    create: publicProcedure
      .input(
        z.object({
          name: z.string().min(2).max(120),
          framework: z.string().min(2).max(120),
          environment: environmentInput,
        })
      )
      .mutation(({ input }) => createProject(input)),
    keys: router({
      list: publicProcedure
        .input(projectInput)
        .query(({ input }) =>
          listProjectApiKeys(input.projectSlug, input.environment)
        ),
      create: publicProcedure
        .input(
          projectInput.extend({
            name: z.string().min(2).max(120),
            overlapMinutes: z.number().int().min(0).max(60).default(0),
          })
        )
        .mutation(({ input }) =>
          createScopedProjectApiKey(
            input.projectSlug,
            input.environment,
            input.name,
            input.overlapMinutes
          )
        ),
      rotate: publicProcedure
        .input(
          projectInput.extend({
            name: z.string().min(2).max(120).default("Rotated ingest key"),
            overlapMinutes: z.number().int().min(1).max(60).default(15),
          })
        )
        .mutation(({ input }) =>
          createScopedProjectApiKey(
            input.projectSlug,
            input.environment,
            input.name,
            input.overlapMinutes
          )
        ),
      revoke: publicProcedure
        .input(scopedIdInput)
        .mutation(({ input }) =>
          revokeProjectApiKey(input.projectSlug, input.id)
        ),
    }),
  }),
  overview: publicProcedure
    .input(projectInput)
    .query(({ input }) => getOverview(input.projectSlug, input.environment)),
  issues: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) => listIssues(input.projectSlug, input.environment)),
    get: publicProcedure
      .input(scopedIdInput)
      .query(({ input }) =>
        getIssue(input.id, input.projectSlug, input.environment)
      ),
    updateStatus: publicProcedure
      .input(
        scopedIdInput.extend({
          status: z.enum([
            "open",
            "investigating",
            "investigated",
            "resolved",
            "ignored",
          ]),
        })
      )
      .mutation(({ input }) =>
        setIssueStatus(
          input.id,
          input.projectSlug,
          input.environment,
          input.status
        )
      ),
  }),
  recommendations: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) =>
        listRecommendations(input.projectSlug, input.environment)
      ),
    updateStatus: publicProcedure
      .input(
        scopedIdInput.extend({
          status: z.enum([
            "recommended",
            "applied",
            "ignored",
            "needs investigation",
          ]),
        })
      )
      .mutation(({ input }) =>
        setRecommendationStatus(
          input.id,
          input.projectSlug,
          input.environment,
          input.status
        )
      ),
  }),
  verification: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) =>
        listVerificationRuns(input.projectSlug, input.environment)
      ),
    run: publicProcedure
      .input(projectInput.extend({ endpoint: z.string().min(1).max(180) }))
      .mutation(({ input }) =>
        runVerification(input.projectSlug, input.environment, input.endpoint)
      ),
  }),
  traces: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) => listTraces(input.projectSlug, input.environment)),
    get: publicProcedure
      .input(projectInput.extend({ traceId: z.string() }))
      .query(({ input }) =>
        getTrace(input.traceId, input.projectSlug, input.environment)
      ),
  }),
  endpointMetrics: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) =>
        listEndpointMetrics(input.projectSlug, input.environment)
      ),
  }),
  dependencies: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) =>
        listServiceDependencies(input.projectSlug, input.environment)
      ),
  }),
  logs: router({
    list: publicProcedure
      .input(
        projectInput.extend({
          limit: z.number().int().min(1).max(500).default(100),
          traceId: z.string().max(64).optional(),
          spanId: z.string().max(32).optional(),
        })
      )
      .query(({ input }) =>
        listTelemetryLogs(
          input.projectSlug,
          input.environment,
          input.limit,
          input.traceId,
          input.spanId
        )
      ),
    metrics: publicProcedure
      .input(
        projectInput.extend({
          limit: z.number().int().min(1).max(500).default(100),
          traceId: z.string().max(64).optional(),
          spanId: z.string().max(32).optional(),
        })
      )
      .query(({ input }) =>
        listOtlpMetrics(
          input.projectSlug,
          input.environment,
          input.limit,
          input.traceId,
          input.spanId
        )
      ),
  }),
  investigation: router({
    get: publicProcedure
      .input(projectInput.extend({ issueId: z.string() }))
      .query(({ input }) =>
        getInvestigation(input.issueId, input.projectSlug, input.environment)
      ),
    run: publicProcedure
      .input(projectInput.extend({ issueId: z.string() }))
      .mutation(({ input }) =>
        investigateIssue(input.issueId, input.projectSlug, input.environment)
      ),
  }),
  alertRules: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) =>
        listAlertRules(input.projectSlug, input.environment)
      ),
    update: publicProcedure
      .input(
        projectInput.extend({
          id: z.string(),
          threshold: z.number().int().positive().optional(),
          windowMinutes: z.number().int().positive().max(1440).optional(),
          severity: z.enum(["critical", "high", "medium", "low"]).optional(),
          enabled: z.boolean().optional(),
          notifyChannels: z.string().max(180).optional(),
        })
      )
      .mutation(({ input }) => updateAlertRule(input)),
  }),
  alertDeliveries: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) =>
        listAlertDeliveries(input.projectSlug, input.environment)
      ),
  }),
  webhooks: router({
    list: publicProcedure
      .input(projectInput)
      .query(({ input }) =>
        listProjectWebhooks(input.projectSlug, input.environment)
      ),
    create: publicProcedure
      .input(
        projectInput.extend({
          name: z.string().min(2).max(120),
          url: z.string().url().max(2048),
        })
      )
      .mutation(({ input }) => createProjectWebhook(input)),
    setEnabled: publicProcedure
      .input(
        projectInput.extend({ webhookId: z.string(), enabled: z.boolean() })
      )
      .mutation(({ input }) => setProjectWebhookEnabled(input)),
    test: publicProcedure
      .input(projectInput.extend({ webhookId: z.string() }))
      .mutation(({ input }) => testProjectWebhook(input)),
  }),
  retention: router({
    get: publicProcedure
      .input(projectInput)
      .query(({ input }) =>
        getRetentionPolicy(input.projectSlug, input.environment)
      ),
    update: publicProcedure
      .input(
        projectInput.extend({
          tracesDays: z.number().int().min(1).max(3650),
          metricsDays: z.number().int().min(1).max(3650),
          logsDays: z.number().int().min(1).max(3650),
        })
      )
      .mutation(({ input }) => updateRetentionPolicy(input)),
  }),
  telemetry: publicProcedure
    .input(
      z.object({
        apiKeyPrefix: z.string(),
        environment: z.string().optional(),
        requests: z.number().int().positive(),
        rps: z.number().int().nonnegative(),
        p95: z.number().int().positive(),
        p99: z.number().int().positive().optional(),
        errorRateBps: z.number().int().nonnegative().optional(),
        cpu: z.number().int().min(0).max(100).optional(),
        memory: z.number().int().min(0).max(100).optional(),
      })
    )
    .mutation(({ input }) => {
      return ingestTelemetry(input).catch(error => {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof Error ? error.message : "Telemetry rejected",
        });
      });
    }),
});
