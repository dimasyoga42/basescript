import axios from "axios";
import { reactMessage } from "../../src/config/message.js";

const KEYWORD = ["husbu anime cowo ganteng", "husbu cowo donghua", "husbu anime sota"];
const PAGE_SIZE = 25;
const ALBUM_SIZE = 10;
const MAX_TOTAL = 100; // batas sekali minta, termasuk untuk .waifu all
const MAX_EMPTY_PAGES = 3; // pindah keyword setelah sekian halaman tanpa gambar baru

// Proses yang sedang berjalan per chat, dipakai untuk .waifu stop
const running = new Map();

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const client = axios.create({
  baseURL: "https://www.pinterest.com",
  timeout: 20000,
});

const reply = (conn, m, text) =>
  conn.sendMessage(m.chat, { text }, { quoted: m });

// Menghasilkan URL gambar per halaman sampai hasil Pinterest habis
async function* pinImages(keywords = KEYWORD) {
  const { CRS: csrfToken, COOKIE: session } = process.env;
  if (!csrfToken || !session) throw new Error("Env CRS atau COOKIE belum diisi");

  const seen = new Set();

  for (const keyword of keywords) {
    const sourceUrl = `/search/pins/?q=${encodeURIComponent(keyword)}`;
    const headers = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Cookie: `_auth=1; csrftoken=${csrfToken}; _pinterest_sess=${session}`,
      Accept: "application/json",
      Referer: `https://www.pinterest.com${sourceUrl}`,
      "X-Requested-With": "XMLHttpRequest",
      "X-CSRFToken": csrfToken,
      "x-pinterest-source-url": sourceUrl,
      "x-pinterest-pws-handler": "www/search/[scope].js",
    };

    let bookmark;
    let emptyPages = 0;

    do {
      const options = { query: keyword, scope: "pins", page_size: PAGE_SIZE };
      if (bookmark) options.bookmarks = [bookmark];

      const { data } = await client.get("/resource/BaseSearchResource/get/", {
        params: {
          source_url: sourceUrl,
          data: JSON.stringify({ options, context: {} }),
        },
        headers,
      });

      const fresh = [];
      for (const pin of data?.resource_response?.data?.results || []) {
        const url = pin?.images?.orig?.url;
        if (url && !seen.has(url)) {
          seen.add(url);
          fresh.push(url);
        }
      }

      if (fresh.length > 0) {
        emptyPages = 0;
        yield fresh;
      } else if (++emptyPages >= MAX_EMPTY_PAGES) {
        break;
      }

      bookmark = data?.resource_response?.bookmark;
    } while (bookmark && bookmark !== "-end-");
  }
}

// Ambil 1 gambar acak dari keyword acak, di salah satu dari 4 halaman pertama
const sendRandom = async (conn, m) => {
  const keyword = KEYWORD[Math.floor(Math.random() * KEYWORD.length)];
  const depth = 1 + Math.floor(Math.random() * 4);
  let pool = [];
  let page = 0;

  for await (const urls of pinImages([keyword])) {
    pool = urls;
    if (++page >= depth) break;
  }
  if (pool.length === 0) return 0;

  const url = pool[Math.floor(Math.random() * pool.length)];
  await conn.sendMessage(
    m.chat,
    { image: { url }, caption: `*husbu kesukaan anda*\nsource:${url}\n` },
    { quoted: m },
  );
  return 1;
};

const sendBatch = async (conn, m, urls, caption) => {
  const images = urls.map((url, i) => ({
    image: { url },
    caption: i === 0 ? caption : "",
  }));

  if (images.length > 1) {
    try {
      await conn.sendAlbum(m.chat, images, { quoted: m });
      return images.length;
    } catch (err) {
      console.log(`sendAlbum gagal, kirim satu per satu: ${err.message}`);
    }
  }

  let sent = 0;
  for (const image of images) {
    try {
      await conn.sendMessage(m.chat, image, { quoted: m });
      sent++;
    } catch (err) {
      console.log(`Gagal mengirim gambar: ${err.message}`);
    }
    await delay(1000);
  }
  return sent;
};

const sendMany = async (conn, m, total, job) => {
  const queue = [];
  let taken = 0;
  let sent = 0;

  const flush = async () => {
    if (sent > 0) await delay(5000);
    if (job.stop) return;
    const caption = sent === 0 ? "*waifu kesukaan anda*\nPinterest" : "";
    const count = await sendBatch(conn, m, queue.splice(0, ALBUM_SIZE), caption);
    if (count === 0) throw new Error("Gambar gagal dikirim");
    sent += count;
  };

  for await (const urls of pinImages()) {
    const part = urls.slice(0, total - taken);
    taken += part.length;
    queue.push(...part);

    while (queue.length >= ALBUM_SIZE && !job.stop) await flush();
    if (job.stop || taken >= total) break;
  }

  while (queue.length > 0 && !job.stop) await flush();
  return sent;
};

const handler = async (m, { conn, text }) => {
  try {
    const input = (text || "").trim().toLowerCase();

    if (input === "stop") {
      const job = running.get(m.chat);
      if (job) job.stop = true;
      return await reply(conn, m, job ? "Pengiriman dihentikan." : "Tidak ada pengiriman yang berjalan.");
    }

    const requested = input === "" ? 1 : /^(all|semua)$/.test(input) ? MAX_TOTAL : Number(input);
    if (!(Number.isInteger(requested) && requested >= 1)) {
      return await reply(conn, m, "Gunakan: .waifu, .waifu <jumlah>, .waifu all, atau .waifu stop");
    }
    const total = Math.min(requested, MAX_TOTAL);

    if (running.has(m.chat)) {
      return await reply(conn, m, "Masih ada pengiriman berjalan. Ketik .waifu stop untuk menghentikan.");
    }

    const job = { stop: false };
    running.set(m.chat, job);

    try {
      await reactMessage(conn, m.chat, m, "⌛");

      const sent = input === ""
        ? await sendRandom(conn, m)
        : await sendMany(conn, m, total, job);

      if (sent === 0 && !job.stop) throw new Error("Tidak ada gambar ditemukan");

      await reactMessage(conn, m.chat, m, "♥️");
    } finally {
      running.delete(m.chat);
    }
  } catch (err) {
    const status = err.response?.status;
    console.error("[waifu]", status ?? "", err.message);
    if (status) console.error(err.response.data?.resource_response?.error);

    try {
      await reactMessage(conn, m.chat, m, "❌");
      await reply(conn, m, `Gagal mengambil gambar${status ? ` (kode ${status})` : ""}, silahkan coba lagi nanti.`);
    } catch (sendErr) {
      console.error("[waifu] gagal mengirim pesan:", sendErr.message);
    }
  }
};

handler.command = ["husbu"];
handler.category = "Menu Fun";
handler.submenu = "Fun";

export default handler;
