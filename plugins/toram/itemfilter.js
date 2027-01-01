// Filter item Toram Online berdasarkan stat (tabel item_v2 di Supabase).
//
// Dulu file ini seluruhnya dikomentari sehingga fiturnya mati. Sekarang
// dihidupkan lagi dan diperbaiki:
//   - Kolom Effects formatnya per baris (newline), bukan titik koma lagi;
//     parsing tetap menerima pemisah lama (";", "|") dan format nilai
//     "Nama Stat +20" maupun "Nama Stat: 20".
//   - Pengguna memilih stat lewat tombol list, atau mengetik langsung.
//   - Bisa nilai minimum/operator: .itemfilter cr 20, .itemfilter cr>=20
//   - Hasil diurutkan nilai stat terbesar, dibatasi 30 item teratas,
//     ketuk item untuk detailnya (lanjut ke command .item).
//   - Query database diambil per halaman (range) agar tidak terpotong
//     batas bawaan 1000 baris Supabase, lalu disaring persis di bot
//     (ilike saja tidak cukup: "ATK" ikut mengenai "MATK"/"Base ATK").
//
// Pakai:
//   .itemfilter                 -> menu tombol pilih stat
//   .itemfilter cr              -> item dengan Critical Rate, terbesar dulu
//   .itemfilter cr 20           -> Critical Rate minimal 20
//   .itemfilter cd>=10 --add    -> Critical Damage >= 10, kategori Additional
//   .itemfilter dte fire 15     -> % stronger against Fire minimal 15
//   .itemfilter help            -> bantuan cara pakai + daftar kata stat
// Alias command: .filteritem, .statitem, .filterhelp (langsung bantuan)

import { config } from "../../config.js";
import { sendText } from "../../src/config/message.js";
import { supa } from "../../src/config/supa.js";
import { logError, logWarn, userErrorMessage } from "../../src/lib/logger.js";

const MAX_TAMPIL = 30;
const UKURAN_HALAMAN_DB = 1000;
const MAKS_BARIS_DB = 10000;
const CACHE_MS = 5 * 60 * 1000;

