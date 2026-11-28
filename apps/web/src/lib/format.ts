import type { OrderSpecificationField } from "@customcraft/shared";

const currencyFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

export function formatIDR(amount: number): string {
  return currencyFormatter.format(amount);
}

export function formatPercentage(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

export const FIELD_LABELS: Readonly<Record<OrderSpecificationField, string>> = {
  quantity: "Jumlah Pesanan (pcs)",
  color: "Warna Topi",
  material: "Bahan / Material",
  customizationMethod: "Metode Kustomisasi",
  logoPosition: "Posisi Logo",
  logoWidthCm: "Lebar Logo (cm)",
};
