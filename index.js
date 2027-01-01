import makeWASocket, {
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  DisconnectReason,
  proto,
  generateWAMessageFromContent,
  jidDecode,
  downloadContentFromMessage,
  prepareWAMessageMedia,
  generateMessageID,
  generateWAMessage,
} from "@ryuu-reinzz/baileys";
import haruka from "@ryuu-reinzz/luna-lib";
const property = {
  proto,
  generateWAMessageFromContent,
  jidDecode,
  downloadContentFromMessage,
  prepareWAMessageMedia,
  generateMessageID,
  generateWAMessage,
};
import qrcode from "qrcode-terminal";
import { runCommand, runEvent } from "./handler.js";
import { loadPlugins, plugins } from "./plugins/index.js";
import dotenv from "dotenv";
import { checkMentionAfk, checkUnAfk } from "./plugins/_function/_afk.js";
import { jawab } from "./plugins/fun/game.js";
//import { messageHandler } from "./plugins/ai/neura.js";
import { cronLive } from "./plugins/_function/_cornlive.js";
import { cronMt } from "./plugins/_function/_cornmt.js";
import { cronCode } from "./plugins/_function/_codes.js";
import { isAdmin } from "./plugins/_function/_admin.js";
import { getDevice } from "@whiskeysockets/baileys";
import { selesaikanLelang } from "./plugins/_function/_lelang.js";
import { logError, logInfo, logWarn, maskJid } from "./src/lib/logger.js";
import { restoreJadibots, setJadibotBinder } from "./src/lib/jadibot.js";
dotenv.config();
let pluginsLoaded = false;
let jadibotRestored = false;
let reconnectTimer = null;
const scheduleReconnect = () => {
  if (reconnectTimer) return; // sudah ada jadwal reconnect, jangan dobel
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    start().catch((err) => {
      logError("index:sambung-ulang", "Percobaan menyambung ulang gagal, akan dicoba lagi dalam 5 detik.", { err });
      scheduleReconnect();
    });
  }, 5000);
};
const extractText = (m) => {
  const msg = m.message;
  if (!msg) return "";

  // Coba interactiveResponseMessage dulu
  try {
    const params = JSON.parse(
      msg.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson ||
      "{}",
    );
    if (params.id) return params.id;
  } catch (err) {
    logWarn(
      "index:ambil-teks",
      "paramsJson pesan interaktif tidak bisa diparsing sebagai JSON, ID tombol diabaikan dan teks pesan biasa dipakai sebagai gantinya.",
      { err },
    );
  }
  return (
    msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    msg.buttonsResponseMessage?.selectedButtonId ||
    msg.buttonsResponseMessage?.selectedDisplayText ||
    msg.listResponseMessage?.singleSelectReply?.selectedRowId ||
    msg.templateButtonReplyMessage?.selectedId ||
    ""
  );
};

