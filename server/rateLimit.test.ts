import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "./_core/rateLimit";

function requestFor(projectKey?: string) {
  return {
    ip: "127.0.0.1",
    header(name: string) {
      return name === "X-Trevix-Project-Key" ? projectKey : undefined;
    },
  } as unknown as Request;
}

function responseFor() {
  const response = {
    set: vi.fn(),
    status: vi.fn(),
    json: vi.fn(),
  };
  response.status.mockReturnValue(response);
  return response as unknown as Response;
}

describe("rate limiter", () => {
  it("limits repeated requests for the same project key", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 2 });
    const next = vi.fn() as NextFunction;
    const request = requestFor("test-project-key");

    limiter(request, responseFor(), next);
    limiter(request, responseFor(), next);
    const limitedResponse = responseFor();
    limiter(request, limitedResponse, next);

    expect(next).toHaveBeenCalledTimes(2);
    expect(limitedResponse.status).toHaveBeenCalledWith(429);
    expect(limitedResponse.set).toHaveBeenCalledWith("Retry-After", expect.any(String));
  });
});