// Daftar stat: key = alias utama (juga ID tombol), patterns = nama stat
// persis seperti tertulis di kolom Effects item_v2.
const STATS = [
  // --- serangan ---
  { key: "atk", label: "ATK", grup: "Serangan", aliases: ["attack"], patterns: ["ATK %", "ATK"] },
  { key: "atk%", label: "ATK %", grup: "Serangan", aliases: ["attack%"], patterns: ["ATK %"] },
  { key: "matk", label: "MATK", grup: "Serangan", aliases: ["magic atk", "magic attack"], patterns: ["MATK %", "MATK"] },
  { key: "matk%", label: "MATK %", grup: "Serangan", aliases: [], patterns: ["MATK %"] },
  { key: "watk", label: "Weapon ATK", grup: "Serangan", aliases: ["weapon atk", "base atk"], patterns: ["Weapon ATK %", "Weapon ATK", "Base ATK"] },
  { key: "cr", label: "Critical Rate", grup: "Serangan", aliases: ["crt", "critical", "critical rate", "crit rate"], patterns: ["Critical Rate %", "Critical Rate"] },
  { key: "cr%", label: "Critical Rate %", grup: "Serangan", aliases: ["critical rate%"], patterns: ["Critical Rate %"] },
  { key: "cd", label: "Critical Damage", grup: "Serangan", aliases: ["cdmg", "critical damage", "crit damage"], patterns: ["Critical Damage %", "Critical Damage"] },
  { key: "cd%", label: "Critical Damage %", grup: "Serangan", aliases: ["critical damage%"], patterns: ["Critical Damage %"] },
  { key: "pp", label: "Physical Pierce %", grup: "Serangan", aliases: ["physical pierce", "pierce"], patterns: ["Physical Pierce %"] },
  { key: "mpierce", label: "Magic Pierce %", grup: "Serangan", aliases: ["magic pierce"], patterns: ["Magic Pierce %"] },
  { key: "srd", label: "Short Range Damage %", grup: "Serangan", aliases: ["short range", "short range damage"], patterns: ["Short Range Damage %"] },
  { key: "lrd", label: "Long Range Damage %", grup: "Serangan", aliases: ["long range", "long range damage"], patterns: ["Long Range Damage %"] },
  { key: "unsheathe", label: "Unsheathe Attack %", grup: "Serangan", aliases: ["unsheathe attack"], patterns: ["Unsheathe Attack %", "Unsheathe Attack"] },
  { key: "anticipate", label: "Anticipate %", grup: "Serangan", aliases: [], patterns: ["Anticipate %"] },
  { key: "accuracy", label: "Accuracy", grup: "Serangan", aliases: ["hit"], patterns: ["Accuracy %", "Accuracy"] },
  { key: "stability", label: "Stability %", grup: "Serangan", aliases: ["stab"], patterns: ["Stability %", "Base Stability %"] },
  { key: "dte neutral", label: "DTE Neutral %", grup: "Damage to Element", aliases: ["dte netral"], patterns: ["% stronger against Neutral"] },
  { key: "dte fire", label: "DTE Fire %", grup: "Damage to Element", aliases: ["dte api"], patterns: ["% stronger against Fire"] },
  { key: "dte water", label: "DTE Water %", grup: "Damage to Element", aliases: ["dte air"], patterns: ["% stronger against Water"] },
  { key: "dte earth", label: "DTE Earth %", grup: "Damage to Element", aliases: ["dte bumi"], patterns: ["% stronger against Earth"] },
  { key: "dte wind", label: "DTE Wind %", grup: "Damage to Element", aliases: ["dte angin"], patterns: ["% stronger against Wind"] },
  { key: "dte light", label: "DTE Light %", grup: "Damage to Element", aliases: ["dte cahaya"], patterns: ["% stronger against Light"] },
  { key: "dte dark", label: "DTE Dark %", grup: "Damage to Element", aliases: ["dte gelap"], patterns: ["% stronger against Dark"] },
  // --- pertahanan ---
  { key: "def", label: "DEF", grup: "Pertahanan", aliases: ["base def"], patterns: ["DEF %", "DEF", "Base DEF"] },
  { key: "mdef", label: "MDEF", grup: "Pertahanan", aliases: [], patterns: ["MDEF %", "MDEF"] },
  { key: "pres", label: "Physical Resistance %", grup: "Pertahanan", aliases: ["physical resistance"], patterns: ["Physical Resistance %"] },
  { key: "mres", label: "Magic Resistance %", grup: "Pertahanan", aliases: ["magic resistance"], patterns: ["Magic Resistance %"] },
  { key: "ailment", label: "Ailment Resistance %", grup: "Pertahanan", aliases: ["ailment resistance"], patterns: ["Ailment Resistance %"] },
  { key: "guard", label: "Guard Power %", grup: "Pertahanan", aliases: ["guard power"], patterns: ["Guard Power %"] },
  { key: "evasion", label: "Evasion Recharge %", grup: "Pertahanan", aliases: ["evasion recharge"], patterns: ["Evasion Recharge %"] },
  { key: "dodge", label: "Dodge", grup: "Pertahanan", aliases: ["flee"], patterns: ["Dodge %", "Dodge"] },
  // --- HP/MP & utilitas ---
  { key: "hp", label: "MaxHP", grup: "HP/MP & Utilitas", aliases: ["maxhp", "max hp"], patterns: ["MaxHP %", "MaxHP", "HP %", "HP"] },
  { key: "mp", label: "MaxMP", grup: "HP/MP & Utilitas", aliases: ["maxmp", "max mp"], patterns: ["MaxMP %", "MaxMP", "MP"] },
  { key: "ampr", label: "Attack MP Recovery", grup: "HP/MP & Utilitas", aliases: ["attack mp recovery", "mp recovery"], patterns: ["Attack MP Recovery"] },
  { key: "aspd", label: "ASPD", grup: "HP/MP & Utilitas", aliases: ["attack speed"], patterns: ["ASPD %", "ASPD"] },
  { key: "cspd", label: "CSPD", grup: "HP/MP & Utilitas", aliases: ["cast speed"], patterns: ["CSPD %", "CSPD"] },
  { key: "motion", label: "Motion Speed %", grup: "HP/MP & Utilitas", aliases: ["motion speed"], patterns: ["Motion Speed %"] },
  { key: "aggro", label: "Aggro %", grup: "HP/MP & Utilitas", aliases: [], patterns: ["Aggro %"] },
  { key: "drop", label: "Drop Rate %", grup: "HP/MP & Utilitas", aliases: ["drop rate"], patterns: ["Drop Rate %"] },
  { key: "exp", label: "EXP Gain %", grup: "HP/MP & Utilitas", aliases: ["exp gain"], patterns: ["EXP Gain %"] },
  // --- stat dasar ---
  { key: "str", label: "STR", grup: "Stat Dasar", aliases: [], patterns: ["STR %", "STR"] },
  { key: "int", label: "INT", grup: "Stat Dasar", aliases: [], patterns: ["INT %", "INT"] },
  { key: "vit", label: "VIT", grup: "Stat Dasar", aliases: [], patterns: ["VIT %", "VIT"] },
  { key: "agi", label: "AGI", grup: "Stat Dasar", aliases: [], patterns: ["AGI %", "AGI"] },
  { key: "dex", label: "DEX", grup: "Stat Dasar", aliases: [], patterns: ["DEX %", "DEX"] },
];

