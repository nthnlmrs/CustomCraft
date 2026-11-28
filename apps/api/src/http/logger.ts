import type { ApiErrorCode } from "@customcraft/shared";

export interface SafeErrorLogEntry {
  level: "warn" | "error";
  requestId: string;
  method: string;
  path: string;
  statusCode: number;
  errorCode: ApiErrorCode;
}

/**
 * Logger terstruktur yang aman: tidak pernah mencatat prompt pengguna, API key,
 * stack trace ke klien, atau raw response dari provider AI.
 */
export function logSafeRequestError(entry: SafeErrorLogEntry): void {
  if (process.env.NODE_ENV === "test") {
    return;
  }

  const payload = JSON.stringify({
    timestamp: new Date().toISOString(),
    ...entry,
  });

  if (entry.level === "error") {
    console.error(payload);
  } else {
    console.warn(payload);
  }
}
