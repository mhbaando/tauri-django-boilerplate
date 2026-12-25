import { ApiError } from "@/lib/api-client";

export function isBlockedError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 403 &&
    error.message.trim().toLowerCase() === "access denied."
  );
}
