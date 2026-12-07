SISTEM PENILAIAN INTERNSHIP UTM TV - VERSI VERCEL
==================================================

ISI PROYEK
  public/index.html : aplikasi (tampilan + cover & background raport)
  public/calc.js    : rumus perhitungan nilai utama, bonus skill, predikat & peringkat
  api/index.js      : server (Node.js) yang menghubungkan aplikasi ke database
  package.json      : daftar library (hanya driver database Neon)
  vercel.json       : pengaturan folder publik

DATABASE
  Memakai Postgres Neon (ada paket gratis) yang dihubungkan lewat Vercel.
  Tabel dibuat otomatis saat pertama kali dipakai. Tidak perlu SQL manual.

CARA PASANG (lewat GitHub, paling mudah, tanpa instal apa pun)
  1. Buat akun di github.com, lalu buat repository baru (boleh Private).
  2. Klik "Add file > Upload files", unggah SEMUA isi folder ini
     (api/, public/, package.json, vercel.json) lalu "Commit changes".
     Pastikan struktur foldernya tetap: api/index.js, public/index.html, dan public/calc.js.
  3. Buat akun di vercel.com (boleh masuk dengan akun GitHub).
     Klik "Add New > Project", pilih repository tadi, lalu "Deploy".
     (Framework Preset biarkan "Other". Tidak perlu mengubah apa pun.)
  4. Pasang database: di project Vercel buka tab "Storage" (atau "Marketplace"),
     pilih Neon (Postgres), buat database, lalu "Connect" ke project ini.
     Vercel otomatis menambahkan variabel DATABASE_URL.
  5. Buka tab "Deployments" > titik tiga pada deployment terakhir > "Redeploy"
     (wajib agar variabel database terbaca).
  6. Buka alamat project (xxxx.vercel.app). Pertama kali akan diminta
     MEMBUAT KATA SANDI ADMIN. Selesai: data tersimpan di database,
     aman dari refresh.

CARA ALTERNATIF (lewat komputer, memakai Vercel CLI)
  npm i -g vercel
  vercel          (ikuti pertanyaan, lalu hubungkan database Neon di dashboard)
  vercel --prod

KEAMANAN & PERAN PENILAI
  - Semua data dilindungi login Username & Kata Sandi untuk Admin dan tiap Koordinator Divisi.
  - Saat pertama kali dibuka di Vercel, buat username (default: admin) dan kata sandi Admin (min. 6 karakter).
  - Admin dapat mengatur username dan kata sandi tiap Koordinator Divisi (min. 4 karakter) di tab Pengaturan > "Akun & Login Koordinator Divisi" (username bawaan: koord_admin, koord_medsos, koord_host, koord_cc, koord_editor, koord_campers, koord_desain, koord_reporter, koord_it).
  - Koordinator Divisi login dengan username & sandinya sendiri, dan hanya dapat melihat serta menilai seluruh komponen peserta divisinya masing-masing.
  - Sesi login berlaku 12 jam. Pakai tombol "Keluar" setelah selesai.
  - Alamat xxxx.vercel.app boleh diganti domain sendiri di pengaturan Domains.
  - Jangan membagikan nilai DATABASE_URL kepada siapa pun.

FITUR CRUD & SIMPAN PENILAIAN
  - Tab Peserta: Tambah peserta (satuan/bulk), Edit identitas peserta, Hapus per peserta, dan Hapus Semua Peserta.
  - Tab Input Nilai: Penilaian Umum (40%) dan Penilaian Khusus Divisi (60%) diisi langsung oleh masing-masing Koordinator Divisi (ditambah Hard Skill & Soft Skill opsional maks. +0.25 per kategori). Edit bebas untuk satu atau beberapa peserta, lalu klik "Simpan Semua Perubahan" setelah selesai mengedit semua. Tersedia pula tombol "Hapus Nilai" untuk mereset nilai peserta.

CADANGAN
  - Pengaturan > Unduh Cadangan (JSON), lakukan rutin.
  - Pemulihan: Pengaturan > pilih file cadangan JSON.

LUPA KATA SANDI
  Di dashboard Neon > SQL Editor jalankan:
      DELETE FROM pengaturan WHERE k = 'admin_hash';
  lalu buka aplikasi dan buat kata sandi baru. Data peserta tidak terhapus.

JIKA BERMASALAH
  - Tulisan di bagian atas aplikasi "DATABASE_URL belum diatur": ulangi langkah 4-5.
  - Tulisan "Mode lokal": aplikasi tidak tersambung ke server; data hanya
    tersimpan di browser itu. Periksa langkah 3-5.
  - Cek paket gratis Vercel (Hobby) dan Neon di situs resmi masing-masing untuk
    batas pemakaian dan ketentuan terbaru sebelum dipakai resmi.

GANTI COVER & BACKGROUND (TAHUN DEPAN, TANPA CODING)
  1. Siapkan desain baru ukuran A4 portrait (disarankan 2480 x 3508 px) format JPG/PNG.
  2. Buka aplikasi > Pengaturan > "Cover & Background Raport", lalu pilih file untuk
     Cover dan/atau Background halaman isi. Gambar langsung tersimpan di database.
  3. Atur posisi tulisan Nama & Divisi di cover serta "Awal isi halaman" memakai angka
     persen sambil melihat pratinjau. Ubah juga Periode dan nama-nama di Pengaturan.
  4. Tombol "Kembalikan ... bawaan" mengembalikan desain asli.
  Catatan: periode (mis. "Periode September - Desember 2026") yang tertulis di cover
  adalah bagian dari gambar, jadi harus diperbarui di desain cover barunya.
  Gambar otomatis dikecilkan agar muat; batas ukuran sekitar 3 MB per gambar.

GANTI WARNA RAPORT
  Pengaturan > "Warna raport": ubah warna bar judul bagian, garis aksen, latar dan teks header tabel,
  serta warna teks Nama/Divisi di cover. Hasilnya langsung tampil di pratinjau dan tersimpan di database.
