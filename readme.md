# Neura Sama

<p align="center">
  <img src="https://i.ibb.co.com/kgD1BTQZ/Chat-GPT-Image-31-Mar-2026-22-08-40.png" alt="Neura Sama" />
</p>

<p align="center">Base script bot WhatsApp berbasis Node.js (ESM) dengan sistem plugin.</p>

## Peringatan

- Tidak diperbolehkan diperjualbelikan.
- Jangan hilangkan nama author pada menu.

## Fitur

- Koneksi WhatsApp via Baileys, login dengan scan QR di terminal.
- Sistem plugin modular: tambah fitur cukup dengan menambah file plugin baru.
- Kategori plugin yang tersedia:
  - `admins` — perintah khusus admin
  - `ai` — fitur berbasis AI (Groq)
  - `fun` — hiburan dan game
  - `groups` — pengelolaan grup
  - `owner` — perintah khusus owner bot
  - `sosial` — fitur sosial
  - `tools` — alat bantu (sticker, translate, dll.)
  - `toram` — fitur seputar Toram Online
- Database Supabase, data lokal JSON di folder `db/` (AFK, banned, mute, profil, raid, VIP, warn).
- Prefix perintah bawaan: `.` (diatur di `config.js`).
- **Ganti nama bot** `.setnamabot <nama baru>` (alias `.gantinamabot`,
  `.setbotname`), khusus admin/owner bot (`config.owner` dan
  `config.admin`): nama baru langsung berlaku di menu dan semua plugin
  tanpa restart, dan tersimpan di `db/botname.json` (tidak ter-track git)
  jadi tidak hilang saat bot direstart. `.setnamabot` tanpa nama
  menampilkan nama bot sekarang, `.setnamabot reset` mengembalikan nama
  bawaan dari `config.js`. Nama maksimal 40 karakter.
- **Downloader universal** `.dl <url>` (alias `.download`): satu perintah untuk
  TikTok, Instagram, YouTube, Facebook, X/Twitter, Pinterest, dan URL media
  langsung (mp4/mp3/jpg/png). Platform terdeteksi otomatis dari URL, mesin
  unduhnya `ytdlp-nodejs` (tanpa API key), kualitas maks 720p dan otomatis
  turun bila hasil melewati batas ukuran WhatsApp (bawaan 50 MB, atur lewat
  env `DL_MAX_MB`; batas waktu env `DL_TIMEOUT_MS`). Hanya media publik yang
  bisa diunduh — akun privat/butuh login akan ditolak dengan pesan jelas.
- **Jadibot (pairing multi-device)** `.jadibot <nomor>` (alias `.pairing`):
  ambil kode pairing untuk menghubungkan nomor WhatsApp pengguna sebagai
  bot. Bot mengirim kode pairing + instruksi (WhatsApp → Perangkat
  tertaut → Tautkan perangkat → Tautkan dengan nomor telepon); hanya bisa
  dipakai di chat pribadi demi keamanan kode. `.jadibot` tanpa nomor
  memakai nomor pengirim. Sesi pairing disimpan **terpisah** di folder
  khusus multi-device `sessions/jadibot/<nomor>/` (bukan `auth_save/`
  bot utama; folder `sessions/` masuk `.gitignore` agar kredensial tidak
  ter-commit). Bot jadibot yang terhubung memproses perintah plugin yang
  sama seperti bot utama, menyambung ulang otomatis bila terputus, dan
  sesinya dimuat ulang otomatis saat bot restart. Kode pairing
  kedaluwarsa ±3 menit (env `JADIBOT_PAIR_TIMEOUT_MS`), batas jadibot
  aktif bawaan 10 (env `JADIBOT_MAX`). Perintah pendukung:
  `.stopjadibot [nomor]` / `.deljadibot [nomor]` memutus dan menghapus
  sesi sendiri, `.listjadibot` melihat jadibot yang aktif.
- **Putar Musik YouTube** `.play <judul lagu>` (alias `.p`): cari lagu di
  YouTube (yt-dlp `ytsearch`, tanpa API key), hasil pencarian muncul
  sebagai tombol/list untuk dipilih (ada fallback teks), ketuk satu lagu
  dan audionya (m4a) langsung dikirim beserta judul, channel, durasi,
  dan sumbernya. `.play <judul> langsung` mengunduh hasil teratas tanpa
  memilih, `.play <url youtube>` mengambil audio dari tautan. Batas
  durasi 15 menit dan ukuran 25 MB (env `PLAY_MAX_MB`, batas waktu
  `PLAY_TIMEOUT_MS`); satu permintaan per pengguna, cache pencarian
  5 menit.
