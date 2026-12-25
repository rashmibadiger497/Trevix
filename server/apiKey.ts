import { createHash, randomBytes } from "node:crypto";

export function hashProjectApiKey(apiKey: string) {
  return createHash("sha256").update(apiKey, "utf8").digest("hex");
}

export function createProjectApiKey(prefix: string) {
  return `${prefix}_${randomBytes(18).toString("base64url")}`;
}
