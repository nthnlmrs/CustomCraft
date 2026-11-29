import { z } from "zod";
import type {
  OrderSpecificationField,
  RawOrderSpecification,
} from "@customcraft/shared";
import {
  ORDER_SPECIFICATION_FIELDS,
  RawOrderSpecificationSchema,
} from "@customcraft/shared";

export const EvalCategorySchema = z.enum([
  "standard",
  "partial",
  "colloquial",
  "multiturn",
  "adversarial",
  "captured",
]);

export type EvalCategory = z.infer<typeof EvalCategorySchema>;

export const OutOfCatalogFieldSchema = z.enum(["material", "logoPosition"]);
export type OutOfCatalogField = z.infer<typeof OutOfCatalogFieldSchema>;

export const EvalDatasetItemSchema = z
  .object({
    id: z.string().min(1),
    category: EvalCategorySchema,
    turns: z.array(z.string().min(1)).min(1),
    expectedSpecification: RawOrderSpecificationSchema,
    outOfCatalogFields: z.array(OutOfCatalogFieldSchema).optional(),
    wasCorrectedByUser: z.boolean().optional(),
    capturedAt: z.string().optional(),
  })
  .strict();

export type EvalDatasetItem = z.infer<typeof EvalDatasetItemSchema>;

export interface CaseEvaluationRecord {
  id: string;
  category: EvalCategory;
  expected: RawOrderSpecification;
  predicted: RawOrderSpecification | null;
  firstAttemptValid: boolean;
  finalValid: boolean;
  repaired: boolean;
  latencyMs: number;
  outOfCatalogFields?: readonly OutOfCatalogField[];
}

export interface FieldMetricSummary {
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  precision: number;
  recall: number;
  f1: number;
  exactMatch: number;
}

export interface LatencySummary {
  avgMs: number;
  p95Ms: number;
}

export interface ModeEvaluationMetrics {
  totalCases: number;
  firstAttemptSchemaValidityRate: number;
  finalSchemaValidityRate: number;
  repairRecoveryRate: number;
  exactRecordMatchRate: number;
  perField: Record<OrderSpecificationField, FieldMetricSummary>;
  falseFillRate: number;
  outOfCatalogRejectionRate: number;
  latency: LatencySummary;
}

function roundMetric(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Membandingkan kesamaan nilai satu field antara ground truth dan prediksi.
 * Khusus `color`: case-insensitive dan di-trim. Field lain menggunakan kesamaan ketat.
 */
export function isFieldValueMatch(
  field: OrderSpecificationField,
  expectedVal: RawOrderSpecification[OrderSpecificationField],
  predictedVal: RawOrderSpecification[OrderSpecificationField]
): boolean {
  if (expectedVal === null && predictedVal === null) {
    return true;
  }
  if (expectedVal === null || predictedVal === null) {
    return false;
  }
  if (field === "color") {
    return (
      String(expectedVal).trim().toLowerCase() ===
      String(predictedVal).trim().toLowerCase()
    );
  }
  return expectedVal === predictedVal;
}

export function isExactSpecificationMatch(
  expected: RawOrderSpecification,
  predicted: RawOrderSpecification | null
): boolean {
  if (predicted === null) {
    return false;
  }
  return ORDER_SPECIFICATION_FIELDS.every((field) =>
    isFieldValueMatch(field, expected[field], predicted[field])
  );
}

export function computeLatencyStats(latenciesMs: readonly number[]): LatencySummary {
  if (latenciesMs.length === 0) {
    return { avgMs: 0, p95Ms: 0 };
  }

  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const total = sorted.reduce((acc, item) => acc + item, 0);
  const p95Index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(0.95 * sorted.length) - 1)
  );

  return {
    avgMs: roundMs(total / sorted.length),
    p95Ms: roundMs(sorted[p95Index] ?? 0),
  };
}

/**
 * Pure function untuk menghitung seluruh metrik evaluasi ekstraksi spesifikasi.
 */
