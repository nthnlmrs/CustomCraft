import { describe, expect, it } from "vitest";
import {
  evaluateOrderSpecification,
  getMissingFields,
} from "../src/domain/specification";

describe("Missing Fields, Evaluasi Status, dan Normalisasi Terbatas", () => {
  it("1. mendeteksi semua field ketika seluruh nilai bernilai null", () => {
    const spec = {
      quantity: null,
      color: null,
      material: null,
      customizationMethod: null,
      logoPosition: null,
      logoWidthCm: null,
    };

    expect(getMissingFields(spec)).toEqual([
      "quantity",
      "color",
      "material",
      "customizationMethod",
      "logoPosition",
      "logoWidthCm",
    ]);

    const evaluation = evaluateOrderSpecification(spec);
    expect(evaluation.missingFields).toHaveLength(6);
    expect(evaluation.status).toBe("incomplete");
    expect(evaluation.confirmedSpecification).toBeNull();
  });

  it("2. mendeteksi sebagian field yang belum terisi", () => {
    const spec = {
      quantity: 100,
      color: "hitam",
      material: null,
      customizationMethod: "bordir",
      logoPosition: null,
      logoWidthCm: 8,
    };

    expect(getMissingFields(spec)).toEqual(["material", "logoPosition"]);

    const evaluation = evaluateOrderSpecification(spec);
    expect(evaluation.missingFields).toEqual(["material", "logoPosition"]);
    expect(evaluation.status).toBe("incomplete");
  });

  it("3. menghasilkan missingFields kosong dan status ready saat seluruh field terisi dan valid", () => {
    const spec = {
      quantity: 100,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    };

    expect(getMissingFields(spec)).toEqual([]);

    const evaluation = evaluateOrderSpecification(spec);
    expect(evaluation.missingFields).toEqual([]);
    expect(evaluation.validationIssues).toEqual([]);
    expect(evaluation.status).toBe("ready");
    expect(evaluation.confirmedSpecification).toEqual(spec);
  });

  it("4. mendeteksi string kosong atau hanya berisi spasi sebagai field kosong", () => {
    const spec = {
      quantity: 100,
      color: "   ",
      material: "",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    };

    expect(getMissingFields(spec)).toEqual(["color", "material"]);

    const evaluation = evaluateOrderSpecification(spec);
    expect(evaluation.missingFields).toEqual(["color", "material"]);
    expect(evaluation.status).toBe("incomplete");
  });

  it("5. menetapkan status incomplete dan issue validasi jika quantity tidak valid", () => {
    const belowMinimum = evaluateOrderSpecification({
      quantity: 5,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });
    expect(belowMinimum.status).toBe("incomplete");
    expect(
      belowMinimum.validationIssues.some((issue) => issue.field === "quantity")
    ).toBe(true);

    const decimalQuantity = evaluateOrderSpecification({
      quantity: 25.5,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });
    expect(decimalQuantity.status).toBe("incomplete");
    expect(
      decimalQuantity.validationIssues.some((issue) => issue.field === "quantity")
    ).toBe(true);

    const nanQuantity = evaluateOrderSpecification({
      quantity: Number.NaN,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });
    expect(nanQuantity.missingFields).toContain("quantity");
    expect(nanQuantity.status).toBe("incomplete");
  });

  it("6. menetapkan status incomplete dan issue validasi jika logoWidthCm di atas 12", () => {
    const evaluation = evaluateOrderSpecification({
      quantity: 100,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 15,
    });

    expect(evaluation.status).toBe("incomplete");
    expect(evaluation.confirmedSpecification).toBeNull();
    expect(
      evaluation.validationIssues.some((issue) => issue.field === "logoWidthCm")
    ).toBe(true);
  });

  it("menerapkan normalisasi terbatas tanpa mengubah warna pengguna dan mengabaikan status dari luar", () => {
    const evaluation = evaluateOrderSpecification({
      quantity: 100,
      color: "  navy  ",
      material: "  Canvas ",
      customizationMethod: "Embroidery",
      logoPosition: "FRONT",
      logoWidthCm: 8,
      missingFields: ["quantity"],
      status: "incomplete",
    });

    expect(evaluation.status).toBe("ready");
    expect(evaluation.missingFields).toEqual([]);
    expect(evaluation.confirmedSpecification).toEqual({
      quantity: 100,
      color: "navy",
      material: "kanvas",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });
  });
});
