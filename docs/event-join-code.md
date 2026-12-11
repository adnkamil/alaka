# Kode gabung event partner

Setiap event partner (`calendar_event.partner_id` terisi) hanya bisa diikuti jastiper
dengan kode gabung, atau lewat permintaan bergabung yang disetujui partner. Tujuannya
supaya akun asal-asalan tidak bisa ikut lalu submit pesanan besar yang menghabiskan
stok jastiper lain. Event admin ALAKA tetap bebas diikuti tanpa kode.

## Kode

- `calendar_event.join_code`: 8 karakter dari huruf/angka yang tidak mirip satu sama lain
  (tanpa 0/O, 1/I/L), unik. Aturannya di `src/lib/join-code.ts`.
- Dibuat saat partner membuat event. Event lama tanpa kode mendapat kode saat partner
  pertama kali membuka halaman eventnya (`ensureJoinCode`).
- Kode tampil sebagai baris "Kode gabung" di Info event. Tombol salin menyalin link `/gabung/<kode>`;
  tombol putar membuat kode baru. Kode dan link lama langsung mati;
  peserta yang sudah ikut tidak terpengaruh.
- Salah kode dibatasi 10 kali per 15 menit per brand (memakai tabel `login_attempts`,
  kunci `join-code:<brandId>`).

## Jastiper

- Link `/gabung/<kode>` (dibagikan partner di grup WA):
  - Sudah login: langsung ke `/kalender/<id>?kode=<kode>`, tombolnya "Ikut Event" dan kode
    sudah terisi.
  - Belum login: kode disimpan di perangkat (`src/lib/pending-join.ts`, berlaku 24 jam).
    Setelah masuk/daftar, `_app.tsx` membawa jastiper kembali ke link tersebut.
  - Kode tidak berlaku: halaman "Link tidak bisa dipakai".
- Membuka event partner dari kalender tanpa kode: tombol "Masukkan kode" dan "Minta bergabung".
- Kode diperiksa di server saat ikut (`joinCalendarEventForBrand`, `access.kind = 'code'`),
  bukan hanya di halaman.

## Permintaan bergabung

- Tabel `event_join_requests`: satu baris per brand per event, status `menunggu`,
  `disetujui`, atau `ditolak`. Syaratnya sama dengan Ikut Event (izin `operations`, nomor
  WA terisi, event masih berjalan).
- Yang ditolak tidak bisa meminta lagi, tapi tetap bisa ikut dengan kode.
- Partner melihat daftar di tab Jastiper: nama brand, nomor WA, umur akun (`brands.created_at`),
  dan jumlah event partner (partner mana pun) yang pernah di-submit brand itu.
- Setujui: brand langsung ikut event (event belanja dibuat atas nama akun yang meminta, tanpa
  aturan fee). Tolak: permintaan ditutup. Keduanya mengirim notifikasi ke jastiper
  (`gabung_disetujui`, `gabung_ditolak`). Permintaan baru mengirim notifikasi partner
  `permintaan_gabung`.
- Permintaan dari brand yang sudah ikut lewat kode tidak tampil lagi di daftar.
