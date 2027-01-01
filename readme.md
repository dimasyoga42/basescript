<div align="center">

<img src="https://i.ibb.co.com/kgD1BTQZ/Chat-GPT-Image-31-Mar-2026-22-08-40.png" alt="Neura Sama" width="720" />

# ✨ Neura Sama

### Base Script Bot WhatsApp — Node.js ESM + Sistem Plugin

Bot WhatsApp modular dengan fokus **Toram Online**, tombol interaktif,
downloader universal, pemutar musik YouTube, jadibot multi-device,
dan pengelolaan grup yang lengkap.

<p>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/Yarn-1.22.22-2C8EBB?style=for-the-badge&logo=yarn&logoColor=white" alt="Yarn 1.22.22" />
  <img src="https://img.shields.io/badge/ESM-Module-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="ESM" />
  <img src="https://img.shields.io/badge/WhatsApp-Baileys-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="WhatsApp Baileys" />
  <img src="https://img.shields.io/badge/Database-Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
</p>

<p>
  <a href="#-fitur-unggulan">Fitur Unggulan</a> •
  <a href="#-instalasi">Instalasi</a> •
  <a href="#-konfigurasi">Konfigurasi</a> •
  <a href="#-menjalankan-bot">Menjalankan</a> •
  <a href="#-daftar-command">Daftar Command</a> •
  <a href="#-struktur-folder">Struktur Folder</a>
</p>

</div>

> [!WARNING]
> - Base script ini **tidak diperbolehkan diperjualbelikan**.
> - **Jangan menghilangkan nama author** pada menu bot.
> - Jangan pernah commit file `.env`, folder `auth_save/`, atau folder `sessions/`.

---

## 📑 Daftar Isi

