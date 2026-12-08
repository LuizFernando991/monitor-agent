import { createHash, randomBytes } from "node:crypto";

export function generateAgentToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashAgentToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
