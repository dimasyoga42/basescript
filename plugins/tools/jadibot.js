// Fitur jadibot: ambil kode pairing untuk menghubungkan nomor WhatsApp
// pengguna sebagai bot (multi-device), sesi tersimpan terpisah di
// folder sessions/jadibot/<nomor>/ (lihat src/lib/jadibot.js).
//
//   .jadibot <nomor>   buat kode pairing (tanpa nomor = nomor pengirim)
//   .stopjadibot [nomor] / .deljadibot [nomor]   putus sesi sendiri
//   .listjadibot       lihat jadibot yang aktif

import { sendText } from "../../src/config/message.js";
import {
  normalizePhoneNumber,
  startJadibot,
  stopJadibot,
  listJadibots,
  maskPhoneNumber,
} from "../../src/lib/jadibot.js";
import { logError, maskJid } from "../../src/lib/logger.js";

const senderNumber = (m) => String(m.sender || "").split("@")[0].split(":")[0];

const usageText = () =>
  [
    "🤖 *Jadibot — hubungkan nomormu jadi bot*",
    "",
    "Cara pakai:",
    "• `.jadibot 6281234567890` — buat kode pairing untuk nomor itu",
    "• `.jadibot` — buat kode pairing untuk nomormu sendiri",
    "• `.stopjadibot` — putus jadibot milikmu",
    "• `.listjadibot` — lihat jadibot yang aktif",
    "",
    "Setelah kode muncul, buka WhatsApp di HP nomor tersebut:",
    "Pengaturan → Perangkat tertaut → Tautkan perangkat →",
    "Tautkan dengan nomor telepon, lalu masukkan kodenya.",
    "",
    "Kode hanya berlaku beberapa menit, jadi segera masukkan ya.",
    "Demi keamanan, perintah ini hanya bisa dipakai di chat pribadi.",
  ].join("\n");

const statusLabel = (status) =>
  ({
    open: "🟢 terhubung",
    connecting: "🟡 menyambung ulang",
    pairing: "🟠 menunggu kode pairing dimasukkan",
  })[status] || status;

const handler = async (m, { conn, args, command }) => {
  // Jadibot tidak boleh membuat jadibot lagi; pakai bot utama.
  if (conn.isJadibot) {
    return sendText(
      conn,
      m.chat,
      "Perintah jadibot hanya bisa dipakai di bot utama, bukan di bot jadibot.",
      m,
    );
  }

  try {
    if (command === "listjadibot" || command === "listjadi") {
      const list = listJadibots();
      if (!list.length) {
        return sendText(conn, m.chat, "Belum ada jadibot yang aktif. Buat dengan `.jadibot <nomor>`.", m);
      }
      const lines = list.map((item, i) => {
        const mine = item.ownerJid === m.sender ? " (milikmu)" : "";
        return `${i + 1}. ${item.maskedNumber} — ${statusLabel(item.status)}${mine}`;
      });
      return sendText(conn, m.chat, `🤖 *Jadibot aktif (${list.length})*\n\n${lines.join("\n")}`, m);
    }

    if (command === "stopjadibot" || command === "deljadibot" || command === "stopjadi") {
      const target = args[0] || senderNumber(m);
      const result = await stopJadibot({ number: target, requesterJid: m.sender });
      return sendText(
        conn,
        m.chat,
        `✅ Jadibot nomor ${maskPhoneNumber(result.number)} sudah diputus dan sesinya dihapus. ` +
          "Perangkatnya juga terlepas dari WhatsApp nomor tersebut.",
        m,
      );
    }

    // .jadibot / .pairing
    if (m.chat?.endsWith("@g.us")) {
      return sendText(
        conn,
        m.chat,
        "Demi keamanan kode pairing, perintah .jadibot hanya bisa dipakai di chat pribadi dengan bot, bukan di grup.",
        m,
      );
    }
    const input = args[0] || senderNumber(m);
    const normalized = normalizePhoneNumber(input);
    if (!normalized.ok) {
      return sendText(conn, m.chat, `❌ ${normalized.error}\n\n${usageText()}`, m);
    }

    await sendText(
      conn,
      m.chat,
      `⏳ Membuat kode pairing untuk nomor ${maskPhoneNumber(normalized.number)}...`,
      m,
    );

    const result = await startJadibot({
      number: normalized.number,
      ownerJid: m.sender,
      onOpen: async () => {
        await sendText(
          conn,
          m.chat,
          "✅ Jadibot berhasil terhubung! Sekarang nomor itu bisa memakai perintah bot yang sama. " +
            "Putus kapan saja dengan `.stopjadibot`.",
        ).catch(() => {});
      },
      onPairTimeout: async () => {
        await sendText(
          conn,
          m.chat,
          "⌛ Kode pairing kedaluwarsa karena belum dimasukkan, sesi jadibot dibatalkan. " +
            "Buat lagi dengan `.jadibot <nomor>` bila masih mau.",
        ).catch(() => {});
      },
      onClose: async () => {
        await sendText(
          conn,
          m.chat,
          "⚠️ Sesi jadibot keluar dari WhatsApp (perangkat dilepas), sesinya sudah dibersihkan. " +
            "Buat lagi dengan `.jadibot <nomor>` bila perlu.",
        ).catch(() => {});
      },
    });

    if (result.status === "resumed") {
      return sendText(
        conn,
        m.chat,
        `♻️ Sesi jadibot nomor ${maskPhoneNumber(result.number)} sudah terdaftar sebelumnya, ` +
          "sekarang menyambung ulang. Tunggu sebentar lalu coba perintah bot dari nomor itu.",
        m,
      );
    }

    const menit = Math.max(1, Math.round(result.pairTimeoutMs / 60000));
    await sendText(
      conn,
      m.chat,
      [
        `🔑 *Kode pairing jadibot* untuk nomor ${maskPhoneNumber(result.number)}:`,
        "",
        `*${result.code}*`,
        "",
        "Cara memasukkan:",
        "1. Buka WhatsApp di HP nomor tersebut",
        "2. Pengaturan → Perangkat tertaut → Tautkan perangkat",
        "3. Pilih *Tautkan dengan nomor telepon*",
        "4. Masukkan kode di atas",
        "",
        `Kode berlaku ±${menit} menit. Jangan bagikan kode ini ke siapa pun.`,
      ].join("\n"),
      m,
    );
    // Kode saja dalam pesan terpisah agar gampang disalin.
    return sendText(conn, m.chat, result.code);
  } catch (err) {
    if (err.userMessage) {
      return sendText(conn, m.chat, `❌ ${err.userMessage}`, m);
    }
    logError("jadibot:perintah", `Perintah ".${command}" gagal dijalankan.`, {
      err,
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
    });
    return sendText(
      conn,
      m.chat,
      "❌ Maaf, perintah jadibot gagal karena ada kesalahan di bot. Coba lagi beberapa saat lagi.",
      m,
    );
  }
};

handler.command = ["jadibot", "stopjadibot", "deljadibot", "listjadibot"];
handler.alias = ["pairing", "stopjadi", "listjadi"];
handler.category = "Menu Tools";
handler.submenu = "Jadibot";
export default handler;