const CATEGORY_FLAGS = {
  "--add": "Additional",
  "--ohs": "1 Handed Sword",
  "--ths": "2 Handed Sword",
  "--bow": "Bow",
  "--bwg": "Bowgun",
  "--hb": "Halberd",
  "--staff": "Staff",
  "--md": "Magic Device",
  "--knuck": "Knuckles",
  "--katana": "Katana",
  "--dagger": "Dagger",
  "--arrow": "Arrow",
  "--shield": "Shield",
  "--armor": "Armor",
  "--ring": "Special",
  "--usable": "Usable",
};

const normalize = (text = "") =>
  String(text).toLowerCase().replace(/\s+/g, " ").trim();

const ALIAS_MAP = new Map();
for (const stat of STATS) {
  ALIAS_MAP.set(normalize(stat.key), stat);
  for (const alias of stat.aliases) ALIAS_MAP.set(normalize(alias), stat);
}

function resolveStat(keyword) {
  return ALIAS_MAP.get(normalize(keyword)) ?? null;
}

/**
 * Urai satu baris Effects menjadi { nama, nilai, teks }.
 * Menerima "Critical Rate +20", "Critical Rate %: 5", "Base DEF: 96",
 * "% stronger against Fire +15", dan baris tanpa nilai ("Fire Element").
 */
function parseEffectLine(line) {
  const teks = String(line || "").trim();
  if (!teks) return null;
  const match = teks.match(/^(.*?)[\s:]*([+-]?\d+(?:[.,]\d+)?)\s*%?$/);
  if (match && match[1].trim()) {
    return {
      nama: normalize(match[1].replace(/:$/, "")),
      nilai: Number(match[2].replace(",", ".")),
      teks,
    };
  }
  return { nama: normalize(teks), nilai: null, teks };
}

function parseEffects(effects) {
  return String(effects || "")
    .split(/[\n;|]+/)
    .map(parseEffectLine)
    .filter(Boolean);
}

/** Nilai stat terbesar pada item untuk stat terpilih, atau null bila tidak ada. */
function extractStat(item, stat) {
  const wanted = new Set(stat.patterns.map(normalize));
  let best = null;
  for (const effect of parseEffects(item.Effects)) {
    if (!wanted.has(effect.nama)) continue;
    if (!best || (effect.nilai ?? -Infinity) > (best.nilai ?? -Infinity)) {
      best = effect;
    }
  }
  return best;
}

function compareValue(actual, operator, target) {
  if (actual === null || actual === undefined) return false;
  switch (operator) {
    case ">": return actual > target;
    case "<": return actual < target;
    case ">=": return actual >= target;
    case "<=": return actual <= target;
    case "=": return actual === target;
    default: return true;
  }
}

/** Saring + urutkan item (nilai stat terbesar dulu). Murni, mudah diuji. */
function filterItems(items, stat, operator = null, target = null) {
  const hasil = [];
  for (const item of items || []) {
    const effect = extractStat(item, stat);
    if (!effect) continue;
    if (operator && !compareValue(effect.nilai, operator, target)) continue;
    hasil.push({ item, effect });
  }
  hasil.sort((a, b) => (b.effect.nilai ?? -Infinity) - (a.effect.nilai ?? -Infinity));
  return hasil;
}

/**
 * Urai query pengguna: "cr", "cr 20", "cr>=20", "critical rate > 20",
 * "dte fire 15", boleh diikuti flag kategori "--add" di mana saja.
 */
