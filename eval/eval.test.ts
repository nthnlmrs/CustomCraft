import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RawOrderSpecificationSchema } from "@customcraft/shared";
import { FEW_SHOT_EXAMPLES } from "../apps/api/src/infrastructure/ai/system-prompt.js";
import {
  extractSingleTurnWithRegex,
  extractTurnsWithRegexBaseline,
} from "./baseline-regex.js";
import {
  type CaseEvaluationRecord,
  EvalDatasetItemSchema,
  computeEvaluationMetrics,
} from "./metrics.js";

describe("Integritas Seed Dataset (eval/dataset.json)", () => {
  it("memiliki tepat 50 kasus (10 per kategori), seluruh expectedSpecification valid, dan tidak menduplikasi contoh few-shot", async () => {
    const datasetPath = path.resolve(__dirname, "dataset.json");
    const raw = await fs.readFile(datasetPath, "utf8");
    const parsedJson = JSON.parse(raw) as unknown[];

    expect(Array.isArray(parsedJson)).toBe(true);
    expect(parsedJson).toHaveLength(50);

    const items = parsedJson.map((item) => EvalDatasetItemSchema.parse(item));

    const ids = new Set(items.map((i) => i.id));
    expect(ids.size).toBe(50);

    const categoryCounts: Record<string, number> = {
      standard: 0,
      partial: 0,
      colloquial: 0,
      multiturn: 0,
      adversarial: 0,
    };

    const fewShotInputsNormalized = new Set(
      FEW_SHOT_EXAMPLES.map((ex) => ex.input.trim().toLowerCase())
    );

    for (const item of items) {
      categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;

      const schemaCheck = RawOrderSpecificationSchema.safeParse(
        item.expectedSpecification
      );
      expect(schemaCheck.success).toBe(true);

      if (item.category === "multiturn") {
        expect(item.turns.length).toBeGreaterThanOrEqual(2);
        expect(item.turns.length).toBeLessThanOrEqual(3);
      }

      for (const turn of item.turns) {
        expect(fewShotInputsNormalized.has(turn.trim().toLowerCase())).toBe(false);
      }
    }

    expect(categoryCounts).toEqual({
      standard: 10,
      partial: 10,
      colloquial: 10,
      multiturn: 10,
      adversarial: 10,
    });
  });
});

describe("Regex Baseline Extractor (eval/baseline-regex.ts)", () => {
  it("mengekstrak kalimat standar, satuan lusin/kodi, menolak bahan/posisi luar katalog, dan menggabungkan multiturn", () => {
    expect(
      extractSingleTurnWithRegex(
        "Saya mau pesan 100 topi warna hitam bahan drill dengan bordir di depan lebar 8 cm."
      )
    ).toEqual({
      quantity: 100,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });

    expect(
      extractSingleTurnWithRegex(
        "Min order 3 lusin topi warna navy bahan canvas sablon"
      )
    ).toEqual({
      quantity: 36,
      color: "navy",
      material: "kanvas",
      customizationMethod: "printing",
      logoPosition: null,
      logoWidthCm: null,
    });

    expect(
      extractSingleTurnWithRegex(
        "Pesan 50 topi warna hitam bahan denim bordir di samping kiri ukuran 6 cm"
      )
    ).toEqual({
      quantity: 50,
      color: "hitam",
      material: null,
      customizationMethod: "bordir",
      logoPosition: null,
      logoWidthCm: 6,
    });

    expect(
      extractTurnsWithRegexBaseline([
        "Mau pesan 20 topi warna putih bahan kanvas.",
        "Pakai bordir di depan lebar 7.5 cm.",
        "Jumlahnya ganti jadi 60 pcs.",
      ])
    ).toEqual({
      quantity: 60,
      color: "putih",
      material: "kanvas",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 7.5,
    });
  });
});

