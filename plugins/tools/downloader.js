// Downloader universal: satu perintah untuk semua platform.
//
// Pakai: .dl <url>   (alias: .download)
// Platform terdeteksi otomatis dari URL: TikTok, Instagram, YouTube,
// Facebook, X/Twitter, Pinterest, URL media langsung (mp4/mp3/jpg/dll),
// dan situs lain yang didukung yt-dlp sebagai cadangan.
//
// Mesin unduh: ytdlp-nodejs (sudah jadi dependency, tanpa API key).
// Batas ukuran berkas bawaan 50 MB (atur lewat env DL_MAX_MB),
// batas waktu lewat env DL_TIMEOUT_MS (bawaan 180000 ms).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { sendText } from "../../src/config/message.js";
import { logError, logInfo, logWarn, maskJid } from "../../src/lib/logger.js";
import { ensureReady, ytdlp } from "../../src/lib/ytdl.js";

const MAX_MB = Number(process.env.DL_MAX_MB) > 0 ? Number(process.env.DL_MAX_MB) : 50;
const MAX_BYTES = MAX_MB * 1024 * 1024;
const TIMEOUT_MS =
  Number(process.env.DL_TIMEOUT_MS) > 0 ? Number(process.env.DL_TIMEOUT_MS) : 180_000;
const TMP_DIR = path.join(os.tmpdir(), "basescript-dl");
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const MEDIA_EXT = {
  mp4: "video", webm: "video", mov: "video", mkv: "video",
  mp3: "audio", m4a: "audio", ogg: "audio", wav: "audio", opus: "audio",
  jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image",
};
const MIME = {
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska",
  mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav", opus: "audio/opus",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
};

const PLATFORMS = [
  { id: "tiktok", label: "TikTok", hosts: ["tiktok.com"] },
  { id: "instagram", label: "Instagram", hosts: ["instagram.com", "instagr.am"] },
  { id: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be", "youtube-nocookie.com"] },
  { id: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.watch", "fb.com"] },
  { id: "x", label: "X/Twitter", hosts: ["x.com", "twitter.com"] },
  { id: "pinterest", label: "Pinterest", hosts: ["pinterest.com", "pin.it"], hostSuffix: ".pinterest." },
];

/** Deteksi platform dari URL. Mengembalikan { id, label, ext? }. */
export function detectPlatform(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return { id: "tidak-valid", label: "URL tidak valid" };
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  for (const p of PLATFORMS) {
    if (
      p.hosts.some((h) => host === h || host.endsWith(`.${h}`)) ||
      (p.hostSuffix && host.includes(p.hostSuffix))
    ) {
      return { id: p.id, label: p.label };
    }
  }
  const ext = path.extname(url.pathname).slice(1).toLowerCase();
  if (MEDIA_EXT[ext]) return { id: "media-langsung", label: "Media langsung", ext };
  return { id: "lainnya", label: "Situs lain (yt-dlp)" };
}

/** Tolak URL non-http(s) dan alamat lokal/privat (anti SSRF). */
export function validateUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, pesan: "URL-nya tidak valid. Contoh: .dl https://www.tiktok.com/@user/video/123" };
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    return { ok: false, pesan: "Hanya URL http:// atau https:// yang bisa diunduh." };
  }
  const host = url.hostname.toLowerCase();
  const privat =
    host === "localhost" ||
    host.endsWith(".local") ||
    host === "::1" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host) ||
    host === "0.0.0.0";
  if (privat) {
    return { ok: false, pesan: "URL alamat lokal/privat tidak boleh diunduh demi keamanan server bot." };
  }
  return { ok: true, url: url.toString() };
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

