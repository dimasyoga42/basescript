// Info event Toram Online — pengumuman terbaru dari situs resmi.
//
// Sumber data: scraping HTML publik id.toram.jp bagian /information/
// (tanpa API publik, tanpa login). robots.txt situs mengizinkan semua
// (User-agent: * / Allow: *). Scraping sopan: user-agent jelas,
// cache 30 menit, timeout 20 detik, berhenti dan beri tahu pengguna
// bila kena 429. Sumber situs resmi dicantumkan di setiap hasil.

import { config } from "../../config.js";
import { buildSelectButton, sendText } from "../../src/config/message.js";
import { logError, maskJid } from "../../src/lib/logger.js";

const BASIS = "https://id.toram.jp";
const USER_AGENT =
  "basescript-event/1.0 (bot WhatsApp; scraping sopan, cache 30 menit)";
const TIMEOUT_MS = 20_000;
const CACHE_MS = 30 * 60 * 1000;
const MAKS_TAMPIL = 10;

const KATEGORI = {
  event: "Event",
  maintenance: "Maintenance",
  update: "Update",
  important: "Penting",
  other: "Lainnya",
};

// sub-perintah pengguna -> type_code di situs resmi (+ saring kategori)
const SARINGAN = {
  "": { type: "all", label: "Pengumuman Terbaru" },
  semua: { type: "all", label: "Pengumuman Terbaru" },
  event: { type: "event", label: "Event Terbaru" },
  maintenance: { type: "update", label: "Maintenance Terbaru", hanya: "maintenance" },
  mt: { type: "update", label: "Maintenance Terbaru", hanya: "maintenance" },
  pemeliharaan: { type: "update", label: "Maintenance Terbaru", hanya: "maintenance" },
  update: { type: "update", label: "Update Terbaru" },
  penting: { type: "important", label: "Pengumuman Penting" },
  important: { type: "important", label: "Pengumuman Penting" },
};

const cache = new Map(); // kunci -> { waktu, data }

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

async function ambilHtml(url) {
  const kontrol = new AbortController();
  const timer = setTimeout(() => kontrol.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      signal: kontrol.signal,
    });
  } catch (err) {
    if (err.name === "AbortError")
      throw new Error("Situs resmi Toram kehabisan waktu saat diakses, coba lagi nanti ya.");
    throw new Error("Gagal mengakses situs resmi Toram, coba lagi nanti ya.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429)
    throw new Error(
      "Situs resmi Toram sedang membatasi permintaan (429). Tunggu beberapa saat lalu coba lagi ya.",
    );
  if (!res.ok)
    throw new Error(`Situs resmi Toram mengembalikan status ${res.status}, coba lagi nanti ya.`);
  return res.text();
}

async function ambilDenganCache(kunci, url, parse) {
  const tersimpan = cache.get(kunci);
  if (tersimpan && Date.now() - tersimpan.waktu < CACHE_MS) return tersimpan.data;
  const data = parse(await ambilHtml(url));
  cache.set(kunci, { waktu: Date.now(), data });
  return data;
}

/** Parse daftar pengumuman dari halaman /information/ situs resmi. */
export function parseDaftarPengumuman(html) {
  const daftar = [];
  const pola =
    /<a href="\/information\/detail\/\?information_id=(\d+)">([\s\S]*?)<\/a>/gi;
  for (const cocok of html.matchAll(pola)) {
    const [, id, isi] = cocok;
    const judul = bersihkanTeks(
      isi.match(/<p class="news_title[^"]*">([\s\S]*?)<\/p>/i)?.[1] || "",
    );
    if (!judul) continue;
    const tanggal =
      isi.match(/<time datetime="([\d-]+)"/i)?.[1] ||
      bersihkanTeks(isi.match(/<p class="time">([\s\S]*?)<\/p>/i)?.[1] || "");
    const ikon = isi.match(/icon_news_([a-z]+)\.png/i)?.[1]?.toLowerCase() || "other";
    daftar.push({
      id,
      judul,
      tanggal,
      kategori: KATEGORI[ikon] ? ikon : "other",
      url: `${BASIS}/information/detail/?information_id=${id}`,
    });
  }
  return daftar;
}

/** Parse isi satu pengumuman: judul, tanggal, periode, dan ringkasan. */
export function parseDetailPengumuman(html, id) {
  const judul = bersihkanTeks(
    html.match(/<h1 class="[^"]*news_title[^"]*">([\s\S]*?)<\/h1>/i)?.[1] || "",
  );
  const tanggal = html.match(/<p class="news_date[^"]*">\s*<time datetime="([\d-]+)"/i)?.[1] || "";

  // Isi pengumuman ada setelah judul, sebelum penutup useBox newsBox.
  const mulai = html.search(/<h1 class="[^"]*news_title[^"]*">/i);
  let isiHtml = mulai >= 0 ? html.slice(mulai) : html;
  const akhir = isiHtml.search(/Kembali ke atas|ft_copyright|class="footer/i);
  if (akhir > 0) isiHtml = isiHtml.slice(0, akhir);
  isiHtml = isiHtml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h\d|li|tr|div|table)>/gi, "\n");
  const baris = isiHtml
    .split("\n")
    .map((b) => bersihkanTeks(b))
    .filter((b) => b && b !== judul && !/^-->$/.test(b));

  // Baris periode/waktu penting ditarik ke atas ringkasan.
  const periode = baris.filter((b) =>
    /^(mulai|selesai|periode|waktu|jadwal)\b/i.test(b),
  );
  const ringkasan = baris
    .filter((b) => !periode.includes(b))
    .join("\n")
    .slice(0, 1100)
    .trim();

  return {
    id,
    judul,
    tanggal,
    periode: periode.slice(0, 4),
    ringkasan,
    url: `${BASIS}/information/detail/?information_id=${id}`,
  };
}

