import path from "path";
import { config } from "../config.js";
import { getUserData } from "../src/config/func.js";

const db = path.resolve("db", "prefix.json");
const DEFAULT_CATEGORY = "menu admin";
const THUMBNAIL = "https://server.neurasama.my.id/etc/thumbnail";

const INFO = `*Informasi Bot*
Library: Luna-lib(JS)
Version: 1.2.5
Website: https://neura-web-sigma.vercel.app
Owner: Dimas Yoga (085664393331)

_bisa digunakan melalui chat private, gunakan secara bijak jika spam dan kurang beretika akan saya cabut kembali_

*Rules*
- dilarang spam cmd tertentu
- dilarang membuat stiker jomok
`;

async function getPrefix(chatId) {
  try {
    const data = await getUserData(db);
    const pref = Array.isArray(data) ? data.find((i) => i?.id === chatId) : null;
    return pref?.prefix || ".";
  } catch (error) {
    console.error("[menu] gagal baca prefix:", error?.message);
    return ".";
  }
}

async function loadCategories() {
  try {
    const { plugins } = await import("./index.js");
    const categories = {};
    for (const plugin of Object.values(plugins ?? {})) {
      if (!plugin?.command) continue;
      const cmds = [plugin.command].flat().filter((c) => typeof c === "string");
      if (!cmds.length) continue;
      const cat = plugin.category || "other";
      (categories[cat] ??= []).push(...cmds);
    }
    return categories;
  } catch (error) {
    throw new Error(`gagal memuat plugin: ${error?.message}`);
  }
}

function buildCategorySection(category, commands, prefix) {
  const list = commands.map((command) => `~ ${prefix}${command}`).join("\n");
  return `*${category}*\n${list}`;
}

function sortCategories(catNames) {
  const isDefault = (name) => name.toLowerCase() === DEFAULT_CATEGORY;
  return [...catNames].sort((a, b) => Number(isDefault(b)) - Number(isDefault(a)));
}

function buildMainBody(categories, prefix, query) {
  const safeQuery = query.replace(/[*_~`]/g, "").slice(0, 50);
  const sections = [`*${config.BotName}*`, INFO];

  if (query) sections.push(`_Kategori "${safeQuery}" tidak ditemukan._`);

  for (const category of sortCategories(Object.keys(categories))) {
    sections.push(buildCategorySection(category, categories[category], prefix));
  }

  return sections.join("\n\n");
}

const handler = async (m, { conn }) => {
  if (!m?.chat || !conn) return;

  const quotedOptions = m.key && m.message ? { quoted: m } : {};

  try {
    const query = (m.text ?? "").trim().split(/\s+/).slice(1).join(" ").toLowerCase();
    const [categories, prefix] = await Promise.all([loadCategories(), getPrefix(m.chat)]);
    const matched = Object.keys(categories).find((c) => c.toLowerCase() === query);

    const body = matched
      ? buildCategorySection(matched, categories[matched], prefix)
      : buildMainBody(categories, prefix, query);

    const footer = config?.OwnerName ? `\n\n_${config.OwnerName}_` : "";

    await conn.sendMessage(
      m.chat,
      {
        image: { url: THUMBNAIL },
        caption: `${body}${footer}`,
      },
      quotedOptions,
    );
  } catch (error) {
    console.error("[menu] gagal menampilkan menu:", error?.message);
    try {
      await conn.sendMessage(
        m.chat,
        { text: "Gagal menampilkan menu, silakan coba lagi." },
        quotedOptions,
      );
    } catch (sendError) {
      console.error("[menu] gagal mengirim pesan error:", sendError?.message);
    }
  }
};

handler.command = "menu";
handler.alias = ["help"];
handler.category = "Menu Grub";

export default handler;
