import { describe, expect, it } from "vitest";
import { calculateQuotation } from "../src/domain/pricing";
import { AppError } from "../src/errors/app-error";

describe("Pricing Engine (calculateQuotation)", () => {
  it("1. menghitung quotation untuk quantity 12, bahan drill, bordir (tanpa diskon)", () => {
    const result = calculateQuotation({
      quantity: 12,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });

    // subtotalUnit = 15000 + 8000 + 5000 + 2000 = 30000
    // subtotalBeforeDiscount = 30000 * 12 + 100000 = 460000
    // discount = 0 -> costAfterDiscount = 460000
    // margin (20%) = 92000 -> grandTotal = 552000 -> pricePerUnit = 46000
    expect(result).toEqual({
      quantity: 12,
      materialCostPerUnit: 15000,
      productionCostPerUnit: 8000,
      customizationCostPerUnit: 5000,
      overheadCostPerUnit: 2000,
      setupCost: 100000,
      subtotalBeforeDiscount: 460000,
      discountRate: 0,
      discountAmount: 0,
      marginRate: 0.2,
      marginAmount: 92000,
      grandTotal: 552000,
      pricePerUnit: 46000,
    });
  });

  it("2. menghitung quotation untuk quantity 50 dengan diskon 3%", () => {
    const result = calculateQuotation({
      quantity: 50,
      color: "navy",
      material: "kanvas",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 7.5,
    });

    // subtotalUnit = 18000 + 8000 + 5000 + 2000 = 33000
    // subtotalBeforeDiscount = 33000 * 50 + 100000 = 1750000
    // discount (3%) = 52500 -> costAfterDiscount = 1697500
    // margin (20%) = 339500 -> grandTotal = 2037000 -> pricePerUnit = 40740
    expect(result).toEqual({
      quantity: 50,
      materialCostPerUnit: 18000,
      productionCostPerUnit: 8000,
      customizationCostPerUnit: 5000,
      overheadCostPerUnit: 2000,
      setupCost: 100000,
      subtotalBeforeDiscount: 1750000,
      discountRate: 0.03,
      discountAmount: 52500,
      marginRate: 0.2,
      marginAmount: 339500,
      grandTotal: 2037000,
      pricePerUnit: 40740,
    });
  });

  it("3. menghitung quotation untuk quantity 100 dengan diskon 5%", () => {
    const result = calculateQuotation({
      quantity: 100,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });

    expect(result).toEqual({
      quantity: 100,
      materialCostPerUnit: 15000,
      productionCostPerUnit: 8000,
      customizationCostPerUnit: 5000,
      overheadCostPerUnit: 2000,
      setupCost: 100000,
      subtotalBeforeDiscount: 3100000,
      discountRate: 0.05,
      discountAmount: 155000,
      marginRate: 0.2,
      marginAmount: 589000,
      grandTotal: 3534000,
      pricePerUnit: 35340,
    });
  });

  it("4. menghitung quotation untuk quantity 500 dengan diskon 8% dan pembulatan Math.round", () => {
    const result = calculateQuotation({
      quantity: 500,
      color: "hijau army",
      material: "ripstop",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 10,
    });

    // subtotalUnit = 17000 + 8000 + 5000 + 2000 = 32000
    // subtotalBeforeDiscount = 32000 * 500 + 100000 = 16100000
    // discount (8%) = 1288000 -> costAfterDiscount = 14812000
    // margin (20%) = 2962400 -> grandTotal = 17774400
    // pricePerUnit = Math.round(17774400 / 500) = Math.round(35548.8) = 35549
    expect(result).toEqual({
      quantity: 500,
      materialCostPerUnit: 17000,
      productionCostPerUnit: 8000,
      customizationCostPerUnit: 5000,
      overheadCostPerUnit: 2000,
      setupCost: 100000,
      subtotalBeforeDiscount: 16100000,
      discountRate: 0.08,
      discountAmount: 1288000,
      marginRate: 0.2,
      marginAmount: 2962400,
      grandTotal: 17774400,
      pricePerUnit: 35549,
    });
  });

  it("5. menghitung quotation untuk metode printing (biaya unit 3500 & setup 75000)", () => {
    const result = calculateQuotation({
      quantity: 100,
      color: "putih",
      material: "drill",
      customizationMethod: "printing",
      logoPosition: "depan",
      logoWidthCm: 9,
    });

    // subtotalUnit = 15000 + 8000 + 3500 + 2000 = 28500
    // subtotalBeforeDiscount = 28500 * 100 + 75000 = 2925000
    // discount (5%) = 146250 -> costAfterDiscount = 2778750
    // margin (20%) = 555750 -> grandTotal = 3334500 -> pricePerUnit = 33345
    expect(result).toEqual({
      quantity: 100,
      materialCostPerUnit: 15000,
      productionCostPerUnit: 8000,
      customizationCostPerUnit: 3500,
      overheadCostPerUnit: 2000,
      setupCost: 75000,
      subtotalBeforeDiscount: 2925000,
      discountRate: 0.05,
      discountAmount: 146250,
      marginRate: 0.2,
      marginAmount: 555750,
      grandTotal: 3334500,
      pricePerUnit: 33345,
    });
  });

  it("6. menolak quantity di bawah 12", () => {
    expect(() =>
      calculateQuotation({
        quantity: 11,
        color: "hitam",
        material: "drill",
        customizationMethod: "bordir",
        logoPosition: "depan",
        logoWidthCm: 8,
      })
    ).toThrowError(AppError);

    try {
      calculateQuotation({
        quantity: 11,
        color: "hitam",
        material: "drill",
        customizationMethod: "bordir",
        logoPosition: "depan",
        logoWidthCm: 8,
      });
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appErr = error as AppError;
      expect(appErr.code).toBe("INCOMPLETE_SPECIFICATION");
      expect(appErr.statusCode).toBe(400);
      expect(appErr.validationIssues?.some((i) => i.field === "quantity")).toBe(true);
    }
  });

  it("7. menolak quantity di atas 10000", () => {
    try {
      calculateQuotation({
        quantity: 10001,
        color: "hitam",
        material: "drill",
        customizationMethod: "bordir",
        logoPosition: "depan",
        logoWidthCm: 8,
      });
      expect.unreachable("Seharusnya melempar AppError");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appErr = error as AppError;
      expect(appErr.code).toBe("INCOMPLETE_SPECIFICATION");
      expect(appErr.validationIssues?.some((i) => i.field === "quantity")).toBe(true);
    }
  });

  it("8. menolak specification yang belum lengkap", () => {
    try {
      calculateQuotation({
        quantity: 100,
        color: "hitam",
        material: null,
        customizationMethod: "bordir",
        logoPosition: "depan",
        logoWidthCm: null,
      });
      expect.unreachable("Seharusnya melempar AppError");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appErr = error as AppError;
      expect(appErr.code).toBe("INCOMPLETE_SPECIFICATION");
      expect(appErr.missingFields).toEqual(["material", "logoWidthCm"]);
    }
  });
});