function parseQuery(raw) {
  let query = String(raw || "").trim();
  let category = null;
  for (const [flag, value] of Object.entries(CATEGORY_FLAGS)) {
    const regex = new RegExp(`(^|\\s)${flag}(?=\\s|$)`, "i");
    if (regex.test(query)) {
      category = value;
      query = query.replace(regex, " ").replace(/\s+/g, " ").trim();
      break;
    }
  }
  if (!query) return { stat: null, operator: null, target: null, category, query };

  const withOperator = query.match(/^(.+?)\s*(>=|<=|>|<|=)\s*(-?\d+(?:[.,]\d+)?)$/);
  if (withOperator) {
    const stat = resolveStat(withOperator[1]);
    if (stat) {
      return {
        stat,
        operator: withOperator[2],
        target: Number(withOperator[3].replace(",", ".")),
        category,
        query,
      };
    }
  }

  const whole = resolveStat(query);
  if (whole) return { stat: whole, operator: null, target: null, category, query };

  const withMinimum = query.match(/^(.+?)\s+(-?\d+(?:[.,]\d+)?)$/);
  if (withMinimum) {
    const stat = resolveStat(withMinimum[1]);
    if (stat) {
      return {
        stat,
        operator: ">=",
        target: Number(withMinimum[2].replace(",", ".")),
        category,
        query,
      };
    }
  }

  return { stat: null, operator: null, target: null, category, query };
}

// ---------- ambil data dari Supabase (per halaman + cache singkat) ----------
const cache = new Map();

async function fetchItems(stat, category) {
  const kunci = `${stat.key}|${category || ""}`;
  const cached = cache.get(kunci);
  if (cached && Date.now() - cached.waktu < CACHE_MS) return cached.data;

  // Kata kunci ilike memakai potongan nama stat terpanjang agar hasil
  // kasarnya sempit; penyaringan persisnya dilakukan filterItems().
  const keywords = [...new Set(stat.patterns.map((p) => p.replace(/ %$/, "")))];
  const orFilter = keywords
    .map((k) => `Effects.ilike.%${k.replace(/[%(),]/g, "")}%`)
    .join(",");

  const semua = [];
  for (let from = 0; from < MAKS_BARIS_DB; from += UKURAN_HALAMAN_DB) {
    let db = supa
      .from("item_v2")
      .select("ItemName, Category, Process, Duration, Effects, ObtainedFrom")
      .or(orFilter);
    if (category) db = db.eq("Category", category);
    const { data, error } = await db.range(from, from + UKURAN_HALAMAN_DB - 1);
    if (error) throw error;
    if (!data?.length) break;
    semua.push(...data);
    if (data.length < UKURAN_HALAMAN_DB) break;
  }

  cache.set(kunci, { waktu: Date.now(), data: semua });
  return semua;
}

// ---------- kirim tombol + fallback teks ----------
async function kirimPilihan(conn, m, { text, judulTombol, sections }) {
  try {
    return await conn.sendButton(m.chat, {
      text,
      footer: config.OwnerName,
      buttons: [
        {
          name: "single_select",
          buttonParamsJson: JSON.stringify({ title: judulTombol, sections }),
        },
      ],
      bottom_sheet: true,
      bottom_name: "Filter Stat Item",
    });
  } catch (err) {
    logWarn("itemfilter:tombol", "Tombol list gagal dikirim, memakai fallback teks.", { err });
    const daftar = sections
      .flatMap((s) => s.rows)
      .map((r, i) => `${i + 1}. ${r.title}${r.description ? ` — ${r.description}` : ""}\n   Ketik: ${r.id}`)
      .join("\n");
    return sendText(
      conn,
      m.chat,
      `${text}\n\n(Tombol tidak bisa ditampilkan, pilih dengan mengetik perintahnya ya)\n\n${daftar}`,
      m,
    );
  }
}

