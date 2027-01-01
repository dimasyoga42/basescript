// Putar musik dari YouTube: cari lagu, pilih, kirim audionya.
//
// Pakai:
//   .play <judul lagu>          cari di YouTube, hasil muncul sebagai tombol
//   .play <judul lagu> langsung unduh hasil teratas tanpa memilih
//   .play id:<videoId>          unduh audio video tertentu (dari tombol)
//   .play <url youtube>         unduh audio dari tautan YouTube
// Alias: .p
//
// Mesin: yt-dlp lewat ytdlp-nodejs (sudah jadi dependency repo, sama
// seperti downloader .dl), tanpa API lama/API key. Pencarian memakai
// ytsearch YouTube. Batas ukuran bawaan 25 MB (env PLAY_MAX_MB),
// batas waktu env PLAY_TIMEOUT_MS (bawaan 180000 ms). Bila server di
// belakang proxy dengan sertifikat sendiri, set DL_NO_CHECK_CERT=1
// (sama seperti .dl).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../../config.js";
import { buildSelectButton, sendText } from "../../src/config/message.js";
import { logError, logInfo, maskJid } from "../../src/lib/logger.js";
import { ensureReady, ytdlp } from "../../src/lib/ytdl.js";

const MAX_MB = Number(process.env.PLAY_MAX_MB) > 0 ? Number(process.env.PLAY_MAX_MB) : 25;
const MAX_BYTES = MAX_MB * 1024 * 1024;
const TIMEOUT_MS =
  Number(process.env.PLAY_TIMEOUT_MS) > 0 ? Number(process.env.PLAY_TIMEOUT_MS) : 180_000;
const SEARCH_TIMEOUT_MS = 60_000;
const MAX_DURASI_DETIK = 15 * 60; // lagu wajar; yang lebih panjang ditolak jelas
const JUMLAH_HASIL = 5;
const TMP_DIR = path.join(os.tmpdir(), "basescript-play");
const NO_CHECK_CERT = process.env.DL_NO_CHECK_CERT === "1";

const MIME = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  opus: "audio/opus",
  ogg: "audio/ogg",
  webm: "audio/webm",
  wav: "audio/wav",
  aac: "audio/aac",
};

// Cache pencarian singkat: kata kunci -> { waktu, hasil[] }
const cacheCari = new Map();
const CACHE_MS = 5 * 60 * 1000;
// Metadata video dari hasil pencarian, untuk caption saat diunduh.
const metaVideo = new Map();

function formatDurasi(detik) {
  if (!Number.isFinite(detik) || detik <= 0) return "-";
  const d = Math.round(detik);
  const jam = Math.floor(d / 3600);
  const menit = Math.floor((d % 3600) / 60);
  const sisa = d % 60;
  const mm = jam ? String(menit).padStart(2, "0") : String(menit);
  return `${jam ? `${jam}:` : ""}${mm}:${String(sisa).padStart(2, "0")}`;
}

function formatMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function withTimeout(promise, ms, pesan) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(pesan)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** Ambil videoId dari ".play id:xxx" atau URL YouTube. Null bila bukan. */
export function ambilVideoId(teks) {
  const t = String(teks || "").trim();
  const mId = t.match(/^id:([A-Za-z0-9_-]{6,20})$/);
  if (mId) return mId[1];
  const mUrl = t.match(
    /(?:youtube\.com\/(?:watch\?[^ ]*v=|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/,
  );
  return mUrl ? mUrl[1] : null;
}

/** Cari lagu di YouTube lewat yt-dlp (ytsearch). Hasil ter-cache 5 menit. */
export async function cariLagu(query) {
  const kunci = query.toLowerCase();
  const cache = cacheCari.get(kunci);
  if (cache && Date.now() - cache.waktu < CACHE_MS) return cache.hasil;

  await ensureReady();
  const info = await withTimeout(
    ytdlp.getInfoAsync(`ytsearch${JUMLAH_HASIL}:${query}`, {
      flatPlaylist: true,
      noCheckCertificates: NO_CHECK_CERT,
    }),
    SEARCH_TIMEOUT_MS,
    "Pencarian di YouTube kehabisan waktu. Coba lagi beberapa saat lagi ya.",
  );
  const hasil = (info?.entries || [])
    .filter((e) => e?.id && e?.title)
    .map((e) => ({
      id: e.id,
      judul: String(e.title).trim(),
      channel: e.channel || e.uploader || "-",
      durasi: Number(e.duration) || 0,
      views: Number(e.view_count) || 0,
      url: `https://www.youtube.com/watch?v=${e.id}`,
    }));
  for (const h of hasil) metaVideo.set(h.id, h);
  cacheCari.set(kunci, { waktu: Date.now(), hasil });
  return hasil;
}

/** Unduh audio satu video YouTube ke Buffer (m4a/opus, maks MAX_MB). */
export async function unduhAudio(videoId) {
  await ensureReady();
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const base = path.join(TMP_DIR, randomUUID());
  const output = `${base}.%(ext)s`;
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  let infoDl = null;
  try {
    const result = await withTimeout(
      ytdlp.downloadAsync(url, {
        // Audio saja, utamakan m4a (paling cocok di WhatsApp), bitrate wajar.
        format: "ba[ext=m4a][abr<=160]/ba[abr<=160]/ba/b",
        output,
        noPlaylist: true,
        maxFilesize: `${MAX_MB}M`,
        noCheckCertificates: NO_CHECK_CERT,
        beforeDownload: (info) => {
          infoDl = info;
        },
      }),
      TIMEOUT_MS,
      `Unduhan audio kehabisan waktu (${Math.round(TIMEOUT_MS / 1000)} detik). Coba lagi nanti ya.`,
    );
    const filePath = (result?.filePaths || []).find((f) => fs.existsSync(f));
    if (!filePath) {
      throw new Error(
        `Audio tidak bisa diunduh (mungkin melewati batas ${MAX_MB} MB atau video tidak tersedia).`,
      );
    }
    const { size } = fs.statSync(filePath);
    if (size > MAX_BYTES) {
      throw new Error(
        `Hasil unduhan ${formatMB(size)}, melewati batas ${MAX_MB} MB untuk dikirim lewat WhatsApp. ` +
          "Coba lagu yang lebih pendek ya.",
      );
    }
    const ext = path.extname(filePath).slice(1).toLowerCase() || "m4a";
    const meta = metaVideo.get(videoId) || {};
    return {
      buffer: fs.readFileSync(filePath),
      ext,
      judul: infoDl?.title || meta.judul || "Lagu",
      channel: infoDl?.channel || infoDl?.uploader || meta.channel || "-",
      durasi: Number(infoDl?.duration) || meta.durasi || 0,
      url,
    };
  } finally {
    for (const f of fs.existsSync(TMP_DIR) ? fs.readdirSync(TMP_DIR) : []) {
      if (f.startsWith(path.basename(base))) fs.unlink(path.join(TMP_DIR, f), () => {});
    }
  }
}

function pesanGagal(err) {
  const msg = String(err?.message || err);
  if (/melewati batas|kehabisan waktu|tidak bisa diunduh/.test(msg)) return `❌ ${msg}`;
  if (/certificate|ssl/i.test(msg)) {
    return (
      "❌ Koneksi aman (SSL) ke YouTube gagal diverifikasi dari server bot. " +
      "Ini masalah jaringan server, bukan lagumu. Coba lagi nanti atau laporkan ke pemilik bot."
    );
  }
  if (/sign in|login|private|age|confirm your age|bot/i.test(msg)) {
    return (
      "❌ Video itu tidak bisa diambil audionya: kemungkinan butuh login, " +
      "dibatasi umur, atau YouTube sedang membatasi server bot. Coba lagu/versi lain ya."
    );
  }
  if (/unavailable|not found|removed|404/i.test(msg)) {
    return "❌ Video tidak ditemukan atau sudah dihapus di YouTube. Coba judul lain ya.";
  }
  return "❌ Gagal mengambil audio dari YouTube. Coba lagi beberapa saat lagi, atau pakai judul yang lebih spesifik.";
}

async function kirimPilihan(conn, m, query, hasil) {
  const rows = hasil.map((h) => ({
    title: h.judul.slice(0, 60),
    description: `${h.channel} • ${formatDurasi(h.durasi)}`.slice(0, 72),
    id: `.play id:${h.id}`,
  }));
  const text =
    `🎵 *Hasil pencarian:* ${query}\n\n` +
    "Pilih lagu yang mau diputar, audionya langsung dikirim.";
  try {
    return await conn.sendButton(m.chat, {
      text,
      footer: config.OwnerName,
      buttons: [buildSelectButton("Pilih Lagu", "Hasil YouTube", rows)],
      bottom_sheet: true,
      bottom_name: "Putar Musik",
    });
  } catch {
    const daftar = hasil
      .map(
        (h, i) =>
          `${i + 1}. ${h.judul}\n   ${h.channel} • ${formatDurasi(h.durasi)}\n   Ketik: .play id:${h.id}`,
      )
      .join("\n\n");
    return sendText(
      conn,
      m.chat,
      `${text}\n\n(Tombol tidak bisa ditampilkan, pilih dengan mengetik perintahnya ya)\n\n${daftar}`,
      m,
    );
  }
}

async function putarVideo(conn, m, videoId) {
  const meta = metaVideo.get(videoId);
  if (meta?.durasi > MAX_DURASI_DETIK) {
    return sendText(
      conn,
      m.chat,
      `❌ Lagu itu durasinya ${formatDurasi(meta.durasi)}, terlalu panjang ` +
        `(maks ${formatDurasi(MAX_DURASI_DETIK)}). Pilih versi yang lebih pendek ya.`,
      m,
    );
  }
  await sendText(
    conn,
    m.chat,
    `⏳ Mengunduh audio${meta ? ` *${meta.judul.slice(0, 80)}*` : ""} dari YouTube, mohon tunggu...`,
    m,
  );
  const { buffer, ext, judul, channel, durasi, url } = await unduhAudio(videoId);
  const namaBerkas =
    `${String(judul).replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "lagu"}.${ext}`;
  await conn.sendMessage(
    m.chat,
    { audio: buffer, mimetype: MIME[ext] || "audio/mp4", fileName: namaBerkas },
    { quoted: m },
  );
  await sendText(
    conn,
    m.chat,
    `🎵 *${String(judul).slice(0, 200)}*\n` +
      `Channel: ${channel} • Durasi: ${formatDurasi(durasi)} • Ukuran: ${formatMB(buffer.length)}\n` +
      `Sumber: ${url}`,
    m,
  );
  logInfo("play", `Audio terkirim (${formatMB(buffer.length)}).`, {
    context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
  });
}

const sedangBerjalan = new Set();

const handler = async (m, { conn, text }) => {
  const masukan = (text || "").trim();
  if (!masukan) {
    return sendText(
      conn,
      m.chat,
      "🎵 *Putar Musik YouTube*\n\n" +
        "Pakai: .play <judul lagu>\n" +
        "Contoh: .play multo cup of joe\n\n" +
        "Hasil pencarian muncul sebagai tombol, ketuk satu untuk " +
        "mengunduh dan mengirim audionya.\n" +
        "• .play <judul> langsung — unduh hasil teratas tanpa memilih\n" +
        "• .play <url youtube> — ambil audio dari tautan\n" +
        `Batas: durasi maks ${formatDurasi(MAX_DURASI_DETIK)}, ukuran maks ${MAX_MB} MB.`,
      m,
    );
  }

  const kunci = `${m.chat}:${m.sender}`;
  if (sedangBerjalan.has(kunci)) {
    return sendText(conn, m.chat, "⏳ Permintaan lagumu sebelumnya masih berjalan, tunggu selesai dulu ya.", m);
  }
  sedangBerjalan.add(kunci);
  try {
    const videoId = ambilVideoId(masukan);
    if (videoId) {
      await putarVideo(conn, m, videoId);
      return;
    }

    const langsung = /\blangsung$/i.test(masukan);
    const query = masukan.replace(/\blangsung$/i, "").trim();
    if (!query) {
      return sendText(conn, m.chat, "🎵 Tulis judul lagunya ya. Contoh: .play multo cup of joe", m);
    }

    const hasil = await cariLagu(query);
    if (!hasil.length) {
      return sendText(
        conn,
        m.chat,
        `❌ Tidak ada hasil di YouTube untuk "${query}". Coba judul yang lebih spesifik, mis. tambah nama penyanyinya.`,
        m,
      );
    }
    if (langsung || hasil.length === 1) {
      await putarVideo(conn, m, hasil[0].id);
      return;
    }
    await kirimPilihan(conn, m, query, hasil);
  } catch (err) {
    logError("play", "Gagal memutar lagu dari YouTube.", {
      err,
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
    });
    await sendText(conn, m.chat, pesanGagal(err), m).catch(() => {});
  } finally {
    sedangBerjalan.delete(kunci);
  }
};

handler.command = "play";
handler.alias = ["p"];
handler.category = "Menu Tools";
handler.submenu = "Downloader";
export default handler;
