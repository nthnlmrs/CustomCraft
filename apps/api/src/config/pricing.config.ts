import type {
  CatalogResponse,
  CustomizationMethod,
  Material,
} from "@customcraft/shared";
import {
  CUSTOMIZATION_METHODS,
  LOGO_POSITIONS,
  MATERIALS,
  MAX_LOGO_WIDTH_CM,
  MAX_ORDER_QUANTITY,
  MIN_ORDER_QUANTITY,
  SIMULATED_PRICING_NOTICE,
} from "@customcraft/shared";

export const MATERIAL_COST_PER_UNIT: Readonly<Record<Material, number>> = {
  drill: 15000,
  kanvas: 18000,
  ripstop: 17000,
};

export const PRODUCTION_COST_PER_UNIT = 8000;

export const CUSTOMIZATION_COST_PER_UNIT: Readonly<
  Record<CustomizationMethod, number>
> = {
  bordir: 5000,
  printing: 3500,
};

export const OVERHEAD_COST_PER_UNIT = 2000;

export const SETUP_COST_PER_ORDER: Readonly<Record<CustomizationMethod, number>> = {
  bordir: 100000,
  printing: 75000,
};

export interface QuantityDiscountTier {
  minQuantity: number;
  maxQuantity: number;
  discountRate: number;
}

export const QUANTITY_DISCOUNT_TIERS: readonly QuantityDiscountTier[] = [
  { minQuantity: 12, maxQuantity: 49, discountRate: 0 },
  { minQuantity: 50, maxQuantity: 99, discountRate: 0.03 },
  { minQuantity: 100, maxQuantity: 499, discountRate: 0.05 },
  { minQuantity: 500, maxQuantity: 10000, discountRate: 0.08 },
];

export const MARGIN_RATE = 0.2;

export function getCatalogConfig(): CatalogResponse {
  return {
    materials: MATERIALS,
    customizationMethods: CUSTOMIZATION_METHODS,
    logoPositions: LOGO_POSITIONS,
    minimumQuantity: MIN_ORDER_QUANTITY,
    maximumQuantity: MAX_ORDER_QUANTITY,
    maximumLogoWidthCm: MAX_LOGO_WIDTH_CM,
    simulatedPricingNotice: SIMULATED_PRICING_NOTICE,
  };
}
