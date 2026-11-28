export const MATERIALS = ["drill", "kanvas", "ripstop"] as const;
export type Material = (typeof MATERIALS)[number];

export const CUSTOMIZATION_METHODS = ["bordir", "printing"] as const;
export type CustomizationMethod = (typeof CUSTOMIZATION_METHODS)[number];

export const LOGO_POSITIONS = ["depan"] as const;
export type LogoPosition = (typeof LOGO_POSITIONS)[number];

export const ORDER_SPECIFICATION_FIELDS = [
  "quantity",
  "color",
  "material",
  "customizationMethod",
  "logoPosition",
  "logoWidthCm",
] as const;
export type OrderSpecificationField = (typeof ORDER_SPECIFICATION_FIELDS)[number];

export const MIN_ORDER_QUANTITY = 12;
export const MAX_ORDER_QUANTITY = 10000;
export const MAX_LOGO_WIDTH_CM = 12;
export const MAX_EXTRACT_MESSAGE_LENGTH = 2000;

export const SIMULATED_PRICING_NOTICE =
  "Harga menggunakan data simulasi untuk keperluan purwarupa.";
