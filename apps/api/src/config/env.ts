import { z } from "zod";
import { AppError } from "../errors/app-error.js";

const HttpUrlSchema = z
  .string()
  .min(1)
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Harus berupa URL http atau https yang valid." }
  );

const BackendEnvSchema = z.object({
  // Penting: Jangan menambahkan "/v1" secara otomatis ke AI_BASE_URL.
  AI_BASE_URL: z
    .string({ required_error: "AI_BASE_URL wajib diisi." })
    .refine((val) => val.trim().length > 0, {
      message: "AI_BASE_URL tidak boleh kosong.",
    })
    .pipe(HttpUrlSchema),
  AI_API_KEY: z
    .string({ required_error: "AI_API_KEY wajib diisi." })
    .refine((val) => val.trim().length > 0, {
      message: "AI_API_KEY tidak boleh kosong.",
    }),
  AI_MODEL: z
    .string({ required_error: "AI_MODEL wajib diisi." })
    .refine((val) => val.trim().length > 0, {
      message: "AI_MODEL tidak boleh kosong.",
    }),
  AI_TIMEOUT_MS: z
    .string()
    .optional()
    .default("120000")
    .transform((val) => Number(val))
    .pipe(
      z
        .number()
        .int()
        .min(1000, "AI_TIMEOUT_MS minimal 1000 ms.")
        .max(600000, "AI_TIMEOUT_MS maksimal 600000 ms.")
    ),
  API_PORT: z
    .string()
    .optional()
    .default("3001")
    .transform((val) => Number(val))
    .pipe(z.number().int().min(1).max(65535)),
  WEB_ORIGIN: z
    .string()
    .optional()
    .default("http://localhost:3000")
    .pipe(HttpUrlSchema),
  ENABLE_DATASET_CAPTURE: z.boolean().default(false),
});

export type BackendEnv = z.infer<typeof BackendEnvSchema>;

export function resolveDatasetCaptureEnabled(
  rawEnv: Record<string, string | undefined>
): boolean {
  if (rawEnv.NODE_ENV === "test") {
    return false;
  }
  const rawVal = rawEnv.ENABLE_DATASET_CAPTURE?.trim().toLowerCase();
  return rawVal === "true" || rawVal === "1";
}

/**
 * Memvalidasi environment variables backend saat startup.
 * Tidak pernah menampilkan nilai variabel rahasia (seperti AI_API_KEY) pada pesan error.
 */
export function loadBackendEnv(
  rawEnv: Record<string, string | undefined> = process.env
): BackendEnv {
  const parsed = BackendEnvSchema.safeParse({
    AI_BASE_URL: rawEnv.AI_BASE_URL,
    AI_API_KEY: rawEnv.AI_API_KEY,
    AI_MODEL: rawEnv.AI_MODEL,
    AI_TIMEOUT_MS:
      rawEnv.AI_TIMEOUT_MS !== undefined && rawEnv.AI_TIMEOUT_MS.trim() !== ""
        ? rawEnv.AI_TIMEOUT_MS
        : undefined,
    API_PORT:
      rawEnv.API_PORT !== undefined && rawEnv.API_PORT.trim() !== ""
        ? rawEnv.API_PORT
        : undefined,
    WEB_ORIGIN:
      rawEnv.WEB_ORIGIN !== undefined && rawEnv.WEB_ORIGIN.trim() !== ""
        ? rawEnv.WEB_ORIGIN
        : undefined,
    ENABLE_DATASET_CAPTURE: resolveDatasetCaptureEnabled(rawEnv),
  });

  if (!parsed.success) {
    const invalidKeys = Array.from(
      new Set(parsed.error.issues.map((issue) => issue.path.join(".")))
    );
    throw AppError.configuration(
      `Konfigurasi environment backend tidak valid atau belum lengkap pada: ${invalidKeys.join(", ")}. Pastikan AI_BASE_URL, AI_API_KEY, dan AI_MODEL telah diatur dengan benar.`
    );
  }

  return parsed.data;
}
