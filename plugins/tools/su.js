// import fs from "fs";
// import path from "path";
// import crypto from "crypto";
// import util from "util";
// import { exec } from "child_process";
// import { fileURLToPath } from "url";
// import { proto, prepareWAMessageMedia } from "@whiskeysockets/baileys";
// import { config } from "../../config.js";
// import { sendText } from "../../src/config/message.js";
// import {
//   attachAudio,
//   installStickerAudioPatch,
// } from "../../src/lib/audio.js";

// const execPromise = util.promisify(exec);
// const __dirname = path.dirname(fileURLToPath(import.meta.url));
// const TEMP_DIR = path.join(__dirname, "../../temp");
// const SESSION_TTL = 5 * 60 * 1000;

// const sessions = new Map();

// installStickerAudioPatch(proto);

// const sessionKey = (m) => `${m.chat}:${m.sender}`;

// const getSession = (m) => {
//   const key = sessionKey(m);
//   const session = sessions.get(key);
//   if (!session) return null;
//   if (session.expires <= Date.now()) {
//     sessions.delete(key);
//     return null;
//   }
//   return session;
// };

// const ask = async (conn, m, text) => {
//   const sent = await conn.sendMessage(m.chat, { text }, { quoted: m });
//   return sent?.key?.id;
// };

// const imageToWebp = async (buffer) => {
//   fs.mkdirSync(TEMP_DIR, { recursive: true });
//   const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
//   const input = path.join(TEMP_DIR, `${id}.img`);
//   const output = path.join(TEMP_DIR, `${id}.webp`);

//   try {
//     fs.writeFileSync(input, buffer);
//     const filter =
//       "scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000";
//     await execPromise(
//       `ffmpeg -y -i "${input}" -vf "${filter}" -vcodec libwebp -lossless 0 -q:v 70 -loop 0 -an "${output}"`,
//     );
//     return fs.readFileSync(output);
//   } finally {
//     for (const file of [input, output]) {
//       if (fs.existsSync(file)) fs.unlinkSync(file);
//     }
//   }
// };

// const handler = async (m, { conn }) => {
//   try {
//     const promptId = await ask(
//       conn,
//       m,
//       "Step 1 of 2\nReply to this message with an image",
//     );

//     sessions.set(sessionKey(m), {
//       step: "image",
//       promptId,
//       sticker: null,
//       expires: Date.now() + SESSION_TTL,
//     });
//   } catch (err) {
//     console.error("[soundsticker]", err.message);
//     await sendText(conn, m.chat, config.message.error, m);
//   }
// };

// handler.before = async (m, { conn }) => {
//   const session = getSession(m);
//   if (!session || !m.quoted) return false;

//   const quotedId = m.quoted.id || m.quoted.key?.id;
//   if (!quotedId || quotedId !== session.promptId) return false;

//   try {
//     const mime = m.mimetype || "";

//     if (session.step === "image") {
//       if (!/image/i.test(mime)) {
//         await sendText(conn, m.chat, "Please reply with an image", m);
//         return true;
//       }

//       const imageBuffer = await m.download();
//       if (!imageBuffer) throw new Error("Failed to download image");

//       session.sticker = await imageToWebp(imageBuffer);
//       session.step = "audio";
//       session.promptId = await ask(
//         conn,
//         m,
//         "Step 2 of 2\nReply to this message with an audio or voice note",
//       );
//       session.expires = Date.now() + SESSION_TTL;
//       return true;
//     }

//     if (session.step === "audio") {
//       if (!/audio/i.test(mime)) {
//         await sendText(conn, m.chat, "Please reply with an audio or voice note", m);
//         return true;
//       }

//       const audioBuffer = await m.download();
//       if (!audioBuffer) throw new Error("Failed to download audio");

//       const { audioMessage } = await prepareWAMessageMedia(
//         { audio: audioBuffer, mimetype: mime },
//         { upload: conn.waUploadToServer },
//       );

//       const audioBytes = proto.Message.AudioMessage.encode(audioMessage).finish();
//       const fileSha256 = crypto
//         .createHash("sha256")
//         .update(session.sticker)
//         .digest();

//       attachAudio(fileSha256, audioBytes);

//       await conn.sendMessage(m.chat, { sticker: session.sticker }, { quoted: m });
//       sessions.delete(sessionKey(m));
//       return true;
//     }
//   } catch (err) {
//     console.error("[soundsticker]", err.message);
//     sessions.delete(sessionKey(m));
//     await sendText(conn, m.chat, config.message.error, m);
//     return true;
//   }

//   return false;
// };

// handler.command = "soundsticker";
// handler.alias = ["sstick"];
// handler.category = "Menu Tools";
// handler.submenu = "Sticker";

// export default handler;