function menuStat(conn, m) {
  const grups = [...new Set(STATS.map((s) => s.grup))];
  const sections = grups.map((grup) => ({
    title: grup,
    rows: STATS.filter((s) => s.grup === grup).map((s) => ({
      title: s.label,
      description: `Item dengan ${s.label} terbesar — .itemfilter ${s.key}`,
      id: `.itemfilter ${s.key}`,
    })),
  }));
  const text = [
    "*Filter Item Berdasarkan Stat*",
    "Pilih stat di tombol bawah, nanti itemnya diurutkan dari nilai terbesar.",
    "",
    "Bisa juga diketik langsung dengan nilai minimum, contoh:",
    "• .itemfilter cr 20 — Critical Rate minimal 20",
    "• .itemfilter cd>=10 --add — Critical Damage ≥ 10 di Additional",
    "• .itemfilter dte fire 15 — DTE Fire minimal 15",
    "• .itemfilter atk% 10 --ohs — ATK % minimal 10 di 1 Handed Sword",
    "",
    "Bantuan lengkap + daftar kata stat: .itemfilter help",
    "Flag kategori: --ohs --ths --bow --bwg --hb --staff --md --knuck --katana --dagger --arrow --shield --armor --add --ring --usable",
  ].join("\n");
  return kirimPilihan(conn, m, { text, judulTombol: "Pilih Stat", sections });
}

// ---------- bantuan cara pakai + daftar kata stat ----------
// Dibangkitkan dari STATS & CATEGORY_FLAGS di atas agar daftarnya selalu
// sama persis dengan yang benar-benar bisa dituliskan.
const KATA_BANTUAN = ["help", "bantuan", "cara", "panduan", "tolong"];

function barisStat(stat) {
  const alias = stat.aliases.length ? ` (juga: ${stat.aliases.join(", ")})` : "";
  return `• *${stat.key}* — ${stat.label}${alias}\n  contoh: .itemfilter ${stat.key} 10`;
}

function teksBantuanGrup(grup) {
  const stats = STATS.filter((s) => s.grup === grup);
  if (!stats.length) return null;
  return [
    `*Kata stat grup ${grup}*`,
    "Tulis kata tebalnya setelah .itemfilter, boleh ditambah nilai minimum:",
    "",
    ...stats.map(barisStat),
    "",
    "Grup lain: .itemfilter help serangan / dte / pertahanan / utilitas / dasar",
    "Bantuan lengkap: .itemfilter help",
  ].join("\n");
}

const GRUP_BANTUAN = {
  serangan: "Serangan",
  attack: "Serangan",
  dte: "Damage to Element",
  elemen: "Damage to Element",
  pertahanan: "Pertahanan",
  defense: "Pertahanan",
  utilitas: "HP/MP & Utilitas",
  "hp/mp": "HP/MP & Utilitas",
  dasar: "Stat Dasar",
  "stat dasar": "Stat Dasar",
};

function teksBantuan() {
  const grups = [...new Set(STATS.map((s) => s.grup))];
  const daftarStat = grups.flatMap((grup) => [
    `*${grup}*`,
    ...STATS.filter((s) => s.grup === grup).map(
      (s) => `• ${s.key} — ${s.label}${s.aliases.length ? ` (juga: ${s.aliases.join(", ")})` : ""}`,
    ),
    "",
  ]);
  const daftarFlag = Object.entries(CATEGORY_FLAGS)
    .map(([flag, kategori]) => `${flag} (${kategori})`)
    .join(", ");
  return [
    "*Bantuan Filter Stat Item*",
    "Mencari item Toram berdasarkan stat, hasil diurutkan dari nilai terbesar (30 teratas), ketuk item untuk detailnya.",
    "",
    "*Cara pakai*",
    "• .itemfilter — menu tombol pilih stat",
    "• .itemfilter <stat> — semua item dengan stat itu, terbesar dulu",
    "• .itemfilter <stat> <nilai> — nilai minimum (sama dengan >=)",
    "• .itemfilter <stat>>=<nilai> — operator juga bisa: >=, >, <=, <, =",
    "• .itemfilter <stat> <nilai> --<kategori> — batasi kategori item",
    "",
    "*Contoh nyata*",
    "• .itemfilter cr 20 — Critical Rate minimal 20",
    "• .itemfilter cd>=10 — Critical Damage minimal 10",
    "• .itemfilter critical rate > 25 — nama panjang juga bisa",
    "• .itemfilter dte fire 15 — DTE Fire minimal 15",
    "• .itemfilter atk% 10 --ohs — ATK % minimal 10 di 1 Handed Sword",
    "• .itemfilter ampr --ring — Attack MP Recovery di Special",
    "",
    "*Kata stat yang bisa dituliskan*",
    ...daftarStat,
    "Catatan: kata tanpa % (atk, cr, cd, dst) mencari versi flat dan persen; kata dengan % (atk%, cr%, cd%, matk%) hanya versi persennya.",
    "",
    "*Flag kategori* (tulis di akhir perintah)",
    daftarFlag,
    "",
    "*Bantuan per grup*",
    ".itemfilter help serangan • dte • pertahanan • utilitas • dasar",
    "Alias command: .filteritem, .statitem, .filterhelp",
  ].join("\n");
}

