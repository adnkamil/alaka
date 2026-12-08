# Alur slot pemesanan event partner

Berlaku hanya untuk event partner (`calendar_event.partner_id` terisi) yang waktu
buka dan tutup slotnya diisi partner. Event admin ALAKA dan event buatan jastiper
sendiri tidak berubah. Kode murninya di `src/lib/event-slot.ts`.

## Mengatur slot dan minimal pembelian (partner)

- Saat buat event (`/partner/event/baru`): bagian Slot pemesanan di form, opsional
  (`PartnerEventForm` dengan `withSlot`). Ikut terkirim di `createPartnerEvent` dan disimpan
  dalam insert yang sama dengan event-nya. Minimal hanya bisa diisi kalau waktu slot diisi.
- Setelah event ada: kartu Slot pada tab Info halaman event (`PartnerSlotSection`). Satu tombol
  Simpan mengirim waktu buka, waktu tutup, dan minimal sekaligus (`setPartnerSlotWindow`).
  Form Ubah event tidak memuat slot.
- Kedua jalur memakai `parseSlotWindowInput` untuk membaca dan memvalidasi waktu, jadi
  aturannya sama.
- Waktu diisi sebagai jam dinding WIB (`datetime-local`). Buka dan tutup diisi bersamaan,
  atau dikosongkan keduanya (= alur lama). Tutup harus setelah buka (`validateSlotWindow`).
- Peringatan lunak, tidak memblokir: waktu tutup setelah hari terakhir event (`slotWindowWarnings`).
- Setelah ada jastiper yang submit (`validateSlotChange`): slot tidak bisa dimatikan, waktu buka
  tidak boleh lebih lambat dari submit pertama, dan waktu tutup hanya boleh diperpanjang.
- Minimal pembelian: kosong = tanpa minimal, selain itu bilangan bulat positif. Terkunci setelah
  waktu buka yang **tersimpan** lewat (`validateMinPurchaseChange`), bukan waktu buka yang
  sedang dikirim. Minimal yang tersimpan tanpa slot tidak berlaku sampai slot diisi.
- Jastiper melihat minimal di detail kalender sebelum ikut event, lalu progresnya selama
  mengisi pesanan (lihat bagian Minimal pembelian).

## Status event jastiper

| Status | Syarat | Pesanan |
| --- | --- | --- |
| Slot belum dibuka / Draft / Slot ditutup | `submitted_at` kosong | bebas diubah |
| Menunggu dicek partner | `submitted_at` terisi | terkunci |
| Sanggah | `reviewed_at` terisi, ada paket kekurangan barang | terkunci, hanya lewat jalur sanggah |
| Menunggu verifikasi barang pengganti | ada komponen pengganti `approved_qty` null | terkunci |
| Jastiper menyetujui pesanan / Disetujui | tidak ada paket bermasalah | final |

## Data

- `calendar_event.slot_opens_at`, `slot_closes_at`: diisi partner. Keduanya kosong = alur lama.
- `events.submitted_at`: jam server saat submit. Urutan "#N dari M" dihitung di database
  (`row_number() over (order by submitted_at, id)`), tidak disimpan.
- `events.reviewed_at`, `sanggah_deadline`, `decided_at`.
- `items.requested_qty`: yang diminta. Setelah dicek, `items.qty` = yang DAPAT (boleh 0),
  sehingga total, FIFO, dan invoice otomatis memakai yang dapat. Baris qty 0 tidak tampil di invoice.
- `item_components.approved_qty`: null = belum dicek / pengganti menunggu verifikasi;
  kurang dari `qty` = paket masuk sanggah.

## Aturan

1. Barang yang sudah dikirim terkunci per barang (`assertQtyEditable`), bukan per event.
   Import Excel/CSV tidak tersedia di event partner (server juga menolak), karena barang
   wajib dari katalog partner supaya punya harga varian.
2. Partner mengecek per varian tanpa nama pemesan. Pcs yang dapat dibagikan ke pemesan
   yang masuk lebih dulu (`allocateApproval`).
3. Pengecekan pertama wajib mengisi batas waktu sanggah. Setelahnya batas hanya boleh diperpanjang.
4. Sanggah per paket:
   - Tidak ganti: paket dibongkar, hanya pcs yang dapat kembali jadi satuan, FIFO jalan lagi
     dari pcs yang disetujui (boleh membentuk paket baru tanpa dicek ulang).
   - Ganti: komponen diganti varian lain dari aturan paket yang sama; yang dapat sebagian dipecah.
     Barang pengganti menunggu verifikasi partner.
