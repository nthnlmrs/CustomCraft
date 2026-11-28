import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CustomCraft - Estimasi Pesanan Topi Custom",
  description:
    "Ubah permintaan topi custom berbahasa Indonesia menjadi spesifikasi terstruktur dan estimasi harga deterministik.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
