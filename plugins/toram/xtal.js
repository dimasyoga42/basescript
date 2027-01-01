// Pencarian crysta (xtal) dari tabel Supabase `xtal`.
// .xtal <nama>        cari; hasil banyak -> tombol list, ketuk = detail
// .xtal               bantuan + daftar halaman pertama
// .xtal list [hal]    daftar crysta per halaman (30 per halaman)
// .xtal help          bantuan
// Untuk cari berdasarkan stat pakai .statsxtal (statxtall.js).

import { sendText } from "../../src/config/message.js";
import { supa } from "../../src/config/supa.js";
import { logError } from "../../src/lib/logger.js";
import {
  headerDitemukan,
  kirimListPencarian,
} from "../../src/lib/pencarian.js";

const PER_HALAMAN = 30;
const CACHE_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 15_000;
const cache = new Map(); // kunci -> { waktu, data }

const normalisasi = (str) => (str || "").toLowerCase().replace(/\s+/g, " ").trim();
// Escape wildcard ilike agar % dan _ dari pengguna tidak jadi pola.
const escapeIlike = (str) => str.replace(/[%_\\]/g, (c) => `\\${c}`);

function denganTimeout(promise, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Permintaan ${label} kehabisan waktu`)), TIMEOUT_MS),
    ),
  ]);
}

async function ambilCache(kunci, ambil) {
  const tersimpan = cache.get(kunci);
  if (tersimpan && Date.now() - tersimpan.waktu < CACHE_MS) return tersimpan.data;
  const data = await ambil();
  cache.set(kunci, { waktu: Date.now(), data });
  return data;
}

const parseRute = (route) =>
  !route || typeof route !== "string"
    ? []
    : route.split(/\s*->\s*/).map((r) => r.trim()).filter(Boolean);

function gabungRute(item) {
  const terlihat = new Set([normalisasi(item.name)]);
  const hasil = [];
  for (const nama of [...parseRute(item.max_upgrade_route), ...parseRute(item.upgrade_route)]) {
    const kunci = normalisasi(nama);
    if (!terlihat.has(kunci)) {
      terlihat.add(kunci);
      hasil.push(nama);
    }
  }
  return hasil;
}

function formatDetail(item) {
  const stats = String(item.stats || "-")
    .split(/\n|;/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => `• ${s}`)
    .join("\n");
  const baris = [
    `💎 *${item.name}*${item.type ? ` (${item.type})` : ""}`,
    "",
    "*Efek:*",
    stats || "-",
  ];
  if (item.upgrade_route) baris.push("", "*Rute Upgrade:*", item.upgrade_route);
  if (item.max_upgrade_route && item.max_upgrade_route !== item.upgrade_route) {
    baris.push("", "*Rute Upgrade Maksimal:*", item.max_upgrade_route);
  }
  return baris.join("\n");
}

const kirimList = (conn, m, { teks, judulSeksi, items }) =>
  kirimListPencarian(conn, m, {
    scope: "xtal",
    teks,
    judulTombol: "Pilih Xtal",
    judulSeksi,
    items: items.map((item) => ({
      title: item.name,
      description: item.type ? `Tipe: ${item.type}` : `Lihat detail ${item.name}`,
      id: `.xtal ${item.name}`,
    })),
    perintahFallback: ".xtal <nama>",
  });

async function kirimDetail(conn, m, item) {
  const teks = formatDetail(item);
  const rute = gabungRute(item);
  if (!rute.length) return sendText(conn, m.chat, teks, m);
  return kirimListPencarian(conn, m, {
    scope: "xtal",
    teks: `${teks}

Pilih crysta pada rute upgrade-nya untuk detailnya.`,
    judulTombol: "Pilih Xtal",
    judulSeksi: "Rute upgrade",
    items: rute.slice(0, PER_HALAMAN).map((nama) => ({
      title: nama,
      description: `Lihat detail ${nama}`,
      id: `.xtal ${nama}`,
    })),
    perintahFallback: ".xtal <nama>",
  });
}

const BANTUAN = [
  "💎 *Pencarian Crysta (Xtal) Toram*",
  "",
  "• `.xtal <nama>` — cari crysta, mis. `.xtal megiston`",
  "• Ketik sebagian nama juga bisa, mis. `.xtal megis`",
  "• `.xtal list` — daftar crysta halaman 1, `.xtal list 2` halaman berikutnya",
  "• Hasil banyak? Pilih lewat tombol list untuk detailnya.",
  "",
  "Mau cari berdasarkan stat? Ketik `.statsxtal`.",
].join("\n");

async function daftarHalaman(conn, m, halaman) {
  const dari = (halaman - 1) * PER_HALAMAN;
  const { data, error, count } = await denganTimeout(
    (async () =>
      supa
      .from("xtal")
      .select("name, type", { count: "exact" })
      .order("name", { ascending: true })
        .range(dari, dari + PER_HALAMAN - 1))(),
    "daftar xtal",
  );
  if (error) throw error;
  if (!data?.length) {
    return sendText(
      conn,
      m.chat,
      `Halaman ${halaman} kosong. Coba halaman yang lebih kecil, mis. \`.xtal list 1\`.`,
      m,
    );
  }
  const totalHalaman = count ? Math.ceil(count / PER_HALAMAN) : halaman;
  return kirimList(conn, m, {
    teks:
      `💎 *Daftar Crysta* — halaman ${halaman}/${totalHalaman}` +
      (count ? ` (${count} crysta)` : "") +
      "\nPilih salah satu untuk detailnya." +
      (halaman < totalHalaman ? `\nHalaman berikutnya: \`.xtal list ${halaman + 1}\`` : ""),
    judulSeksi: `Halaman ${halaman}`,
    items: data,
  });
}

