import type { NextFunction, Request, Response } from "express";
import { hashProjectApiKey } from "../apiKey";

type RateLimitOptions = {
  windowMs: number;
  maxRequests: number;
};

export function createRateLimiter({ windowMs, maxRequests }: RateLimitOptions) {
  const buckets = new Map<string, number[]>();

  return (request: Request, response: Response, next: NextFunction) => {
    const projectKey = request.header("X-Trevix-Project-Key");
    const identity = projectKey
      ? `project:${hashProjectApiKey(projectKey)}`
      : `ip:${request.ip ?? "unknown"}`;
    const now = Date.now();
    const recent = (buckets.get(identity) ?? []).filter(timestamp => now - timestamp < windowMs);

    if (recent.length >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
      response.set("Retry-After", String(retryAfterSeconds));
      response.status(429).json({
        accepted: false,
        error: "Rate limit exceeded. Try again later.",
      });
      return;
    }

    recent.push(now);
    buckets.set(identity, recent);
    next();
  };
}
