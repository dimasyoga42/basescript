import axios from "axios";
import { sendText, reactMessage } from "../../src/config/message.js";

export const PinSearch = async (conn, m, value, maxValue = 10) => {
  try {
    if (!value)
      return conn.sendMessage(
        m.chat,
        { text: "Format yang anda gunakan salah, gunakan .pin <keyword>" },
        { quoted: m },
      );

    const COOKIES = {
      _auth: "1",
      csrftoken: process.env.CRS,
      _pinterest_sess: process.env.COOKIE,
    };

    const Client = axios.create({
      baseURL: "https://www.pinterest.com",
      timeout: 20000,
    });

    const buildCookieString = (cookieObj) =>
      Object.entries(cookieObj)
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");

    const buildHeaders = (query = value) => ({
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
      Cookie: buildCookieString(COOKIES),
      "X-Requested-With": "XMLHttpRequest",
      "X-CSRFToken": COOKIES.csrftoken,
      "Content-Type": "application/json",
      Accept: "application/json",
      Referer: `https://www.pinterest.com/search/pins/?q=${query}`,
      Origin: "https://www.pinterest.com",
      "x-pinterest-source-url": `/search/pins/?q=${query}`,
      "x-app-version": "c7c4c3d",
      "x-pinterest-pws-handler": "www/[username].js",
    });

    reactMessage(conn, m.chat, m, "⌛")

    const { data } = await Client.get("/resource/BaseSearchResource/get/", {
      params: {
        source_url: `/search/pins/?q=${value}`,
        data: JSON.stringify({
          options: {
            query: value,
            scope: "pins",
            page_size: maxValue,
          },
          context: {},
        }),
      },
      headers: buildHeaders(value),
    });

    const results = data?.resource_response?.data?.results || [];

    if (results.length === 0) {
      return conn.sendMessage(
        m.chat,
        { text: `Tidak ada hasil untuk pencarian: ${value}` },
        { quoted: m },
      );
    }

    const pins = results
      .filter((pin) => pin?.images?.orig?.url)
      .slice(0, maxValue);

    if (pins.length === 0) {
      return conn.sendMessage(
        m.chat,
        { text: `Tidak ada gambar yang valid untuk pencarian: ${value}` },
        { quoted: m },
      );
    }

    // Pilih 1 foto secara acak
    const pin = pins[Math.floor(Math.random() * pins.length)];

    await conn.sendMessage(
      m.chat,
      { image: { url: pin.images.orig.url }, caption: `${value}\nPinterest` },
      { quoted: m },
    );

    reactMessage(conn, m.chat, m, "♥️")
  } catch (err) {
    console.error(err.message);
    conn.sendMessage(
      m.chat,
      {
        text: "Terjadi kesalahan saat pencarian data, silahkan ulang beberapa saat lagi.",
      },
      { quoted: m },
    );
  }
};

const handler = async (m, { conn }) => {
  try {
    await PinSearch(conn, m, "waifu anime", 500);
  } catch (err) {
    sendText(conn, m.chat, err, m)
  }
};

handler.command = ["waifu"];
handler.category = "Menu Fun";
handler.submenu = "Fun";

export default handler;
