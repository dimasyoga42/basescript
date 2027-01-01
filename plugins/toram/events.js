// Info event Toram Online — dua sumber:
//
// 1. Event Discord: daftar channel event pilihan Tracy, diambil lewat
//    API Neura (API yang sama dipakai .code):
//    https://neurapi.neurawiki.my.id/api/etc/code/<id>?limit=N
//    Ketuk satu event -> embed TERBARU dan TERLAMA dari channel itu,
//    dirapikan agar enak dibaca, plus gambar embed bila ada.
// 2. Pengumuman resmi: scraping HTML publik id.toram.jp /information/
//    (tanpa login; robots.txt mengizinkan semua).
//
// Keduanya sopan: user-agent jelas, cache 30 menit, timeout 20 detik,
// berhenti dan beri tahu pengguna bila kena 429.

import { config } from "../../config.js";
import { buildSelectButton, sendImage, sendText } from "../../src/config/message.js";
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


// ---------- event Discord (API Neura, sama seperti .code) ----------
const API_BASIS = "https://neurapi.neurawiki.my.id/api/etc/code";
const LIMIT_CHANNEL = 100; // total pesan per channel kecil; limit besar aman

// ID channel event dari Tracy + nama rapi (dari embed terbarunya).
// Kategori 591615605925478420 kosong di API, sengaja tidak dimasukkan.
export const CHANNEL_EVENT = [
  { id: "930089955408109598", slug: "tahun-baru", nama: "Event Tahun Baru", ket: "Year of the Rooster • Otoshidama • Hatsumode" },
  { id: "947809151508160512", slug: "sweets", nama: "Chapter 9: The Newest Sweets Pack a Punch! (Lv230)", ket: "Event Valentine" },
  { id: "1476943694484471979", slug: "snowball", nama: "Snowball Event", ket: "Snowball Fight" },
  { id: "1227864736457166879", slug: "baking", nama: "Chapter 9: Baking is Battle (Lv240)", ket: "Event Valentine" },
  { id: "969256208726900848", slug: "sakura", nama: "Chapter 11 Leafy Sakura Dog Picture Scroll", ket: "Event Sakura" },
  { id: "969245452207804426", slug: "golden-week", nama: "Golden Week", ket: "Event Golden Week" },
  { id: "985540444412837928", slug: "june-bride", nama: "June Bride Event", ket: "Event June Bride" },
  { id: "985540563774341130", slug: "rainy", nama: "Rainy Season Event", ket: "Event Musim Hujan" },
  { id: "1005507232382861382", slug: "papa", nama: "Papa's Greatest Treasure", ket: "Event Hari Ayah" },
  { id: "1423199308546838619", slug: "rabbit", nama: "Chapter 3: Hop Hop Rabbit Fighting Hard for Love", ket: "Event Paskah" },
  { id: "591963970852618251", slug: "moon", nama: "Chapter 11: The Moon That Awaits Dusk", ket: "Event Tsukimi" },
  { id: "923184876679741460", slug: "toys", nama: "Chapter 12: Memories of Toys on a Holy Night", ket: "Event Natal" },
  { id: "930075993354424400", slug: "megiston", nama: "Road of Megiston", ket: "Road of Megiston" },
];

export function cariChannel(kunci) {
  const k = String(kunci || "").toLowerCase().trim();
  return (
    CHANNEL_EVENT.find((c) => c.id === k || c.slug === k) ||
    CHANNEL_EVENT[Number(k) - 1] ||
    null
  );
}

