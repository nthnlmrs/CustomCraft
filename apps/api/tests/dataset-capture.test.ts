import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmedOrderSpecification } from "@customcraft/shared";
import { resolveDatasetCaptureEnabled } from "../src/config/env.js";
import { createApp } from "../src/http/app.js";
import {
  type CapturedDatasetEntry,
  DatasetCaptureService,
} from "../src/infrastructure/capture/dataset-capture.service.js";

const SAMPLE_CONFIRMED: ConfirmedOrderSpecification = {
  quantity: 100,
  color: "hitam",
  material: "drill",
  customizationMethod: "bordir",
  logoPosition: "depan",
  logoWidthCm: 8,
};

describe("Human-in-the-Loop DatasetCaptureService", () => {
  let tempDir = "";
  let captureFilePath = "";

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "customcraft-capture-test-"));
    captureFilePath = path.join(tempDir, "captured-dataset.json");
  });

  afterEach(async () => {
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("membuat file otomatis, menulis ID berurutan, dan menghitung wasCorrectedByUser secara akurat", async () => {
    const service = new DatasetCaptureService({
      enabled: true,
      filePath: captureFilePath,
    });

    // Kasus 1: AI menghasilkan spesifikasi lengkap yang langsung dikonfirmasi tanpa koreksi
    const first = await service.captureConfirmedOrder({
      sourceTurns: ["Saya mau 100 topi hitam bahan drill bordir di depan 8 cm"],
      aiInitialSpecification: { ...SAMPLE_CONFIRMED },
      confirmedSpecification: SAMPLE_CONFIRMED,
    });

    expect(first).not.toBeNull();
    expect(first?.id).toBe("cap-001");
    expect(first?.wasCorrectedByUser).toBe(false);

    // Kasus 2: AI menghasilkan spesifikasi parsial/berbeda, lalu dikoreksi oleh pengguna di form
    const second = await service.captureConfirmedOrder({
      sourceTurns: ["Saya mau 50 topi hitam bahan drill bordir"],
      aiInitialSpecification: {
        quantity: 50,
        color: "hitam",
        material: "drill",
        customizationMethod: "bordir",
        logoPosition: null,
        logoWidthCm: null,
      },
      confirmedSpecification: SAMPLE_CONFIRMED,
    });

    expect(second).not.toBeNull();
    expect(second?.id).toBe("cap-002");
    expect(second?.wasCorrectedByUser).toBe(true);

    const saved = JSON.parse(
      await fs.readFile(captureFilePath, "utf8")
    ) as CapturedDatasetEntry[];
    expect(saved).toHaveLength(2);
    expect(saved[0]?.id).toBe("cap-001");
    expect(saved[0]?.wasCorrectedByUser).toBe(false);
    expect(saved[1]?.id).toBe("cap-002");
    expect(saved[1]?.wasCorrectedByUser).toBe(true);
  });

  it("melakukan deduplikasi berdasarkan turns + expectedSpecification", async () => {
    const service = new DatasetCaptureService({
      enabled: true,
      filePath: captureFilePath,
    });

    const first = await service.captureConfirmedOrder({
      sourceTurns: ["Pesan 100 topi hitam", "Bahan drill bordir depan 8 cm"],
      aiInitialSpecification: SAMPLE_CONFIRMED,
      confirmedSpecification: SAMPLE_CONFIRMED,
    });
    expect(first?.id).toBe("cap-001");

    // Duplikat persis (termasuk spasi di awal/akhir turn) tidak boleh ditambahkan ulang
    const duplicate = await service.captureConfirmedOrder({
      sourceTurns: ["  Pesan 100 topi hitam  ", "Bahan drill bordir depan 8 cm"],
      aiInitialSpecification: SAMPLE_CONFIRMED,
      confirmedSpecification: SAMPLE_CONFIRMED,
    });
    expect(duplicate).toBeNull();

    // Spesifikasi berbeda dengan turns sama tetap direkam sebagai entri baru
    const updatedSpec = await service.captureConfirmedOrder({
      sourceTurns: ["Pesan 100 topi hitam", "Bahan drill bordir depan 8 cm"],
      aiInitialSpecification: SAMPLE_CONFIRMED,
      confirmedSpecification: { ...SAMPLE_CONFIRMED, quantity: 150 },
    });
    expect(updatedSpec?.id).toBe("cap-002");

    const saved = JSON.parse(
      await fs.readFile(captureFilePath, "utf8")
    ) as CapturedDatasetEntry[];
    expect(saved).toHaveLength(2);
  });

  it("tidak merekam apa pun saat ENABLE_DATASET_CAPTURE=false, NODE_ENV=test, atau sourceTurns kosong", async () => {
    expect(
      resolveDatasetCaptureEnabled({
        NODE_ENV: "test",
        ENABLE_DATASET_CAPTURE: "true",
      })
    ).toBe(false);
    expect(
      resolveDatasetCaptureEnabled({
        NODE_ENV: "development",
        ENABLE_DATASET_CAPTURE: "false",
      })
    ).toBe(false);
    expect(
      resolveDatasetCaptureEnabled({
        NODE_ENV: "development",
        ENABLE_DATASET_CAPTURE: "true",
      })
    ).toBe(true);

    const disabledService = new DatasetCaptureService({
      enabled: false,
      filePath: captureFilePath,
    });
    const resDisabled = await disabledService.captureConfirmedOrder({
      sourceTurns: ["Saya mau 100 topi hitam"],
      confirmedSpecification: SAMPLE_CONFIRMED,
    });
    expect(resDisabled).toBeNull();

    const enabledService = new DatasetCaptureService({
      enabled: true,
      filePath: captureFilePath,
    });
    const resEmptyTurns = await enabledService.captureConfirmedOrder({
      sourceTurns: ["   "],
      confirmedSpecification: SAMPLE_CONFIRMED,
    });
    expect(resEmptyTurns).toBeNull();
  });

  it("POST /api/quote tetap mengembalikan 200 OK meskipun penulisan file capture gagal", async () => {
    // Gunakan path yang pasti gagal ditulis (menunjuk ke direktori sebagai file)
    const invalidFileAsDir = tempDir;
    const brokenCaptureService = new DatasetCaptureService({
      enabled: true,
      filePath: invalidFileAsDir,
    });

    const app = createApp({
      webOrigin: "http://localhost:3000",
      aiClient: { extractOrderSpecification: vi.fn() },
      datasetCaptureService: brokenCaptureService,
    });

    const response = await request(app)
      .post("/api/quote")
      .send({
        specification: SAMPLE_CONFIRMED,
        sourceTurns: ["Saya mau 100 topi hitam bahan drill bordir di depan 8 cm"],
        aiInitialSpecification: SAMPLE_CONFIRMED,
      });

    expect(response.status).toBe(200);
    expect(response.body.quotation.grandTotal).toBe(3534000);
  });
});
