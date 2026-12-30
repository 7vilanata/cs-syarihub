# Syarihub CS Conversion Dashboard

Dashboard internal untuk memprioritaskan conversation akuisisi dari hasil analisis n8n, membuka chat asli di omnichannel, dan mencatat hasil follow-up hingga pembayaran.

## Fitur MVP

- metrik total, tiap status, dan conversion rate yang mengikuti filter tanggal serta dapat diklik sebagai shortcut filter status;
- daftar conversation dengan sorting prioritas lalu waktu pesan terbaru;
- pencarian nama/ID serta filter status, priority, stage, pengirim, dan rentang tanggal mulai conversation (`created_at`);
- update status dengan konfirmasi untuk `converted`, `closed`, dan `not_a_lead`;
- alasan wajib saat mengubah status ke Lost, dengan keterangan tertulis untuk Other Reasons;
- perubahan status manual mengirim webhook ke n8n setelah tersimpan;
- endpoint ingest n8n dengan Bearer token, validasi Zod, dan upsert idempoten;
- sinkronisasi mempertahankan pilihan status manual, termasuk Postponed dan Pending Payment. In Progress kembali ke Pending saat ada pesan customer yang lebih baru;
- login internal berbasis environment variable dan signed HTTP-only cookie;
- 12 data contoh sintetis.

## Prasyarat

- Node.js 22.13 atau lebih baru
- PostgreSQL 16 (atau Docker)

## Menjalankan lokal

```bash
npm install
cp .env.example .env
docker compose up -d
npm run db:setup
npm run dev
```

Buka `http://localhost:3000`, lalu masuk memakai `DASHBOARD_USERNAME` dan `DASHBOARD_PASSWORD` dari `.env`.

Jika PostgreSQL sudah tersedia tanpa Docker, sesuaikan `DATABASE_URL`, lalu jalankan:

```bash
npm run db:migrate
npm run db:seed
```

`db:seed` aman dijalankan ulang untuk data sintetis yang sama. Perintah ini memang mengembalikan data seed ke kondisi awal, termasuk statusnya.

## Environment variable

| Key | Fungsi |
| --- | --- |
| `DATABASE_URL` | Connection string PostgreSQL |
| `DASHBOARD_USERNAME` | Username login internal |
| `DASHBOARD_PASSWORD` | Password login internal |
| `SESSION_SECRET` | Secret minimal 32 karakter untuk menandatangani cookie |
| `N8N_INGEST_TOKEN` | Token terpisah untuk request ingest n8n |
| `N8N_STATUS_WEBHOOK_URL` | URL webhook n8n untuk menerima perubahan status dari dashboard |
| `META_CAPI_DATASET_ID` | Dataset ID dari Meta Events Manager |
| `META_CAPI_ACCESS_TOKEN` | Access token Conversions API untuk dataset tersebut |
| `META_CAPI_TEST_EVENT_CODE` | Kode opsional dari tab Test Events untuk menguji pengiriman |
| `TWENTY_API_URL` | Base URL Twenty. Nilai bawaan `https://leads.syarihub.id` |
| `TWENTY_API_KEY` | API key server dengan izin baca objek Tasks dan field Title, Due Date, dan Status |

Jangan commit file `.env` atau memasukkan token ingest ke kode/browser.

## Meta Conversions API

Isi `META_CAPI_DATASET_ID` dan `META_CAPI_ACCESS_TOKEN` di environment server untuk mengaktifkan pengiriman. Saat CS mengonfirmasi perubahan ke Deal, masukkan nominal pembayaran terverifikasi dalam rupiah. API status menerima nominal sebagai `purchase_value`, berupa bilangan bulat positif.

Setelah status tersimpan, server mengirim `Purchase` dengan sumber `chat`, mata uang `IDR`, dan nomor pelanggan yang di-hash dengan SHA-256. Gunakan kode negara pada nomor internasional. Nomor lokal yang dimulai dengan 0 dianggap nomor Indonesia. Setiap percakapan memakai `event_id` yang sama untuk Purchase, dengan asumsi satu pembayaran per percakapan.

Untuk verifikasi di kanal Website dalam Test Events, isi `META_CAPI_TEST_EVENT_CODE` dan buat percakapan sintetis dengan ID berawalan `CAPI-WEB-TEST-` dan nomor fiktif `+12025550100`. Ubah statusnya ke Deal dari dashboard. Event uji ini memakai sumber `website`, URL `https://syarihub.id/`, dan user agent browser penguji. Pengiriman lain memakai sumber `chat`. Hapus kode uji setelah verifikasi.

Jika nomor pelanggan tidak tersedia atau pengiriman gagal, dashboard menampilkan peringatan dan status Deal tetap tersimpan. Pengiriman gagal tidak diulang otomatis.

## Laporan CRM

`/report` mengambil data langsung dari `GET /rest/tasks` Twenty. Simpan `TWENTY_API_KEY` di environment server. Kategori Conversion, Retention, dan Kelas Ngajiku mengikuti filter judul `C -`, `R -`, dan `K -` dari view Tasks di Twenty.

Rekap mengelompokkan `dueAt` ke tanggal atau bulan kalender WIB. `Total Task` menghitung semua task pada periode tersebut. `Sisa Task` menghitung task dengan status selain `DONE`. Agregat disimpan selama lima menit sebelum revalidasi.

## Endpoint n8n

`POST /api/conversations/upsert`

Header:

