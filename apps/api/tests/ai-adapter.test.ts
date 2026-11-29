import {
  APIConnectionError,
  APIConnectionTimeoutError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  NotFoundError,
  RateLimitError,
} from "openai";
import { describe, expect, it, vi } from "vitest";
import { loadBackendEnv } from "../src/config/env";
import { AppError } from "../src/errors/app-error";
import type { ChatCompletionsSDK } from "../src/infrastructure/ai/openai-compatible.client";
import { OpenAICompatibleClient } from "../src/infrastructure/ai/openai-compatible.client";

const TEST_CONFIG = {
  baseURL: "http://localhost:11434/v1",
  apiKey: "test-local-secret-key",
  model: "qwen2.5:7b",
  timeoutMs: 30000,
};

function createMockSdk(createFn: ReturnType<typeof vi.fn>): ChatCompletionsSDK {
  return {
    chat: {
      completions: {
        create: createFn,
      },
    },
  };
}

describe("OpenAICompatibleClient (AI Adapter)", () => {
  it("1. mengekstrak JSON valid dan menerapkan normalisasi terbatas", async () => {
    const createMock = vi.fn().mockResolvedValueOnce({
      choices: [
        {
          message: {
            content: JSON.stringify({
              quantity: 100,
              color: " navy ",
              material: "Canvas",
              customizationMethod: "print",
              logoPosition: "Front",
              logoWidthCm: 8,
            }),
          },
        },
      ],
    });

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    const result = await adapter.extractOrderSpecification(
      "Saya mau 100 topi navy bahan canvas sablon print di front 8 cm."
    );

    expect(result).toEqual({
      quantity: 100,
      color: "navy",
      material: "kanvas",
      customizationMethod: "printing",
      logoPosition: "depan",
      logoWidthCm: 8,
    });

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0]?.[0]).toMatchObject({
      model: "qwen2.5:7b",
      temperature: 0,
      stream: false,
      response_format: { type: "json_object" },
    });
    expect(createMock.mock.calls[0]?.[1]).toEqual({
      timeout: 30000,
      maxRetries: 0,
    });
  });

  it("2. melempar AI_INVALID_RESPONSE ketika message.content bernilai null", async () => {
    const createMock = vi.fn().mockResolvedValueOnce({
      choices: [{ message: { content: null } }],
    });

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(
      adapter.extractOrderSpecification("Saya mau topi hitam")
    ).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });
  });

  it("3. melempar AI_INVALID_RESPONSE ketika choices kosong", async () => {
    const createMock = vi.fn().mockResolvedValueOnce({
      choices: [],
    });

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(
      adapter.extractOrderSpecification("Saya mau topi hitam")
    ).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });
  });

  it("4. melempar AI_INVALID_RESPONSE ketika output berupa JSON rusak", async () => {
    const createMock = vi.fn().mockResolvedValueOnce({
      choices: [{ message: { content: "{ quantity: 100, broken" } }],
    });

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(
      adapter.extractOrderSpecification("Saya mau 100 topi")
    ).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });
  });

  it("5. melempar AI_INVALID_RESPONSE ketika JSON tidak sesuai schema (material di luar katalog atau properti terlarang)", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                quantity: 100,
                color: "hitam",
                material: "sutra",
                customizationMethod: "bordir",
                logoPosition: "depan",
                logoWidthCm: 8,
              }),
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                quantity: 100,
                color: "hitam",
                material: "drill",
                customizationMethod: "bordir",
                logoPosition: "depan",
                logoWidthCm: 8,
                price: 3500000,
              }),
            },
          },
        ],
      });

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(
      adapter.extractOrderSpecification("Topi bahan sutra")
    ).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });

    await expect(
      adapter.extractOrderSpecification("Topi bahan drill")
    ).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });
  });

  it("6. memetakan error 401 menjadi AI_AUTHENTICATION_ERROR tanpa fallback dan tanpa membocorkan API key", async () => {
    const authError = new AuthenticationError(
      401,
      { message: "Incorrect API key provided" },
      "Incorrect API key provided",
      new Headers()
    );
    const createMock = vi.fn().mockRejectedValueOnce(authError);

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    try {
      await adapter.extractOrderSpecification("Saya mau 50 topi hitam");
      expect.unreachable("Seharusnya gagal autentikasi");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.code).toBe("AI_AUTHENTICATION_ERROR");
      expect(appErr.message).not.toContain(TEST_CONFIG.apiKey);
    }

    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("7. memetakan error 404 model tidak ditemukan menjadi AI_MODEL_NOT_FOUND tanpa fallback", async () => {
    const notFoundError = new NotFoundError(
      404,
      { message: "model 'qwen2.5:7b' not found" },
      "model not found",
      new Headers()
    );
    const createMock = vi.fn().mockRejectedValueOnce(notFoundError);

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(
      adapter.extractOrderSpecification("Saya mau 50 topi hitam")
    ).rejects.toMatchObject({
      code: "AI_MODEL_NOT_FOUND",
    });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("8. memetakan error 429 menjadi AI_RATE_LIMIT_ERROR tanpa fallback", async () => {
    const rateLimitError = new RateLimitError(
      429,
      { message: "Rate limit exceeded" },
      "Rate limit exceeded",
      new Headers()
    );
    const createMock = vi.fn().mockRejectedValueOnce(rateLimitError);

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(
      adapter.extractOrderSpecification("Saya mau 50 topi hitam")
    ).rejects.toMatchObject({
      code: "AI_RATE_LIMIT_ERROR",
      statusCode: 429,
    });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("9. memetakan timeout menjadi AI_TIMEOUT_ERROR tanpa fallback", async () => {
    const timeoutError = new APIConnectionTimeoutError({
      message: "Request timed out.",
    });
    const createMock = vi.fn().mockRejectedValueOnce(timeoutError);

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(
      adapter.extractOrderSpecification("Saya mau 50 topi hitam")
    ).rejects.toMatchObject({
      code: "AI_TIMEOUT_ERROR",
      statusCode: 504,
    });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("10. mengulang satu kali tanpa response_format ketika response_format ditolak dengan HTTP 400 lalu berhasil", async () => {
    const unsupportedFormatError = new BadRequestError(
      400,
      {
        error: {
          message: "response_format of type json_object is not supported",
          param: "response_format",
        },
      },
      "response_format of type json_object is not supported",
      new Headers()
    );

    const createMock = vi
      .fn()
      .mockRejectedValueOnce(unsupportedFormatError)
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                quantity: 50,
                color: "hitam",
                material: "drill",
                customizationMethod: "bordir",
                logoPosition: null,
                logoWidthCm: null,
              }),
            },
          },
        ],
      });

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    const result = await adapter.extractOrderSpecification(
      "Saya mau 50 topi hitam bahan drill bordir"
    );

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0]?.[0]).toHaveProperty("response_format", {
      type: "json_object",
    });
    expect(createMock.mock.calls[1]?.[0]).not.toHaveProperty("response_format");

    expect(result).toEqual({
      quantity: 50,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: null,
      logoWidthCm: null,
    });
  });

  it("11. berhenti setelah satu kali fallback jika response_format ditolak dan fallback juga gagal", async () => {
    const unsupportedFormatError = new BadRequestError(
      400,
      { message: "Unsupported parameter: response_format" },
      "Unsupported parameter: response_format",
      new Headers()
    );

    const createMock = vi
      .fn()
      .mockRejectedValueOnce(unsupportedFormatError)
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Maaf, saya tidak mengerti." } }],
      });

    const adapter = new OpenAICompatibleClient(
      { ...TEST_CONFIG, defaultStrategy: "zero-shot" },
      createMockSdk(createMock)
    );

    await expect(
      adapter.extractOrderSpecification("Saya mau 50 topi hitam")
    ).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });

    expect(createMock).toHaveBeenCalledTimes(2);
  });

  it("12. self-repair berhasil memperbaiki output invalid pada retry ke-1", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                quantity: 100,
                color: "hitam",
                material: "kulit",
                customizationMethod: "bordir",
                logoPosition: "depan",
                logoWidthCm: 8,
              }),
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                quantity: 100,
                color: "hitam",
                material: null,
                customizationMethod: "bordir",
                logoPosition: "depan",
                logoWidthCm: 8,
              }),
            },
          },
        ],
      });

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));
    const meta = await adapter.extractWithMetadata(
      "Saya mau 100 topi hitam bahan kulit bordir di depan 8 cm",
      "few-shot-repair"
    );

    expect(createMock).toHaveBeenCalledTimes(2);
    const secondCallMessages = createMock.mock.calls[1]?.[0]?.messages ?? [];
    expect(secondCallMessages).toHaveLength(4);
    expect(secondCallMessages[2]?.role).toBe("assistant");
    expect(secondCallMessages[3]?.role).toBe("user");
    expect(String(secondCallMessages[3]?.content)).toContain("material");

    expect(meta.firstAttemptValid).toBe(false);
    expect(meta.repaired).toBe(true);
    expect(meta.errorCode).toBeNull();
    expect(meta.latencyMs).toBeGreaterThanOrEqual(0);
    expect(meta.specification).toEqual({
      quantity: 100,
      color: "hitam",
      material: null,
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });
  });

  it("13. self-repair berhenti setelah 1x retry dan melempar AI_INVALID_RESPONSE jika tetap gagal", async () => {
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        choices: [{ message: { content: "```json\n{ invalid }\n```" } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: "Masih bukan JSON yang valid" } }],
      });

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(
      adapter.extractOrderSpecification("Pesan 50 topi hitam bahan drill")
    ).rejects.toMatchObject({
      code: "AI_INVALID_RESPONSE",
    });
    expect(createMock).toHaveBeenCalledTimes(2);

    const createMockMeta = vi
      .fn()
      .mockResolvedValueOnce({
        choices: [{ message: { content: "{ broken" } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: "{ still_broken" } }],
      });
    const metaAdapter = new OpenAICompatibleClient(
      TEST_CONFIG,
      createMockSdk(createMockMeta)
    );
    const meta = await metaAdapter.extractWithMetadata(
      "Pesan 50 topi hitam",
      "few-shot-repair"
    );

    expect(createMockMeta).toHaveBeenCalledTimes(2);
    expect(meta).toMatchObject({
      specification: null,
      firstAttemptValid: false,
      repaired: false,
      errorCode: "AI_INVALID_RESPONSE",
    });
  });

  it("14. self-repair tidak dipicu pada error 401, 429, maupun timeout", async () => {
    const cases = [
      {
        err: new AuthenticationError(
          401,
          { message: "Unauthorized" },
          "Unauthorized",
          new globalThis.Headers()
        ),
        expectedCode: "AI_AUTHENTICATION_ERROR",
      },
      {
        err: new RateLimitError(
          429,
          { message: "Too Many Requests" },
          "Too Many Requests",
          new globalThis.Headers()
        ),
        expectedCode: "AI_RATE_LIMIT_ERROR",
      },
      {
        err: new APIConnectionTimeoutError({ message: "Timed out" }),
        expectedCode: "AI_TIMEOUT_ERROR",
      },
    ] as const;

    for (const item of cases) {
      const mockFn = vi.fn().mockRejectedValueOnce(item.err);
      const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(mockFn));
      const meta = await adapter.extractWithMetadata(
        "Pesan 30 topi hitam",
        "few-shot-repair"
      );

      expect(mockFn).toHaveBeenCalledTimes(1);
      expect(meta.repaired).toBe(false);
      expect(meta.specification).toBeNull();
      expect(meta.errorCode).toBe(item.expectedCode);
    }
  });

  it("memetakan kegagalan koneksi jaringan menjadi AI_CONNECTION_ERROR dan validasi env mencegah nilai rahasia bocor", async () => {
    const connError = new APIConnectionError({
      message: "Connection error.",
    });
    const createMock = vi.fn().mockRejectedValueOnce(connError);

    const adapter = new OpenAICompatibleClient(TEST_CONFIG, createMockSdk(createMock));

    await expect(adapter.extractOrderSpecification("Halo")).rejects.toMatchObject({
      code: "AI_CONNECTION_ERROR",
    });
    expect(createMock).toHaveBeenCalledTimes(1);

    const fakeSecret = "sk-do-not-expose-12345";
    try {
      loadBackendEnv({
        AI_BASE_URL: "http://localhost:11434/v1",
        AI_API_KEY: fakeSecret,
        AI_MODEL: "",
      });
      expect.unreachable("Seharusnya gagal validasi env");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("AI_CONFIGURATION_ERROR");
      expect((err as AppError).message).not.toContain(fakeSecret);
    }

    const validEnv = loadBackendEnv({
      AI_BASE_URL: "http://localhost:11434/v1",
      AI_API_KEY: "local-dev-key",
      AI_MODEL: "qwen2.5:7b",
    });
    // Memastikan AI_BASE_URL dipertahankan persis tanpa duplikasi /v1
    expect(validEnv.AI_BASE_URL).toBe("http://localhost:11434/v1");

    const serverError = new InternalServerError(
      500,
      { message: "Upstream model crash" },
      "Upstream model crash",
      new globalThis.Headers()
    );
    const serverErrMock = vi.fn().mockRejectedValueOnce(serverError);
    const serverErrAdapter = new OpenAICompatibleClient(
      TEST_CONFIG,
      createMockSdk(serverErrMock)
    );
    await expect(
      serverErrAdapter.extractOrderSpecification("Pesan 20 topi hitam")
    ).rejects.toMatchObject({
      code: "AI_PROVIDER_ERROR",
      statusCode: 502,
    });
  });
});
