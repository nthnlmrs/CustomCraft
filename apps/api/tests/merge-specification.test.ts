import type { RawOrderSpecification } from "@customcraft/shared";
import { describe, expect, it } from "vitest";
import { mergeOrderSpecifications } from "../src/domain/specification";

const EMPTY_SPEC: RawOrderSpecification = {
  quantity: null,
  color: null,
  material: null,
  customizationMethod: null,
  logoPosition: null,
  logoWidthCm: null,
};

describe("Deterministic Merge (mergeOrderSpecifications)", () => {
  it("1. menggabungkan current kosong dengan incoming parsial", () => {
    const incoming: RawOrderSpecification = {
      quantity: 100,
      color: "hitam",
      material: null,
      customizationMethod: "bordir",
      logoPosition: null,
      logoWidthCm: null,
    };

    expect(mergeOrderSpecifications(undefined, incoming)).toEqual(incoming);
    expect(mergeOrderSpecifications(null, incoming)).toEqual(incoming);
    expect(mergeOrderSpecifications(EMPTY_SPEC, incoming)).toEqual(incoming);
  });

  it("2. menggabungkan current parsial dengan incoming yang mengisi field null sambil menjaga data lama", () => {
    const current: RawOrderSpecification = {
      quantity: 100,
      color: "navy",
      material: null,
      customizationMethod: "bordir",
      logoPosition: null,
      logoWidthCm: null,
    };

    const incoming: RawOrderSpecification = {
      quantity: null,
      color: null,
      material: "drill",
      customizationMethod: null,
      logoPosition: "depan",
      logoWidthCm: 8,
    };

    const merged = mergeOrderSpecifications(current, incoming);

    expect(merged).toEqual({
      quantity: 100,
      color: "navy",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });
  });

  it("3. mengoreksi salah satu field pada current ketika incoming membawa nilai baru (misal quantity 5 -> 50)", () => {
    const current: RawOrderSpecification = {
      quantity: 5,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    };

    const incoming: RawOrderSpecification = {
      quantity: 50,
      color: null,
      material: null,
      customizationMethod: null,
      logoPosition: null,
      logoWidthCm: null,
    };

    const merged = mergeOrderSpecifications(current, incoming);

    expect(merged).toEqual({
      quantity: 50,
      color: "hitam",
      material: "drill",
      customizationMethod: "bordir",
      logoPosition: "depan",
      logoWidthCm: 8,
    });
  });

  it("4. mempertahankan seluruh data current ketika incoming semuanya null", () => {
    const current: RawOrderSpecification = {
      quantity: 75,
      color: "hijau army",
      material: "ripstop",
      customizationMethod: "printing",
      logoPosition: "depan",
      logoWidthCm: 9,
    };

    const merged = mergeOrderSpecifications(current, EMPTY_SPEC);

    expect(merged).toEqual(current);
    expect(merged).not.toBe(current);
  });

  it("tidak menimpa string pada current apabila incoming berisi string kosong dan tidak memutasi argumen", () => {
    const current: RawOrderSpecification = {
      quantity: 100,
      color: "navy",
      material: "kanvas",
      customizationMethod: null,
      logoPosition: null,
      logoWidthCm: null,
    };
    const incoming: RawOrderSpecification = {
      quantity: null,
      color: "   ",
      material: null,
      customizationMethod: "bordir",
      logoPosition: null,
      logoWidthCm: null,
    };

    const currentSnapshot = { ...current };
    const incomingSnapshot = { ...incoming };

    const merged = mergeOrderSpecifications(current, incoming);

    expect(merged).toEqual({
      quantity: 100,
      color: "navy",
      material: "kanvas",
      customizationMethod: "bordir",
      logoPosition: null,
      logoWidthCm: null,
    });
    expect(current).toEqual(currentSnapshot);
    expect(incoming).toEqual(incomingSnapshot);
  });
});
