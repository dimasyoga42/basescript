// Pencarian item Toram dari tabel Supabase `item_v2`.
// .item <nama>     cari; hasil banyak -> tombol list, ketuk = detail
// .item id:<id>    detail berdasarkan id (dipakai tombol list)
// .item help       bantuan
// Untuk cari berdasarkan stat pakai .itemfilter (itemfilter.js).
// Tampilan memakai helper bersama src/lib/pencarian.js agar seragam
// dengan pencarian xtal/registlet/dye.

import { sendText } from "../../src/config/message.js";
import { supa } from "../../src/config/supa.js";
import { logError } from "../../src/lib/logger.js";
import {
  headerDitemukan,
  kirimDetailPencarian,
  kirimListPencarian,
} from "../../src/lib/pencarian.js";

const KOLOM =
  "id, ItemName, Category, SellPrice, Process, Duration, Effects, ObtainedFrom, RecipeMaterials, Link";
const PER_HALAMAN = 30;

// Escape wildcard ilike agar % dan _ dari pengguna tidak jadi pola.
const escapeIlike = (str) => str.replace(/[%_\\]/g, (c) => `\\${c}`);

/** Pecah isi kolom (efek/resep/dll) jadi daftar baris rapi. */
const daftarBaris = (isi) =>
  String(isi || "")
    .split(/[\n;|]+/)
    .map((s) => s.trim())
    .filter((s) => s && !/^amount$/i.test(s));

const formatHarga = (harga) => {
  const angka = Number(String(harga ?? "").replace(/[^\d.-]/g, ""));
  if (!harga || !Number.isFinite(angka) || angka <= 0) return null;
  return `${angka.toLocaleString("id-ID")} spina`;
};

function formatDetail(item) {
  const baris = [
    `🎒 *${item.ItemName}*${item.Category ? ` (${item.Category})` : ""}`,
  ];
  const info = [
    formatHarga(item.SellPrice) ? `Harga jual: ${formatHarga(item.SellPrice)}` : null,
    item.Process ? `Process: ${item.Process}` : null,
    item.Duration ? `Durasi: ${item.Duration}` : null,
  ].filter(Boolean);
  if (info.length) baris.push("", ...info);

  const bagian = [
    ["Efek", item.Effects],
    ["Diperoleh dari", item.ObtainedFrom],
    ["Bahan resep", item.RecipeMaterials],
  ];
  for (const [judul, isi] of bagian) {
    const daftar = daftarBaris(isi);
    if (daftar.length) {
      baris.push("", `*${judul}:*`, ...daftar.map((b) => `• ${b}`));
    }
  }
  return baris.join("\n");
}

const kirimDetail = (conn, m, item) =>
  kirimDetailPencarian(conn, m, {
    scope: "item",
    teks: formatDetail(item),
    link: item.Link,
    labelLink: "Lihat di Coryn Club",
    bottomName: "Detail Item",
  });

const kirimPilihan = (conn, m, query, hasil) =>
  kirimListPencarian(conn, m, {
    scope: "item",
    teks: headerDitemukan(
      "🎒",
      hasil.length >= PER_HALAMAN ? `${PER_HALAMAN}+` : hasil.length,
      "item",
      query,
    ),
    judulTombol: "Pilih Item",
    judulSeksi: "Pilih item",
    items: hasil.map((item) => ({
      title: item.ItemName,
      description:
        [item.Category, formatHarga(item.SellPrice)].filter(Boolean).join(" • ") ||
        `Lihat detail ${item.ItemName}`,
      id: `.item id:${item.id}`,
    })),
    perintahFallback: ".item <nama>",
  });

const BANTUAN = [
  "🎒 *Pencarian Item Toram*",
  "",
  "• `.item <nama>` — cari item, mis. `.item ski gloves`",
  "• Ketik sebagian nama juga bisa, mis. `.item gloves`",
  "• Hasil banyak? Pilih lewat tombol list untuk detailnya.",
  "",
  "Mau cari berdasarkan stat? Ketik `.itemfilter`.",
].join("\n");

const handler = async (m, { conn }) => {
  try {
    const query = (m.text || "").trim().split(/\s+/).slice(1).join(" ").trim();

    if (!query || /^(help|bantuan|cara|panduan)$/i.test(query)) {
      return sendText(conn, m.chat, BANTUAN, m);
    }
    if (query.length < 2) {
      return sendText(conn, m.chat,
        "Nama itemnya terlalu pendek. Ketik minimal 2 huruf, mis. `.item gloves`.", m);
    }

    // Detail langsung berdasarkan id (dari tombol list).
    const cocokId = query.match(/^id:(\d+)$/i);
    if (cocokId) {
      const { data, error } = await supa
        .from("item_v2").select(KOLOM).eq("id", cocokId[1]).limit(1);
      if (error) throw error;
      if (!data?.length) {
        return sendText(conn, m.chat,
          "Item dengan id itu tidak ditemukan. Coba cari pakai nama: `.item <nama>`.", m);
      }
      return kirimDetail(conn, m, data[0]);
    }

    // Nama persis dulu, baru pencarian sebagian.
    const { data: persis, error: errPersis } = await supa
      .from("item_v2").select(KOLOM).ilike("ItemName", escapeIlike(query)).limit(PER_HALAMAN);
    if (errPersis) throw errPersis;
    if (persis?.length === 1) return kirimDetail(conn, m, persis[0]);
    if (persis?.length > 1) return kirimPilihan(conn, m, query, persis);

    const { data, error } = await supa
      .from("item_v2").select(KOLOM)
      .ilike("ItemName", `%${escapeIlike(query)}%`)
      .order("ItemName", { ascending: true })
      .limit(PER_HALAMAN);
    if (error) throw error;

    if (!data?.length) {
      return sendText(conn, m.chat,
        `🎒 Item _${query}_ tidak ditemukan.\n` +
        "Coba periksa ejaannya atau ketik sebagian namanya saja, mis. `.item gloves`.", m);
    }
    if (data.length === 1) return kirimDetail(conn, m, data[0]);
    return kirimPilihan(conn, m, query, data);
  } catch (err) {
    logError("item", "Gagal memproses pencarian item", { err });
    await sendText(conn, m.chat,
      "❌ Maaf, pencarian item gagal dijalankan. Silakan coba lagi beberapa saat lagi.", m);
  }
};

handler.command = "item";
handler.category = "Menu Toram";

export default handler;
