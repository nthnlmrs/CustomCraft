import OpenAI, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from "openai";
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";
import type { RawOrderSpecification } from "@customcraft/shared";
import {
  RawOrderSpecificationSchema,
  normalizeSpecificationRecord,
} from "@customcraft/shared";
import type { AIClient } from "../../application/ports/ai-client.js";
import { AppError } from "../../errors/app-error.js";
import { EXTRACTION_SYSTEM_PROMPT } from "./system-prompt.js";

export interface OpenAICompatibleConfig {
  baseURL: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export interface ChatCompletionResponseLike {
  choices?: Array<{
    message?: {
      content?: string | null;
    } | null;
  }>;
}

export interface ChatCompletionsSDK {
  chat: {
    completions: {
      create(
        body: ChatCompletionCreateParamsNonStreaming,
        options?: { timeout?: number; maxRetries?: number }
      ): Promise<ChatCompletionResponseLike>;
    };
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getErrorStatus(error: unknown): number | undefined {
  if (error instanceof APIError && typeof error.status === "number") {
    return error.status;
  }
  if (isPlainObject(error) && typeof error.status === "number") {
    return error.status;
  }
  return undefined;
}

function getErrorDiagnosticText(error: unknown): string {
  const parts: string[] = [];
  if (error instanceof Error) {
    parts.push(error.message);
  }
  if (isPlainObject(error)) {
    if (typeof error.param === "string") {
      parts.push(error.param);
    }
    if (typeof error.code === "string") {
      parts.push(error.code);
    }
    if (isPlainObject(error.error)) {
      if (typeof error.error.message === "string") {
        parts.push(error.error.message);
      }
      if (typeof error.error.param === "string") {
        parts.push(error.error.param);
      }
      if (typeof error.error.code === "string") {
        parts.push(error.error.code);
      }
    }
  }
  return parts.join(" ");
}

/**
 * Menentukan apakah error merupakan penolakan HTTP 400 karena response_format tidak didukung provider.
 * Tidak pernah aktif pada error 401, 403, 404, 429, 5xx, koneksi, atau timeout.
 */
function isUnsupportedResponseFormatError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status !== 400) {
    return false;
  }

  const text = getErrorDiagnosticText(error);

  if (/model.*not found|does not exist|unknown model/i.test(text)) {
    return false;
  }

  return /response_format|response format|json_object|json mode|not supported|unsupported|unknown (field|parameter)|unrecognized|invalid.*format/i.test(
    text
  );
}

function isTimeoutError(error: unknown): boolean {
  if (error instanceof APIConnectionTimeoutError) {
    return true;
  }
  if (error instanceof Error) {
    if (
      error.name === "APIConnectionTimeoutError" ||
      error.name === "AbortError" ||
      error.name === "TimeoutError"
    ) {
      return true;
    }
    if (
      error instanceof APIConnectionError &&
      /timed?\s*out|timeout/i.test(error.message)
    ) {
      return true;
    }
  }
  if (isPlainObject(error) && error.code === "ETIMEDOUT") {
    return true;
  }
  return false;
}

function isConnectionError(error: unknown): boolean {
  if (error instanceof APIConnectionError) {
    return true;
  }
  if (isPlainObject(error) && typeof error.code === "string") {
    const networkCodes = new Set([
      "ECONNREFUSED",
      "ENOTFOUND",
      "ECONNRESET",
      "EHOSTUNREACH",
      "EAI_AGAIN",
      "UND_ERR_CONNECT_TIMEOUT",
    ]);
    if (networkCodes.has(error.code)) {
      return true;
    }
  }
  if (error instanceof TypeError && /fetch failed|network/i.test(error.message)) {
    return true;
  }
  return false;
}

function mapProviderError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (isTimeoutError(error)) {
    return AppError.ai(
      "AI_TIMEOUT_ERROR",
      504,
      "Permintaan ke layanan AI melewati batas waktu."
    );
  }

  const status = getErrorStatus(error);
  const diagnosticText = getErrorDiagnosticText(error);

  if (
    status === 401 ||
    status === 403 ||
    error instanceof AuthenticationError ||
    error instanceof PermissionDeniedError
  ) {
    return AppError.ai(
      "AI_AUTHENTICATION_ERROR",
      502,
      "Autentikasi ke layanan AI gagal. Periksa konfigurasi server."
    );
  }

