import type {
  ConfirmedOrderSpecification,
  OrderSpecificationField,
  RawOrderSpecification,
  SpecificationStatus,
  ValidationIssue,
} from "@customcraft/shared";
import {
  ConfirmedOrderSpecificationSchema,
  ORDER_SPECIFICATION_FIELDS,
  normalizeSpecificationRecord,
} from "@customcraft/shared";

function hasUsableValue<T>(value: T | null | undefined): value is T {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === "string") {
    return value.trim().length > 0;
  }
  if (typeof value === "number") {
    return !Number.isNaN(value);
  }
  return true;
}

function normalizeFallbackValue<T>(value: T | null | undefined): T | null {
  if (!hasUsableValue(value)) {
    return null;
  }
  return (typeof value === "string" ? value.trim() : value) as T;
}

/**
 * Pure function deterministik untuk menggabungkan spesifikasi saat ini dengan hasil ekstraksi terbaru.
 * - Jika incoming[field] tidak null (dan untuk string bukan string kosong), pakai incoming[field].
 * - Jika incoming[field] null / kosong, pertahankan current[field] (atau null jika current tidak ada).
 */
export function mergeOrderSpecifications(
  current: RawOrderSpecification | null | undefined,
  incoming: RawOrderSpecification
): RawOrderSpecification {
  const resolveField = <K extends keyof RawOrderSpecification>(
    field: K
  ): RawOrderSpecification[K] => {
    const incomingValue = incoming[field];
    if (hasUsableValue(incomingValue)) {
      return (
        typeof incomingValue === "string" ? incomingValue.trim() : incomingValue
      ) as RawOrderSpecification[K];
    }
    return normalizeFallbackValue(current?.[field]) as RawOrderSpecification[K];
  };

  return {
    quantity: resolveField("quantity"),
    color: resolveField("color"),
    material: resolveField("material"),
    customizationMethod: resolveField("customizationMethod"),
    logoPosition: resolveField("logoPosition"),
    logoWidthCm: resolveField("logoWidthCm"),
  };
}

/**
 * Menghitung daftar field spesifikasi yang masih kosong (null, undefined, NaN, atau string kosong).
 * Urutan path mengikuti urutan standar spesifikasi pesanan.
 */
export function getMissingFields(
  specification: Record<string, unknown>
): OrderSpecificationField[] {
  const missing: OrderSpecificationField[] = [];

  for (const field of ORDER_SPECIFICATION_FIELDS) {
    const value = specification[field];
    if (value === null || value === undefined) {
      missing.push(field);
      continue;
    }
    if (typeof value === "string" && value.trim().length === 0) {
      missing.push(field);
      continue;
    }
    if (typeof value === "number" && Number.isNaN(value)) {
      missing.push(field);
    }
  }

  return missing;
}

export interface SpecificationEvaluation {
  normalized: Record<string, unknown>;
  missingFields: OrderSpecificationField[];
  validationIssues: ValidationIssue[];
  status: SpecificationStatus;
  confirmedSpecification: ConfirmedOrderSpecification | null;
}

/**
 * Mengevaluasi spesifikasi secara deterministik di sisi backend.
 * Mengabaikan properti missingFields atau status dari luar, menerapkan normalisasi terbatas,
 * menghitung missingFields, dan memvalidasi terhadap ConfirmedOrderSpecificationSchema.
 */
export function evaluateOrderSpecification(
  rawInput: Record<string, unknown>
): SpecificationEvaluation {
  const picked: Record<string, unknown> = {};
  for (const field of ORDER_SPECIFICATION_FIELDS) {
    picked[field] = rawInput[field];
  }

  const normalized = normalizeSpecificationRecord(picked);
  const missingFields = getMissingFields(normalized);
  const parsed = ConfirmedOrderSpecificationSchema.safeParse(normalized);

  const validationIssues: ValidationIssue[] = parsed.success
    ? []
    : parsed.error.issues.map((issue) => ({
        field: issue.path.join(".") || "specification",
        message: issue.message,
      }));

  const status: SpecificationStatus =
    missingFields.length === 0 && parsed.success ? "ready" : "incomplete";

  return {
    normalized,
    missingFields,
    validationIssues,
    status,
    confirmedSpecification: parsed.success ? parsed.data : null,
  };
}