function menuBantuan(conn, m, argGrup = "") {
  const grup = GRUP_BANTUAN[normalize(argGrup)];
  if (grup) return sendText(conn, m.chat, teksBantuanGrup(grup), m);
  const grups = [...new Set(STATS.map((s) => s.grup))];
  const kataGrup = {
    Serangan: "serangan",
    "Damage to Element": "dte",
    Pertahanan: "pertahanan",
    "HP/MP & Utilitas": "utilitas",
    "Stat Dasar": "dasar",
  };
  return kirimPilihan(conn, m, {
    text: teksBantuan(),
    judulTombol: "Bantuan per Grup",
    sections: [
      {
        title: "Lihat kata stat per grup",
        rows: grups.map((g) => ({
          title: g,
          description: `${STATS.filter((s) => s.grup === g).length} kata stat + contoh`,
          id: `.itemfilter help ${kataGrup[g]}`,
        })),
      },
    ],
  });
}

const handler = async (m, { conn, command }) => {
  try {
    const raw = String(m.text || "").replace(/^\S+\s*/, "").trim();
    // .filterhelp langsung membuka bantuan; .itemfilter help/bantuan/cara juga.
    if (normalize(command) === "filterhelp") return menuBantuan(conn, m, raw);
    const [kataPertama, ...sisa] = raw.split(/\s+/);
    if (KATA_BANTUAN.includes(normalize(kataPertama))) {
      return menuBantuan(conn, m, sisa.join(" "));
    }
    if (!raw) return menuStat(conn, m);

    const { stat, operator, target, category, query } = parseQuery(raw);
    if (!stat) {
      return sendText(
        conn,
        m.chat,
        `Stat "${query}" tidak dikenali.\n` +
          "Contoh stat: atk, matk, cr, cd, hp, mp, ampr, aspd, cspd, pp, mpierce, " +
          "srd, lrd, unsheathe, stability, pres, mres, str, int, vit, agi, dex, " +
          "dte fire, dte dark, dan lainnya.\n" +
          "Ketik .itemfilter untuk memilih lewat tombol, atau .itemfilter help untuk daftar kata stat lengkap.",
        m,
      );
    }

    const items = await fetchItems(stat, category);
    const hasil = filterItems(items, stat, operator, target);

    const labelQuery =
      `${stat.label}${operator ? ` ${operator} ${target}` : ""}` +
      (category ? ` (${category})` : "");

    if (!hasil.length) {
      return sendText(
        conn,
        m.chat,
        `Tidak ada item yang cocok untuk filter ${labelQuery}.\n` +
          "Coba turunkan nilai minimumnya atau ganti kategori.",
        m,
      );
    }

    const tampil = hasil.slice(0, MAX_TAMPIL);
    const text =
      `Ditemukan *${hasil.length}* item untuk *${labelQuery}*, ` +
      `diurutkan dari nilai terbesar` +
      (hasil.length > MAX_TAMPIL ? ` (ditampilkan ${MAX_TAMPIL} teratas)` : "") +
      ".\nPilih item untuk melihat detailnya:";

    return kirimPilihan(conn, m, {
      text,
      judulTombol: "Pilih Item",
      sections: [
        {
          title: labelQuery.slice(0, 60),
          rows: tampil.map(({ item, effect }) => ({
            title: String(item.ItemName).slice(0, 60),
            description: `${effect.teks} • ${item.Category || "-"}`.slice(0, 72),
            id: `.item ${item.ItemName}`,
          })),
        },
      ],
    });
  } catch (err) {
    logError("itemfilter", "Gagal menjalankan filter stat item.", { err });
    return sendText(conn, m.chat, userErrorMessage("itemfilter"), m);
  }
};

handler.command = "itemfilter";
handler.alias = ["filteritem", "statitem", "filterhelp"];
handler.category = "Menu Toram";
handler.submenu = "Toram";

export default handler;

// Diekspor untuk pengujian logika tanpa database/WhatsApp.
export const __test = { STATS, CATEGORY_FLAGS, resolveStat, parseQuery, parseEffects, filterItems, teksBantuan, teksBantuanGrup };