/** Unduh berkas media langsung ke Buffer, berhenti bila melewati batas. */
async function downloadDirect(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Server media menjawab HTTP ${res.status}.`);
    const declared = Number(res.headers.get("content-length") || 0);
    if (declared > MAX_BYTES) {
      throw new Error(
        `Berkasnya ${formatMB(declared)}, melewati batas ${MAX_MB} MB untuk dikirim lewat WhatsApp.`,
      );
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of res.body) {
      total += chunk.length;
      if (total > MAX_BYTES) {
        controller.abort();
        throw new Error(
          `Berkasnya melewati batas ${MAX_MB} MB untuk dikirim lewat WhatsApp, unduhan dihentikan.`,
        );
      }
      chunks.push(chunk);
    }
    const ext =
      path.extname(new URL(res.url || url).pathname).slice(1).toLowerCase() ||
      Object.keys(MIME).find((k) => MIME[k] === res.headers.get("content-type")?.split(";")[0]) ||
      "bin";
    return { buffer: Buffer.concat(chunks), ext, title: path.basename(new URL(url).pathname) || "media" };
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Unduhan kehabisan waktu (${Math.round(TIMEOUT_MS / 1000)} detik). Coba lagi nanti.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Cadangan untuk halaman gambar (Pinterest/Instagram): ambil og:video/og:image. */
async function downloadFromOgMeta(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Halaman menjawab HTTP ${res.status}.`);
    const html = (await res.text()).slice(0, 2_000_000);
    const pick = (prop) =>
      html.match(new RegExp(`<meta[^>]+property=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i"))?.[1] ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${prop}["']`, "i"))?.[1];
    const media = pick("og:video:secure_url") || pick("og:video") || pick("og:image");
    if (!media) throw new Error("Tidak ditemukan media (og:video/og:image) di halaman itu.");
    const title = pick("og:title")?.replace(/&amp;/g, "&");
    const hasil = await downloadDirect(media.replace(/&amp;/g, "&"));
    return { ...hasil, title: title || hasil.title };
  } finally {
    clearTimeout(timer);
  }
}

/** Unduh lewat yt-dlp ke berkas sementara, kembalikan Buffer + judul. */
async function downloadWithYtDlp(url, platform) {
  await ensureReady();
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const base = path.join(TMP_DIR, randomUUID());
  const output = `${base}.%(ext)s`;

  let title = "";
  try {
    // Coba 720p dulu; video panjang yang hasilnya melewati batas WA
    // diunduh ulang di kualitas lebih rendah (360p, lalu 240p).
    for (const height of [720, 360, 240]) {
      const result = await withTimeout(
        ytdlp.downloadAsync(url, {
          format: `bv*[height<=${height}]+ba/b[height<=${height}]/b`,
          output,
          noPlaylist: true,
          maxFilesize: `${MAX_MB}M`,
          mergeOutputFormat: "mp4",
          // Hanya bila server di belakang proxy dengan sertifikat sendiri.
          noCheckCertificates: process.env.DL_NO_CHECK_CERT === "1",
          beforeDownload: (info) => {
            title = info?.title || title;
          },
        }),
        TIMEOUT_MS,
        `Unduhan kehabisan waktu (${Math.round(TIMEOUT_MS / 1000)} detik). Coba lagi nanti.`,
      );
      const filePath = (result?.filePaths || []).find((f) => fs.existsSync(f));
      if (!filePath) throw new Error("yt-dlp selesai tanpa menghasilkan berkas media.");
      const { size } = fs.statSync(filePath);
      if (size > MAX_BYTES) {
        fs.unlinkSync(filePath);
        if (height === 240) {
          throw new Error(
            `Hasil unduhan ${formatMB(size)} walau di kualitas terendah, ` +
              `melewati batas ${MAX_MB} MB untuk dikirim lewat WhatsApp.`,
          );
        }
        logInfo(
          "downloader",
          `Hasil ${height}p ${formatMB(size)} melewati batas ${MAX_MB} MB, mencoba kualitas lebih rendah.`,
        );
        continue;
      }
      const ext = path.extname(filePath).slice(1).toLowerCase() || "mp4";
      return {
        buffer: fs.readFileSync(filePath),
        ext,
        title: title || result?.info?.[0]?.title || `Media ${platform.label}`,
      };
    }
    throw new Error("Unduhan gagal tanpa hasil.");
  } finally {
    for (const f of fs.readdirSync(TMP_DIR)) {
      if (f.startsWith(path.basename(base))) {
        fs.unlink(path.join(TMP_DIR, f), () => {});
      }
    }
  }
}

async function downloadMedia(url, platform) {
  if (platform.id === "media-langsung") return downloadDirect(url);
  try {
    return await downloadWithYtDlp(url, platform);
  } catch (err) {
    if (/melewati batas|kehabisan waktu/.test(err.message)) throw err;
    if (["pinterest", "instagram", "facebook"].includes(platform.id)) {
      logWarn(
        "downloader:cadangan",
        `yt-dlp gagal untuk ${platform.label}, mencoba cadangan og:video/og:image.`,
        { err },
      );
      return downloadFromOgMeta(url);
    }
    throw err;
  }
}

