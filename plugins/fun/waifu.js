import axios from "axios";
import { sendText, reactMessage } from "../../src/config/message.js";

const QUERY = "waifu anime";
const MAX_VALUE = 500;

const searchPinterest = async (query, maxValue) => {
  const sourceUrl = `/search/pins/?q=${encodeURIComponent(query)}`;

  const { data } = await axios.get(
    "https://www.pinterest.com/resource/BaseSearchResource/get/",
    {
      timeout: 20000,
      params: {
        source_url: sourceUrl,
        data: JSON.stringify({
          options: { query, scope: "pins", page_size: maxValue },
          context: {},
        }),
      },
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
        Cookie: `_auth=1; csrftoken=${process.env.CRS}; _pinterest_sess=${process.env.COOKIE}`,
        "X-Requested-With": "XMLHttpRequest",
        "X-CSRFToken": process.env.CRS,
        Accept: "application/json",
        Referer: `https://www.pinterest.com${sourceUrl}`,
        Origin: "https://www.pinterest.com",
        "x-pinterest-source-url": sourceUrl,
        "x-app-version": "c7c4c3d",
        "x-pinterest-pws-handler": "www/[username].js",
      },
    },
  );

  const results = data?.resource_response?.data?.results || [];

  return results.map((pin) => pin?.images?.orig?.url).filter(Boolean);
};

const handler = async (m, { conn }) => {
  try {
    reactMessage(conn, m.chat, m, "⌛");

    const images = await searchPinterest(QUERY, MAX_VALUE);

    if (images.length === 0) {
      return sendText(conn, m.chat, "Gambar waifu tidak ditemukan.", m);
    }

    // Pilih 1 gambar secara acak
    const url = images[Math.floor(Math.random() * images.length)];

    await conn.sendMessage(
      m.chat,
      { image: { url }, caption: "Ini waifu anda hari ini" },
      { quoted: m },
    );

    reactMessage(conn, m.chat, m, "♥️");
  } catch (err) {
    console.error(err.message);
    sendText(conn, m.chat, "Terjadi kesalahan, silakan coba lagi nanti.", m);
  }
};

handler.command = ["waifu"];
handler.category = "Menu Fun";
handler.submenu = "Fun";

export default handler;
