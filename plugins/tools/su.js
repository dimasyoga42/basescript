import axios from "axios";
import crypto from "crypto";
import { proto, prepareWAMessageMedia } from "@whiskeysockets/baileys";
import { config } from "../../config.js";
import { sendText } from "../../src/config/message.js";
import {
  attachAudio,
  installStickerAudioPatch,
} from "../../src/lib/audio.js";

const API_URL = "https://neurapi.mochinime.cyou/api/etc/play";
const MAX_RETRY = 5;
const RETRY_DELAY = 3000;

installStickerAudioPatch(proto);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fetchPlay = async (query) => {
  for (let i = 0; i < MAX_RETRY; i++) {
    const { data } = await axios.get(API_URL, {
      params: { query },
      timeout: 60000,
    });

    if (!data?.success) throw new Error("Failed to fetch data from API");

    if (data.mp3_status === "ready" && data.mp3?.download_url) return data;

    await sleep(RETRY_DELAY);
  }
  throw new Error("MP3 not ready after several attempts");
};

const handler = async (m, { conn }) => {
  try {
    const query = m.text.replace(/^\.(soundsticker|sstick)\s*/i, "").trim();
    const quoted = m.quoted;

    if (!quoted || !/webp/i.test(quoted.mimetype || ""))
      return sendText(
        conn,
        m.chat,
        "Reply to a sticker with the song title\nExample: .soundsticker multo",
        m,
      );

    if (!query)
      return sendText(
        conn,
        m.chat,
        "Enter song title\nExample: .soundsticker multo",
        m,
      );

    await sendText(conn, m.chat, "Searching & processing...", m);

    const stickerBuffer = await quoted.download();
    if (!stickerBuffer) throw new Error("Failed to download sticker");

    const data = await fetchPlay(query);

    const { data: audioBuffer } = await axios.get(data.mp3.download_url, {
      responseType: "arraybuffer",
      timeout: 120000,
    });

    const { audioMessage } = await prepareWAMessageMedia(
      { audio: Buffer.from(audioBuffer), mimetype: "audio/mpeg" },
      { upload: conn.waUploadToServer },
    );

    const audioBytes = proto.Message.AudioMessage.encode(audioMessage).finish();
    const fileSha256 = crypto
      .createHash("sha256")
      .update(stickerBuffer)
      .digest();

    attachAudio(fileSha256, audioBytes);

    await conn.sendMessage(m.chat, { sticker: stickerBuffer }, { quoted: m });
  } catch (err) {
    console.error("[soundsticker]", err.message);
    await sendText(conn, m.chat, config.message.error, m);
  }
};

handler.command = "soundsticker";
handler.alias = ["su"];
handler.category = "Menu Tools";
handler.submenu = "Sticker";

export default handler;