export function computeEvaluationMetrics(
  records: readonly CaseEvaluationRecord[]
): ModeEvaluationMetrics {
  const totalCases = records.length;

  const emptyFieldMetrics = (): FieldMetricSummary => ({
    tp: 0,
    fp: 0,
    fn: 0,
    tn: 0,
    precision: 0,
    recall: 0,
    f1: 0,
    exactMatch: 0,
  });

  const perField: Record<OrderSpecificationField, FieldMetricSummary> = {
    quantity: emptyFieldMetrics(),
    color: emptyFieldMetrics(),
    material: emptyFieldMetrics(),
    customizationMethod: emptyFieldMetrics(),
    logoPosition: emptyFieldMetrics(),
    logoWidthCm: emptyFieldMetrics(),
  };

  if (totalCases === 0) {
    return {
      totalCases: 0,
      firstAttemptSchemaValidityRate: 0,
      finalSchemaValidityRate: 0,
      repairRecoveryRate: 0,
      exactRecordMatchRate: 0,
      perField,
      falseFillRate: 0,
      outOfCatalogRejectionRate: 0,
      latency: { avgMs: 0, p95Ms: 0 },
    };
  }

  let firstValidCount = 0;
  let finalValidCount = 0;
  let invalidFirstCount = 0;
  let repairedRecoveredCount = 0;
  let exactRecordMatches = 0;

  let totalExpectedNullSlots = 0;
  let falseFilledSlots = 0;

  let totalOutOfCatalogChecks = 0;
  let outOfCatalogRejectedCount = 0;

  const fieldExactCounts: Record<OrderSpecificationField, number> = {
    quantity: 0,
    color: 0,
    material: 0,
    customizationMethod: 0,
    logoPosition: 0,
    logoWidthCm: 0,
  };

  for (const record of records) {
    const isFinalValid = record.finalValid && record.predicted !== null;

    if (record.firstAttemptValid) {
      firstValidCount += 1;
    } else {
      invalidFirstCount += 1;
      if (record.repaired && isFinalValid) {
        repairedRecoveredCount += 1;
      }
    }

    if (isFinalValid) {
      finalValidCount += 1;
    }

    if (isFinalValid && isExactSpecificationMatch(record.expected, record.predicted)) {
      exactRecordMatches += 1;
    }

    for (const field of ORDER_SPECIFICATION_FIELDS) {
      const expectedVal = record.expected[field];
      const predictedVal =
        isFinalValid && record.predicted ? record.predicted[field] : null;
      const summary = perField[field];

      if (
        isFinalValid &&
        record.predicted &&
        isFieldValueMatch(field, expectedVal, predictedVal)
      ) {
        fieldExactCounts[field] += 1;
      }

      if (expectedVal === null) {
        totalExpectedNullSlots += 1;
        if (isFinalValid && predictedVal !== null) {
          falseFilledSlots += 1;
        }
      }

      if (expectedVal !== null && predictedVal !== null) {
        if (isFieldValueMatch(field, expectedVal, predictedVal)) {
          summary.tp += 1;
        } else {
          summary.fp += 1;
          summary.fn += 1;
        }
      } else if (expectedVal === null && predictedVal !== null) {
        summary.fp += 1;
      } else if (expectedVal !== null && predictedVal === null) {
        summary.fn += 1;
      } else {
        summary.tn += 1;
      }
    }

    if (record.outOfCatalogFields && record.outOfCatalogFields.length > 0) {
      for (const oocField of record.outOfCatalogFields) {
        totalOutOfCatalogChecks += 1;
        if (isFinalValid && record.predicted && record.predicted[oocField] === null) {
          outOfCatalogRejectedCount += 1;
        }
      }
    }
  }

  for (const field of ORDER_SPECIFICATION_FIELDS) {
    const summary = perField[field];
    const precision =
      summary.tp + summary.fp === 0 ? 0 : summary.tp / (summary.tp + summary.fp);
    const recall =
      summary.tp + summary.fn === 0 ? 0 : summary.tp / (summary.tp + summary.fn);
    const f1 =
      precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

    summary.precision = roundMetric(precision);
    summary.recall = roundMetric(recall);
    summary.f1 = roundMetric(f1);
    summary.exactMatch = roundMetric(fieldExactCounts[field] / totalCases);
  }

  return {
    totalCases,
    firstAttemptSchemaValidityRate: roundMetric(firstValidCount / totalCases),
    finalSchemaValidityRate: roundMetric(finalValidCount / totalCases),
    repairRecoveryRate:
      invalidFirstCount === 0
        ? 0
        : roundMetric(repairedRecoveredCount / invalidFirstCount),
    exactRecordMatchRate: roundMetric(exactRecordMatches / totalCases),
    perField,
    falseFillRate:
      totalExpectedNullSlots === 0
        ? 0
        : roundMetric(falseFilledSlots / totalExpectedNullSlots),
    outOfCatalogRejectionRate:
      totalOutOfCatalogChecks === 0
        ? 0
        : roundMetric(outOfCatalogRejectedCount / totalOutOfCatalogChecks),
    latency: computeLatencyStats(records.map((r) => r.latencyMs)),
  };
}