5. Lewat batas sanggah: paket bermasalah otomatis "tidak ganti" (`resolveExpiredSanggah`),
   dipanggil saat halaman jastiper atau antrean partner dibuka. `listEventsWithExpiredSanggah`
   tersedia kalau nanti ingin dipanggil dari scheduled function.
6. Koreksi partner setelah dicek diizinkan; paket yang kembali kekurangan barang kembali
   ke keputusan jastiper.

## Minimal pembelian

- `calendar_event.min_purchase_amount` (null = tanpa minimal). Hanya berlaku di event beralur slot.
- Bisa diubah hanya sebelum slot dibuka, diperiksa terhadap `slot_opens_at` yang tersimpan.
- Berlaku untuk submit pertama tiap jastiper. Submit berikutnya bebas. Tanpa pengecualian per jastiper.
- Total = pcs draft semua pesanan digabung, dipaketkan FIFO menurut aturan aktif partner,
  sisanya harga satuan varian. Barang tanpa varian partner bernilai 0. Kode di `src/lib/min-purchase.ts`.
- Barang tanpa varian partner muncul kalau partner menghapus varian yang sudah dipilih
  (`partner_variant_id` jadi null), atau dari import lama sebelum import ditutup di event partner.
  Tidak dihitung karena partner tidak menagihnya; harga jual jastiper tidak dipakai karena
  sudah termasuk markup.
- Progres tampil di halaman event (di bawah banner slot) dan tab Status lewat
  `MinPurchaseProgress`, selama belum pernah submit dan slot belum ditutup. Angkanya dari
  `getSubmitPreview`, sumber yang sama dengan Cek pesanan dan pemeriksaan server, dengan
  cache `['submit-preview', eventId]` bersama. Dihitung ulang tiap 30 detik, dan di halaman
  event juga setiap data pesanan berubah. Barang tanpa varian ditampilkan sebagai catatan "tidak ikut dihitung"
  di progres dan di Cek pesanan.
- Jastiper mengirim lewat halaman Cek pesanan (`/events/$eventId/submit/cek`). Server membatalkan
  submit kalau isi yang terkirim berbeda dari yang tampil, atau totalnya kurang.
- `event_submissions.submitted_total` menyimpan total saat dikirim, untuk analisa partner.
  Analisa hanya menampilkan angka agregat.

## Notifikasi slot dan minimal pembelian

Notifikasi in-app ke jastiper (lonceng + halaman Notifikasi), target event belanja jastiper.
Teks dan aturannya di `src/lib/slot-notifications.ts`, penyimpanannya di
`src/lib/slot-notification-queries.ts`.

| Kind | Kapan | Penerima |
| --- | --- | --- |
| `minimal_pembelian` | Partner menetapkan, mengubah, atau menghapus minimal lewat kartu Slot, dan slotnya terisi | Jastiper yang sudah ikut event dan belum pernah submit |
| `slot_dibuka` | Slot sedang terbuka | Jastiper yang belum pernah submit. Isinya menyebut status minimal (sudah cukup / kurang Rp X) |
| `pengingat_minimal` | Kurang dari 24 jam sebelum slot ditutup | Jastiper yang belum pernah submit dengan draft > 0 tapi di bawah minimal. Dilewati kalau seluruh slot lebih pendek dari 24 jam |

- Belum ada cron, jadi `slot_dibuka` dan `pengingat_minimal` dibuat saat jastiper membuka app:
  `materializeSlotNotifications` dipanggil sebelum badge lonceng dan daftar notifikasi dibaca.
  Karena notifikasinya hanya terlihat di app, hasilnya setara dengan cron. Waktu notifikasinya
  adalah saat dibuat, bukan saat slot dibuka.
- Anti-dobel: `notifications.dedup_key` unik (`<kind>:<eventId>`), insert memakai
  `on conflict do nothing`. Masing-masing paling banyak sekali per event jastiper.
- Total draft dihitung hanya untuk event yang notifikasinya belum ada, sama dengan Cek pesanan.
- Gagal membuat notifikasi tidak menggagalkan lonceng maupun penyimpanan slot (hanya dicatat di log).

## Belum ada

Push notification, membuka kembali pesanan yang sudah submit, scheduled function.