async function cari(conn, m, query) {
  const hasil = await ambilCache(`cari:${normalisasi(query)}`, async () => {
    const pola = escapeIlike(query);
    const { data, error } = await denganTimeout(
      (async () =>
        supa
        .from("xtal")
        .select("name, type, upgrade_route, stats, max_upgrade_route")
        .ilike("name", `%${pola}%`)
        .order("name", { ascending: true })
          .limit(PER_HALAMAN + 1))(),
      "pencarian xtal",
    );
    if (error) throw error;
    return data || [];
  });

  if (!hasil.length) {
    return sendText(
      conn,
      m.chat,
      `💎 Crysta _${query}_ tidak ditemukan.\nCoba periksa ejaannya atau ketik sebagian namanya saja, mis. \`.xtal megis\`.`,
      m,
    );
  }

  const persis = hasil.filter((item) => normalisasi(item.name) === normalisasi(query));
  if (persis.length === 1) return kirimDetail(conn, m, persis[0]);
  if (hasil.length === 1) return kirimDetail(conn, m, hasil[0]);

  const tampil = hasil.slice(0, PER_HALAMAN);
  return kirimList(conn, m, {
    teks: headerDitemukan(
      "💎",
      hasil.length > PER_HALAMAN ? `${PER_HALAMAN}+` : hasil.length,
      "crysta",
      query,
    ),
    judulSeksi: "Pilih crysta",
    items: tampil,
  });
}

const handler = async (m, { conn }) => {
  const query = (m.text || "").trim().split(/\s+/).slice(1).join(" ").trim();
  try {
    if (!query || /^(help|bantuan|cara|panduan)$/i.test(query)) {
      await sendText(conn, m.chat, BANTUAN, m);
      if (!query) return await daftarHalaman(conn, m, 1);
      return;
    }
    const cocokList = query.match(/^(?:list|daftar)(?:\s+(\d+))?$/i);
    if (cocokList) {
      const halaman = Math.max(1, Number(cocokList[1] || 1));
      return await daftarHalaman(conn, m, halaman);
    }
    if (query.length < 2) {
      return sendText(conn, m.chat, "Nama crystanya terlalu pendek. Ketik minimal 2 huruf, mis. `.xtal megis`.", m);
    }
    if (query.length > 80) {
      return sendText(conn, m.chat, "Kata pencarian terlalu panjang, maksimal 80 karakter.", m);
    }
    return await cari(conn, m, query);
  } catch (err) {
    logError("xtal", "Gagal memproses pencarian crysta", { err });
await sendText(conn, m.chat,
      "❌ Maaf, pencarian crysta gagal dijalankan. Silakan coba lagi beberapa saat lagi.", m);
  }
};

handler.command = "xtall";
handler.alias = ["xtal"];
handler.category = "Menu Toram";

export default handler;