  if (
    status === 404 ||
    error instanceof NotFoundError ||
    (status === 400 &&
      /model.*not found|does not exist|unknown model/i.test(diagnosticText))
  ) {
    return AppError.ai(
      "AI_MODEL_NOT_FOUND",
      502,
      "Model AI yang dikonfigurasi tidak ditemukan pada provider."
    );
  }

  if (status === 429 || error instanceof RateLimitError) {
    return AppError.ai(
      "AI_RATE_LIMIT_ERROR",
      429,
      "Layanan AI sedang mencapai batas permintaan. Silakan coba lagi sesaat."
    );
  }

  if (isConnectionError(error)) {
    return AppError.ai(
      "AI_CONNECTION_ERROR",
      502,
      "Tidak dapat terhubung ke layanan AI."
    );
  }

  return AppError.ai("AI_PROVIDER_ERROR", 502, "Terjadi kesalahan dari layanan AI.");
}

export class OpenAICompatibleClient implements AIClient {
  private readonly client: ChatCompletionsSDK;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(config: OpenAICompatibleConfig, sdkClient?: ChatCompletionsSDK) {
    if (!config.baseURL?.trim() || !config.apiKey?.trim() || !config.model?.trim()) {
      throw AppError.configuration(
        "Konfigurasi AI tidak lengkap. Pastikan AI_BASE_URL, AI_API_KEY, dan AI_MODEL terisi."
      );
    }

    this.model = config.model;
    this.timeoutMs = config.timeoutMs;
    this.client =
      sdkClient ??
      new OpenAI({
        baseURL: config.baseURL,
        apiKey: config.apiKey,
      });
  }

  async extractOrderSpecification(message: string): Promise<RawOrderSpecification> {
    let completion: ChatCompletionResponseLike;

    try {
      completion = await this.sendCompletionRequest(message, true);
    } catch (firstError) {
      if (!isUnsupportedResponseFormatError(firstError)) {
        throw mapProviderError(firstError);
      }

      // Fallback satu kali tanpa response_format apabila provider menolak fitur tersebut dengan HTTP 400.
      try {
        completion = await this.sendCompletionRequest(message, false);
      } catch (fallbackError) {
        throw mapProviderError(fallbackError);
      }
    }

    return this.parseAndValidateCompletion(completion);
  }

  private async sendCompletionRequest(
    userMessage: string,
    useJsonObjectFormat: boolean
  ): Promise<ChatCompletionResponseLike> {
    const requestBody: ChatCompletionCreateParamsNonStreaming = {
      model: this.model,
      temperature: 0,
      stream: false,
      messages: [
        { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
        { role: "user", content: userMessage },
      ],
      ...(useJsonObjectFormat ? { response_format: { type: "json_object" } } : {}),
    };

    return this.client.chat.completions.create(requestBody, {
      timeout: this.timeoutMs,
      maxRetries: 0,
    });
  }

  private parseAndValidateCompletion(
    completion: ChatCompletionResponseLike
  ): RawOrderSpecification {
    if (
      !completion ||
      !Array.isArray(completion.choices) ||
      completion.choices.length === 0
    ) {
      throw AppError.ai(
        "AI_INVALID_RESPONSE",
        502,
        "Respons layanan AI tidak memiliki pilihan hasil."
      );
    }

    const firstChoice = completion.choices[0];
    const content = firstChoice?.message?.content;

    if (typeof content !== "string" || content.trim().length === 0) {
      throw AppError.ai(
        "AI_INVALID_RESPONSE",
        502,
        "Konten respons layanan AI kosong."
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(content);
    } catch {
      throw AppError.ai(
        "AI_INVALID_RESPONSE",
        502,
        "Respons layanan AI bukan format JSON yang valid."
      );
    }

    if (!isPlainObject(parsedJson)) {
      throw AppError.ai(
        "AI_INVALID_RESPONSE",
        502,
        "Respons layanan AI harus berupa objek JSON."
      );
    }

    const normalized = normalizeSpecificationRecord(parsedJson);
    const validated = RawOrderSpecificationSchema.safeParse(normalized);

    if (!validated.success) {
      throw AppError.ai(
        "AI_INVALID_RESPONSE",
        502,
        "Struktur JSON dari layanan AI tidak sesuai skema spesifikasi."
      );
    }

    return validated.data;
  }
}
