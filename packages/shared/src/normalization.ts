const MATERIAL_SYNONYMS: Readonly<Record<string, string>> = {
  canvas: "kanvas",
};

const CUSTOMIZATION_SYNONYMS: Readonly<Record<string, string>> = {
  embroidery: "bordir",
  print: "printing",
};

const LOGO_POSITION_SYNONYMS: Readonly<Record<string, string>> = {
  front: "depan",
};

function normalizeEnumValue(
  value: unknown,
  synonyms: Readonly<Record<string, string>>
): unknown {
  if (typeof value !== "string") {
    return value;
  }
  const trimmedLower = value.trim().toLowerCase();
  if (trimmedLower.length === 0) {
    return "";
  }
  return synonyms[trimmedLower] ?? trimmedLower;
}

function normalizeColorValue(value: unknown): unknown {
  if (typeof value !== "string") {
    return value;
  }
  // Hanya menghapus whitespace di awal dan akhir. Jangan mengubah warna (mis. "navy" tetap "navy").
  return value.trim();
}

/**
 * Menerapkan normalisasi terbatas tanpa menebak informasi:
 * - trim whitespace di awal dan akhir string
 * - "canvas" -> "kanvas"
 * - "embroidery" -> "bordir"
 * - "print" -> "printing"
 * - "front" -> "depan"
 * - menyamakan kapitalisasi enum (lowercase)
 * - mempertahankan warna asli pengguna
 */
export function normalizeSpecificationRecord(
  input: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...input };

  if ("color" in result) {
    result.color = normalizeColorValue(result.color);
  }
  if ("material" in result) {
    result.material = normalizeEnumValue(result.material, MATERIAL_SYNONYMS);
  }
  if ("customizationMethod" in result) {
    result.customizationMethod = normalizeEnumValue(
      result.customizationMethod,
      CUSTOMIZATION_SYNONYMS
    );
  }
  if ("logoPosition" in result) {
    result.logoPosition = normalizeEnumValue(
      result.logoPosition,
      LOGO_POSITION_SYNONYMS
    );
  }

  return result;
}
