"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useState } from "react";
import type {
  CatalogResponse,
  CustomizationMethod,
  LogoPosition,
  Material,
  OrderSpecificationField,
  Quotation,
  RawOrderSpecification,
  ValidationIssue,
} from "@customcraft/shared";
import {
  CUSTOMIZATION_METHODS,
  LOGO_POSITIONS,
  MATERIALS,
  MAX_EXTRACT_MESSAGE_LENGTH,
  MAX_LOGO_WIDTH_CM,
  MAX_ORDER_QUANTITY,
  MIN_ORDER_QUANTITY,
  ORDER_SPECIFICATION_FIELDS,
  SIMULATED_PRICING_NOTICE,
} from "@customcraft/shared";
import {
  FrontendApiError,
  fetchCatalog,
  requestOrderExtraction,
  requestOrderQuotation,
} from "@/lib/api";
import { FIELD_LABELS, formatIDR, formatPercentage } from "@/lib/format";

interface EditableSpecificationForm {
  quantity: string;
  color: string;
  material: string;
  customizationMethod: string;
  logoPosition: string;
  logoWidthCm: string;
}

const INITIAL_CATALOG: CatalogResponse = {
  materials: MATERIALS,
  customizationMethods: CUSTOMIZATION_METHODS,
  logoPositions: LOGO_POSITIONS,
  minimumQuantity: MIN_ORDER_QUANTITY,
  maximumQuantity: MAX_ORDER_QUANTITY,
  maximumLogoWidthCm: MAX_LOGO_WIDTH_CM,
  simulatedPricingNotice: SIMULATED_PRICING_NOTICE,
};

const EMPTY_FORM: EditableSpecificationForm = {
  quantity: "",
  color: "",
  material: "",
  customizationMethod: "",
  logoPosition: "",
  logoWidthCm: "",
};

const EXAMPLE_PROMPT =
  "Saya mau 100 topi hitam bahan drill dengan logo bordir di depan ukuran 8 cm.";

function computeEmptyFormFields(
  form: EditableSpecificationForm
): OrderSpecificationField[] {
  const empty: OrderSpecificationField[] = [];
  for (const field of ORDER_SPECIFICATION_FIELDS) {
    if (form[field].trim().length === 0) {
      empty.push(field);
    }
  }
  return empty;
}

function buildCurrentRawSpecification(
  form: EditableSpecificationForm
): RawOrderSpecification {
  const parseOptionalInteger = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const num = Number(trimmed);
    return Number.isInteger(num) ? num : null;
  };

  const parseOptionalFiniteNumber = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  };

  const materialValue = MATERIALS.find((item) => item === form.material) ?? null;
  const customizationValue =
    CUSTOMIZATION_METHODS.find((item) => item === form.customizationMethod) ?? null;
  const logoPositionValue =
    LOGO_POSITIONS.find((item) => item === form.logoPosition) ?? null;

  return {
    quantity: parseOptionalInteger(form.quantity),
    color: form.color.trim().length > 0 ? form.color.trim() : null,
    material: materialValue as Material | null,
    customizationMethod: customizationValue as CustomizationMethod | null,
    logoPosition: logoPositionValue as LogoPosition | null,
    logoWidthCm: parseOptionalFiniteNumber(form.logoWidthCm),
  };
}

function buildSpecificationPayload(
  form: EditableSpecificationForm
): Record<string, unknown> {
  const parseNumericField = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const num = Number(trimmed);
    return Number.isNaN(num) ? Number.NaN : num;
  };

  return {
    quantity: parseNumericField(form.quantity),
    color: form.color.trim().length > 0 ? form.color.trim() : null,
    material: form.material.trim().length > 0 ? form.material.trim() : null,
    customizationMethod:
      form.customizationMethod.trim().length > 0
        ? form.customizationMethod.trim()
        : null,
    logoPosition: form.logoPosition.trim().length > 0 ? form.logoPosition.trim() : null,
    logoWidthCm: parseNumericField(form.logoWidthCm),
  };
}

