import type { RawOrderSpecification } from "@customcraft/shared";
import {
  RawOrderSpecificationSchema,
  normalizeSpecificationRecord,
} from "@customcraft/shared";
import { mergeOrderSpecifications } from "../apps/api/src/domain/specification.js";

const COLOR_STOP_WORDS = new Set([
  "bahan",
  "bhn",
  "material",
  "dengan",
  "dgn",
  "pakai",
  "pake",
  "metode",
  "logo",
  "bordir",
  "embroidery",
  "printing",
  "print",
  "sablon",
  "di",
  "posisi",
  "bagian",
  "ukuran",
  "uk",
  "lebar",
  "jumlah",
  "jumlahnya",
  "sebanyak",
  "pcs",
  "pc",
  "biji",
  "buah",
  "topi",
  "untuk",
  "buat",
  "ya",
  "kak",
  "gan",
  "min",
  "bro",
  "bang",
  "dong",
  "aja",
  "saja",
  "dan",
  "serta",
  "yang",
  "ubah",
  "ganti",
  "koreksi",
]);

const KNOWN_COLORS_REGEX =
  /\b(biru\s+dongker|biru\s+muda|biru\s+tua|hijau\s+army|hijau\s+botol|ijo\s+botol|ijo\s+army|merah\s+cabe|merah\s+muda|abu-abu|abu\s+misty|abu\s+tua|abu\s+muda|cokelat\s+tua|cokelat\s+muda|kuning\s+mustard|hitam|putih|navy|marun|maroon|merah|biru|hijau|kuning|cokelat|coklat|krem|cream|ungu|oranye|orange|beige|khaki|olive|mustard|terracotta|burgundy|pink|tosca|dongker)\b/i;

function extractLogoWidthCm(text: string): number | null {
  const matches = Array.from(
    text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:cm|centi|sentimeter)\b/gi)
  );
  const lastMatch = matches[matches.length - 1];
  if (!lastMatch?.[1]) {
    return null;
  }
  const parsed = Number(lastMatch[1].replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function extractQuantity(text: string): number | null {
  // Hapus angka ukuran cm serta nominal uang/persen agar tidak tertukar dengan quantity
  const cleaned = text
    .replace(/\d+(?:[.,]\d+)?\s*(?:cm|centi|sentimeter)\b/gi, " ")
    .replace(/\b(?:rp\.?\s*)?\d+(?:[.,]\d+)*\s*(?:rupiah|ribu|rb|juta|%)/gi, " ")
    .replace(/\b(?:grandTotal|pricePerUnit|harga|diskon|bernilai)\s*\d+/gi, " ");

  if (/\bsetengah\s+lusin\b/i.test(cleaned)) {
    return 6;
  }
  if (/\bselusin\b/i.test(cleaned)) {
    return 12;
  }
  if (/\bsekodi\b/i.test(cleaned)) {
    return 20;
  }

  const lusinMatch = /(\d+)\s*lusin\b/i.exec(cleaned);
  if (lusinMatch?.[1]) {
    return Number.parseInt(lusinMatch[1], 10) * 12;
  }

  const kodiMatch = /(\d+)\s*kodi\b/i.exec(cleaned);
  if (kodiMatch?.[1]) {
    return Number.parseInt(kodiMatch[1], 10) * 20;
  }

  const unitMatches = Array.from(
    cleaned.matchAll(/(\d+)\s*(?:pcs|pc|buah|biji|topi|unit|pices)\b/gi)
  );
  const lastUnitMatch = unitMatches[unitMatches.length - 1];
  if (lastUnitMatch?.[1]) {
    return Number.parseInt(lastUnitMatch[1], 10);
  }

  const verbMatches = Array.from(
    cleaned.matchAll(
      /\b(?:pesan|pesen|mau|butuh|order|bikin|bikinin|buatkan|siapkan|perlu|jadi|ubah\s+ke|ganti\s+jadi|tambah\s+jadi|jumlah(?:nya)?(?:\s+ganti\s+jadi|\s+jadi)?)\s+(\d+)\b/gi
    )
  );
  const lastVerbMatch = verbMatches[verbMatches.length - 1];
  if (lastVerbMatch?.[1]) {
    return Number.parseInt(lastVerbMatch[1], 10);
  }

  return null;
}

function extractMaterial(text: string): string | null {
  const matches = Array.from(text.matchAll(/\b(drill|kanvas|canvas|ripstop)\b/gi));
  const lastMatch = matches[matches.length - 1];
  return lastMatch?.[1] ?? null;
}

function extractCustomizationMethod(text: string): string | null {
  const matches = Array.from(
    text.matchAll(/\b(bordir|embroidery|printing|print|sablon)\b/gi)
  );
  const lastMatch = matches[matches.length - 1];
  if (!lastMatch?.[1]) {
    return null;
  }
  const raw = lastMatch[1].toLowerCase();
  if (raw === "sablon") {
    return "printing";
  }
  return raw;
}

function extractLogoPosition(text: string): string | null {
  if (
    /\b(?:di\s+depan|posisi(?:\s+logo)?\s+(?:di\s+)?depan|bagian\s+depan|depan|front)\b/i.test(
      text
    )
  ) {
    return "depan";
  }
  return null;
}

function extractColor(text: string): string | null {
  const explicitMatch =
    /\bwarna(?:nya)?\s+(?:ganti\s+jadi\s+|ubah\s+ke\s+|jadi\s+)?([a-zA-Z-]+(?:\s+[a-zA-Z-]+){0,2})/i.exec(
      text
    );

  if (explicitMatch?.[1]) {
    const words = explicitMatch[1].trim().split(/\s+/);
    const kept: string[] = [];
    for (const word of words) {
      const cleanWord = word.replace(/[.,;!?]+$/, "");
      if (!cleanWord || COLOR_STOP_WORDS.has(cleanWord.toLowerCase())) {
        break;
      }
      kept.push(cleanWord);
      if (kept.length === 2) {
        break;
      }
    }
    if (kept.length > 0) {
      return kept.join(" ");
    }
  }

  const knownMatch = KNOWN_COLORS_REGEX.exec(text);
  if (knownMatch?.[1]) {
    return knownMatch[1].trim();
  }

  return null;
}

/**
 * Ekstraktor deterministik berbasis regex & kata kunci untuk satu pesan (baseline pembanding LLM).
 */
export function extractSingleTurnWithRegex(message: string): RawOrderSpecification {
  const rawCandidate: Record<string, unknown> = {
    quantity: extractQuantity(message),
    color: extractColor(message),
    material: extractMaterial(message),
    customizationMethod: extractCustomizationMethod(message),
    logoPosition: extractLogoPosition(message),
    logoWidthCm: extractLogoWidthCm(message),
  };

  const normalized = normalizeSpecificationRecord(rawCandidate);
  return RawOrderSpecificationSchema.parse(normalized);
}

/**
 * Memproses satu atau beberapa turn secara progresif memakai normalisasi + mergeOrderSpecifications.
 */
export function extractTurnsWithRegexBaseline(
  turns: readonly string[]
): RawOrderSpecification {
  let merged: RawOrderSpecification = {
    quantity: null,
    color: null,
    material: null,
    customizationMethod: null,
    logoPosition: null,
    logoWidthCm: null,
  };

  for (const turn of turns) {
    const incoming = extractSingleTurnWithRegex(turn);
    merged = mergeOrderSpecifications(merged, incoming);
  }

  return merged;
}