// Penangan pesan/peristiwa yang sama untuk bot utama dan semua jadibot,
// agar bot jadibot memproses perintah plugin persis seperti bot utama.
const attachBotHandlers = (sock) => {
  sock.ev.on("group-participants.update", async (event) => {
    try {
      await runEvent(
        sock,
        { ...event, type: "group_participants_update" },
        plugins,
      );
    } catch (err) {
      logError(
        "index:peserta-grup",
        "Gagal memproses peristiwa perubahan peserta grup.",
        { err, context: { chat: maskJid(event?.id), aksi: event?.action } },
      );
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;

    for (const m of messages) {
    if (!m?.message) continue;

    try {
      m.text = extractText(m);
      m.chat = m.key.remoteJid;
      m.sender = m.key.participant || m.key.remoteJid;
      const isAfkCommand = m.text?.trim().toLowerCase().startsWith(".afk");
      if (!isAfkCommand) {
        await checkUnAfk(sock, m.chat, m);
      }
      await checkMentionAfk(sock, m.chat, m);
      await jawab(sock, m);
      // await messageHandler(sock, m.chat, m);
      await runCommand(sock, m, plugins);
      //await cronLive(sock);
      //await cronMt(sock);
      await cronCode(sock);
      //await selesaikanLelang(sock, m.chat)
    } catch (err) {
      logError(
        "index:pesan-masuk",
        "Gagal memproses pesan masuk (di luar penangan perintah, mis. cek AFK/permainan/tugas terjadwal). Pesan berikutnya tetap diproses.",
        {
          err,
          context: {
            pengirim: maskJid(m.sender),
            chat: maskJid(m.chat),
            awalPesan: m.text ? `"${String(m.text).slice(0, 30)}"` : "(tanpa teks)",
          },
        },
      );
    }
    }
  });
};
// Jadibot memakai penangan yang sama persis dengan bot utama.
setJadibotBinder(attachBotHandlers);

const start = async () => {
  // Load semua plugin dulu sebelum bot jalan (sekali saja, reconnect tidak reload)
  if (!pluginsLoaded) {
    await loadPlugins();
    pluginsLoaded = true;
    logInfo("index:mulai", `Total plugin siap dipakai: ${Object.keys(plugins).length} plugin.`);
  }
  // Muat ulang sesi jadibot tersimpan (folder multi-device terpisah)
  // sekali saja; tidak menghalangi koneksi bot utama.
  if (!jadibotRestored) {
    jadibotRestored = true;
    restoreJadibots().catch((err) => {
      logError("index:jadibot", "Gagal memuat ulang sesi jadibot tersimpan, bot utama tetap jalan.", { err });
    });
  }

  const { state, saveCreds } = await useMultiFileAuthState("./auth_save");
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    printQRInTerminal: false,
  });
  haruka.addProperty(sock, property);
  sock.ev.on("creds.update", async () => {
    try {
      await saveCreds();
    } catch (err) {
      logError(
        "index:simpan-sesi",
        "Gagal menyimpan kredensial sesi WhatsApp ke folder auth_save. Bot mungkin meminta pindai QR lagi saat dijalankan ulang.",
        { err },
      );
    }
  });

  attachBotHandlers(sock);

  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    try {
      if (qr) {
        qrcode.generate(qr, { small: true });
        logInfo(
          "index:koneksi",
          "QR login ditampilkan di terminal. Pindai dengan WhatsApp (Perangkat tertaut) untuk menghubungkan bot.",
        );
      }

      if (connection === "close") {
        const reason = lastDisconnect?.error?.output?.statusCode;
        const reasonName =
          Object.entries(DisconnectReason).find(([, code]) => code === reason)?.[0] ||
          "tidak diketahui";
        const shouldReconnect = reason !== DisconnectReason.loggedOut;

        if (shouldReconnect) {
          logWarn(
            "index:koneksi",
            `Koneksi WhatsApp terputus (alasan: ${reasonName}, kode: ${reason ?? "-"}). Menyambung ulang otomatis dalam 5 detik.`,
            {
              err: lastDisconnect?.error,
              hint: "Biasanya pulih sendiri. Bila berulang terus, periksa internet server dan status WhatsApp, lalu jalankan ulang bot.",
            },
          );
          scheduleReconnect();
        } else {
          logError(
            "index:koneksi",
            `Bot keluar permanen dari WhatsApp (alasan: ${reasonName}, kode: ${reason ?? "-"}), penyambungan ulang dihentikan.`,
            {
              err: lastDisconnect?.error,
              hint: "Hapus folder auth_save, jalankan bot lagi, lalu pindai QR untuk masuk ulang.",
            },
          );
        }
      }

      if (connection === "open") {
        logInfo("index:koneksi", "Bot WhatsApp berhasil terhubung dan siap menerima pesan.");
      }
    } catch (err) {
      logError(
        "index:koneksi",
        "Gagal menangani perubahan status koneksi WhatsApp, penyambungan ulang dijadwalkan dalam 5 detik.",
        { err },
      );
      scheduleReconnect();
    }
  });
};

start().catch((err) => {
  logError(
    "index:mulai",
    "Bot gagal dimulai (mis. plugin, sesi, atau koneksi awal bermasalah). Mencoba lagi dalam 5 detik.",
    { err },
  );
  scheduleReconnect();
});
