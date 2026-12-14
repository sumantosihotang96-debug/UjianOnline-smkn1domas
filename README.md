# Ujian Online SMKN 1 Domas

Platform ujian online utama yang siap dikembangkan untuk sekolah. Proyek ini menggunakan Next.js, TypeScript, Tailwind CSS, dan Turso (libSQL) untuk data dan schema awal.

## Fitur yang sudah disiapkan

- Next.js app router
- TypeScript
- Tailwind CSS
- Turso + Drizzle ORM
- Template `.env.example`
- Struktur database untuk admin, guru, siswa, kelas, mata pelajaran, ujian, soal, jawaban, peserta, pelanggaran, dan log reset
- Dashboard role admin, guru, dan siswa
- Admin dapat menentukan waktu ujian, peserta, durasi, token, dan batas pelanggaran
- Admin dapat memakai lokasi perangkat saat ini sebagai titik pusat ujian GPS atau mengisi koordinat manual, lalu menetapkan radius
- Admin dapat memberi izin terlambat atau pengecualian GPS kepada peserta tertentu dengan waktu kedaluwarsa, tercatat dalam log audit
- Siswa dapat memulai ujian yang ditugaskan, menjawab soal, dan mengumpulkan jawaban
- Ujian meminta fullscreen dan Screen Wake Lock saat siswa memulai jika browser mendukung
- Perpindahan tab/halaman dan keluarnya siswa dari fullscreen dicatat; ujian dikumpulkan otomatis setelah jumlah pelanggaran melewati batas admin

## Environment

Buat file `.env.local` dari template di `.env.example` lalu isi nilai Anda.

```bash
cp .env.example .env.local
```

Pastikan tidak menyimpan token ke GitHub. Gunakan `.env.local` dan `.gitignore`.

## Database

Setelah mengisi kredensial Turso, jalankan migration:

```bash
npm run db:migrate
```

Pastikan setiap akun siswa terhubung ke baris data siswa melalui `user_id`, atau nama login akun siswa sama dengan NISN. Ujian hanya dapat diikuti siswa yang tercantum sebagai peserta ujian.

Fullscreen dan Screen Wake Lock bergantung pada dukungan browser/perangkat dan persetujuan tindakan siswa. Browser dapat menolak fullscreen atau melepaskan Wake Lock; sistem akan menampilkan statusnya. Deteksi pelanggaran berbasis browser tidak dapat mencegah atau membuktikan semua bentuk kecurangan.

Untuk memakai lokasi perangkat admin sebagai titik GPS ujian, buka **Admin → Ujian dan jadwal**, aktifkan GPS, lalu tekan **Gunakan lokasi saya sekarang** dan izinkan akses lokasi di browser. Fitur lokasi memerlukan HTTPS (atau localhost) dan izin lokasi. Pastikan admin berada di titik sekolah saat mengambil koordinat; lokasi siswa diperiksa pada saat mulai ujian dan dapat kurang akurat di dalam gedung.

## Install

```bash
npm install
```

## Run development

```bash
npm run dev
```

Aplikasi akan berjalan di http://localhost:3000

## Build

```bash
npm run build
npm run start
```
