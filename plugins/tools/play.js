// import axios from "axios";
// import { config } from "../../config.js";
// import { sendText } from "../../src/config/message.js";

// const API_URL = "https://neurapi.neurawiki.my.id/api/etc/play";
// const MAX_RETRY = 5;
// const RETRY_DELAY = 3000;

// const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// const fetchPlay = async (query) => {
//   for (let i = 0; i < MAX_RETRY; i++) {
//     const { data } = await axios.get(API_URL, {
//       params: { query },
//       timeout: 60000,
//     });

//     if (!data?.success) throw new Error("Failed to fetch data from API");

//     if (data.mp3_status === "ready" && data.mp3?.download_url) return data;

//     await sleep(RETRY_DELAY);
//   }
//   throw new Error("MP3 not ready after several attempts");
// };

// const handler = async (m, { conn }) => {
//   try {
//     const query = m.text.replace(/^\.(play|p)\s*/i, "").trim();
//     if (!query)
//       return sendText(conn, m.chat, "Enter song title\nExample: .play multo", m);

//     await sendText(conn, m.chat, "Searching & processing...", m);

//     const data = await fetchPlay(query);
//     const { title, mp3 } = data;

//     const { data: audioBuffer } = await axios.get(mp3.download_url, {
//       responseType: "arraybuffer",
//       timeout: 120000,
//     });

//     await conn.sendMessage(
//       m.chat,
//       {
//         audio: Buffer.from(audioBuffer),
//         mimetype: "audio/mpeg",
//         fileName: `${title}.mp3`,
//       },
//       { quoted: m },
//     );
//   } catch (err) {
//     console.error("[play]", err.message);
//     await sendText(conn, m.chat, config.message.error, m);
//   }
// };

// handler.command = "play";
// handler.alias = ["p"];
// handler.category = "Menu Tools";
// handler.submenu = "Downloader";

// export default handler;
