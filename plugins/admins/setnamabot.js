// Perintah admin untuk mengganti nama bot.
//
//   .setnamabot               -> tampilkan nama bot sekarang + cara pakai
//   .setnamabot <nama baru>   -> ganti nama bot (langsung berlaku dan
//                                tersimpan di db/botname.json)
//   .setnamabot reset         -> kembalikan ke nama bawaan config.js
//
// Hanya admin/owner bot (config.owner dan config.admin). Semua plugin
// membaca config.BotName yang sama, jadi menu dan judul pesan ikut
// berubah tanpa restart.

import { config } from "../../config.js";
import { sendText } from "../../src/config/message.js";
import { logError, logInfo, maskJid } from "../../src/lib/logger.js";
import {
  PANJANG_NAMA_MAKS,
  isAdminBot,
  muatNamaBot,
  periksaNamaBot,
  resetNamaBot,
  simpanNamaBot,
} from "../../src/lib/botname.js";

// Plugin dimuat sekali saat bot start, jadi override nama bot dari
// db/botname.json langsung diterapkan ke config.BotName di sini.
muatNamaBot();

const handler = async (m, { conn, text }) => {
  try {
    if (!isAdminBot(m)) {
      return sendText(
        conn,
        m.chat,
        "Perintah ini khusus admin/owner bot, kamu tidak bisa mengganti nama bot.",
        m,
      );
    }

    const masukan = String(text ?? "").trim();
    if (!masukan) {
      return sendText(
        conn,
        m.chat,
        [
          `Nama bot sekarang: *${config.BotName}*`,
          "",
          "Cara mengganti nama bot:",
          ".setnamabot <nama baru>",
          "Contoh: .setnamabot Neura Chan",
          "",
          `.setnamabot reset — kembalikan ke nama bawaan.`,
          `Nama maksimal ${PANJANG_NAMA_MAKS} karakter, langsung berlaku tanpa restart dan tetap tersimpan setelah bot direstart.`,
        ].join("\n"),
        m,
      );
    }

    if (masukan.toLowerCase() === "reset") {
      const nama = resetNamaBot();
      logInfo("setnamabot", `Nama bot dikembalikan ke bawaan: "${nama}".`, {
        context: { pengirim: maskJid(m.sender) },
      });
      return sendText(
        conn,
        m.chat,
        `Nama bot dikembalikan ke bawaan: *${nama}*.`,
        m,
      );
    }

    const { nama, galat } = periksaNamaBot(masukan);
    if (galat) return sendText(conn, m.chat, galat, m);

    const namaLama = config.BotName;
    simpanNamaBot(nama);
    logInfo(
      "setnamabot",
      `Nama bot diganti dari "${namaLama}" menjadi "${nama}".`,
      { context: { pengirim: maskJid(m.sender) } },
    );
    return sendText(
      conn,
      m.chat,
      `Nama bot berhasil diganti dari *${namaLama}* menjadi *${nama}*. Nama baru langsung berlaku dan tersimpan, jadi tidak hilang saat bot direstart.`,
      m,
    );
  } catch (err) {
    logError("setnamabot", "Gagal mengganti nama bot.", {
      err,
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
    });
    return sendText(
      conn,
      m.chat,
      "Gagal mengganti nama bot. Coba lagi sebentar lagi, atau periksa izin folder db/ di server.",
      m,
    );
  }
};

handler.command = "setnamabot";
handler.alias = ["gantinamabot", "setbotname"];
handler.category = "Menu Admin";

export default handler;
