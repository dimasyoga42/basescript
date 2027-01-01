// Dye senjata Toram — hasil berupa GAMBAR tabel mirip web Tanaka
// (Colored Weapons Future Forecast): nama boss + level, kotak warna
// (swatch) sesuai hex persis dari HTML situsnya, dan kode warna A/B/C.
//
// Sumber data: scraping HTML publik tanaka0.work (tanpa login). Dipilih
// karena hex warna tiap kode dye hanya ada di HTML Tanaka (inline style
// pada kotak ■); endpoint lama server.neurasama.my.id/etc/dye hanya
// memberi nama + kode tanpa warna, jadi endpoint itu sekarang hanya
// dipakai sebagai cadangan teks bila Tanaka tidak bisa diakses.
// Aturan situs Tanaka: sumber informasi wajib dicantumkan jelas —
// karena itu "Sumber: tanaka0.work" ditulis di gambar dan caption.

import { createCanvas } from "@napi-rs/canvas";
import { sendText } from "../../src/config/message.js";
import {
  headerDitemukan,
  kirimListPencarian,
} from "../../src/lib/pencarian.js";
import { logError, logWarn } from "../../src/lib/logger.js";

const URL_TANAKA = "https://tanaka0.work/AIO/en/DyePredictor/ColorWeapon";
const URL_CADANGAN = "https://server.neurasama.my.id/etc/dye";
const USER_AGENT = "basescript-dye/1.0 (bot WhatsApp; scraping sopan, cache 30 menit)";
const TIMEOUT_MS = 20_000;
const CACHE_MS = 30 * 60 * 1000;
const BARIS_PER_GAMBAR = 60; // 2 kolom tabel x 30 baris, terbaca di WhatsApp

const cache = new Map(); // kunci bulan -> { waktu, data }

function bersihkanTeks(html) {
  return String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, desimal) => String.fromCodePoint(Number(desimal)))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse tabel dye dari HTML Tanaka.
 * Baris berwarna: <font style="color: #f45201;">■</font> A39
 * Baris tanpa warna: teks "Hidden" / "Unknown".
 */
