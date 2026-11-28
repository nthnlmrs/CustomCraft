# CustomCraft

CustomCraft adalah aplikasi purwarupa (MVP) untuk mengubah permintaan pesanan topi custom dalam Bahasa Indonesia menjadi spesifikasi terstruktur dan estimasi harga secara deterministik.

## Tujuan Proyek

Aplikasi ini memisahkan tugas ekstraksi bahasa alami dari logika bisnis:

1. **Pretrained LLM (Structured Information Extraction)**: Model bahasa yang diakses melalui OpenAI-compatible API hanya bertugas mengekstrak deskripsi pesanan berbahasa Indonesia menjadi objek JSON terstruktur tanpa menebak data yang tidak disebutkan. Proyek ini **tidak melatih (training) atau melakukan fine-tuning model** sendiri.
2. **Validasi & Kalkulasi Deterministik**: Backend memvalidasi struktur hasil ekstraksi menggunakan Zod, menerapkan normalisasi terbatas, menghitung daftar field yang belum lengkap (`missingFields`) beserta status kelengkapan (`status`), dan menghitung estimasi harga murni melalui fungsi deterministik TypeScript.
3. **Data Harga Simulasi**: Seluruh komponen biaya material, produksi, kustomisasi, setup, diskon kuantitas, dan margin merupakan **data simulasi untuk keperluan purwarupa dan penelitian**, bukan penawaran komersial aktual.

## Arsitektur

CustomCraft dibangun sebagai monorepo berbasis `npm workspaces`:

- **Frontend (`apps/web`)**: Next.js (App Router), React, TypeScript, dan Tailwind CSS. Hanya berkomunikasi dengan backend CustomCraft melalui `NEXT_PUBLIC_API_URL`.
- **Backend (`apps/api`)**: Express.js dan TypeScript dengan pemisahan lapisan:
  - `config/`: Validasi environment variable saat startup dan konfigurasi katalog/harga.
  - `domain/`: Evaluasi kelengkapan spesifikasi (`getMissingFields`) dan pure function kalkulasi harga (`calculateQuotation`).
  - `application/`: Use case ekstraksi (`ExtractOrderService`) dan kalkulasi harga (`QuoteOrderService`) yang hanya bergantung pada antarmuka `AIClient`.
  - `infrastructure/ai/`: Implementasi `OpenAICompatibleClient` menggunakan SDK resmi `openai` dengan mekanisme fallback satu kali apabila provider menolak `response_format: { type: "json_object" }`.
  - `http/`: Endpoint REST API, request ID, konfigurasi CORS, batas ukuran payload JSON, dan centralized error handler.
- **Shared (`packages/shared`)**: Schema Zod (`RawOrderSpecificationSchema`, `ConfirmedOrderSpecificationSchema`), aturan normalisasi terbatas, tipe TypeScript, dan kontrak API bersama antara frontend dan backend.

## Struktur Folder

```text
customcraft/
  apps/
    api/
      src/
        application/
        config/
        domain/
        errors/
        http/
        infrastructure/ai/
        server.ts
      tests/
      .env.example
      package.json
    web/
      src/
        app/
        components/
        lib/
      .env.example
      package.json
  packages/
    shared/
      src/
      package.json
  .env.example
  .gitignore
  eslint.config.mjs
  package.json
  vitest.config.ts
  README.md
```

## Persyaratan Sistem

- **Node.js**: versi `>= 20.0.0`
- **npm**: versi `>= 10.0.0`
- Endpoint LLM yang kompatibel dengan spesifikasi **OpenAI Chat Completions API** (lokal maupun jarak jauh) apabila ingin menjalankan fitur ekstraksi AI secara langsung.

## Instalasi

Jalankan perintah berikut pada direktori utama monorepo:

```bash
npm install
```

## Konfigurasi Environment

Salin file contoh environment pada masing-masing aplikasi:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Pada sistem operasi Windows PowerShell:

```powershell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

### Variabel Environment Backend (`apps/api/.env`)

| Variabel        | Deskripsi                                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `AI_BASE_URL`   | Base URL OpenAI-compatible API. Digunakan persis sebagaimana tertulis tanpa penambahan `/v1` otomatis.                 |
| `AI_API_KEY`    | Kunci autentikasi ke provider AI (untuk server lokal tanpa autentikasi tetap wajib diisi nilai placeholder nonkosong). |
| `AI_MODEL`      | ID model yang tersedia pada provider pengguna.                                                                         |
| `AI_TIMEOUT_MS` | Batas waktu tunggu request ke layanan AI dalam milidetik (default: `120000`).                                          |
| `API_PORT`      | Port HTTP backend (default: `3001`).                                                                                   |
| `WEB_ORIGIN`    | Origin frontend yang diizinkan oleh kebijakan CORS (default: `http://localhost:3000`).                                 |

