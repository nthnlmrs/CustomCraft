import { z } from "zod";
import {
  CUSTOMIZATION_METHODS,
  LOGO_POSITIONS,
  MATERIALS,
  MAX_EXTRACT_MESSAGE_LENGTH,
  MAX_LOGO_WIDTH_CM,
  MAX_ORDER_QUANTITY,
  MIN_ORDER_QUANTITY,
  ORDER_SPECIFICATION_FIELDS,
} from "./catalog.js";

export const MaterialSchema = z.enum(MATERIALS, {
  errorMap: () => ({
    message: "Material hanya boleh drill, kanvas, atau ripstop.",
  }),
});

export const CustomizationMethodSchema = z.enum(CUSTOMIZATION_METHODS, {
  errorMap: () => ({
    message: "Metode kustomisasi hanya boleh bordir atau printing.",
  }),
});

export const LogoPositionSchema = z.enum(LOGO_POSITIONS, {
  errorMap: () => ({
    message: "Posisi logo hanya boleh depan.",
  }),
});

export const OrderSpecificationFieldSchema = z.enum(ORDER_SPECIFICATION_FIELDS);

/**
 * Schema untuk menerima hasil ekstraksi mentah dari model AI (setelah normalisasi terbatas).
 * Semua property wajib ada, namun nilainya boleh null apabila tidak disebutkan pengguna.
 */
export const RawOrderSpecificationSchema = z
  .object({
    quantity: z.number().int().nullable(),
    color: z.string().nullable(),
    material: MaterialSchema.nullable(),
    customizationMethod: CustomizationMethodSchema.nullable(),
    logoPosition: LogoPositionSchema.nullable(),
    logoWidthCm: z.number().finite().nullable(),
  })
  .strict();

export type RawOrderSpecification = z.infer<typeof RawOrderSpecificationSchema>;

/**
 * Schema final untuk spesifikasi pesanan yang sudah dikonfirmasi sebelum kalkulasi quotation.
 */
export const ConfirmedOrderSpecificationSchema = z
  .object({
    quantity: z
      .number({
        required_error: "Jumlah pesanan wajib diisi.",
        invalid_type_error: "Jumlah pesanan harus berupa angka bulat.",
      })
      .int("Jumlah pesanan harus berupa bilangan bulat.")
      .min(MIN_ORDER_QUANTITY, `Jumlah pesanan minimal ${MIN_ORDER_QUANTITY} pcs.`)
      .max(MAX_ORDER_QUANTITY, `Jumlah pesanan maksimal ${MAX_ORDER_QUANTITY} pcs.`),
    color: z
      .string({
        required_error: "Warna topi wajib diisi.",
        invalid_type_error: "Warna topi harus berupa teks.",
      })
      .trim()
      .min(1, "Warna topi tidak boleh kosong."),
    material: MaterialSchema,
    customizationMethod: CustomizationMethodSchema,
    logoPosition: LogoPositionSchema,
    logoWidthCm: z
      .number({
        required_error: "Lebar logo wajib diisi.",
        invalid_type_error: "Lebar logo harus berupa angka.",
      })
      .finite("Lebar logo harus berupa angka yang valid.")
      .gt(0, "Lebar logo harus lebih dari 0 cm.")
      .max(MAX_LOGO_WIDTH_CM, `Lebar logo maksimal ${MAX_LOGO_WIDTH_CM} cm.`),
  })
  .strict();

export type ConfirmedOrderSpecification = z.infer<
  typeof ConfirmedOrderSpecificationSchema
>;

export const ExtractRequestSchema = z
  .object({
    message: z
      .string({
        required_error: "Deskripsi pesanan wajib berupa teks.",
        invalid_type_error: "Deskripsi pesanan wajib berupa teks.",
      })
      .trim()
      .min(1, "Deskripsi pesanan tidak boleh kosong.")
      .max(
        MAX_EXTRACT_MESSAGE_LENGTH,
        `Deskripsi pesanan maksimal ${MAX_EXTRACT_MESSAGE_LENGTH} karakter.`
      ),
    currentSpecification: RawOrderSpecificationSchema.optional(),
  })
  .strict();

export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;

export const QuoteRequestEnvelopeSchema = z
  .object({
    specification: z.record(z.unknown()),
    sourceTurns: z.array(z.string().max(MAX_EXTRACT_MESSAGE_LENGTH)).max(50).optional(),
    aiInitialSpecification: RawOrderSpecificationSchema.optional(),
  })
  .strict();

export type QuoteRequestEnvelope = z.infer<typeof QuoteRequestEnvelopeSchema>;