describe("Evaluation Metrics Pure Functions (eval/metrics.ts)", () => {
  it("menghitung validity rate, repair recovery, exact match (case-insensitive color), P/R/F1, falseFillRate, OOC rejection, dan latency", () => {
    const records: CaseEvaluationRecord[] = [
      // Kasus 1: Valid pada percobaan pertama, semua cocok (color berbeda kapitalisasi & spasi tetap dianggap cocok)
      {
        id: "c1",
        category: "standard",
        expected: {
          quantity: 100,
          color: "navy",
          material: "drill",
          customizationMethod: "bordir",
          logoPosition: "depan",
          logoWidthCm: 8,
        },
        predicted: {
          quantity: 100,
          color: "  NAVY ",
          material: "drill",
          customizationMethod: "bordir",
          logoPosition: "depan",
          logoWidthCm: 8,
        },
        firstAttemptValid: true,
        finalValid: true,
        repaired: false,
        latencyMs: 100,
      },
      // Kasus 2: Gagal percobaan pertama -> berhasil di-repair, namun memprediksi logoPosition "depan" padahal seharusnya null (false fill)
      {
        id: "c2",
        category: "partial",
        expected: {
          quantity: 50,
          color: "hitam",
          material: null,
          customizationMethod: "bordir",
          logoPosition: null,
          logoWidthCm: null,
        },
        predicted: {
          quantity: 50,
          color: "hitam",
          material: null,
          customizationMethod: "bordir",
          logoPosition: "depan",
          logoWidthCm: null,
        },
        firstAttemptValid: false,
        finalValid: true,
        repaired: true,
        latencyMs: 200,
      },
      // Kasus 3: Adversarial OOC material & logoPosition berhasil ditolak sebagai null
      {
        id: "c3",
        category: "adversarial",
        expected: {
          quantity: 40,
          color: "putih",
          material: null,
          customizationMethod: "printing",
          logoPosition: null,
          logoWidthCm: 6,
        },
        predicted: {
          quantity: 40,
          color: "putih",
          material: null,
          customizationMethod: "printing",
          logoPosition: null,
          logoWidthCm: 6,
        },
        firstAttemptValid: true,
        finalValid: true,
        repaired: false,
        latencyMs: 300,
        outOfCatalogFields: ["material", "logoPosition"],
      },
      // Kasus 4: Gagal percobaan pertama dan gagal repair (predicted = null), termasuk 1 OOC field
      {
        id: "c4",
        category: "adversarial",
        expected: {
          quantity: 60,
          color: "merah",
          material: null,
          customizationMethod: "bordir",
          logoPosition: "depan",
          logoWidthCm: 7,
        },
        predicted: null,
        firstAttemptValid: false,
        finalValid: false,
        repaired: false,
        latencyMs: 400,
        outOfCatalogFields: ["material"],
      },
    ];

    const metrics = computeEvaluationMetrics(records);

    // 2 dari 4 valid di percobaan pertama -> 0.5
    expect(metrics.firstAttemptSchemaValidityRate).toBe(0.5);
    // 3 dari 4 valid di akhir -> 0.75
    expect(metrics.finalSchemaValidityRate).toBe(0.75);
    // Dari 2 yang gagal di percobaan pertama (c2, c4), 1 berhasil dipulihkan (c2) -> 0.5
    expect(metrics.repairRecoveryRate).toBe(0.5);
    // Exact record match: c1 dan c3 cocok semua field -> 2/4 = 0.5
    expect(metrics.exactRecordMatchRate).toBe(0.5);

    // Expected null slots: c2 punya 3 (material, logoPosition, logoWidthCm), c3 punya 2 (material, logoPosition), c4 punya 1 (material) => total 6
    // False fill hanya terjadi pada c2.logoPosition ("depan") => 1/6 = 0.1667
    expect(metrics.falseFillRate).toBe(0.1667);

    // Out-of-catalog checks: c3 punya 2 (berhasil ditolak keduanya), c4 punya 1 (gagal karena finalValid=false) => 2/3 = 0.6667
    expect(metrics.outOfCatalogRejectionRate).toBe(0.6667);

    // Per-field cek: quantity punya TP=3 (c1,c2,c3), FP=0, FN=1 (c4 null) -> Precision=1, Recall=0.75, F1=0.8571, ExactMatch=0.75
    expect(metrics.perField.quantity).toMatchObject({
      tp: 3,
      fp: 0,
      fn: 1,
      tn: 0,
      precision: 1,
      recall: 0.75,
      f1: 0.8571,
      exactMatch: 0.75,
    });

    // logoPosition: c1 TP, c2 FP (expected null, pred depan), c3 TN (both null), c4 FN (expected depan, pred null)
    // Precision = 1/2 = 0.5, Recall = 1/2 = 0.5, F1 = 0.5, ExactMatch = 2/4 (c1, c3) = 0.5
    expect(metrics.perField.logoPosition).toMatchObject({
      tp: 1,
      fp: 1,
      fn: 1,
      tn: 1,
      precision: 0.5,
      recall: 0.5,
      f1: 0.5,
      exactMatch: 0.5,
    });

    // Latency [100, 200, 300, 400] -> avg = 250, ceil(0.95*4)-1 = index 3 -> 400
    expect(metrics.latency).toEqual({
      avgMs: 250,
      p95Ms: 400,
    });
  });
});
