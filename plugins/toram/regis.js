// Pencarian registlet Toram.
// .regis <nama>       cari; hasil banyak -> tombol list, ketuk = detail
// .regis              bantuan + daftar halaman pertama
// .regis list [hal]   daftar registlet per halaman (30 per halaman)
// .regis help         bantuan
// Data diambil sekali dari server Neura lalu di-cache 30 menit dan
// disaring lokal, jadi pencarian berikutnya cepat dan tidak membebani API.

import { sendText } from "../../src/config/message.js";
import { logError } from "../../src/lib/logger.js";
import {
  headerDitemukan,
  kirimListPencarian,
} from "../../src/lib/pencarian.js";

const REGIS_API_URL = "https://server.neurasama.my.id/etc/toram/regis";
const USER_AGENT = "basescript-regis/1.0 (bot WhatsApp; cache 30 menit)";
const TIMEOUT_MS = 15_000;
const CACHE_MS = 30 * 60 * 1000;
const PER_HALAMAN = 30;

let cache = null; // { waktu, data }

const normalisasi = (str) => (str || "").toLowerCase().replace(/\s+/g, " ").trim();

async function ambilSemua() {
  if (cache && Date.now() - cache.waktu < CACHE_MS) return cache.data;
  const kontrol = new AbortController();
  const timer = setTimeout(() => kontrol.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(REGIS_API_URL, {
      headers: { "user-agent": USER_AGENT, accept: "application/json" },
      signal: kontrol.signal,
    });
    if (!res.ok) throw new Error(`Server registlet merespons status ${res.status}`);
    const json = await res.json();
    const data = (Array.isArray(json?.data) ? json.data : []).filter((item) => item?.name);
    if (!data.length) throw new Error("Data registlet dari server kosong");
    cache = { waktu: Date.now(), data };
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function formatDetail(item) {
  const baris = [`📜 *${item.name}*`, ""];
  if (item.effect) baris.push("*Efek:*", String(item.effect).trim(), "");
  if (item.max_lv) baris.push(`*Level Maksimal:* ${item.max_lv}`);
  if (item.levels_studied) {
    baris.push(`*Level Karakter untuk Mempelajari:* ${item.levels_studied}`);
  }
  return baris.join("\n").trim();
}

const kirimList = (conn, m, { teks, judulSeksi, items }) =>
  kirimListPencarian(conn, m, {
    scope: "regis",
    teks,
    judulTombol: "Pilih Registlet",
    judulSeksi,
    items: items.map((item) => ({
      title: item.name,
      description: item.effect || `Lihat detail ${item.name}`,
      id: `.regis ${item.name}`,
    })),
    perintahFallback: ".regis <nama>",
  });

const BANTUAN = [
  "📜 *Pencarian Registlet Toram*",
  "",
  "• `.regis <nama>` — cari registlet, mis. `.regis max mp boost`",
  "• Ketik sebagian nama juga bisa, mis. `.regis max mp`",
  "• `.regis list` — daftar registlet halaman 1, `.regis list 2` halaman berikutnya",
  "• Hasil banyak? Pilih lewat tombol list untuk detailnya.",
].join("\n");

function daftarHalaman(conn, m, semua, halaman) {
  const totalHalaman = Math.max(1, Math.ceil(semua.length / PER_HALAMAN));
  if (halaman > totalHalaman) {
    return sendText(
      conn,
      m.chat,
      `Halaman ${halaman} tidak ada, daftar registlet hanya ${totalHalaman} halaman. Coba \`.regis list 1\`.`,
      m,
    );
  }
  const items = semua.slice((halaman - 1) * PER_HALAMAN, halaman * PER_HALAMAN);
  return kirimList(conn, m, {
    teks:
      `📜 *Daftar Registlet* — halaman ${halaman}/${totalHalaman} (${semua.length} registlet).\n` +
      "Pilih salah satu untuk detailnya." +
      (halaman < totalHalaman ? `\nHalaman berikutnya: \`.regis list ${halaman + 1}\`` : ""),
    judulSeksi: `Halaman ${halaman}`,
    items,
  });
}

function cari(conn, m, semua, query) {
  const kata = normalisasi(query);
  const persis = semua.filter((item) => normalisasi(item.name) === kata);
  if (persis.length === 1) return sendText(conn, m.chat, formatDetail(persis[0]), m);

  // Semua kata pencarian harus ada di nama, urut dari yang paling mirip.
  const kataKata = kata.split(" ");
  const hasil = semua
    .filter((item) => kataKata.every((k) => normalisasi(item.name).includes(k)))
    .sort((a, b) => {
      const skor = (item) =>
        (normalisasi(item.name).startsWith(kata) ? 0 : 1) * 1000 + item.name.length;
      return skor(a) - skor(b);
    });

  if (!hasil.length) {
    return sendText(
      conn,
      m.chat,
      `📜 Registlet _${query}_ tidak ditemukan.\nCoba periksa ejaannya atau ketik sebagian namanya saja, mis. \`.regis max mp\`.`,
      m,
    );
  }
  if (hasil.length === 1) return sendText(conn, m.chat, formatDetail(hasil[0]), m);

  return kirimList(conn, m, {
    teks: headerDitemukan(
      "📜",
      hasil.length > PER_HALAMAN ? `${PER_HALAMAN}+` : hasil.length,
      "registlet",
      query,
    ),
    judulSeksi: "Pilih registlet",
    items: hasil.slice(0, PER_HALAMAN),
  });
}

const handler = async (m, { conn, text }) => {
  const query = String(text || "").trim().replace(/\s+/g, " ");
  try {
    if (/^(help|bantuan|cara|panduan)$/i.test(query)) {
      return sendText(conn, m.chat, BANTUAN, m);
    }
    if (query && query.length < 2) {
      return sendText(conn, m.chat, "Nama registletnya terlalu pendek. Ketik minimal 2 huruf, mis. `.regis max mp`.", m);
    }
    if (query.length > 80) {
      return sendText(conn, m.chat, "Kata pencarian terlalu panjang, maksimal 80 karakter.", m);
    }

    const semua = await ambilSemua();
    if (!query) {
      await sendText(conn, m.chat, BANTUAN, m);
      return daftarHalaman(conn, m, semua, 1);
    }
    const cocokList = query.match(/^(?:list|daftar)(?:\s+(\d+))?$/i);
    if (cocokList) return daftarHalaman(conn, m, semua, Math.max(1, Number(cocokList[1] || 1)));
    return cari(conn, m, semua, query);
  } catch (err) {
    logError("regis", "Gagal memproses pencarian registlet", { err });
await sendText(conn, m.chat,
      "❌ Maaf, pencarian registlet gagal dijalankan. Silakan coba lagi beberapa saat lagi.", m);
  }
};

handler.command = "regis";
handler.alias = ["regist"];
handler.category = "Menu Toram";
handler.submenu = "Toram";

export default handler;
