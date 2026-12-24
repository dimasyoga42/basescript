import axios from "axios";
import { reactMessage } from "../../src/config/message.js";

// Page size yang terlalu besar cenderung ditolak Pinterest
const MAX_PAGE_SIZE = 300;

const client = axios.create({
  baseURL: "https://www.pinterest.com",
  timeout: 20000,
});

const buildCookieString = (cookies) =>
  Object.entries(cookies)
    .map(([key, val]) => `${key}=${val}`)
    .join("; ");

export const PinSearch = async (conn, m, value, maxValue = MAX_PAGE_SIZE) => {
  const reply = (text) => conn.sendMessage(m.chat, { text }, { quoted: m });

  try {
    if (!value) {
      return await reply("Format yang anda gunakan salah, gunakan .pin <keyword>");
    }

    const { CRS: csrfToken, COOKIE: session } = process.env;
    if (!csrfToken || !session) {
      throw new Error("Env CRS atau COOKIE belum diisi");
    }

    await reactMessage(conn, m.chat, m, "⌛");

    const sourceUrl = `/search/pins/?q=${encodeURIComponent(value)}`;

    const { data } = await client.get("/resource/BaseSearchResource/get/", {
      params: {
        source_url: sourceUrl,
        data: JSON.stringify({
          options: {
            query: value,
            scope: "pins",
            page_size: Math.min(maxValue, MAX_PAGE_SIZE),
          },
          context: {},
        }),
      },
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Cookie: buildCookieString({
          _auth: "1",
          csrftoken: csrfToken,
          _pinterest_sess: session,
        }),
        Accept: "application/json",
        Referer: `https://www.pinterest.com${sourceUrl}`,
        "X-Requested-With": "XMLHttpRequest",
        "X-CSRFToken": csrfToken,
        "x-pinterest-source-url": sourceUrl,
        "x-app-version": "c7c4c3d",
        "x-pinterest-pws-handler": "www/search/[scope].js",
      },
    });

    const results = data?.resource_response?.data?.results || [];
    const pins = results.filter((pin) => pin?.images?.orig?.url);

    if (pins.length === 0) {
      await reactMessage(conn, m.chat, m, "❌");
      return await reply(`Tidak ada gambar untuk pencarian: ${value}`);
    }

    // Pilih 1 foto secara acak
    const pin = pins[Math.floor(Math.random() * pins.length)];

    await conn.sendMessage(
      m.chat,
      { image: { url: pin.images.orig.url }, caption: `${value}\nPinterest` },
      { quoted: m },
    );

    await reactMessage(conn, m.chat, m, "♥️");
  } catch (err) {
    const status = err.response?.status;
    console.error("[PinSearch]", status ?? "", err.message);

    try {
      await reactMessage(conn, m.chat, m, "❌");
      await reply(
        status === 401 || status === 403
          ? "Akses Pinterest ditolak. Cookie atau token mungkin sudah kedaluwarsa."
          : `Terjadi kesalahan: ${err.message}`,
      );
    } catch (sendErr) {
      console.error("[PinSearch] gagal mengirim pesan:", sendErr.message);
    }
  }
};

const handler = async (m, { conn }) => PinSearch(conn, m, "waifu anime");

handler.command = ["waifu"];
handler.category = "Menu Fun";
handler.submenu = "Fun";

export default handler;