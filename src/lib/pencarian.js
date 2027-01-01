// Helper bersama tampilan pencarian (item, xtal, registlet, dye, dll)
// agar modelnya seragam: header hasil, tombol list ketuk detail,
// dan fallback daftar teks bernomor bila tombol gagal dikirim.

import { config } from "../../config.js";
import { buildSelectButton, sendText } from "../config/message.js";
import { logWarn } from "./logger.js";

/** Header hasil pencarian, contoh: 🎒 Ditemukan *2* item untuk: _gloves_ */
export const headerDitemukan = (emoji, jumlah, label, query) =>
  `${emoji} Ditemukan *${jumlah}* ${label} untuk: _${query}_\n` +
  "Pilih salah satu untuk detailnya.";

/**
 * Kirim tombol list hasil pencarian; bila tombol gagal, kirim daftar
 * teks bernomor. items: [{ title, description, id }] — id adalah
 * command berikutnya saat baris diketuk.
 */
export async function kirimListPencarian(
  conn, m,
  { scope = "pencarian", teks, judulTombol, judulSeksi, items, perintahFallback },
) {
  const rows = items.map((item) => ({
    title: String(item.title).slice(0, 60),
    description: String(item.description || `Lihat detail ${item.title}`).slice(0, 72),
    id: item.id,
  }));
  try {
    if (typeof conn.sendButton !== "function") throw new Error("sendButton tidak tersedia");
    return await conn.sendButton(m.chat, {
      text: teks,
      footer: config.OwnerName,
      buttons: [buildSelectButton(judulTombol, judulSeksi, rows)],
      bottom_sheet: true,
      bottom_name: judulTombol,
    });
  } catch (err) {
    logWarn(`${scope}:tombol`, "Gagal mengirim tombol list, mengirim daftar teks", { err });
    const daftar = items.map((item, i) => `${i + 1}. ${item.title}`).join("\n");
    const penutup = perintahFallback ? `\n\nKetik \`${perintahFallback}\` untuk detail.` : "";
    return sendText(conn, m.chat, `${teks}\n\n${daftar}${penutup}`, m);
  }
}

/**
 * Kirim detail hasil pencarian; tombol link (cta_url) bila ada,
 * fallback teks biasa dengan link di bawahnya.
 */
export async function kirimDetailPencarian(
  conn, m,
  { scope = "pencarian", teks, link, labelLink = "Lihat Selengkapnya", bottomName = "Detail" },
) {
  const url = /^https?:\/\//i.test(link || "") ? link : null;
  if (!url || typeof conn.sendButton !== "function") {
    return sendText(conn, m.chat, url ? `${teks}\n\n🔗 ${url}` : teks, m);
  }
  try {
    return await conn.sendButton(m.chat, {
      text: teks,
      footer: config.OwnerName,
      buttons: [
        {
          name: "cta_url",
          buttonParamsJson: JSON.stringify({ display_text: labelLink, url }),
        },
      ],
      bottom_sheet: true,
      bottom_name: bottomName,
    });
  } catch (err) {
    logWarn(`${scope}:tombol`, "Gagal mengirim tombol link, mengirim teks saja", { err });
    return sendText(conn, m.chat, `${teks}\n\n🔗 ${url}`, m);
  }
}
