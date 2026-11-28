import type { Quotation } from "@customcraft/shared";
import {
  CUSTOMIZATION_COST_PER_UNIT,
  MARGIN_RATE,
  MATERIAL_COST_PER_UNIT,
  OVERHEAD_COST_PER_UNIT,
  PRODUCTION_COST_PER_UNIT,
  QUANTITY_DISCOUNT_TIERS,
  SETUP_COST_PER_ORDER,
} from "../config/pricing.config.js";
import { AppError } from "../errors/app-error.js";
import { evaluateOrderSpecification } from "./specification.js";

export function getDiscountRateForQuantity(quantity: number): number {
  for (const tier of QUANTITY_DISCOUNT_TIERS) {
    if (quantity >= tier.minQuantity && quantity <= tier.maxQuantity) {
      return tier.discountRate;
    }
  }
  return 0;
}

/**
 * Pure function deterministik untuk menghitung estimasi harga pesanan topi custom.
 * Tidak menggunakan AI dalam proses kalkulasi harga.
 */
export function calculateQuotation(
  specificationInput: Record<string, unknown>
): Quotation {
  const evaluation = evaluateOrderSpecification(specificationInput);

  if (evaluation.status !== "ready" || !evaluation.confirmedSpecification) {
    throw AppError.incompleteSpecification(
      evaluation.missingFields,
      evaluation.validationIssues
    );
  }

  const spec = evaluation.confirmedSpecification;

  const materialCostPerUnit = MATERIAL_COST_PER_UNIT[spec.material];
  const productionCostPerUnit = PRODUCTION_COST_PER_UNIT;
  const customizationCostPerUnit =
    CUSTOMIZATION_COST_PER_UNIT[spec.customizationMethod];
  const overheadCostPerUnit = OVERHEAD_COST_PER_UNIT;
  const setupCost = SETUP_COST_PER_ORDER[spec.customizationMethod];

  const subtotalUnit =
    materialCostPerUnit +
    productionCostPerUnit +
    customizationCostPerUnit +
    overheadCostPerUnit;

  const subtotalBeforeDiscount = Math.round(subtotalUnit * spec.quantity + setupCost);

  const discountRate = getDiscountRateForQuantity(spec.quantity);
  const discountAmount = Math.round(subtotalBeforeDiscount * discountRate);
  const costAfterDiscount = Math.round(subtotalBeforeDiscount - discountAmount);

  const marginRate = MARGIN_RATE;
  const marginAmount = Math.round(costAfterDiscount * marginRate);
  const grandTotal = Math.round(costAfterDiscount + marginAmount);
  const pricePerUnit = Math.round(grandTotal / spec.quantity);

  return {
    quantity: spec.quantity,
    materialCostPerUnit,
    productionCostPerUnit,
    customizationCostPerUnit,
    overheadCostPerUnit,
    setupCost,
    subtotalBeforeDiscount,
    discountRate,
    discountAmount,
    marginRate,
    marginAmount,
    grandTotal,
    pricePerUnit,
  };
}