export function parseDyeTanaka(html) {
  const bulan = html.match(/Boss Name\s*\(\s*(\d{6})\s*\)/)?.[1] || null;
  const baris = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const sel = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (sel.length < 2) continue;
    const namaMentah = bersihkanTeks(sel[0]);
    if (!namaMentah) continue;
    const cocokLevel = namaMentah.match(/^(.*?)\s*\(Lv\.\s*(\d+)\s*\)$/i);
    const nama = cocokLevel ? cocokLevel[1].trim() : namaMentah;
    const level = cocokLevel ? Number(cocokLevel[2]) : null;
    const hex = sel[1].match(/color:\s*(#[0-9a-fA-F]{6})/)?.[1]?.toLowerCase() || null;
    const teksWarna = bersihkanTeks(sel[1]).replace(/■/g, "").trim();
    const kode = teksWarna.match(/^[ABC]\d{1,2}$/) ? teksWarna : null;
    baris.push({ nama, level, kode, hex, status: kode ? null : teksWarna || "Unknown" });
  }
  return { bulan, baris };
}

async function ambilDenganTimeout(url) {
  const kontrol = new AbortController();
  const timer = setTimeout(() => kontrol.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/json" },
      signal: kontrol.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Ambil data dye bulan tertentu (YYYYMM) atau bulan berjalan bila kosong. */
export async function ambilDye(bulan = "") {
  const kunci = bulan || "berjalan";
  const tersimpan = cache.get(kunci);
  if (tersimpan && Date.now() - tersimpan.waktu < CACHE_MS) return tersimpan.data;

  const url = bulan ? `${URL_TANAKA}/index/${bulan}` : URL_TANAKA;
  const respons = await ambilDenganTimeout(url);
  if (!respons.ok) throw new Error(`Situs Tanaka merespons status ${respons.status}`);
  const data = parseDyeTanaka(await respons.text());
  if (!data.baris.length) throw new Error("Tabel dye tidak ditemukan di halaman Tanaka (format mungkin berubah)");
  cache.set(kunci, { waktu: Date.now(), data });
  return data;
}

/** Cadangan teks dari endpoint lama bila Tanaka gagal diakses. */
async function ambilDyeCadangan() {
  const respons = await ambilDenganTimeout(URL_CADANGAN);
  if (!respons.ok) throw new Error(`Server cadangan merespons status ${respons.status}`);
  const json = await respons.json();
  const baris = (json?.data || []).map((item) => ({
    nama: String(item.name || "-").replace(/\s+/g, " ").trim(),
    level: null,
    kode: item.color || null,
    hex: null,
    status: item.color ? null : "Unknown",
  }));
  if (!baris.length) throw new Error("Data dye cadangan kosong");
  return { bulan: null, baris };
}

const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function labelBulan(bulan) {
  const cocok = String(bulan || "").match(/^(\d{4})(\d{2})$/);
  if (!cocok) return "bulan ini";
  return `${NAMA_BULAN[Number(cocok[2]) - 1] || cocok[2]} ${cocok[1]}`;
}

function potongTeks(ctx, teks, lebarMaks) {
  if (ctx.measureText(teks).width <= lebarMaks) return teks;
  let hasil = teks;
  while (hasil.length > 1 && ctx.measureText(`${hasil}…`).width > lebarMaks) {
    hasil = hasil.slice(0, -1);
  }
  return `${hasil}…`;
}

/**
 * Render satu gambar tabel dye mirip tampilan web Tanaka:
 * latar putih, tabel bergaris ala Bootstrap, kolom Boss Name 75% /
 * Color 25%, kotak warna ■ sesuai hex situs + kode warnanya.
 */
export function renderGambarDye(baris, { bulan, halaman = 1, totalHalaman = 1 } = {}) {
  const perKolom = Math.ceil(BARIS_PER_GAMBAR / 2);
  const kolom = [baris.slice(0, perKolom), baris.slice(perKolom, perKolom * 2)];
  const jumlahBaris = Math.max(...kolom.map((k) => k.length), 1);

  const LEBAR = 1400;
  const MARGIN = 36;
  const JARAK_KOLOM = 28;
  const LEBAR_TABEL = (LEBAR - MARGIN * 2 - JARAK_KOLOM) / 2;
  const LEBAR_BOSS = Math.floor(LEBAR_TABEL * 0.75);
  const TINGGI_JUDUL = 104;
  const TINGGI_HEADER = 52;
  const TINGGI_BARIS = 46;
  const TINGGI_KAKI = 56;
  const TINGGI = TINGGI_JUDUL + TINGGI_HEADER + jumlahBaris * TINGGI_BARIS + TINGGI_KAKI;

  const canvas = createCanvas(LEBAR, TINGGI);
  const ctx = canvas.getContext("2d");

  // Latar putih seperti webnya.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, LEBAR, TINGGI);

  // Judul.
  ctx.fillStyle = "#212529";
  ctx.font = "bold 40px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`Dye Senjata Toram — ${labelBulan(bulan)}`, MARGIN, 44);
  ctx.font = "24px sans-serif";
  ctx.fillStyle = "#6c757d";
  ctx.fillText(
    `Prakiraan warna dye per boss${totalHalaman > 1 ? `  •  halaman ${halaman}/${totalHalaman}` : ""}`,
    MARGIN,
    82,
  );

  kolom.forEach((isiKolom, indeksKolom) => {
    const x0 = MARGIN + indeksKolom * (LEBAR_TABEL + JARAK_KOLOM);
    const y0 = TINGGI_JUDUL;

    // Header tabel.
    ctx.fillStyle = "#f8f9fa";
    ctx.fillRect(x0, y0, LEBAR_TABEL, TINGGI_HEADER);
    ctx.fillStyle = "#212529";
    ctx.font = "bold 25px sans-serif";
    ctx.fillText(`Boss Name (${bulan || ""})`, x0 + 14, y0 + TINGGI_HEADER / 2 + 1);
    ctx.fillText("Color", x0 + LEBAR_BOSS + 14, y0 + TINGGI_HEADER / 2 + 1);

    // Baris-baris.
    isiKolom.forEach((item, i) => {
      const y = y0 + TINGGI_HEADER + i * TINGGI_BARIS;
      if (i % 2 === 1) {
        ctx.fillStyle = "#f8f9fa";
        ctx.fillRect(x0, y, LEBAR_TABEL, TINGGI_BARIS);
      }
      ctx.fillStyle = "#212529";
      ctx.font = "25px sans-serif";
      const nama = item.level ? `${item.nama} (Lv. ${item.level})` : item.nama;
      ctx.fillText(potongTeks(ctx, nama, LEBAR_BOSS - 24), x0 + 14, y + TINGGI_BARIS / 2 + 1);

      const xWarna = x0 + LEBAR_BOSS + 14;
      if (item.kode) {
        // Kotak warna persis hex dari web Tanaka.
        ctx.fillStyle = item.hex || "#adb5bd";
        ctx.fillRect(xWarna, y + TINGGI_BARIS / 2 - 13, 26, 26);
        ctx.strokeStyle = "#ced4da";
        ctx.lineWidth = 1;
        ctx.strokeRect(xWarna + 0.5, y + TINGGI_BARIS / 2 - 12.5, 25, 25);
        ctx.fillStyle = "#212529";
        ctx.fillText(item.kode, xWarna + 38, y + TINGGI_BARIS / 2 + 1);
      } else {
        ctx.fillStyle = "#6c757d";
        ctx.font = "italic 25px sans-serif";
        ctx.fillText(item.status || "Unknown", xWarna, y + TINGGI_BARIS / 2 + 1);
      }
    });

    // Garis tabel ala Bootstrap.
    const tinggiTabel = TINGGI_HEADER + isiKolom.length * TINGGI_BARIS;
    ctx.strokeStyle = "#dee2e6";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x0, y0, LEBAR_TABEL, tinggiTabel);
    ctx.beginPath();
    ctx.moveTo(x0 + LEBAR_BOSS, y0);
    ctx.lineTo(x0 + LEBAR_BOSS, y0 + tinggiTabel);
    ctx.moveTo(x0, y0 + TINGGI_HEADER);
    ctx.lineTo(x0 + LEBAR_TABEL, y0 + TINGGI_HEADER);
    for (let i = 1; i < isiKolom.length; i++) {
      const y = y0 + TINGGI_HEADER + i * TINGGI_BARIS;
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + LEBAR_TABEL, y);
    }
    ctx.stroke();
  });

  // Atribusi sumber (aturan situs Tanaka).
  ctx.fillStyle = "#6c757d";
  ctx.font = "23px sans-serif";
  ctx.fillText("Sumber: tanaka0.work — Colored Weapons Future Forecast", MARGIN, TINGGI - 28);

  return canvas.toBuffer("image/png");
}

/** Bagi daftar dye menjadi beberapa gambar PNG. */
export function renderSemuaGambarDye({ bulan, baris }) {
  const totalHalaman = Math.max(1, Math.ceil(baris.length / BARIS_PER_GAMBAR));
  const gambar = [];
  for (let i = 0; i < totalHalaman; i++) {
    gambar.push(
      renderGambarDye(baris.slice(i * BARIS_PER_GAMBAR, (i + 1) * BARIS_PER_GAMBAR), {
        bulan,
        halaman: i + 1,
        totalHalaman,
      }),
    );
  }
  return gambar;
}

function teksCadangan({ bulan, baris }) {
  const isi = baris
    .map((item, i) => {
      const nama = item.level ? `${item.nama} (Lv. ${item.level})` : item.nama;
      return `${i + 1}. ${nama} - ${item.kode || item.status || "Unknown"}`;
    })
    .join("\n");
  return `*DYE SENJATA TORAM — ${labelBulan(bulan)}*\n${isi}\n\nSumber: tanaka0.work`;
}

const BANTUAN_DYE = [
  "🎨 *Pencarian Dye Senjata Toram*",
  "",
  "• `.dye` — gambar tabel dye bulan berjalan",
  "• `.dye 202702` — gambar tabel dye Februari 2027",
  "• `.dye cari <nama boss>` — cari boss, mis. `.dye cari colon`",
  "• `.dye cari <kode warna>` — cari kode warna, mis. `.dye cari A39`",
  "• `.dye cari colon 202702` — cari pada bulan tertentu",
  "• Hasil banyak? Pilih lewat tombol list untuk detailnya.",
  "",
  "Sumber: tanaka0.work",
].join("\n");

const namaBoss = (item) => (item.level ? `${item.nama} (Lv. ${item.level})` : item.nama);
const labelWarna = (item) => item.kode || item.status || "Unknown";

/** Detail satu boss: gambar tabel kecil + teks, fallback teks saja. */
async function kirimDetailDye(conn, m, data, item) {
  const teks = [
    `🎨 *${namaBoss(item)}*`,
    `Warna dye ${labelBulan(data.bulan)}: *${labelWarna(item)}*`,
    "",
    "Sumber: tanaka0.work",
  ].join("\n");
  try {
    const gambar = renderGambarDye([item], { bulan: data.bulan });
    return await conn.sendMessage(
      m.chat,
      { image: gambar, caption: teks },
      { quoted: m },
    );
  } catch (err) {
    logWarn("dye:tombol", "Gambar detail dye gagal dikirim, memakai fallback teks.", { err });
    return sendText(conn, m.chat, teks, m);
  }
}

/**
 * Pencarian dye: cocokkan nama boss, kode warna (A39), atau status
 * (Hidden/Unknown). Hasil sedikit -> gambar tabel hasil saringan;
 * hasil banyak -> tombol list pola .item, ketuk = detail boss itu.
 */
async function cariDye(conn, m, query, bulan) {
  let data;
  try {
    data = await ambilDye(bulan);
  } catch (err) {
    logWarn("dye:ambil", "Gagal mengambil data dye dari Tanaka, mencoba server cadangan", { err });
    try {
      data = await ambilDyeCadangan();
    } catch (errCadangan) {
      logError("dye:ambil", "Gagal mengambil data dye dari Tanaka dan server cadangan", {
        err: errCadangan,
      });
      return m.reply(
        "❌ Gagal mengambil data dye. Situs sumber sedang tidak bisa diakses, silakan coba lagi beberapa saat lagi.",
      );
    }
  }

  const kata = query.toLowerCase();
  const hasil = data.baris
    .map((item, indeks) => ({ item, indeks }))
    .filter(
      ({ item }) =>
        item.nama.toLowerCase().includes(kata) ||
        (item.kode || "").toLowerCase() === kata ||
        (item.status || "").toLowerCase() === kata,
    );

  if (!hasil.length) {
    return sendText(
      conn,
      m.chat,
      `🎨 Dye _${query}_ tidak ditemukan pada ${labelBulan(data.bulan)}.\n` +
        "Coba periksa ejaannya, ketik sebagian nama boss-nya, atau kode warnanya, mis. `.dye cari A39`.",
      m,
    );
  }
  if (hasil.length === 1) return kirimDetailDye(conn, m, data, hasil[0].item);

  if (hasil.length <= 10) {
    const teks =
      `🎨 Ditemukan *${hasil.length}* dye untuk: _${query}_ (${labelBulan(data.bulan)})\n` +
      "Sumber: tanaka0.work";
    try {
      const gambar = renderGambarDye(
        hasil.map(({ item }) => item),
        { bulan: data.bulan },
      );
      return await conn.sendMessage(m.chat, { image: gambar, caption: teks }, { quoted: m });
    } catch (err) {
      logWarn("dye:gambar", "Gambar hasil pencarian dye gagal, memakai fallback teks.", { err });
      const daftar = hasil
        .map(({ item }, i) => `${i + 1}. *${namaBoss(item)}* — ${labelWarna(item)}`)
        .join("\n");
      return sendText(conn, m.chat, `${teks}\n\n${daftar}`, m);
    }
  }

  const tampil = hasil.slice(0, 30);
  return kirimListPencarian(conn, m, {
    scope: "dye",
    teks:
      headerDitemukan(
        "🎨",
        hasil.length > 30 ? "30+" : hasil.length,
        "dye",
        query,
      ) + `
(${labelBulan(data.bulan)} — Sumber: tanaka0.work)`,
    judulTombol: "Pilih Boss",
    judulSeksi: "Pilih boss",
    items: tampil.map(({ item, indeks }) => ({
      title: namaBoss(item),
      description: `Warna: ${labelWarna(item)}`,
      id: `.dye detail ${data.bulan || bulan || "-"} ${indeks}`,
    })),
    perintahFallback: ".dye cari <nama boss>",
  });
}

const handler = async (m, { conn, args }) => {
  const semuaArgumen = (args || []).map((a) => String(a).trim()).filter(Boolean);
  const argumen = String(args?.[0] || "").trim();

  if (/^(help|bantuan|cara|panduan)$/i.test(argumen)) {
    return sendText(conn, m.chat, BANTUAN_DYE, m);
  }

  // Detail satu boss dari tombol list: .dye detail <YYYYMM|-> <indeks>
  if (/^detail$/i.test(argumen)) {
    const bulanDetail = /^\d{6}$/.test(semuaArgumen[1] || "") ? semuaArgumen[1] : "";
    const indeks = Number(semuaArgumen[2]);
    if (!Number.isInteger(indeks) || indeks < 0) {
      return sendText(conn, m.chat, BANTUAN_DYE, m);
    }
    try {
      const data = await ambilDye(bulanDetail);
      const item = data.baris[indeks];
      if (!item) {
        return sendText(
          conn,
          m.chat,
          "Boss itu tidak ditemukan pada bulan tersebut. Coba cari pakai nama: `.dye cari <nama boss>`.",
          m,
        );
      }
      return kirimDetailDye(conn, m, data, item);
    } catch (err) {
      logError("dye:detail", "Gagal mengambil detail dye", { err });
      return m.reply(
        "❌ Gagal mengambil data dye. Situs sumber sedang tidak bisa diakses, silakan coba lagi beberapa saat lagi.",
      );
    }
  }

  // Pencarian: .dye cari <kata> [YYYYMM]
  if (/^(cari|search)$/i.test(argumen)) {
    let kata = semuaArgumen.slice(1);
    let bulanCari = "";
    const terakhir = kata[kata.length - 1] || "";
    if (/^\d{6}$/.test(terakhir)) {
      if (Number(terakhir.slice(4)) < 1 || Number(terakhir.slice(4)) > 12) {
        return m.reply(
          "Format bulan tidak valid. Pakai `.dye cari colon` atau `.dye cari colon 202702` untuk Februari 2027.",
        );
      }
      bulanCari = terakhir;
      kata = kata.slice(0, -1);
    }
    const query = kata.join(" ").trim();
    if (query.length < 2) {
      return sendText(
        conn,
        m.chat,
        "Nama boss/kode warnanya terlalu pendek. Ketik minimal 2 huruf, mis. `.dye cari colon`.",
        m,
      );
    }
    if (query.length > 80) {
      return sendText(conn, m.chat, "Kata pencarian terlalu panjang, maksimal 80 karakter.", m);
    }
    return cariDye(conn, m, query, bulanCari);
  }

  let bulan = "";
  if (argumen) {
    if (!/^\d{6}$/.test(argumen) || Number(argumen.slice(4)) < 1 || Number(argumen.slice(4)) > 12) {
      return m.reply(
        "Format bulan tidak valid. Pakai `.dye` untuk bulan ini, atau `.dye 202702` untuk Februari 2027.",
      );
    }
    bulan = argumen;
  }

  let data;
  try {
    data = await ambilDye(bulan);
  } catch (err) {
    logWarn("dye:ambil", "Gagal mengambil data dye dari Tanaka, mencoba server cadangan", { err });
    try {
      data = await ambilDyeCadangan();
      await conn.sendMessage(m.chat, { text: teksCadangan(data) }, { quoted: m });
      return;
    } catch (errCadangan) {
      logError("dye:ambil", "Gagal mengambil data dye dari Tanaka dan server cadangan", {
        err: errCadangan,
      });
      return m.reply(
        "❌ Gagal mengambil data dye. Situs sumber sedang tidak bisa diakses, silakan coba lagi beberapa saat lagi.",
      );
    }
  }

  try {
    const gambar = renderSemuaGambarDye(data);
    for (let i = 0; i < gambar.length; i++) {
      await conn.sendMessage(
        m.chat,
        {
          image: gambar[i],
          caption:
            `🎨 *Dye Senjata Toram — ${labelBulan(data.bulan)}*` +
            (gambar.length > 1 ? ` (${i + 1}/${gambar.length})` : "") +
            `\nSumber: tanaka0.work`,
        },
        { quoted: m },
      );
    }
  } catch (err) {
    logWarn("dye:gambar", "Gagal membuat/mengirim gambar dye, mengirim versi teks", { err });
    try {
      await conn.sendMessage(m.chat, { text: teksCadangan(data) }, { quoted: m });
    } catch (errTeks) {
      logError("dye:gambar", "Gagal mengirim dye versi gambar dan teks", { err: errTeks });
      await m.reply("❌ Gagal mengirim data dye. Silakan coba lagi beberapa saat lagi.");
    }
  }
};

handler.command = ["dye"];
handler.category = "Menu Toram";
handler.submenu = "Toram";

export default handler;