```http
Authorization: Bearer <N8N_INGEST_TOKEN>
Content-Type: application/json
```

Contoh request:

```bash
curl -X POST http://localhost:3000/api/conversations/upsert \
  -H "Authorization: Bearer $N8N_INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "conversation_id": "928391",
    "conversation_url": "https://omnichannel.example.com/conversations/928391",
    "contact_name": "Aisyah",
    "contact_phone": "+62 811 0000 1001",
    "created_at": "2026-09-23T07:45:00.000Z",
    "last_message_at": "2026-09-23T08:30:00.000Z",
    "last_message_sender": "customer",
    "summary": "Calon user sudah memahami program dan menanyakan cara pembayaran.",
    "stage": "ready_to_pay",
    "blocker": "payment_method",
    "priority": "high",
    "next_action": "Kirim metode pembayaran dan lakukan follow-up jika belum ada konfirmasi.",
    "analyzed_at": "2026-09-23T08:32:00.000Z"
  }'
```

Respons berhasil berisi `action: "created"` atau `action: "updated"`. Payload tidak menerima `status`; status hanya diubah CS melalui dashboard.

`created_at` adalah waktu conversation pertama dimulai dan menjadi dasar filter tanggal serta metrik. `last_message_at` tetap dipakai untuk aktivitas terakhir, urutan antrean, dan aturan pesan customer terbaru. Saat sinkronisasi ulang, aplikasi mempertahankan nilai `created_at` yang paling awal.

### Webhook perubahan status

Siapkan Webhook node di n8n dengan method `POST`, lalu isi URL production-nya pada `N8N_STATUS_WEBHOOK_URL` di environment aplikasi. Setiap perubahan status melalui dropdown dashboard akan mengirim JSON setelah status berhasil disimpan. Contoh payload:

```json
{
  "event": "conversation.status_changed",
  "occurred_at": "2026-09-30T08:00:00.000Z",
  "id": "uuid-lead-di-database",
  "conversation_id": "928391",
  "conversation_url": "https://omnichannel.example.com/conversations/928391",
  "contact_name": "Aisyah",
  "contact_phone": "+62 811 0000 1001",
  "previous_status": "pending",
  "previous_status_label": "Pending",
  "status": "converted",
  "status_label": "Deal"
}
```

Kode status tetap memakai nilai internal (`converted` untuk Deal, `closed` untuk Lost). Permintaan webhook dibatasi 5 detik. Jika URL belum diatur atau n8n gagal menerima request, status tetap tersimpan dan dashboard menampilkan peringatan. Tidak ada pengiriman ulang otomatis.

Filter Lead aktif mencakup Pending (`pending`), In Progress (`actioned`), Postponed (`postponed`), dan Pending Payment (`pending_payment`).

Saat status berubah ke Lost, webhook juga mengirim `lost_reason` dan `lost_reason_detail`. Kode alasan yang tersedia adalah `no_initial_response`, `no_further_response`, `price_objection`, dan `other_reasons`. `lost_reason_detail` berisi teks untuk Other Reasons dan bernilai `null` untuk kategori lain.

### Konfigurasi HTTP Request node n8n

1. Method: `POST`
2. URL: `https://<domain-aplikasi>/api/conversations/upsert`
3. Authentication: `Generic Credential Type` → `Header Auth`
4. Header name: `Authorization`
5. Header value: `Bearer <token-rahasia>`
6. Send Body: aktif, Content Type: `JSON`
7. Body: petakan field terstruktur dari node AI sesuai contoh di atas.

Simpan token sebagai credential n8n, bukan nilai literal di workflow yang dibagikan.

## Pemeriksaan kualitas

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Deployment ke Easypanel

Repository menyediakan `Dockerfile` production. Container menjalankan migration secara otomatis sebelum Next.js dimulai. Buat service PostgreSQL dan App dalam project Easypanel yang sama, lalu gunakan internal connection URL PostgreSQL sebagai `DATABASE_URL` App.

Konfigurasi App yang dibutuhkan:

- Source: GitHub, repository `7vilanata/cs-syarihub`, branch `main`, build path `/`;
- Builder: Dockerfile, path `Dockerfile`;
- Target port domain: `3000`;
- Environment: `DATABASE_URL`, `DASHBOARD_USERNAME`, `DASHBOARD_PASSWORD`, `SESSION_SECRET`, `N8N_INGEST_TOKEN`, dan `N8N_STATUS_WEBHOOK_URL`;
- Health/runtime process: container menjalankan `node scripts/migrate.mjs && node server.js`.

Untuk memuat data contoh pertama kali, buka Shell App setelah deployment dan jalankan:

```bash
node scripts/seed.mjs
```

Jangan jalankan seed pada database produksi yang sudah berisi perubahan status CS karena seed akan mengembalikan 12 record contoh ke kondisi awal.

## Struktur penting

- `db/migrations/` — schema PostgreSQL dan perubahan enum status.
- `scripts/seed.mjs` — 12 conversation sintetis.
- `app/api/conversations/upsert/route.ts` — endpoint ingest n8n.
- `app/api/conversations/[id]/status/route.ts` — update status manual.
- `lib/conversations.ts` — validasi dan aturan sinkronisasi.
- `components/dashboard.tsx` — dashboard, filter, tabel responsif, dan perubahan status.

Integrasi API omnichannel dan pemrosesan AI sengaja tidak ada di aplikasi; keduanya tetap menjadi tanggung jawab workflow n8n.