/** Rapikan teks Discord agar enak dibaca di WhatsApp. */
export function rapikanTeksDiscord(teks, maks = 650) {
  let t = String(teks || "")
    .replace(/<@[!&]?\d+>/g, "")
    .replace(/<#\d+>/g, "")
    .replace(/<a?:\w+:\d+>/g, "")
    .replace(/:[a-z0-9_]+:/gi, "")
    .replace(/\[([^\]]+)\]\(<([^>]+)>\)/g, "$1: $2")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, "$1: $2")
    .replace(/\*\*\*([^*]+)\*\*\*/g, "*$1*")
    .replace(/\*\*([^*]+)\*\*/g, "*$1*")
    .replace(/__([^_]+)__/g, "*$1*")
    .replace(/~~([^~]+)~~/g, "~$1~")
    .replace(/`{1,3}/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (t.length > maks) t = `${t.slice(0, maks).trimEnd()}…`;
  return t;
}

export function formatTanggal(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d) + " WIB";
}

/** Ambil semua pesan channel (terbaru dulu), dengan cache 30 menit. */
export async function ambilChannel(id) {
  const kunci = `channel:${id}`;
  const tersimpan = cache.get(kunci);
  if (tersimpan && Date.now() - tersimpan.waktu < CACHE_MS) return tersimpan.data;
  const kontrol = new AbortController();
  const timer = setTimeout(() => kontrol.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${API_BASIS}/${id}?limit=${LIMIT_CHANNEL}`, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      signal: kontrol.signal,
    });
  } catch (err) {
    if (err.name === "AbortError")
      throw new Error("API event Discord kehabisan waktu saat diakses, coba lagi nanti ya.");
    throw new Error("Gagal mengakses API event Discord, coba lagi nanti ya.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429)
    throw new Error("API event Discord sedang membatasi permintaan (429). Tunggu beberapa saat lalu coba lagi ya.");
  if (!res.ok)
    throw new Error(`API event Discord mengembalikan status ${res.status}, coba lagi nanti ya.`);
  const json = await res.json().catch(() => null);
  const pesan = (Array.isArray(json?.data) ? json.data : [])
    .filter((m) => m && (m.embeds?.length || m.content || m.attachments?.length))
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  cache.set(kunci, { waktu: Date.now(), data: pesan });
  return pesan;
}

/** Satu pesan Discord -> blok teks rapi + gambar embed pertama. */
export function formatPesan(pesan, label) {
  const baris = [`${label}`, `🗓️ ${formatTanggal(pesan.timestamp)}`];
  const isi = rapikanTeksDiscord(pesan.content, 500);
  if (isi) baris.push(isi);
  let gambar = pesan.attachments?.[0]?.url || null;
  for (const e of pesan.embeds || []) {
    if (!gambar) gambar = e.image?.url || e.thumbnail?.url || null;
    const judul = rapikanTeksDiscord(e.title, 160);
    const deskripsi = rapikanTeksDiscord(e.description, 650);
    const footer = rapikanTeksDiscord(e.footer?.text, 300);
    if (judul) baris.push(`\n📌 *${judul}*`);
    if (deskripsi) baris.push(deskripsi);
    for (const f of e.fields || []) {
      const nama = rapikanTeksDiscord(f.name, 120);
      const nilai = rapikanTeksDiscord(f.value, 400);
      if (nama || nilai) baris.push(`*${nama}:* ${nilai}`);
    }
    if (footer) baris.push(`_${footer}_`);
  }
  return { teks: baris.join("\n"), gambar };
}

function judulPesan(pesan) {
  const judul = (pesan.embeds || []).map((e) => e.title).find(Boolean);
  return rapikanTeksDiscord(judul || pesan.content || "(tanpa judul)", 60) || "(tanpa judul)";
}

// ---------- kirim tombol + fallback teks ----------
async function kirimPilihan(conn, m, { text, rows, tombol = "Pilih Pengumuman" }) {
  try {
    return await conn.sendButton(m.chat, {
      text,
      footer: config.OwnerName,
      buttons: [buildSelectButton(tombol, "Info Event Toram", rows)],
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
        id: ".event resmi",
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

async function kirimDaftarEventDiscord(conn, m) {
  const rows = CHANNEL_EVENT.map((c) => ({
    title: c.nama.slice(0, 60),
    description: c.ket,
    id: `.event channel ${c.id}`,
  }));
  rows.push({
    title: "📢 Pengumuman Resmi Toram",
    description: "Event, maintenance, update dari id.toram.jp",
    id: ".event resmi",
  });
  return kirimPilihan(conn, m, {
    text:
      "🎉 *Info Event Toram Online*\n" +
      "Ketuk satu event untuk melihat embed *terbaru* dan *terlama*-nya.\n" +
      "Paling bawah ada pengumuman resmi dari situs Toram.",
    rows,
    tombol: "Pilih Event",
  });
}

async function kirimChannel(conn, m, channel, mode, indeks) {
  const pesan = await ambilChannel(channel.id);
  if (!pesan.length)
    return sendText(conn, m.chat, `Belum ada embed event yang terbaca untuk *${channel.nama}*. Coba lagi nanti ya.`, m);

  // .event channel <id> semua — daftar semua pesan, terbaru dulu
  if (mode === "semua") {
    return kirimPilihan(conn, m, {
      text: `🎉 *${channel.nama}*\nSemua embed (${pesan.length} pesan), terbaru dulu. Ketuk satu untuk isinya.`,
      rows: pesan.slice(0, 30).map((ps, i) => ({
        title: judulPesan(ps),
        description: formatTanggal(ps.timestamp),
        id: `.event channel ${channel.id} pesan ${i}`,
      })),
      tombol: "Pilih Embed",
    });
  }

  const terpilih =
    mode === "pesan"
      ? [{ ps: pesan[indeks], label: `📌 *Embed ke-${indeks + 1} dari ${pesan.length} (terbaru dulu)*` }].filter((x) => x.ps)
      : pesan.length === 1
        ? [{ ps: pesan[0], label: "🆕 *Embed Terbaru (satu-satunya)*" }]
        : [
            { ps: pesan[0], label: "🆕 *Embed Terbaru*" },
            { ps: pesan[pesan.length - 1], label: "🕰️ *Embed Terlama*" },
          ];
  if (!terpilih.length)
    return sendText(conn, m.chat, `Embed itu tidak ditemukan. Ketik \`.event channel ${channel.id} semua\` untuk daftarnya ya.`, m);

  const blok = terpilih.map(({ ps, label }) => formatPesan(ps, label));
  let text = `🎉 *${channel.nama}*\n\n${blok.map((b) => b.teks).join("\n\n——————————\n\n")}`;
  if (text.length > 3800) text = `${text.slice(0, 3800).trimEnd()}…\n(teks dipotong, ketuk "Lihat Semua Embed" untuk per embed)`;
  text += `\n\nTotal ${pesan.length} pesan di channel ini. Sumber: Discord lewat API Neura.`;

  const buttons = [
    { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "Lihat Semua Embed", id: `.event channel ${channel.id} semua` }) },
    { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "Daftar Event", id: ".event" }) },
  ];
  try {
    await conn.sendButton(m.chat, { text, footer: config.OwnerName, buttons, bottom_sheet: true, bottom_name: "Info Event Toram" });
  } catch {
    await sendText(conn, m.chat, `${text}\n\nLihat semua: .event channel ${channel.id} semua\nDaftar event: .event`, m);
  }
  // Gambar embed terbaru (dan terlama bila beda) menyusul.
  const gambarTerkirim = new Set();
  for (const [i, b] of blok.entries()) {
    if (!b.gambar || gambarTerkirim.has(b.gambar)) continue;
    gambarTerkirim.add(b.gambar);
    const label = terpilih.length > 1 ? (i === 0 ? "terbaru" : "terlama") : "event";
    await sendImage(conn, m.chat, b.gambar, `Gambar embed ${label} — ${channel.nama}`, m).catch(() => {});
  }
}

async function kirimResmi(conn, m, args) {
  const sub = String(args?.[0] || "").toLowerCase().trim();
  if (sub === "detail" || /^\d+$/.test(sub)) {
    const id = sub === "detail" ? String(args?.[1] || "").trim() : sub;
    if (!/^\d+$/.test(id))
      return sendText(conn, m.chat, "Formatnya `.event resmi detail <id>`, atau ketik `.event resmi` lalu pilih pengumumannya dari tombol ya.", m);
    const detail = await ambilDetail(id);
    if (!detail.judul)
      return sendText(conn, m.chat, "Pengumuman itu tidak ditemukan di situs resmi Toram. Ketik `.event resmi` untuk daftar terbaru ya.", m);
    return kirimDetail(conn, m, detail);
  }
  const saringan = SARINGAN[sub];
  if (!saringan)
    return sendText(conn, m.chat, [
      "Perintah info event Toram:",
      "• `.event` — daftar event Discord (embed terbaru + terlama)",
      "• `.event resmi` — pengumuman terbaru situs resmi",
      "• `.event maintenance` — maintenance saja",
      "• `.event update` — update saja",
      "• `.event penting` — pengumuman penting",
    ].join("\n"), m);
  let daftar = await ambilDaftar(saringan.type);
  if (saringan.hanya)
    daftar = daftar.filter((d) => d.kategori === saringan.hanya || /maintenance|pemeliharaan/i.test(d.judul));
  daftar = daftar.slice(0, MAKS_TAMPIL);
  if (!daftar.length)
    return sendText(conn, m.chat, `Belum ada ${saringan.label.toLowerCase()} yang terbaca dari situs resmi Toram. Coba lagi nanti ya.`, m);
  const text =
    `📢 *${saringan.label} — Toram Online*\n` +
    `Ketuk satu pengumuman untuk ringkasannya.\n` +
    `Sumber: situs resmi Toram Online (id.toram.jp)`;
  return kirimPilihan(conn, m, {
    text,
    rows: daftar.map((d) => ({
      title: d.judul.slice(0, 60),
      description: [d.tanggal, KATEGORI[d.kategori]].filter(Boolean).join(" • "),
      id: `.event resmi detail ${d.id}`,
    })),
  });
}

const handler = async (m, { conn, args }) => {
  const sub = String(args?.[0] || "").toLowerCase().trim();
  try {
    // .event — daftar event Discord + pengumuman resmi
    if (!sub) return kirimDaftarEventDiscord(conn, m);

    // .event channel <id|slug|nomor> [semua|pesan <indeks>]
    if (sub === "channel" || sub === "discord") {
      const channel = cariChannel(args?.[1]);
      if (!channel) return kirimDaftarEventDiscord(conn, m);
      const mode = String(args?.[2] || "").toLowerCase().trim();
      return kirimChannel(conn, m, channel, mode, Number(args?.[3] || 0));
    }
    // .event <slug|nomor> — jalan pintas, mis. .event snowball / .event 3
    const channelLangsung = cariChannel(sub);
    if (channelLangsung && !SARINGAN[sub] && sub !== "detail")
      return kirimChannel(conn, m, channelLangsung, "", 0);

    // .event resmi [...] dan saringan lama .event maintenance/update/dll
    if (sub === "resmi" || sub === "official") return kirimResmi(conn, m, args.slice(1));
    return kirimResmi(conn, m, args);
  } catch (err) {
    logError("event", "Gagal mengambil info event Toram.", {
      err,
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat), perintah: sub || "(daftar)" },
    });
    const pesan = /API event Discord|situs resmi Toram/i.test(err.message)
      ? `❌ ${err.message}`
      : "❌ Gagal mengambil info event Toram. Coba lagi beberapa saat lagi ya.";
    await sendText(conn, m.chat, pesan, m).catch(() => {});
  }
};

handler.command = "event";
handler.alias = ["events", "infoevent"];
handler.category = "Menu Toram";
handler.submenu = "Toram";
export default handler;
