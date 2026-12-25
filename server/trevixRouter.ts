import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "./_core/trpc";
import { createProject, ensureTrevixSeeded, getIssue, getOverview, ingestTelemetry, listAlertDeliveries, listAlertRules, listIssues, listProjects, listRecommendations, listVerificationRuns, runVerification, setIssueStatus, setRecommendationStatus, updateAlertRule } from "./trevixData";
import { getInvestigation, getTrace, ingestOtlpTraces, investigateIssue, listEndpointMetrics, listTraces } from "./trevixAdvanced";

const projectInput = z.object({ projectSlug: z.string().default("atlas-api") });

export const trevixRouter = router({
  bootstrap: publicProcedure.mutation(async () => { await ensureTrevixSeeded(); return { ready: true }; }),
  projects: router({
    list: publicProcedure.query(() => listProjects()),
    create: publicProcedure.input(z.object({ name: z.string().min(2), framework: z.string().min(2), environment: z.string().min(2) })).mutation(({ input }) => createProject(input)),
  }),
  overview: publicProcedure.input(projectInput).query(({ input }) => getOverview(input.projectSlug)),
  issues: router({
    list: publicProcedure.input(projectInput).query(({ input }) => listIssues(input.projectSlug)),
    get: publicProcedure.input(z.object({ id: z.string() })).query(({ input }) => getIssue(input.id)),
    updateStatus: publicProcedure.input(z.object({ id: z.string(), status: z.enum(["open", "investigating", "investigated", "resolved", "ignored"]) })).mutation(({ input }) => setIssueStatus(input.id, input.status)),
  }),
  recommendations: router({
    list: publicProcedure.input(projectInput).query(({ input }) => listRecommendations(input.projectSlug)),
    updateStatus: publicProcedure.input(z.object({ id: z.string(), status: z.enum(["recommended", "applied", "ignored", "needs investigation"]) })).mutation(({ input }) => setRecommendationStatus(input.id, input.status)),
  }),
  verification: router({
    list: publicProcedure.input(projectInput).query(({ input }) => listVerificationRuns(input.projectSlug)),
    run: publicProcedure.input(z.object({ projectSlug: z.string(), endpoint: z.string() })).mutation(({ input }) => runVerification(input.projectSlug, input.endpoint)),
  }),
  traces: router({
    list: publicProcedure.input(projectInput).query(({ input }) => listTraces(input.projectSlug)),
    get: publicProcedure.input(z.object({ traceId: z.string() })).query(({ input }) => getTrace(input.traceId)),
  }),
  endpointMetrics: router({
    list: publicProcedure.input(projectInput).query(({ input }) => listEndpointMetrics(input.projectSlug)),
  }),
  investigation: router({
    get: publicProcedure.input(z.object({ issueId: z.string() })).query(({ input }) => getInvestigation(input.issueId)),
    run: publicProcedure.input(z.object({ issueId: z.string() })).mutation(({ input }) => investigateIssue(input.issueId)),
  }),
  alertRules: router({
    list: publicProcedure.input(projectInput).query(({ input }) => listAlertRules(input.projectSlug)),
    update: publicProcedure.input(z.object({ id: z.string(), threshold: z.number().int().positive().optional(), windowMinutes: z.number().int().positive().optional(), severity: z.enum(["critical", "high", "medium", "low"]).optional(), enabled: z.boolean().optional(), notifyChannels: z.string().max(180).optional() })).mutation(({ input }) => updateAlertRule(input)),
  }),
  alertDeliveries: router({
    list: publicProcedure.input(projectInput).query(({ input }) => listAlertDeliveries(input.projectSlug)),
  }),
  telemetry: publicProcedure.input(z.object({ apiKeyPrefix: z.string(), environment: z.string().optional(), requests: z.number().int().positive(), rps: z.number().int().nonnegative(), p95: z.number().int().positive(), p99: z.number().int().positive().optional(), errorRateBps: z.number().int().nonnegative().optional(), cpu: z.number().int().min(0).max(100).optional(), memory: z.number().int().min(0).max(100).optional() })).mutation(({ input }) => {
    return ingestTelemetry(input).catch(error => { throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Telemetry rejected" }); });
  }),
});