### Variabel Environment Frontend (`apps/web/.env.local`)

| Variabel              | Deskripsi                                                        |
| --------------------- | ---------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL` | URL dasar backend CustomCraft (contoh: `http://localhost:3001`). |

### Contoh Konfigurasi OpenAI-Compatible Endpoint

**1. Contoh Konfigurasi Localhost (misalnya runtime lokal di komputer pengembang):**

```env
AI_BASE_URL=http://localhost:11434/v1
AI_API_KEY=local-development-key
AI_MODEL=qwen2.5:7b
```

**2. Contoh Konfigurasi Provider Generik:**

```env
AI_BASE_URL=https://provider.example.com/v1
AI_API_KEY=replace-with-your-private-key
AI_MODEL=provider-model-id
```

> **Catatan Penting mengenai `AI_MODEL` & `AI_BASE_URL`**:
>
> - Nilai `AI_MODEL` wajib menggunakan ID model yang benar-benar tersedia dan aktif pada provider Anda. Jika model tidak ditemukan, backend akan mengembalikan kode error `AI_MODEL_NOT_FOUND`.
> - Sertakan path versi API (seperti `/v1`) pada `AI_BASE_URL` apabila provider Anda mengharuskannya, karena aplikasi tidak menambahkan `/v1` secara otomatis agar tidak terjadi duplikasi URL seperti `/v1/v1/chat/completions`.

## Keamanan API Key

- `AI_API_KEY` hanya dibaca oleh proses server di `apps/api`.
- Dilarang mendefinisikan `NEXT_PUBLIC_AI_API_KEY` atau mengekspos kunci rahasia ke browser.
- Seluruh file `.env` dan `.env.*` (kecuali `.env.example`) diabaikan oleh Git melalui `.gitignore`.
- Validasi startup maupun error handler backend dirancang untuk tidak pernah mencetak `AI_API_KEY`, stack trace internal, atau raw response provider ke klien maupun log.

## Menjalankan Aplikasi

### 1. Menjalankan Backend (`http://localhost:3001`)

```bash
npm run dev:api
```

### 2. Menjalankan Frontend (`http://localhost:3000`)

Buka terminal terpisah pada root proyek, lalu jalankan:

```bash
npm run dev:web
```

Buka `http://localhost:3000` di peramban untuk menggunakan antarmuka CustomCraft.

## Pengujian, Linting, dan Build

Seluruh automated test menggunakan mock terisolasi sehingga dapat dijalankan tanpa koneksi internet maupun provider AI aktif.

```bash
# Menjalankan seluruh unit test dan API integration test
npm test

# Menjalankan pemeriksaan ESLint
npm run lint

# Memeriksa format kode dengan Prettier
npm run format:check

# Mem-build package shared, backend API, dan frontend Next.js
npm run build
```

## Endpoint Backend API

- `GET /health` — Memeriksa status layanan backend.
- `GET /api/catalog` — Mengambil daftar material, metode kustomisasi, posisi logo, batas kuantitas, batas ukuran logo, serta pemberitahuan harga simulasi.
- `POST /api/extract` — Mengekstrak teks pesanan berbahasa Indonesia (`{ "message": "..." }`) menjadi spesifikasi terstruktur beserta `missingFields` dan `status`. Membutuhkan provider AI yang aktif saat dijalankan secara live.
- `POST /api/quote` — Menghitung estimasi biaya deterministik dari spesifikasi yang sudah lengkap dan tervalidasi (`{ "specification": { ... } }`). Tidak membutuhkan provider AI.

## Keterbatasan MVP

- Hanya mendukung satu kategori produk: **topi custom** dengan katalog terbatas (bahan `drill`, `kanvas`, `ripstop`; metode `bordir`, `printing`; posisi logo `depan`; kuantitas `12`–`10000` pcs; lebar logo maksimal `12` cm).
- Tidak mencakup autentikasi pengguna, dashboard admin, penyimpanan database atau riwayat percakapan, pembayaran, pengiriman, pembuatan dokumen PDF, notifikasi email, maupun pratinjau 3D.
- Akurasi ekstraksi bahasa alami bergantung pada kapabilitas instruksi JSON dari model pretrained yang dipilih pada `AI_MODEL`, meskipun seluruh hasil tetap melewati validasi skema ketat di backend dan dapat dikoreksi manual melalui formulir sebelum kalkulasi harga.