- [✨ Fitur Unggulan](#-fitur-unggulan)
- [🧩 Fitur Lainnya](#-fitur-lainnya)
- [🛠️ Persyaratan](#️-persyaratan)
- [📦 Instalasi](#-instalasi)
- [⚙️ Konfigurasi](#️-konfigurasi)
- [▶️ Menjalankan Bot](#️-menjalankan-bot)
- [⌨️ Daftar Command](#️-daftar-command)
- [🗂️ Struktur Folder](#️-struktur-folder)
- [📌 Catatan Penting](#-catatan-penting)
- [👤 Author](#-author)

---

## ✨ Fitur Unggulan

Semua fitur unggulan di bawah memakai **tombol/list interaktif WhatsApp**
bila memungkinkan, dan tetap menyediakan **fallback teks** bila tombol
tidak didukung di perangkat pengguna.

| Fitur | Command | Kegunaan |
| --- | --- | --- |
| ⚔️ Skill Simulator | `.skillsim` | Buat build skill Toram dan lihat build publik Coryn Club |
| 🌀 Combo Simulator | `.combosim` | Susun combo, pilih tag, lalu hitung MP/damage/CP |
| 🎉 Info Event | `.event` | Event Discord Toram + pengumuman resmi |
| 🎨 Dye Senjata | `.dye` | Prakiraan warna dye boss sebagai gambar tabel |
| 🔎 Filter Stat Item | `.itemfilter` | Cari item Toram berdasarkan stat |
| 💎 Filter Stat Xtal | `.statsxtal` | Cari crysta berdasarkan stat |
| 🎵 Putar Musik | `.play` | Cari lagu di YouTube dan kirim audionya |
| ⬇️ Downloader Universal | `.dl` | Unduh media dari banyak platform |
| 📱 Jadibot | `.jadibot` | Hubungkan nomor lain sebagai bot via kode pairing |
| 🏷️ Ganti Nama Bot | `.setnamabot` | Admin/owner mengganti nama bot tanpa restart |
| 📖 Spam ADV | `.spamadv` | Hitung run Adventure's Diary + biaya skip MQ (lokal, tanpa API) |

### ⚔️ Skill Simulator — `.skillsim`

Alias: `.skillbuild`, `.simskill`

Data diambil dengan scraping halaman HTML publik
[Coryn Club](https://coryn.club) — tanpa API publik dan tanpa login.

```text
.skillsim                 Menu utama
.skillsim buat            Buat build sendiri
.skillsim mage farmer     Cari build publik
.skillsim publik          Build publik terbaru
.skillsim build <code>    Ringkasan build publik
.skillsim run <code>      Hasil akhir build publik
```

Alur buat build sendiri:

1. Pilih **skill tree**.
2. Pilih **skill** satu per satu.
3. Efek skill ditampilkan: Type, MP, Range, Description, dan bonus senjata.
4. Pilih level **1–10**; skill prasyarat otomatis menjadi Lv5.
5. Tambah skill lagi atau tekan **RUN** untuk ringkasan total SP,
   daftar skill per tree, dan tautan simulator.

### 🌀 Combo Simulator — `.combosim`

Alias: `.combo`, `.simcombo`

```text
.combosim                 Menu utama
.combosim buat            Buat combo sendiri
.combosim finale          Cari combo di build publik
.combosim publik          Build publik terbaru yang memuat combo
.combosim build <code>    Detail combo dari build publik
.combosim run <code>      Ringkasan akhir combo
```

- Pilih skill pembuka, lalu skill berikutnya satu per satu, maksimal 10 skill.
- Pilih tag combo: **Smite, Save, Consecutive, Swift, Mind's Eye,
  Tenacity, Invincible, Bloodsucker, Tough,** dan **Reflection**.
- Tekan **RUN** untuk melihat MP per skill, damage %, total MP/CP/HP,
  termasuk aturan Magic: Impact dan penalti sisa MP Saving.
- Modifier setup senjata/buff khusus versi web tidak ikut dihitung.

### 🎉 Info Event Toram — `.event`

Alias: `.events`, `.infoevent`

```text
.event                    Pilihan event Discord + pengumuman resmi
.event snowball           Langsung membuka event Snowball
.event megiston           Langsung membuka Road of Megiston
.event <nomor>            Membuka event berdasarkan nomor urut
.event resmi              Pengumuman situs resmi Toram
.event maintenance        Saringan maintenance resmi
.event update             Saringan update resmi
.event penting            Saringan pengumuman penting
```

- Pilihan event Discord meliputi Tahun Baru, Snowball, Golden Week,
  June Bride, Rainy Season, Road of Megiston, dan event lainnya.
- Ketuk satu event untuk melihat embed **terbaru** dan **terlama**
  yang sudah dirapikan: judul, isi, tanggal, footer, dan gambar.
- Tombol **Lihat Semua Embed** membuka daftar seluruh embed channel itu.
- Pengumuman resmi di-scrape dari HTML publik
  [id.toram.jp](https://id.toram.jp) tanpa login.

### 📖 Spam Adventure's Diary — `.spamadv`

```text
.spamadv help                 Bantuan + tombol contoh
.spamadv 120 0 315 10         Lv 120 (0%) → 315, reset dari chapter 10
.spamadv 265 50 325 10        Lv 265 (50%) → cap 325, reset chapter 10
.spamadv <lv> <exp%> <target> <chapter>
```

Dihitung **lokal tanpa API**: EXP per level `floor(L⁴/40) + 2L`, satu run
= 1 Adventurer's Diary + total EXP Main Quest dari chapter awal sampai
tamat, biaya skip MQ 500.000 spina per episode (chapter 1: 63,5 jt/run,
chapter 10: 24,5 jt/run). Hasil menampilkan jumlah run/diary, total biaya
skip, level akhir, dan progres per run.

### 🎨 Dye Senjata — `.dye`

```text
.dye                      Prakiraan dye bulan berjalan
.dye 202702               Prakiraan dye Februari 2027
.dye cari colon           Cari boss, hasil banyak pilih lewat tombol list
.dye cari A39             Cari berdasarkan kode warna
.dye cari colon 202702    Cari pada bulan tertentu
.dye help                 Bantuan
```

- Data prakiraan warna dye per boss berasal dari
  [Tanaka — Colored Weapons Future Forecast](https://tanaka0.work/AIO/en/DyePredictor/ColorWeapon).
- Hasil dikirim sebagai **gambar tabel mirip tampilan webnya**:
  nama boss, level, kotak warna sesuai warna persis di situs,
  dan kode warna A/B/C.
- Daftar panjang otomatis dibagi menjadi beberapa gambar.
- Atribusi sumber dicantumkan di gambar dan caption.
- Bila situs tidak bisa diakses, bot mengirim versi teks cadangan.

### 🔎 Filter Stat Item — `.itemfilter`

Alias: `.filteritem`, `.statitem`, `.filterhelp`

Mencari item dari tabel `item_v2`, diurutkan dari nilai stat terbesar.
Hasil menampilkan 30 item teratas; ketuk item untuk membuka detail `.item`.

```text
.itemfilter                       Alur tombol pilih stat
.itemfilter cr 20                 Critical Rate minimal 20
.itemfilter cd>=10                Critical Damage minimal 10
.itemfilter cr flat 20            Critical Rate flat saja
.itemfilter cr% 20                Critical Rate persen saja
.itemfilter dte fire 15           Damage to Fire minimal 15%
.itemfilter atk% 10 --ohs         ATK % minimal 10, khusus OHS
.itemfilter help                  Bantuan dan daftar kata stat
```

- Semua stat angka dari data item Coryn Club bisa dicari:
  **124 entri stat** dan **146 pola nama Effects**.
- Termasuk Base ATK/DEF/Stability, Potential, Attack Range,
  elemen senjata, resistance per elemen, Fractional/Physical/Magic Barrier,
  Reduce Dmg, ATK/MATK UP & DOWN, Guard Break/Recharge,
  Additional Melee/Magic, Absolute Dodge/Accuracy, Natural Regen,
  Refine Success, dan stat langka lainnya.
- Alur tombol: pilih grup → pilih stat → pilih persen/flat bila ada →
  ketik sendiri nilai minimumnya.
- Ketik `batal` untuk membatalkan sesi. Sesi berlaku 2 menit per
  chat+pengirim dan tidak mengganggu command lain.
- Flag kategori: `--ohs --ths --bow --bwg --hb --staff --md --knuck
  --katana --dagger --arrow --shield --armor --add --ring --usable`.
- Bantuan per grup tersedia, misalnya `.itemfilter help serangan`,
  `.itemfilter help dte`, dan `.itemfilter help barrier`.

### 💎 Filter Stat Xtal — `.statsxtal`

Alias: `.statxtal`, `.xtalstat`

Mencari crysta dari tabel `xtal`, diurutkan dari nilai stat terbesar.
Hasil menampilkan 30 crysta teratas; ketuk untuk membuka detail `.xtal`.

```text
.statsxtal                        Alur tombol pilih stat
.statsxtal cr 20                  Critical Rate minimal 20
.statsxtal cr% 5                  Critical Rate persen saja
.statsxtal cr flat 20             Critical Rate flat saja
.statsxtal cd>=10                 Critical Damage minimal 10
.statsxtal dte fire 5             Damage to Fire minimal 5%
.statsxtal reduce bowling 10      Reduce Dmg (Bowling) minimal 10%
.statsxtal help                   Bantuan dan daftar kata stat
```

- Mencakup **72 stat dasar** dan semua stat angka crysta Coryn Club.
- Alur tombol sama seperti `.itemfilter`: grup → stat →
  persen/flat/semua → ketik nilai minimum.
- Sesi berlaku 5 menit per chat+pengirim; ketik `batal` untuk membatalkan.
- Catatan: `mp` berarti MaxMP, sedangkan Magic Pierce ditulis `mpierce`.

### 🎵 Putar Musik YouTube — `.play`

Alias: `.p`

```text
.play multo cup of joe            Cari lagu, lalu pilih dari tombol
.play multo cup of joe langsung   Ambil hasil pencarian teratas
.play <url youtube>               Ambil audio dari tautan YouTube
```

- Pencarian memakai yt-dlp `ytsearch`, tanpa API key.
- Hasil pencarian muncul sebagai tombol/list berisi judul, channel,
  dan durasi; ada fallback teks bernomor.
- Audio m4a dikirim beserta judul, channel, durasi, ukuran, dan sumber.
- Batas durasi 15 menit dan ukuran bawaan 25 MB
  (env `PLAY_MAX_MB`, batas waktu `PLAY_TIMEOUT_MS`).
- Satu permintaan per pengguna; cache pencarian 5 menit.

### ⬇️ Downloader Universal — `.dl`

Alias: `.download`

```text
.dl <url>
.download <url>
```

Satu command untuk TikTok, Instagram, YouTube, Facebook, X/Twitter,
Pinterest, dan URL media langsung seperti mp4/mp3/jpg/png.

- Platform terdeteksi otomatis dari URL.
- Mesin unduh `ytdlp-nodejs`, tanpa API key.
- Kualitas maksimal 720p dan otomatis turun bila hasil melewati batas
  ukuran WhatsApp.
- Batas ukuran bawaan 50 MB (env `DL_MAX_MB`);
  batas waktu melalui env `DL_TIMEOUT_MS`.
- Hanya media publik yang bisa diunduh. Akun privat atau konten yang
  membutuhkan login akan ditolak dengan pesan yang jelas.

### 📱 Jadibot Multi-Device — `.jadibot`

Alias: `.pairing`

```text
.jadibot <nomor>          Minta kode pairing untuk nomor tersebut
.jadibot                  Memakai nomor pengirim
.stopjadibot [nomor]      Memutus dan menghapus sesi jadibot sendiri
.deljadibot [nomor]       Sama seperti .stopjadibot
.listjadibot              Melihat jadibot yang sedang aktif
```

- Bot mengirim kode pairing dan instruksi:
  WhatsApp → Perangkat tertaut → Tautkan perangkat →
  Tautkan dengan nomor telepon.
- Demi keamanan kode, command ini hanya bisa dipakai di chat pribadi.
- Sesi setiap nomor disimpan terpisah di
  `sessions/jadibot/<nomor>/`, bukan di `auth_save/` bot utama.
- Bot jadibot memproses plugin yang sama seperti bot utama,
  menyambung ulang otomatis, dan sesinya dimuat lagi saat bot restart.
- Kode pairing kedaluwarsa sekitar 3 menit
  (env `JADIBOT_PAIR_TIMEOUT_MS`).
- Batas jadibot aktif bawaan 10 (env `JADIBOT_MAX`).

### 🏷️ Ganti Nama Bot — `.setnamabot`

Alias: `.gantinamabot`, `.setbotname`

```text
.setnamabot Neura Chan    Mengganti nama bot
.setnamabot               Melihat nama bot sekarang
.setnamabot reset         Kembali ke nama bawaan config.js
```

- Khusus admin/owner bot dari `config.owner` dan `config.admin`.
- Nama baru langsung berlaku di menu dan semua plugin tanpa restart.
- Tersimpan di `db/botname.json`, jadi tidak hilang saat bot direstart.
- Nama maksimal 40 karakter.

---

## 🧩 Fitur Lainnya

- 🔌 Koneksi WhatsApp via **Baileys**, login pertama dengan scan QR.
- 🧩 Sistem plugin modular: tambah fitur cukup dengan file plugin baru.
- 🗄️ Database **Supabase** untuk data Toram dan fitur terkait.
- 💾 Data lokal JSON di folder `db/` untuk AFK, banned, mute, profil,
  raid, VIP, warn, nama bot, dan data runtime lain.
- ⌨️ Prefix bawaan `.` dan dapat diatur di `config.js`.
- 🖼️ Sticker, sound sticker, brat, QC, remove background, remini,
  dan konversi media.
- 👥 Pengelolaan grup: welcome, rules, note, warn, mute, kick,
  hidetag, polling, raid, dan profil.
- ⚔️ Database Toram: item, xtal, boss, monster, skill, buff,
  ability/trait, app view, avatar, registlet, leveling, MQ, dan guide.
- 🧾 Pesan error dan log Bahasa Indonesia yang jelas melalui logger internal.

---

## 🛠️ Persyaratan

| Kebutuhan | Keterangan |
| --- | --- |
| Node.js | Versi **20 atau lebih baru** |
| Yarn | Classic **1.22.22**; project memakai `yarn.lock` |
| WhatsApp | Akun/nomor khusus untuk bot |
| Supabase | Project database untuk fitur Toram dan data terkait |
| Groq | API key bila fitur AI digunakan |
| Server/VPS | Opsional, untuk menjalankan bot terus-menerus |

> [!IMPORTANT]
> Gunakan **Yarn**, jangan npm. `package-lock.json` sengaja tidak dipakai
> agar lockfile tidak bentrok.

---

## 📦 Instalasi

```bash
git clone https://github.com/dimasyoga42/basescript.git
cd basescript
yarn install
```

Cek sintaks file utama setelah instalasi:

```bash
yarn run check
```

---

## ⚙️ Konfigurasi

### 1. File `.env`

Buat file `.env` di root project:

```env
NOXER=
DB_URL=
DB_KEY=
GROQ_API_KEY=
```

| Variabel | Keterangan |
| --- | --- |
| `NOXER` | Token/konfigurasi tambahan bot |
| `DB_URL` | URL project Supabase |
| `DB_KEY` | API key Supabase |
| `GROQ_API_KEY` | API key Groq untuk fitur AI |

Variabel opsional untuk batas fitur:

```env
DL_MAX_MB=50
DL_TIMEOUT_MS=180000
PLAY_MAX_MB=25
PLAY_TIMEOUT_MS=180000
JADIBOT_MAX=10
JADIBOT_PAIR_TIMEOUT_MS=180000
```

### 2. File `config.js`

Atur identitas bot, prefix, owner, dan admin di `config.js`:

```js
export const config = {
  BotName: "Neura Sama",
  OwnerName: "dimasyoga",
  prefix: ".",
  owner: ["628xxxxxxxxxx@s.whatsapp.net"],
  admin: "628xxxxxxxxxx@s.whatsapp.net",
  // ...
};
```

| Pengaturan | Keterangan |
| --- | --- |
| `BotName` | Nama bawaan bot |
| `OwnerName` | Nama owner yang ditampilkan bot |
| `prefix` | Prefix command, bawaan `.` |
| `owner` | Daftar ID WhatsApp owner bot |
| `admin` | ID WhatsApp bot/admin utama |
| `restapi` | Alamat API pendukung |
| `message` | Template pesan bot |

---

## ▶️ Menjalankan Bot

Jalankan langsung:

```bash
yarn start
```

Saat pertama kali berjalan, QR code muncul di terminal. Scan melalui
WhatsApp:

```text
Perangkat tertaut → Tautkan perangkat → Scan QR
```

Sesi login tersimpan di `auth_save/`, jadi scan berikutnya tidak
diperlukan selama sesi masih aktif. Bila logout permanen, hapus folder
`auth_save/` lalu jalankan ulang untuk login kembali.

### Menjalankan dengan PM2

Untuk server yang harus menyala terus:

```bash
yarn global add pm2
pm2 start index.js --name neura-sama
pm2 logs neura-sama
pm2 restart neura-sama
pm2 stop neura-sama
```

### Update dari GitHub

```bash
git pull origin main
yarn install
yarn run check
yarn start
```

Bila memakai PM2, ganti `yarn start` dengan:

```bash
pm2 restart neura-sama
```

---

## ⌨️ Daftar Command

Prefix bawaan adalah `.`. Contoh: command `menu` dipakai sebagai `.menu`.
Daftar berikut diambil dari `handler.command` aktif di folder `plugins/`.
Command yang masih dikomentari di kode tidak dimasukkan.

<details>
<summary><strong>🏠 Menu & Umum</strong></summary>

| Command | Alias |
| --- | --- |
| `.menu` | `.help` |
| `.credit` | — |
| `.gempa` | — |

</details>

<details>
<summary><strong>⚔️ Toram Online</strong></summary>

| Command | Kegunaan singkat |
| --- | --- |
| `.skillsim` | Skill Simulator Coryn Club |
| `.combosim` | Combo Simulator Coryn Club |
| `.event` | Info event Discord dan pengumuman resmi |
| `.dye` | Prakiraan dye senjata sebagai gambar, `.dye cari <boss/kode>` untuk pencarian |
| `.itemfilter` | Cari item berdasarkan stat |
| `.statsxtal` | Cari crysta berdasarkan stat |
| `.item <nama>` | Cari item, hasil banyak pilih lewat tombol list untuk detailnya |
| `.xtall` / `.xtal <nama>` | Cari crysta, hasil banyak pilih lewat tombol list; `.xtal list` daftar per halaman |
| `.skill` | Informasi skill |
| `.bos` / `.boss` | Informasi boss |
| `.bosdef` | Data boss defense |
| `.bosboost` | Informasi boost boss |
| `.mobs` | Informasi monster |
| `.buff` | Informasi buff |
| `.trait` / `.ability` | Ability/trait |
| `.appview` / `.app` | App view |
| `.ava` | Avatar |
| `.emot` | Emote |
| `.code` | Gambar/kode terbaru dari channel kode |
| `.fillarm` | Fill stat armor |
| `.stats` | Guide fill stat |
| `.guide` | Guide Toram |
| `.hdb` | Data HDB |
| `.listleveling` | Rekomendasi leveling |
| `.lv` / `.level` / `.lvl` | Informasi level |
| `.mq` | Main quest |
| `.mt` | Maintenance |
| `.pembolong` | Harga/jasa pembolong |
| `.regis` / `.regist <nama>` | Cari registlet, hasil banyak pilih lewat tombol list; `.regis list` daftar per halaman |
| `.saran` | Saran |
| `.spamadv` | Kalkulator spam Adventure's Diary (`.spamadv help`) |
| `.upbag` | Upgrade bag |

</details>

<details>
<summary><strong>🧰 Tools & Media</strong></summary>

| Command | Kegunaan singkat |
| --- | --- |
| `.dl` / `.download` | Downloader universal |
| `.play` / `.p` | Putar musik YouTube |
| `.jadibot` / `.pairing` | Kode pairing jadibot |
| `.stopjadibot` / `.deljadibot` | Hentikan jadibot sendiri |
| `.listjadibot` | Daftar jadibot aktif |
| `.stiker` / `.s` / `.smeme` | Buat sticker |
| `.brat` | Brat sticker |
| `.qc` | Quote chat |
| `.bgremove` | Hapus background gambar |
| `.remini` | Perjelas gambar |
| `.toimg` | Sticker/media menjadi gambar |
| `.setwm` | Atur watermark |
| `.dlig` | Downloader Instagram |
| `.dltitok` / `.tiktok` | Downloader TikTok |
| `.pixiv` | Gambar Pixiv |
| `.kodelive` | Notifikasi kode live |
| `.cornlive` | Notifikasi live Coryn |

</details>

<details>
<summary><strong>👑 Admin Bot</strong></summary>

| Command | Kegunaan singkat |
| --- | --- |
| `.setnamabot` | Ganti nama bot |
| `.add` / `.tambah` | Tambah anggota |
| `.kick` | Keluarkan anggota |
| `.hidetag` / `.h` / `.tagall` | Tag semua anggota |
| `.tgc` / `.close` / `.tutup` | Tutup grup |
| `.ogc` / `.open` / `.buka` | Buka grup |
| `.poll` | Buat polling |
| `.warn` / `.w` | Beri peringatan |
| `.delwarn` | Hapus peringatan |
| `.listwarn` | Daftar peringatan |
| `.mute` | Bisukan pengguna |
| `.unmute` | Batalkan mute |
| `.notify` | Notifikasi AFK |
| `.setrules` | Atur rules grup |

</details>

<details>
<summary><strong>👥 Grup, Profil & Raid</strong></summary>

| Command | Kegunaan singkat |
| --- | --- |
| `.setwc` | Atur welcome grup |
| `.rules` | Lihat rules grup |
| `.note` | Lihat catatan grup |
| `.setnote` / `.addnote` | Tambah catatan grup |
| `.delnote` | Hapus catatan grup |
| `.notelist` | Daftar catatan grup |
| `.news` | Berita grup |
| `.setnews` | Atur berita grup |
| `.profile` / `.profil` / `.myprofil` | Profil pengguna |
| `.setdesc` | Atur deskripsi profil |
| `.setpp` | Atur foto profil |
| `.delmem` | Hapus anggota |
| `.daftarraid` | Daftar raid |
| `.raidmem` | Anggota raid |
| `.gacharaid` | Gacha raid |
| `.createraid` | Buat raid |
| `.raid` | Informasi raid |
| `.join` | Gabung raid |
| `.leave` | Keluar raid |
| `.clearraid` | Bersihkan raid |

</details>

<details>
<summary><strong>🎲 Fun</strong></summary>

| Command |
| --- |
| `.artinama` |
| `.cek` |
| `.game` |
| `.husbu` |
| `.kerang` |
| `.khodam` |
| `.loli` |
| `.maid` |
| `.kucing` |
| `.pokemon` |
| `.waifu` |
| `.yugioh` |

</details>

<details>
<summary><strong>🛡️ Owner</strong></summary>

| Command | Kegunaan singkat |
| --- | --- |
| `.ban` | Ban pengguna |
| `.unban` | Batalkan ban |
| `.bc` | Broadcast |
| `.joingb` | Bot bergabung ke grup |

</details>

---

## 🗂️ Struktur Folder

```text
basescript/
├── index.js                  # Entry point koneksi WhatsApp
├── handler.js                # Router command, tombol, dan event plugin
├── config.js                 # Nama bot, prefix, owner, API, dan pesan
├── package.json              # Dependensi Node.js ESM
├── yarn.lock                 # Satu-satunya lockfile
├── readme.md                 # Dokumentasi project
│
├── plugins/
│   ├── index.js              # Loader semua plugin
│   ├── menu.js               # Menu bot
│   ├── _function/            # AFK, admin, cron, lelang, dan fungsi pendukung
│   ├── admins/               # Command admin
│   ├── ai/                   # Plugin AI
│   ├── fun/                  # Hiburan dan game
│   ├── groups/               # Grup, profil, news, dan raid
│   ├── inc/                  # Include pendukung
│   ├── owner/                # Command owner
│   ├── sosial/               # Fitur sosial
│   ├── tools/                # Downloader, play, jadibot, sticker, dll.
│   └── toram/                # Semua fitur Toram Online
│
├── src/
│   ├── config/               # Helper, limit, message, Redis, Supabase
│   └── lib/                  # Logger, jadibot, nama bot, audio, dll.
│
├── db/                       # Data runtime lokal, tidak di-commit
├── auth_save/                # Sesi bot utama, tidak di-commit
└── sessions/
    └── jadibot/              # Sesi jadibot per nomor, tidak di-commit
```

### Menambah Plugin Baru

Buat file JavaScript baru di kategori yang sesuai, misalnya
`plugins/tools/halo.js`:

```js
const handler = async (m, { conn }) => {
  await conn.sendMessage(
    m.chat,
    { text: "Halo! Plugin baru berhasil jalan." },
    { quoted: m },
  );
};

handler.command = "halo";
handler.category = "Menu Tools";

export default handler;
```

Setelah bot direstart, command `.halo` dapat digunakan.

---

## 📌 Catatan Penting

- **Pakai Yarn saja.** Jangan menjalankan `npm install`, karena project
  ini memakai `yarn.lock` sebagai satu-satunya lockfile.
- **Jangan commit rahasia.** File `.env`, `auth_save/`, dan `sessions/`
  berisi kredensial/sesi dan sudah masuk `.gitignore`.
- **Data runtime lokal** berada di `db/`; backup folder ini bila data
  pengguna, raid, VIP, warn, atau nama bot ingin dipertahankan.
- **Supabase wajib untuk sebagian fitur Toram**, terutama pencarian
  item/xtal dan database terkait. Pastikan `DB_URL` dan `DB_KEY` benar.
- **Scraping dilakukan sopan.** Fitur Coryn Club, Tanaka, dan situs resmi
  Toram memakai user-agent jelas, timeout, cache, dan berhenti dengan
  pesan jelas bila terkena batas permintaan.
- **Downloader hanya untuk media publik.** Konten privat, berbayar,
  atau yang membutuhkan login dapat gagal diunduh.
- **Tombol WhatsApp dapat berbeda antarperangkat.** Fitur unggulan
  menyediakan fallback teks bernomor bila tombol tidak tampil.
- **Jadibot memakai nomor pengguna.** Pemilik nomor bertanggung jawab
  atas penggunaan nomornya; sesi dapat dihentikan dengan `.stopjadibot`.
- **Perbarui dependensi dengan hati-hati.** Baileys dan library WhatsApp
  dapat berubah cepat; uji dulu setelah update besar.
- **Jangan hilangkan kredit author** dan jangan memperjualbelikan
  base script ini.

---

## 👤 Author

<div align="center">

<a href="https://github.com/dimasyoga42">
  <img src="https://github.com/dimasyoga42.png?size=160" width="120" alt="dimasyoga42" />
</a>

### [dimasyoga42](https://github.com/dimasyoga42)

**Neura Sama — Base Script Bot WhatsApp**

</div>