export function CustomCraftWorkbench() {
  const [catalog, setCatalog] = useState<CatalogResponse>(INITIAL_CATALOG);
  const [message, setMessage] = useState<string>("");
  const [form, setForm] = useState<EditableSpecificationForm>(EMPTY_FORM);
  const [hasExtracted, setHasExtracted] = useState<boolean>(false);
  const [sourceTurns, setSourceTurns] = useState<string[]>([]);
  const [aiInitialSpecification, setAiInitialSpecification] =
    useState<RawOrderSpecification | null>(null);

  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [isQuoting, setIsQuoting] = useState<boolean>(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);

  const [quotation, setQuotation] = useState<Quotation | null>(null);
  const [isQuoteStale, setIsQuoteStale] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetchCatalog()
      .then((remoteCatalog) => {
        if (active) {
          setCatalog(remoteCatalog);
        }
      })
      .catch(() => {
        // Gunakan fallback katalog statis dari @customcraft/shared jika backend belum aktif saat halaman pertama dibuka
      });
    return () => {
      active = false;
    };
  }, []);

  const emptyFields = useMemo(() => computeEmptyFormFields(form), [form]);

  const issueByField = useMemo(() => {
    const map = new Map<string, string>();
    for (const issue of validationIssues) {
      if (!map.has(issue.field)) {
        map.set(issue.field, issue.message);
      }
    }
    return map;
  }, [validationIssues]);

  function updateField<K extends keyof EditableSpecificationForm>(
    key: K,
    value: EditableSpecificationForm[K]
  ): void {
    setForm((prev) => ({ ...prev, [key]: value }));
    setValidationIssues((prev) => prev.filter((item) => item.field !== key));
    if (quotation !== null) {
      setIsQuoteStale(true);
    }
  }

  function handleResetOrder(): void {
    setMessage("");
    setForm(EMPTY_FORM);
    setHasExtracted(false);
    setSourceTurns([]);
    setAiInitialSpecification(null);
    setErrorMessage(null);
    setValidationIssues([]);
    setQuotation(null);
    setIsQuoteStale(false);
  }

  async function handleExtract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length === 0) {
      setErrorMessage("Silakan masukkan deskripsi pesanan terlebih dahulu.");
      return;
    }

    setIsExtracting(true);
    setErrorMessage(null);
    setValidationIssues([]);

    try {
      const currentSpecification = buildCurrentRawSpecification(form);
      const response = await requestOrderExtraction(trimmed, currentSpecification);
      const spec = response.specification;

      setForm({
        quantity: spec.quantity !== null ? String(spec.quantity) : "",
        color: spec.color ?? "",
        material: spec.material ?? "",
        customizationMethod: spec.customizationMethod ?? "",
        logoPosition: spec.logoPosition ?? "",
        logoWidthCm: spec.logoWidthCm !== null ? String(spec.logoWidthCm) : "",
      });
      setSourceTurns((prev) => [...prev, trimmed]);
      setAiInitialSpecification((prevAi) => ({
        quantity:
          spec.quantity !== currentSpecification.quantity
            ? spec.quantity
            : (prevAi?.quantity ?? null),
        color:
          spec.color !== currentSpecification.color
            ? spec.color
            : (prevAi?.color ?? null),
        material:
          spec.material !== currentSpecification.material
            ? spec.material
            : (prevAi?.material ?? null),
        customizationMethod:
          spec.customizationMethod !== currentSpecification.customizationMethod
            ? spec.customizationMethod
            : (prevAi?.customizationMethod ?? null),
        logoPosition:
          spec.logoPosition !== currentSpecification.logoPosition
            ? spec.logoPosition
            : (prevAi?.logoPosition ?? null),
        logoWidthCm:
          spec.logoWidthCm !== currentSpecification.logoWidthCm
            ? spec.logoWidthCm
            : (prevAi?.logoWidthCm ?? null),
      }));
      setMessage("");
      setHasExtracted(true);
      setQuotation(null);
      setIsQuoteStale(false);
    } catch (error) {
      if (error instanceof FrontendApiError) {
        setErrorMessage(error.message);
        setValidationIssues(error.validationIssues);
      } else {
        setErrorMessage("Terjadi kesalahan saat mengekstrak spesifikasi.");
      }
    } finally {
      setIsExtracting(false);
    }
  }

  async function handleQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsQuoting(true);
    setErrorMessage(null);
    setValidationIssues([]);

    try {
      const payload = buildSpecificationPayload(form);
      const response = await requestOrderQuotation(payload, {
        sourceTurns: sourceTurns.length > 0 ? sourceTurns : undefined,
        aiInitialSpecification: aiInitialSpecification ?? undefined,
      });
      setQuotation(response.quotation);
      setIsQuoteStale(false);
    } catch (error) {
      setQuotation(null);
      if (error instanceof FrontendApiError) {
        setErrorMessage(error.message);
        setValidationIssues(error.validationIssues);
      } else {
        setErrorMessage("Terjadi kesalahan saat menghitung estimasi harga.");
      }
    } finally {
      setIsQuoting(false);
    }
  }

  const isFieldEmpty = (field: OrderSpecificationField): boolean =>
    emptyFields.includes(field);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <header className="border-b border-slate-200 pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          CustomCraft
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
          Ubah deskripsi permintaan pesanan topi custom dalam Bahasa Indonesia menjadi
          spesifikasi terstruktur, periksa kelengkapan data, dan hitung estimasi harga
          secara deterministik.
        </p>
      </header>

      {errorMessage && (
        <div
          role="alert"
          className="mt-6 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <p className="font-medium">{errorMessage}</p>
          {validationIssues.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-red-800">
              {validationIssues.map((issue, idx) => (
                <li key={`${issue.field}-${idx}`}>{issue.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(isExtracting || isQuoting) && (
        <div
          role="status"
          aria-live="polite"
          className="mt-6 rounded-md border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700"
        >
          {isExtracting
            ? "Sedang mengekstrak spesifikasi pesanan melalui layanan AI..."
            : "Sedang menghitung estimasi harga..."}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-7">
          {/* Bagian 1: Input Bahasa Alami */}
          <section
            aria-labelledby="extract-heading"
            className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                id="extract-heading"
                className="text-base font-semibold text-slate-900"
              >
                1. Deskripsi Permintaan Pesanan
              </h2>
              <button
                type="button"
                onClick={() => {
                  setMessage(EXAMPLE_PROMPT);
                  setErrorMessage(null);
                }}
                className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900"
              >
                Gunakan contoh kalimat
              </button>
            </div>

            <form onSubmit={handleExtract} className="mt-4 space-y-4" noValidate>
              <div>
                <label
                  htmlFor="order-message"
                  className="block text-sm font-medium text-slate-700"
                >
                  Deskripsi Pesanan Topi Custom
                </label>
                <textarea
                  id="order-message"
                  name="message"
                  rows={4}
                  maxLength={MAX_EXTRACT_MESSAGE_LENGTH}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={EXAMPLE_PROMPT}
                  disabled={isExtracting}
                  className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-100"
                />
                <div className="mt-1.5 flex justify-between text-xs text-slate-500">
                  <span>
                    Sebutkan jumlah, warna, bahan, metode kustomisasi, posisi, dan
                    ukuran logo.
                  </span>
                  <span>
                    {message.length}/{MAX_EXTRACT_MESSAGE_LENGTH}
                  </span>
                </div>
                {hasExtracted && emptyFields.length > 0 && (
                  <p
                    id="extract-missing-hint"
                    className="mt-2.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                  >
                    <span className="font-medium">Masih perlu disebutkan: </span>
                    {emptyFields.map((field) => FIELD_LABELS[field]).join(", ")}. Ketik
                    informasi tambahan atau koreksi di atas, lalu klik Ekstrak
                    Spesifikasi.
                  </p>
                )}
                {hasExtracted && emptyFields.length === 0 && (
                  <p className="mt-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    Seluruh field spesifikasi telah terisi. Anda tetap dapat mengetik
                    koreksi di atas atau langsung menekan Hitung Estimasi.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={isExtracting || isQuoting}
                  className="inline-flex w-full items-center justify-center rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {isExtracting ? "Mengekstrak..." : "Ekstrak Spesifikasi"}
                </button>
                <button
                  type="button"
                  onClick={handleResetOrder}
                  disabled={isExtracting || isQuoting}
                  className="inline-flex w-full items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  Reset Pesanan
                </button>
              </div>
            </form>
          </section>

          {/* Bagian 2: Form Koreksi Spesifikasi */}
          <section
            aria-labelledby="specification-heading"
            className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="specification-heading"
                className="text-base font-semibold text-slate-900"
              >
                2. Spesifikasi Pesanan
              </h2>
              <span
                className={`inline-flex items-center rounded px-2.5 py-0.5 text-xs font-medium ${
                  emptyFields.length === 0
                    ? "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-600/20"
                    : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20"
                }`}
              >
                {emptyFields.length === 0
                  ? "Seluruh field terisi"
                  : `${emptyFields.length} field belum diisi`}
              </span>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              {hasExtracted
                ? "Periksa hasil ekstraksi di bawah ini. Anda dapat mengoreksi atau melengkapi setiap field sebelum menghitung estimasi."
                : "Hasil ekstraksi akan muncul di sini. Anda juga dapat mengisi atau mengedit seluruh spesifikasi secara langsung."}
            </p>

            {emptyFields.length > 0 && (
              <div className="mt-4 rounded-md border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                <span className="font-medium">Field yang belum diisi: </span>
                {emptyFields.map((field) => FIELD_LABELS[field]).join(", ")}.
              </div>
            )}

            <form onSubmit={handleQuote} className="mt-5 space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Quantity */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="spec-quantity"
                      className="block text-sm font-medium text-slate-700"
                    >
                      {FIELD_LABELS.quantity}
                    </label>
                    {isFieldEmpty("quantity") && (
                      <span className="text-xs font-medium text-amber-700">
                        Belum diisi
                      </span>
                    )}
                  </div>
                  <input
                    id="spec-quantity"
                    name="quantity"
                    type="number"
                    min={catalog.minimumQuantity}
                    max={catalog.maximumQuantity}
                    step={1}
                    value={form.quantity}
                    onChange={(e) => updateField("quantity", e.target.value)}
                    aria-invalid={
                      isFieldEmpty("quantity") || issueByField.has("quantity")
                    }
                    aria-describedby="spec-quantity-hint"
                    placeholder={`${catalog.minimumQuantity} - ${catalog.maximumQuantity}`}
                    className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-1 ${
                      isFieldEmpty("quantity") || issueByField.has("quantity")
                        ? "border-amber-400 bg-amber-50/30 focus:border-slate-900 focus:ring-slate-900"
                        : "border-slate-300 bg-white focus:border-slate-900 focus:ring-slate-900"
                    }`}
                  />
                  <p id="spec-quantity-hint" className="mt-1 text-xs text-slate-500">
                    Minimal {catalog.minimumQuantity} pcs, maksimal{" "}
                    {catalog.maximumQuantity} pcs.
                  </p>
                </div>

                {/* Color */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="spec-color"
                      className="block text-sm font-medium text-slate-700"
                    >
                      {FIELD_LABELS.color}
                    </label>
                    {isFieldEmpty("color") && (
                      <span className="text-xs font-medium text-amber-700">
                        Belum diisi
                      </span>
                    )}
                  </div>
                  <input
                    id="spec-color"
                    name="color"
                    type="text"
                    value={form.color}
                    onChange={(e) => updateField("color", e.target.value)}
                    aria-invalid={isFieldEmpty("color") || issueByField.has("color")}
                    placeholder="Contoh: hitam, navy, putih"
                    className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-1 ${
                      isFieldEmpty("color") || issueByField.has("color")
                        ? "border-amber-400 bg-amber-50/30 focus:border-slate-900 focus:ring-slate-900"
                        : "border-slate-300 bg-white focus:border-slate-900 focus:ring-slate-900"
                    }`}
                  />
                </div>

                {/* Material */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="spec-material"
                      className="block text-sm font-medium text-slate-700"
                    >
                      {FIELD_LABELS.material}
                    </label>
                    {isFieldEmpty("material") && (
                      <span className="text-xs font-medium text-amber-700">
                        Belum diisi
                      </span>
                    )}
                  </div>
                  <select
                    id="spec-material"
                    name="material"
                    value={form.material}
                    onChange={(e) => updateField("material", e.target.value)}
                    aria-invalid={
                      isFieldEmpty("material") || issueByField.has("material")
                    }
                    className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-1 ${
                      isFieldEmpty("material") || issueByField.has("material")
                        ? "border-amber-400 bg-amber-50/30 focus:border-slate-900 focus:ring-slate-900"
                        : "border-slate-300 bg-white focus:border-slate-900 focus:ring-slate-900"
                    }`}
                  >
                    <option value="">-- Pilih bahan --</option>
                    {catalog.materials.map((mat) => (
                      <option key={mat} value={mat}>
                        {mat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Customization Method */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="spec-customization"
                      className="block text-sm font-medium text-slate-700"
                    >
                      {FIELD_LABELS.customizationMethod}
                    </label>
                    {isFieldEmpty("customizationMethod") && (
                      <span className="text-xs font-medium text-amber-700">
                        Belum diisi
                      </span>
                    )}
                  </div>
                  <select
                    id="spec-customization"
                    name="customizationMethod"
                    value={form.customizationMethod}
                    onChange={(e) => updateField("customizationMethod", e.target.value)}
                    aria-invalid={
                      isFieldEmpty("customizationMethod") ||
                      issueByField.has("customizationMethod")
                    }
                    className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-1 ${
                      isFieldEmpty("customizationMethod") ||
                      issueByField.has("customizationMethod")
                        ? "border-amber-400 bg-amber-50/30 focus:border-slate-900 focus:ring-slate-900"
                        : "border-slate-300 bg-white focus:border-slate-900 focus:ring-slate-900"
                    }`}
                  >
                    <option value="">-- Pilih metode --</option>
                    {catalog.customizationMethods.map((method) => (
                      <option key={method} value={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Logo Position */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="spec-logo-position"
                      className="block text-sm font-medium text-slate-700"
                    >
                      {FIELD_LABELS.logoPosition}
                    </label>
                    {isFieldEmpty("logoPosition") && (
                      <span className="text-xs font-medium text-amber-700">
                        Belum diisi
                      </span>
                    )}
                  </div>
                  <select
                    id="spec-logo-position"
                    name="logoPosition"
                    value={form.logoPosition}
                    onChange={(e) => updateField("logoPosition", e.target.value)}
                    aria-invalid={
                      isFieldEmpty("logoPosition") || issueByField.has("logoPosition")
                    }
                    className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-1 ${
                      isFieldEmpty("logoPosition") || issueByField.has("logoPosition")
                        ? "border-amber-400 bg-amber-50/30 focus:border-slate-900 focus:ring-slate-900"
                        : "border-slate-300 bg-white focus:border-slate-900 focus:ring-slate-900"
                    }`}
                  >
                    <option value="">-- Pilih posisi --</option>
                    {catalog.logoPositions.map((pos) => (
                      <option key={pos} value={pos}>
                        {pos}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Logo Width */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="spec-logo-width"
                      className="block text-sm font-medium text-slate-700"
                    >
                      {FIELD_LABELS.logoWidthCm}
                    </label>
                    {isFieldEmpty("logoWidthCm") && (
                      <span className="text-xs font-medium text-amber-700">
                        Belum diisi
                      </span>
                    )}
                  </div>
                  <input
                    id="spec-logo-width"
                    name="logoWidthCm"
                    type="number"
                    min={0.1}
                    max={catalog.maximumLogoWidthCm}
                    step="any"
                    value={form.logoWidthCm}
                    onChange={(e) => updateField("logoWidthCm", e.target.value)}
                    aria-invalid={
                      isFieldEmpty("logoWidthCm") || issueByField.has("logoWidthCm")
                    }
                    aria-describedby="spec-logo-width-hint"
                    placeholder={`Maksimal ${catalog.maximumLogoWidthCm} cm`}
                    className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-1 ${
                      isFieldEmpty("logoWidthCm") || issueByField.has("logoWidthCm")
                        ? "border-amber-400 bg-amber-50/30 focus:border-slate-900 focus:ring-slate-900"
                        : "border-slate-300 bg-white focus:border-slate-900 focus:ring-slate-900"
                    }`}
                  />
                  <p id="spec-logo-width-hint" className="mt-1 text-xs text-slate-500">
                    Lebih dari 0 cm hingga {catalog.maximumLogoWidthCm} cm.
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isQuoting || isExtracting}
                  className="inline-flex w-full items-center justify-center rounded-md bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {isQuoting ? "Menghitung..." : "Hitung Estimasi"}
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Bagian 3: Rincian Quotation */}
        <div className="lg:col-span-5">
          <section
            aria-labelledby="quotation-heading"
            className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <h2
              id="quotation-heading"
              className="text-base font-semibold text-slate-900"
            >
              3. Rincian Quotation
            </h2>

            {quotation === null ? (
              <p className="mt-4 text-sm leading-relaxed text-slate-500">
                Lengkapi seluruh spesifikasi pesanan lalu tekan tombol{" "}
                <span className="font-medium text-slate-700">Hitung Estimasi</span>{" "}
                untuk menampilkan rincian kalkulasi biaya.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {isQuoteStale && (
                  <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Spesifikasi telah diubah. Klik{" "}
                    <span className="font-medium">Hitung Estimasi</span> untuk
                    memperbarui rincian harga.
                  </p>
                )}

                <dl className="divide-y divide-slate-100 text-sm">
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">Jumlah pesanan</dt>
                    <dd className="font-medium text-slate-900">
                      {quotation.quantity} pcs
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">Biaya bahan / unit</dt>
                    <dd className="font-medium text-slate-900">
                      {formatIDR(quotation.materialCostPerUnit)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">Biaya produksi / unit</dt>
                    <dd className="font-medium text-slate-900">
                      {formatIDR(quotation.productionCostPerUnit)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">Biaya kustomisasi / unit</dt>
                    <dd className="font-medium text-slate-900">
                      {formatIDR(quotation.customizationCostPerUnit)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">Biaya overhead / unit</dt>
                    <dd className="font-medium text-slate-900">
                      {formatIDR(quotation.overheadCostPerUnit)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">Biaya setup pesanan</dt>
                    <dd className="font-medium text-slate-900">
                      {formatIDR(quotation.setupCost)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-700">Subtotal sebelum diskon</dt>
                    <dd className="font-medium text-slate-900">
                      {formatIDR(quotation.subtotalBeforeDiscount)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">
                      Diskon kuantitas ({formatPercentage(quotation.discountRate)})
                    </dt>
                    <dd className="font-medium text-slate-900">
                      -{formatIDR(quotation.discountAmount)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-slate-600">
                      Margin ({formatPercentage(quotation.marginRate)})
                    </dt>
                    <dd className="font-medium text-slate-900">
                      {formatIDR(quotation.marginAmount)}
                    </dd>
                  </div>
                </dl>

                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-slate-900">
                      Total Estimasi
                    </span>
                    <span className="text-lg font-semibold text-slate-900">
                      {formatIDR(quotation.grandTotal)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between border-t border-slate-200 pt-2 text-sm">
                    <span className="text-slate-600">Harga per unit</span>
                    <span className="font-medium text-slate-900">
                      {formatIDR(quotation.pricePerUnit)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-5 space-y-1.5 border-t border-slate-200 pt-4 text-xs text-slate-500">
              <p>Harga menggunakan data simulasi untuk keperluan purwarupa.</p>
              <p>
                Teks pesanan dan spesifikasi yang dikonfirmasi disimpan secara lokal
                untuk evaluasi purwarupa.
              </p>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
