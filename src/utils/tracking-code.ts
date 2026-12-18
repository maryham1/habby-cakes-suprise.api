
import { randomBytes } from "node:crypto";

export function generateTrackingCode(): string {
  const randomPart = randomBytes(5)
    .toString("hex")
    .toUpperCase();

  return `HAB-${randomPart}`;
}