export async function ambilDaftar(type = "all") {
  return ambilDenganCache(
    `daftar:${type}`,
    `${BASIS}/information/?type_code=${type}`,
    parseDaftarPengumuman,
  );
}

export async function ambilDetail(id) {
  return ambilDenganCache(
    `detail:${id}`,
    `${BASIS}/information/detail/?information_id=${id}`,
    (html) => parseDetailPengumuman(html, id),
  );
}

// ---------- kirim tombol + fallback teks ----------
async function kirimPilihan(conn, m, { text, rows }) {
  try {
    return await conn.sendButton(m.chat, {
      text,
      footer: config.OwnerName,
      buttons: [buildSelectButton("Pilih Pengumuman", "Info Event Toram", rows)],
      bottom_sheet: true,
      bottom_name: "Info Event Toram",
    });
  } catch {
    const daftar = rows
      .map(
        (r, i) =>
          `${i + 1}. ${r.title}${r.description ? ` — ${r.description}` : ""}\n   Ketik: ${r.id}`,
      )
      .join("\n");
    return sendText(
      conn,
      m.chat,
      `${text}\n\n(Tombol tidak bisa ditampilkan, pilih dengan mengetik perintahnya ya)\n\n${daftar}`,
      m,
    );
  }
}

async function kirimDetail(conn, m, detail) {
  const baris = [
    `📢 *${detail.judul || "Pengumuman Toram Online"}*`,
    detail.tanggal ? `Tanggal: ${detail.tanggal}` : null,
    detail.periode.length ? `\n🗓️ *Periode*\n${detail.periode.join("\n")}` : null,
    detail.ringkasan ? `\n${detail.ringkasan}` : null,
    `\nSumber: situs resmi Toram Online (id.toram.jp)`,
  ].filter(Boolean);
  const text = baris.join("\n");
  const buttons = [
    {
      name: "quick_reply",
      buttonParamsJson: JSON.stringify({
        display_text: "Pengumuman Terbaru",
        id: ".event",
      }),
    },
    {
      name: "cta_url",
      buttonParamsJson: JSON.stringify({
        display_text: "Baca di Situs Resmi",
        url: detail.url,
      }),
    },
  ];
  try {
    return await conn.sendButton(m.chat, {
      text,
      footer: config.OwnerName,
      buttons,
      bottom_sheet: true,
      bottom_name: "Info Event Toram",
    });
  } catch {
    return sendText(conn, m.chat, `${text}\nBaca selengkapnya: ${detail.url}`, m);
  }
}

const handler = async (m, { conn, args }) => {
  const sub = String(args?.[0] || "").toLowerCase().trim();
  try {
    // .event detail <id> — dari tombol daftar / ketik manual
    if (sub === "detail" || /^\d+$/.test(sub)) {
      const id = sub === "detail" ? String(args?.[1] || "").trim() : sub;
      if (!/^\d+$/.test(id))
        return sendText(
          conn,
          m.chat,
          "Formatnya `.event detail <id>`, atau ketik `.event` lalu pilih pengumumannya dari tombol ya.",
          m,
        );
      const detail = await ambilDetail(id);
      if (!detail.judul)
        return sendText(
          conn,
          m.chat,
          "Pengumuman itu tidak ditemukan di situs resmi Toram. Ketik `.event` untuk daftar terbaru ya.",
          m,
        );
      return kirimDetail(conn, m, detail);
    }

    const saringan = SARINGAN[sub];
    if (!saringan)
      return sendText(
        conn,
        m.chat,
        [
          "Perintah info event Toram:",
          "• `.event` — pengumuman terbaru (event, maintenance, update)",
          "• `.event event` — event saja",
          "• `.event maintenance` — maintenance saja",
          "• `.event update` — update saja",
          "• `.event penting` — pengumuman penting",
        ].join("\n"),
        m,
      );

    let daftar = await ambilDaftar(saringan.type);
    if (saringan.hanya)
      daftar = daftar.filter(
        (d) =>
          d.kategori === saringan.hanya ||
          /maintenance|pemeliharaan/i.test(d.judul),
      );
    daftar = daftar.slice(0, MAKS_TAMPIL);
    if (!daftar.length)
      return sendText(
        conn,
        m.chat,
        `Belum ada ${saringan.label.toLowerCase()} yang terbaca dari situs resmi Toram. Coba lagi nanti ya.`,
        m,
      );

    const text =
      `📢 *${saringan.label} — Toram Online*\n` +
      `Ketuk satu pengumuman untuk ringkasannya.\n` +
      `Sumber: situs resmi Toram Online (id.toram.jp)`;
    return kirimPilihan(conn, m, {
      text,
      rows: daftar.map((d) => ({
        title: d.judul.slice(0, 60),
        description: [d.tanggal, KATEGORI[d.kategori]].filter(Boolean).join(" • "),
        id: `.event detail ${d.id}`,
      })),
    });
  } catch (err) {
    logError("event", "Gagal mengambil info event dari situs resmi Toram.", {
      err,
      context: {
        pengirim: maskJid(m.sender),
        chat: maskJid(m.chat),
        perintah: sub || "(daftar)",
      },
    });
    const pesan = /situs resmi Toram/i.test(err.message)
      ? `❌ ${err.message}`
      : "❌ Gagal mengambil info event dari situs resmi Toram. Coba lagi beberapa saat lagi ya.";
    await sendText(conn, m.chat, pesan, m).catch(() => {});
  }
};

handler.command = "event";
handler.alias = ["events", "infoevent"];
handler.category = "Menu Toram";
handler.submenu = "Toram";
export default handler;