function pesanGagal(platform, err) {
  const msg = String(err?.message || err);
  if (/melewati batas|kehabisan waktu|HTTP \d+/.test(msg)) return `❌ ${msg}`;
  if (/certificate|ssl/i.test(msg)) {
    return (
      `❌ Koneksi aman (SSL) ke ${platform.label} gagal diverifikasi dari server bot. ` +
      `Ini masalah jaringan server, bukan tautanmu. Coba lagi nanti atau laporkan ke pemilik bot.`
    );
  }
  if (/login required|private|sign in|cookies|age[- ]restrict|confirm your age/i.test(msg)) {
    return (
      `❌ Media ${platform.label} itu tidak bisa diunduh: kemungkinan akun privat, ` +
      `butuh login, atau dibatasi umur. Bot hanya bisa mengunduh media publik.`
    );
  }
  if (/unsupported url|no video|not found|404|unavailable|removed/i.test(msg)) {
    return `❌ Media tidak ditemukan atau URL ${platform.label} tidak didukung. Periksa lagi tautannya ya.`;
  }
  return (
    `❌ Gagal mengunduh dari ${platform.label}. ` +
    `Pastikan tautannya benar dan medianya publik, lalu coba lagi beberapa saat lagi.`
  );
}

const sedangBerjalan = new Set();

const handler = async (m, { conn, text }) => {
  const rawUrl = (text || "").trim().split(/\s+/)[0] || "";
  if (!rawUrl) {
    return sendText(
      conn,
      m.chat,
      "📥 *Downloader Universal*\n\n" +
        "Pakai: .dl <url>\n" +
        "Contoh: .dl https://www.tiktok.com/@user/video/123\n\n" +
        "Platform: TikTok, Instagram, YouTube, Facebook, X/Twitter, " +
        "Pinterest, dan URL media langsung (mp4/mp3/jpg/png).\n" +
        `Batas ukuran: ${MAX_MB} MB.`,
      m,
    );
  }

  const valid = validateUrl(rawUrl);
  if (!valid.ok) return sendText(conn, m.chat, `❌ ${valid.pesan}`, m);

  const platform = detectPlatform(valid.url);
  const kunci = `${m.chat}:${m.sender}`;
  if (sedangBerjalan.has(kunci)) {
    return sendText(conn, m.chat, "⏳ Unduhanmu sebelumnya masih berjalan, tunggu selesai dulu ya.", m);
  }
  sedangBerjalan.add(kunci);

  try {
    await sendText(conn, m.chat, `⏳ Mengunduh dari ${platform.label}, mohon tunggu...`, m);
    const { buffer, ext, title } = await downloadMedia(valid.url, platform);
    const jenis = MEDIA_EXT[ext] || "document";
    const caption =
      `📥 *${String(title).slice(0, 200)}*\n` +
      `Platform: ${platform.label} • Ukuran: ${formatMB(buffer.length)}`;
    const namaBerkas = `${String(title).replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "media"}.${ext}`;

    if (jenis === "video") {
      await conn.sendMessage(
        m.chat,
        { video: buffer, mimetype: MIME[ext] || "video/mp4", fileName: namaBerkas, caption },
        { quoted: m },
      );
    } else if (jenis === "image") {
      await conn.sendMessage(m.chat, { image: buffer, caption }, { quoted: m });
    } else if (jenis === "audio") {
      await conn.sendMessage(
        m.chat,
        { audio: buffer, mimetype: MIME[ext] || "audio/mpeg", fileName: namaBerkas },
        { quoted: m },
      );
      await sendText(conn, m.chat, caption, m);
    } else {
      await conn.sendMessage(
        m.chat,
        { document: buffer, mimetype: MIME[ext] || "application/octet-stream", fileName: namaBerkas, caption },
        { quoted: m },
      );
    }
    logInfo("downloader", `Unduhan ${platform.label} terkirim (${formatMB(buffer.length)}).`, {
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
    });
  } catch (err) {
    logError("downloader", `Gagal mengunduh media ${platform.label}.`, {
      err,
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
    });
    await sendText(conn, m.chat, pesanGagal(platform, err), m).catch(() => {});
  } finally {
    sedangBerjalan.delete(kunci);
  }
};

handler.command = "dl";
handler.alias = ["download"];
handler.category = "Menu Tools";
handler.submenu = "Downloader";
export default handler;
