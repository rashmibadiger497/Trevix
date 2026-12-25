export type Severity = "critical" | "high" | "medium" | "low";
export type IssueStatus = "open" | "investigating" | "investigated" | "resolved" | "ignored";
export type RecommendationStatus = "recommended" | "applied" | "ignored" | "needs investigation";

export const projects = [
  { name: "Atlas API", slug: "atlas-api", framework: "Node.js · Fastify", requests: "14.2M", status: "healthy" },
  { name: "Mercury Checkout", slug: "mercury-checkout", framework: "Django · REST", requests: "8.7M", status: "attention" },
  { name: "Northstar Web", slug: "northstar-web", framework: "Go · chi", requests: "5.1M", status: "healthy" },
];

export const latencyTrend = [
  { time: "00:00", p50: 118, p95: 438, p99: 680 },
  { time: "04:00", p50: 124, p95: 462, p99: 714 },
  { time: "08:00", p50: 136, p95: 514, p99: 760 },
  { time: "10:00", p50: 148, p95: 602, p99: 892 },
  { time: "12:00", p50: 153, p95: 674, p99: 1010 },
  { time: "14:00", p50: 142, p95: 585, p99: 882 },
  { time: "16:00", p50: 139, p95: 548, p99: 824 },
  { time: "18:00", p50: 133, p95: 518, p99: 780 },
  { time: "20:00", p50: 129, p95: 484, p99: 726 },
  { time: "Now", p50: 127, p95: 462, p99: 706 },
];

export const throughputTrend = [
  { time: "00:00", requests: 420 }, { time: "04:00", requests: 350 }, { time: "08:00", requests: 612 },
  { time: "10:00", requests: 824 }, { time: "12:00", requests: 930 }, { time: "14:00", requests: 880 },
  { time: "16:00", requests: 790 }, { time: "18:00", requests: 724 }, { time: "20:00", requests: 642 }, { time: "Now", requests: 588 },
];

export const endpoints = [
  { method: "POST", path: "/v1/checkout/confirm", p95: "1.84s", change: "+312%", volume: "182k", cause: "N+1 query", tone: "critical" },
  { method: "GET", path: "/v1/catalog/search", p95: "742ms", change: "+48%", volume: "1.24M", cause: "Slow DB", tone: "high" },
  { method: "POST", path: "/v1/payment/intents", p95: "628ms", change: "+22%", volume: "94k", cause: "External API", tone: "medium" },
  { method: "GET", path: "/v1/accounts/:id", p95: "418ms", change: "−6%", volume: "362k", cause: "Healthy", tone: "good" },
];

export const issues = [
  {
    id: "issue-1842", type: "N+1 query", severity: "critical" as Severity, status: "investigating" as IssueStatus,
    endpoint: "POST /v1/checkout/confirm", title: "Repeated product lookups are inflating checkout latency",
    age: "18 min ago", impact: "p95 +312%", evidence: "42 repeated SELECTs", owner: "A. Sharma",
    summary: "A single checkout trace performs the same product lookup once per line item. The pattern is consistent across 86% of slow traces after the 2.4.0 deploy.",
  },
  {
    id: "issue-1837", type: "Slow database query", severity: "high" as Severity, status: "open" as IssueStatus,
    endpoint: "GET /v1/catalog/search", title: "Search query scans 1.8M rows without the category index",
    age: "42 min ago", impact: "p95 742ms", evidence: "Full table scan", owner: "Unassigned",
    summary: "The search query filters by category and availability but the composite index is missing in production.",
  },
  {
    id: "issue-1829", type: "Latency regression", severity: "medium" as Severity, status: "investigated" as IssueStatus,
    endpoint: "POST /v1/payment/intents", title: "Payment provider latency rose after release 2.3.8",
    age: "2 hr ago", impact: "p95 +22%", evidence: "Deploy correlation", owner: "P. Nair",
    summary: "Stripe spans account for 61% of the regression. Application processing time is unchanged.",
  },
  {
    id: "issue-1811", type: "Error spike", severity: "low" as Severity, status: "resolved" as IssueStatus,
    endpoint: "GET /v1/accounts/:id", title: "Transient 502s from the profile cache layer",
    age: "Yesterday", impact: "0.8% errors", evidence: "Cache timeout", owner: "R. Mehta",
    summary: "The error rate returned to baseline after the cache cluster recovered.",
  },
];

export const traceSpans = [
  { name: "checkout.confirm", service: "api-gateway", type: "application", start: 0, width: 98, duration: "1.84s", color: "lime" },
  { name: "auth.verify", service: "identity", type: "application", start: 3, width: 11, duration: "94ms", color: "blue" },
  { name: "cart.load", service: "checkout", type: "application", start: 16, width: 17, duration: "212ms", color: "blue" },
  { name: "product.findMany", service: "postgres", type: "database", start: 37, width: 53, duration: "982ms", color: "amber" },
  { name: "product.findOne × 42", service: "postgres", type: "database", start: 43, width: 41, duration: "764ms", color: "red" },
  { name: "pricing.calculate", service: "pricing", type: "application", start: 64, width: 16, duration: "294ms", color: "blue" },
  { name: "stripe.payment_intent", service: "stripe.com", type: "external", start: 83, width: 13, duration: "246ms", color: "violet" },
];

export const recommendations = [
  { id: "rec-1", issue: "N+1 query", title: "Batch product lookups with a single JOIN", detail: "Replace the per-item product.findOne loop with a JOIN or ORM eager load on product_id.", impact: "High", effort: "2–4 hrs", risk: "Low", status: "recommended" as RecommendationStatus, verification: "p95 checkout latency" },
  { id: "rec-2", issue: "Slow database query", title: "Add a composite index for catalog search", detail: "Create an index on (category_id, is_available) to avoid scanning the catalog table.", impact: "High", effort: "30 min", risk: "Low", status: "recommended" as RecommendationStatus, verification: "DB time + rows scanned" },
  { id: "rec-3", issue: "External API", title: "Add a 700ms timeout and circuit breaker", detail: "Bound payment provider waits and return a recoverable pending state when the upstream is slow.", impact: "Medium", effort: "1–2 days", risk: "Medium", status: "needs investigation" as RecommendationStatus, verification: "external span p95" },
  { id: "rec-4", issue: "Latency regression", title: "Keep provider calls parallel with fraud checks", detail: "The new fraud check can run concurrently with intent creation without changing the response contract.", impact: "Medium", effort: "4–8 hrs", risk: "Medium", status: "applied" as RecommendationStatus, verification: "payment intent p95" },
];

export const verificationRuns = [
  { id: "run-028", endpoint: "/v1/checkout/confirm", created: "Today, 14:26", status: "Improved", baseline: 1840, after: 712, delta: "−61%", script: "checkout-smoke.js" },
  { id: "run-027", endpoint: "/v1/catalog/search", created: "Yesterday, 17:42", status: "Improved", baseline: 742, after: 298, delta: "−60%", script: "catalog-search.js" },
  { id: "run-026", endpoint: "/v1/payment/intents", created: "Oct 25, 11:08", status: "Unchanged", baseline: 515, after: 528, delta: "+3%", script: "payment-intent.js" },
];

export const metricSummary = {
  requests: { value: "14.2M", delta: "+18.4%", note: "vs. previous period" },
  rps: { value: "588", delta: "+6.2%", note: "requests / second" },
  p95: { value: "462ms", delta: "−18.7%", note: "healthy target < 500ms" },
  errors: { value: "0.42%", delta: "−0.08%", note: "5xx + 4xx combined" },
};
