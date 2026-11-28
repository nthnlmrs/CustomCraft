import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { AIClient } from "../src/application/ports/ai-client";
import { AppError } from "../src/errors/app-error";
import { createApp } from "../src/http/app";

describe("Backend HTTP Endpoints", () => {
  it("GET /health mengembalikan status ok dan header X-Request-Id", async () => {
    const mockAiClient: AIClient = {
      extractOrderSpecification: vi.fn(),
    };
    const app = createApp({
      webOrigin: "http://localhost:3000",
      aiClient: mockAiClient,
    });

    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
    expect(response.headers["x-request-id"]).toBeTruthy();
  });

  it("GET /api/catalog mengembalikan konfigurasi katalog dan peringatan harga simulasi", async () => {
    const mockAiClient: AIClient = {
      extractOrderSpecification: vi.fn(),
    };
    const app = createApp({
      webOrigin: "http://localhost:3000",
      aiClient: mockAiClient,
    });

    const response = await request(app).get("/api/catalog");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      materials: ["drill", "kanvas", "ripstop"],
      customizationMethods: ["bordir", "printing"],
      logoPositions: ["depan"],
      minimumQuantity: 12,
      maximumQuantity: 10000,
      maximumLogoWidthCm: 12,
      simulatedPricingNotice:
        "Harga menggunakan data simulasi untuk keperluan purwarupa.",
    });
  });

  it("POST /api/extract memvalidasi input dan menghitung missingFields serta status di backend", async () => {
    const mockAiClient: AIClient = {
      extractOrderSpecification: vi.fn().mockResolvedValueOnce({
        quantity: 100,
        color: "hitam",
        material: "drill",
        customizationMethod: "bordir",
        logoPosition: "depan",
        logoWidthCm: 8,
      }),
    };
    const app = createApp({
      webOrigin: "http://localhost:3000",
      aiClient: mockAiClient,
    });

    const emptyRes = await request(app).post("/api/extract").send({ message: "   " });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error.code).toBe("VALIDATION_ERROR");

    const validRes = await request(app).post("/api/extract").send({
      message:
        "Saya mau 100 topi hitam bahan drill dengan logo bordir di depan ukuran 8 cm.",
    });
    expect(validRes.status).toBe(200);
    expect(validRes.body).toEqual({
      specification: {
        quantity: 100,
        color: "hitam",
        material: "drill",
        customizationMethod: "bordir",
        logoPosition: "depan",
        logoWidthCm: 8,
      },
      missingFields: [],
      status: "ready",
    });
  });

  it("POST /api/extract melakukan progressive merge deterministik dengan currentSpecification tanpa mengirim currentSpecification ke AI", async () => {
    const extractMock = vi.fn().mockResolvedValueOnce({
      quantity: 50,
      color: null,
      material: "drill",
      customizationMethod: null,
      logoPosition: null,
      logoWidthCm: null,
    });
    const app = createApp({
      webOrigin: "http://localhost:3000",
      aiClient: { extractOrderSpecification: extractMock },
    });

    const res = await request(app)
      .post("/api/extract")
      .send({
        message: "Ganti jadi 50 pcs bahan drill",
        currentSpecification: {
          quantity: 5,
          color: "navy",
          material: null,
          customizationMethod: "bordir",
          logoPosition: null,
          logoWidthCm: 8,
        },
      });

    expect(extractMock).toHaveBeenCalledTimes(1);
    expect(extractMock).toHaveBeenCalledWith("Ganti jadi 50 pcs bahan drill");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      specification: {
        quantity: 50,
        color: "navy",
        material: "drill",
        customizationMethod: "bordir",
        logoPosition: null,
        logoWidthCm: 8,
      },
      missingFields: ["logoPosition"],
      status: "incomplete",
    });
  });

  it("POST /api/quote menolak spesifikasi belum lengkap dengan HTTP 400 dan menghitung harga saat lengkap", async () => {
    const mockAiClient: AIClient = {
      extractOrderSpecification: vi.fn(),
    };
    const app = createApp({
      webOrigin: "http://localhost:3000",
      aiClient: mockAiClient,
    });

    const incompleteRes = await request(app)
      .post("/api/quote")
      .send({
        specification: {
          quantity: 100,
          color: "hitam",
          material: null,
          customizationMethod: "bordir",
          logoPosition: "depan",
          logoWidthCm: 8,
        },
      });

    expect(incompleteRes.status).toBe(400);
    expect(incompleteRes.body.error).toMatchObject({
      code: "INCOMPLETE_SPECIFICATION",
      message: "Spesifikasi pesanan belum lengkap.",
      missingFields: ["material"],
    });
    expect(Array.isArray(incompleteRes.body.error.validationIssues)).toBe(true);

    const completeRes = await request(app)
      .post("/api/quote")
      .send({
        specification: {
          quantity: 100,
          color: "hitam",
          material: "drill",
          customizationMethod: "bordir",
          logoPosition: "depan",
          logoWidthCm: 8,
        },
      });

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.quotation.grandTotal).toBe(3534000);
    expect(completeRes.body.quotation.pricePerUnit).toBe(35340);
  });

  it("tidak membocorkan stack trace pada respons error AI", async () => {
    const mockAiClient: AIClient = {
      extractOrderSpecification: vi
        .fn()
        .mockRejectedValueOnce(
          AppError.ai("AI_PROVIDER_ERROR", 502, "Terjadi kesalahan dari layanan AI.")
        ),
    };
    const app = createApp({
      webOrigin: "http://localhost:3000",
      aiClient: mockAiClient,
    });

    const res = await request(app)
      .post("/api/extract")
      .send({ message: "Pesan topi hitam" });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("AI_PROVIDER_ERROR");
    expect(res.body).not.toHaveProperty("stack");
    expect(res.body.error).not.toHaveProperty("stack");
  });
});