- **Skill Simulator Coryn Club** `.skillsim` (alias `.skillbuild`, `.simskill`):
  scraping halaman HTML publik coryn.club (tanpa API publik, tanpa login).
  Semua langkah pakai tombol/list interaktif WhatsApp (ada fallback teks bila
  tombol tidak didukung):
  - `.skillsim` — menu utama.
  - `.skillsim buat` — buat build sendiri: pilih skill tree → pilih skill
    satu-satu → efek skill ditampilkan (Type/MP/Range/Description/bonus
    senjata dari `skill.php`) → pilih level 1–10 (prasyarat otomatis Lv5
    seperti simulator) → tambah skill lagi atau **RUN** untuk ringkasan akhir
    (total SP + skill per tree + link simulator).
  - `.skillsim <kata kunci>` — cari build publik, mis. `.skillsim mage farmer`.
  - `.skillsim publik` — build publik terbaru.
  - `.skillsim build <code|url>` — ringkasan build publik; ketuk skill di
    dalamnya untuk melihat efeknya.
  - `.skillsim run <code>` — hasil akhir build publik (semua skill + level).
  Scraping sopan: user-agent jelas, timeout 20 detik, cache singkat di memori,
  hasil dibatasi 10 build per pencarian.
- **Combo Simulator Coryn Club** `.combosim` (alias `.combo`, `.simcombo`):
  scraping halaman HTML publik coryn.club (tanpa API publik, tanpa login),
  tombol/list interaktif WhatsApp + fallback teks:
  - `.combosim` — menu utama.
  - `.combosim buat` — buat combo sendiri: pilih skill pembuka → pilih skill
    berikutnya satu-satu → pilih tag combo (Smite/Save/Consecutive/Swift/
    Mind's Eye/Tenacity/Invincible/Bloodsucker/Tough/Reflection) → tambah
    skill lagi (maks 10) atau **RUN** untuk hitungan MP per skill, damage %,
    total MP/CP/HP mengikuti logika Combo Simulator Coryn (termasuk Magic:
    Impact = MP skill berikutnya setengah dan penalti sisa MP saving).
    Modifier setup senjata/buff khusus di web tidak dihitung.
  - `.combosim <kata kunci>` — cari combo di build publik, mis.
    `.combosim finale` (Coryn tidak punya daftar combo publik tersendiri;
    combo ditulis penulis di deskripsi build).
  - `.combosim publik` — build publik terbaru yang memuat combo.
  - `.combosim build <code|url>` — detail combo dari deskripsi build publik.
  - `.combosim run <code>` — ringkasan akhir combo build publik.
  Scraping sopan: user-agent jelas, timeout 20 detik, cache singkat di memori,
  hasil dibatasi 10 build per pencarian.
- **Dye Senjata Toram** `.dye` / `.dye <YYYYMM>` (mis. `.dye 202702`):
  prakiraan warna dye per boss dari Tanaka (tanaka0.work, Colored Weapons
  Future Forecast) dikirim sebagai **gambar** tabel mirip tampilan webnya —
  nama boss + level, kotak warna sesuai warna persis di situs, dan kode
  warna A/B/C (daftar panjang dibagi beberapa gambar). Sumber dicantumkan
  di gambar dan caption sesuai aturan situs Tanaka. Data di-scrape dari
  HTML publiknya (cache 30 menit, timeout 20 detik); bila situs tidak bisa
  diakses, bot mengirim versi teks dari server cadangan.
- **Info Event Toram** `.event` (alias `.events`, `.infoevent`):
  tombol/list pilihan event Discord (Tahun Baru, Snowball, Golden
  Week, June Bride, Rainy Season, Road of Megiston, dan lainnya)
  dari API Neura (API yang sama dipakai `.code`). Ketuk satu event
  untuk embed *terbaru* dan *terlama*-nya yang sudah dirapikan
  (judul, isi, tanggal, gambar embed), tombol "Lihat Semua Embed"
  untuk daftar semua embed channel itu. Jalan pintas: `.event
  snowball`, `.event megiston`, atau `.event <nomor>`. Pilihan
  paling bawah / `.event resmi`: pengumuman terbaru (event,
  maintenance, update) dari situs resmi Toram Online (id.toram.jp),
  di-scrape dari HTML publiknya tanpa login; ketuk satu pengumuman
  untuk ringkasannya + tombol baca di situs resmi. `.event
  maintenance` (alias `.event mt`), `.event update`, `.event
  penting` menyaring pengumuman resmi. Ada fallback teks bernomor
  bila tombol gagal. Sopan: user-agent jelas, cache 30 menit,
  timeout 20 detik, berhenti bila kena 429.
- **Filter Stat Item Toram** `.itemfilter` (alias `.filteritem`, `.statitem`):
  mencari item berdasarkan stat dari tabel `item_v2`, hasil diurutkan dari
  nilai stat terbesar (30 teratas), ketuk item untuk detailnya (`.item`).
  - Semua stat angka dari data item Coryn Club bisa dicari (124 entri
    stat, 146 pola nama Effects): termasuk Base ATK/DEF/Stability,
    Potential, Attack Range, elemen senjata, resistance per elemen,
    Fractional/Physical/Magic Barrier, Reduce Dmg, ATK/MATK UP & DOWN,
    Guard Break/Recharge, Additional Melee/Magic, Absolute Dodge/Accuracy,
    Natural Regen, Refine Success, dan stat langka lain. Yang tidak
    dimasukkan hanya kalimat deskripsi item usable (teleport, tambah
    slot, learn skill, unlock emotion, dst) dan baris "Upgrade for ...".
    Baris bersyarat seperti "Shield only: Aggro % +9" tetap terbaca.
  - `.itemfilter` — alur tombol: pilih grup stat (Serangan, ATK/MATK
    UP & DOWN, Damage to Element, Pertahanan, Barrier & Reduce,
    HP/MP & Utilitas, Stat Dasar, Lainnya; daftar stat berpaginasi
    20 per halaman), lalu statnya;
    stat yang punya versi persen dan flat (mis. ATK % vs ATK flat,
    Critical Rate % vs Critical Rate flat) dipilih dulu lewat tombol,
    terakhir pengguna mengetik sendiri nilai minimumnya (angka saja,
    mis. `20`, boleh `20%`/`20,5`; ketik `batal` untuk membatalkan,
    sesi per chat+pengirim berlaku 2 menit dan perintah lain tetap jalan).
  - `.itemfilter cr 20` — jalan pintas ketik langsung, Critical Rate
    minimal 20; operator juga bisa: `.itemfilter cd>=10`,
    `.itemfilter critical rate > 25`, `.itemfilter cr flat 20` (flat saja),
    `.itemfilter cr% 20` (persen saja).
  - `.itemfilter dte fire 15` — % stronger against Fire minimal 15
    (dte neutral/fire/water/earth/wind/light/dark).
  - Flag kategori bisa ditambah, mis. `.itemfilter atk% 10 --ohs`
    (--ohs --ths --bow --bwg --hb --staff --md --knuck --katana --dagger
    --arrow --shield --armor --add --ring --usable).
  Contoh kata stat: atk, base atk, potential, fire element,
  fire resistance, fractional barrier, reduce bowling, atk up agi,
  guard recharge, natural hp regen, tumble unavailable, maxhp, hp
  (daftar lengkapnya di `.itemfilter help`; tambah `%` untuk versi
  persen saja, mis. `cr%`; tambah `flat` untuk versi flat saja,
  mis. `cr flat`).
  - `.itemfilter help` (juga `bantuan`/`cara`, atau alias `.filterhelp`) —
    bantuan cara pakai + daftar lengkap kata stat yang bisa dituliskan per
    grup beserta flag kategori; `.itemfilter help serangan` (atau
    `updown`, `dte`, `pertahanan`, `barrier`, `utilitas`, `dasar`,
    `lainnya`) untuk label, alias, dan contoh satu grup saja.
  Ada fallback teks bila tombol tidak didukung; hasil query di-cache 5 menit.
- **Cari Xtal Berdasarkan Stat** `.statsxtal` (alias `.statxtal`, `.xtalstat`):
  mencari crysta dari tabel `xtal` berdasarkan stat, hasil diurutkan dari
  nilai stat terbesar (30 teratas), ketuk xtal untuk detailnya (`.xtal`).
  - `.statsxtal` — pilih grup stat sebagai button (Serangan, Damage to
    Element, Pertahanan, Barrier & Reduce, HP/MP & Utilitas, Stat Dasar,
    Lainnya; 72 stat dasar, semua stat angka crysta Coryn Club), lalu
    stat dalam grup itu muncul sebagai button (20 per halaman); ketuk
    stat, lalu ketuk persen / flat / semua, terakhir ketik sendiri nilai
    minimumnya (angka saja, mis. `20`; ketik `batal` untuk membatalkan,
    sesi per chat+pengirim berlaku 5 menit).
  - `.statsxtal cr 20` — jalan pintas ketik langsung, Critical Rate
    minimal 20; `.statsxtal cr% 5` persen saja, `.statsxtal cr flat 20`
    flat saja, operator juga bisa: `.statsxtal cd>=10`.
  - `.statsxtal dte fire 5` — % stronger against Fire minimal 5
    (dte neutral/fire/water, yang ada di crysta);
    `.statsxtal reduce bowling 10` — Reduce Dmg (Bowling) % minimal 10.
  Contoh kata stat: atk, cr, cd, pp, dte fire, reduce bowling, reflect,
  recoil, barrier cooldown, matk up agi, tumble unavailable, revive time,
  item cooldown, ampr, maxhp (daftar lengkapnya di `.statsxtal help`;
  tambah `%` untuk versi persen saja, mis. `cr%`; tambah `flat` untuk
  versi flat saja, mis. `cr flat`).
  - `.statsxtal help` (juga `bantuan`/`cara`) — bantuan cara pakai +
    daftar lengkap kata stat yang bisa dituliskan per grup;
    `.statsxtal help serangan` (atau `dte`, `pertahanan`, `barrier`,
    `utilitas`, `dasar`, `lainnya`) untuk satu grup saja.
  Catatan: `mp` artinya MaxMP; Magic Pierce ditulis `mpierce`.
  Ada fallback teks bila tombol tidak didukung; hasil query di-cache 5 menit.

## Persyaratan

- Node.js versi LTS terbaru (disarankan 20+)
- Yarn (classic 1.x) — project ini memakai `yarn.lock`, jangan pakai npm agar tidak bentrok
- Akun WhatsApp untuk nomor bot
- Project Supabase (untuk database)
- API key Groq (untuk fitur AI)

## Instalasi

```bash
git clone https://github.com/dimasyoga42/basescript.git
cd basescript
yarn install
```

## Konfigurasi

### 1. File `.env`

Buat file `.env` di root project (jangan pernah commit file ini):

```env
NOXER=
DB_URL=
DB_KEY=
GROQ_API_KEY=
```

| Variabel       | Keterangan                              |
| -------------- | --------------------------------------- |
| `NOXER`        | Token/konfigurasi tambahan bot          |
| `DB_URL`       | URL project Supabase                    |
| `DB_KEY`       | API key Supabase                        |
| `GROQ_API_KEY` | API key Groq untuk fitur AI             |

### 2. File `config.js`

Atur identitas bot, prefix, dan nomor owner di `config.js`:

```js
export const config = {
  BotName: "Neura Sama",
  OwnerName: "dimasyoga",
  prefix: ".",
  owner: ["628xxxxxxxxxx@s.whatsapp.net"],
  // ...
};
```

- `owner` — daftar ID WhatsApp owner bot.
- `admin` — ID WhatsApp bot itu sendiri.

## Menjalankan

```bash
yarn start
```

Cek sintaks file utama:

```bash
yarn run check
```

Saat pertama kali jalan, QR code muncul di terminal. Scan dengan WhatsApp
(Perangkat tertaut → Tautkan perangkat). Sesi login tersimpan di folder
`auth_save/`, jadi scan berikutnya tidak diperlukan selama sesi masih aktif.

Jika logout permanen, hapus folder `auth_save/` lalu jalankan ulang untuk
login kembali.

Untuk menjalankan terus-menerus di server, gunakan process manager seperti
PM2:

```bash
yarn global add pm2
pm2 start index.js --name neura-sama
pm2 logs neura-sama
```

## Struktur Project

```
basescript/
├── index.js          # Entry point: koneksi WhatsApp & event handler
├── handler.js        # Router perintah dan event ke plugin
├── config.js         # Konfigurasi bot (nama, prefix, owner, pesan, API)
├── package.json      # Dependensi (type: module / ESM)
├── yarn.lock         # Lockfile Yarn (satu-satunya lockfile)
├── plugins/
│   ├── index.js      # Loader semua plugin
│   ├── menu.js       # Menu bot
│   ├── _function/    # Fungsi pendukung (AFK, admin, cron, lelang, dll.)
│   ├── admins/       # Plugin admin
│   ├── ai/           # Plugin AI
│   ├── fun/          # Plugin hiburan/game
│   ├── groups/       # Plugin grup
│   ├── inc/          # Include pendukung plugin
│   ├── owner/        # Plugin owner
│   ├── sosial/       # Plugin sosial
│   ├── tools/        # Plugin alat bantu
│   └── toram/        # Plugin Toram Online
├── src/
│   ├── config/       # Konfigurasi tambahan
│   └── lib/          # Library/helper internal
├── db/               # Data lokal JSON (runtime, tidak di-commit)
├── auth_save/        # Sesi login WhatsApp bot utama (runtime, tidak di-commit)
└── sessions/jadibot/ # Sesi jadibot multi-device per nomor (runtime, tidak di-commit)
```

## Author

[![Dimasyoga42](https://github.com/dimasyoga42.png?size=200)](https://github.com/dimasyoga42)
