// Filter item Toram Online berdasarkan stat (tabel item_v2 di Supabase).
//
// Dulu file ini seluruhnya dikomentari sehingga fiturnya mati. Sekarang
// dihidupkan lagi dan diperbaiki:
//   - Kolom Effects formatnya per baris (newline), bukan titik koma lagi;
//     parsing tetap menerima pemisah lama (";", "|") dan format nilai
//     "Nama Stat +20" maupun "Nama Stat: 20".
//   - Pengguna memilih stat lewat tombol list (grup -> stat ->
//     persen/flat bila stat punya dua varian), lalu mengetik sendiri
//     nilai minimumnya; atau mengetik langsung sebagai jalan pintas.
//   - Bisa nilai minimum/operator: .itemfilter cr 20, .itemfilter cr>=20
//   - Hasil diurutkan nilai stat terbesar, dibatasi 30 item teratas,
//     ketuk item untuk detailnya (lanjut ke command .item).
//   - Query database diambil per halaman (range) agar tidak terpotong
//     batas bawaan 1000 baris Supabase, lalu disaring persis di bot
//     (ilike saja tidak cukup: "ATK" ikut mengenai "MATK"/"Base ATK").
//   - Semua stat angka di data item Coryn Club masuk daftar STATS di
//     bawah (124 entri, 146 pola nama Effects), termasuk Base ATK/DEF,
//     Potential, elemen, resistance per elemen, barrier/reduce, ATK/MATK
//     UP & DOWN, dan stat langka lain. Yang sengaja tidak dimasukkan
//     hanya kalimat deskripsi item usable (teleport, tambah slot, learn
//     skill, unlock emotion, reset stat, dst) dan baris "Upgrade for ...".
//     Baris bersyarat seperti "Shield only: Aggro % +9" tetap terbaca
//     sebagai stat Aggro %.
//
// Pakai:
//   .itemfilter                 -> tombol grup -> stat -> persen/flat,
//                                  lalu ketik nilai minimumnya (mis. 20)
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
  { key: "base atk", label: "Base ATK", grup: "Serangan", aliases: ["baseatk"], patterns: ["Base ATK"] },
  { key: "watk", label: "Weapon ATK", grup: "Serangan", aliases: ["weapon atk"], patterns: ["Weapon ATK %", "Weapon ATK"] },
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
  { key: "absolute accuracy", label: "Absolute Accuracy %", grup: "Serangan", aliases: ["abs accuracy", "absolute acc"], patterns: ["Absolute Accuracy %"] },
  { key: "stability", label: "Stability %", grup: "Serangan", aliases: ["stab"], patterns: ["Stability %"] },
  { key: "base stability", label: "Base Stability %", grup: "Serangan", aliases: ["base stab"], patterns: ["Base Stability %"] },
  { key: "guard break", label: "Guard Break %", grup: "Serangan", aliases: [], patterns: ["Guard Break %"] },
  { key: "additional melee", label: "Additional Melee %", grup: "Serangan", aliases: ["add melee"], patterns: ["Additional Melee %"] },
  { key: "additional magic", label: "Additional Magic %", grup: "Serangan", aliases: ["add magic"], patterns: ["Additional Magic %"] },
  { key: "attack range", label: "Attack Range (m)", grup: "Serangan", aliases: ["range"], patterns: ["Attack Range (m)"] },
  { key: "damage to boss", label: "Damage to Boss %", grup: "Serangan", aliases: ["dmg to boss"], patterns: ["Damage to Boss %"] },
  // --- atk/matk up & down ---
  { key: "atk up agi", label: "ATK UP (AGI %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK UP (AGI %)"] },
  { key: "atk up int", label: "ATK UP (INT %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK UP (INT %)"] },
  { key: "atk up vit", label: "ATK UP (VIT %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK UP (VIT %)"] },
  { key: "atk up str", label: "ATK UP (STR %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK UP (STR %)"] },
  { key: "atk up dex", label: "ATK UP (DEX %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK UP (DEX %)"] },
  { key: "atk down agi", label: "ATK DOWN (AGI %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK DOWN (AGI %)"] },
  { key: "atk down dex", label: "ATK DOWN (DEX %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK DOWN (DEX %)"] },
  { key: "atk down str", label: "ATK DOWN (STR %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK DOWN (STR %)"] },
  { key: "atk down vit", label: "ATK DOWN (VIT %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["ATK DOWN (VIT %)"] },
  { key: "matk up vit", label: "MATK UP (VIT %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["MATK UP (VIT %)"] },
  { key: "matk up str", label: "MATK UP (STR %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["MATK UP (STR %)"] },
  { key: "matk up agi", label: "MATK UP (AGI %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["MATK UP (AGI %)"] },
  { key: "matk up dex", label: "MATK UP (DEX %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["MATK UP (DEX %)"] },
  { key: "matk up int", label: "MATK UP (INT %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["MATK UP (INT %)"] },
  { key: "matk down dex", label: "MATK DOWN (DEX %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["MATK DOWN (DEX %)"] },
  { key: "matk down vit", label: "MATK DOWN (VIT %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["MATK DOWN (VIT %)"] },
  { key: "matk down str", label: "MATK DOWN (STR %)", grup: "ATK/MATK UP & DOWN", aliases: [], patterns: ["MATK DOWN (STR %)"] },
  // --- damage to element ---
  { key: "dte neutral", label: "DTE Neutral %", grup: "Damage to Element", aliases: ["dte netral", "stronger against neutral"], patterns: ["% stronger against Neutral"] },
  { key: "dte fire", label: "DTE Fire %", grup: "Damage to Element", aliases: ["dte api", "stronger against fire"], patterns: ["% stronger against Fire"] },
  { key: "dte water", label: "DTE Water %", grup: "Damage to Element", aliases: ["dte air", "stronger against water"], patterns: ["% stronger against Water"] },
  { key: "dte earth", label: "DTE Earth %", grup: "Damage to Element", aliases: ["dte bumi", "stronger against earth"], patterns: ["% stronger against Earth"] },
  { key: "dte wind", label: "DTE Wind %", grup: "Damage to Element", aliases: ["dte angin", "stronger against wind"], patterns: ["% stronger against Wind"] },
  { key: "dte light", label: "DTE Light %", grup: "Damage to Element", aliases: ["dte cahaya", "stronger against light"], patterns: ["% stronger against Light"] },
  { key: "dte dark", label: "DTE Dark %", grup: "Damage to Element", aliases: ["dte gelap", "stronger against dark"], patterns: ["% stronger against Dark"] },
  { key: "fire element", label: "Fire Element", grup: "Damage to Element", aliases: ["elemen api"], patterns: ["Fire Element"] },
  { key: "water element", label: "Water Element", grup: "Damage to Element", aliases: ["elemen air"], patterns: ["Water Element"] },
  { key: "earth element", label: "Earth Element", grup: "Damage to Element", aliases: ["elemen bumi"], patterns: ["Earth Element"] },
  { key: "wind element", label: "Wind Element", grup: "Damage to Element", aliases: ["elemen angin"], patterns: ["Wind Element"] },
  { key: "light element", label: "Light Element", grup: "Damage to Element", aliases: ["elemen cahaya"], patterns: ["Light Element"] },
  { key: "dark element", label: "Dark Element", grup: "Damage to Element", aliases: ["elemen gelap"], patterns: ["Dark Element"] },
  { key: "mana element", label: "Mana Element", grup: "Damage to Element", aliases: ["elemen mana"], patterns: ["Mana Element"] },
  // --- pertahanan ---
  { key: "def", label: "DEF", grup: "Pertahanan", aliases: [], patterns: ["DEF %", "DEF"] },
  { key: "base def", label: "Base DEF", grup: "Pertahanan", aliases: ["basedef"], patterns: ["Base DEF"] },
  { key: "mdef", label: "MDEF", grup: "Pertahanan", aliases: [], patterns: ["MDEF %", "MDEF"] },
  { key: "pres", label: "Physical Resistance %", grup: "Pertahanan", aliases: ["physical resistance"], patterns: ["Physical Resistance %"] },
  { key: "mres", label: "Magic Resistance %", grup: "Pertahanan", aliases: ["magic resistance"], patterns: ["Magic Resistance %"] },
  { key: "ailment", label: "Ailment Resistance %", grup: "Pertahanan", aliases: ["ailment resistance"], patterns: ["Ailment Resistance %"] },
  { key: "guard", label: "Guard Power %", grup: "Pertahanan", aliases: ["guard power"], patterns: ["Guard Power %"] },
  { key: "guard recharge", label: "Guard Recharge %", grup: "Pertahanan", aliases: [], patterns: ["Guard Recharge %"] },
  { key: "evasion", label: "Evasion Recharge %", grup: "Pertahanan", aliases: ["evasion recharge"], patterns: ["Evasion Recharge %"] },
  { key: "dodge", label: "Dodge", grup: "Pertahanan", aliases: ["flee"], patterns: ["Dodge %", "Dodge"] },
  { key: "absolute dodge", label: "Absolute Dodge %", grup: "Pertahanan", aliases: ["abs dodge"], patterns: ["Absolute Dodge %"] },
  { key: "neutral resistance", label: "Neutral Resistance %", grup: "Pertahanan", aliases: [], patterns: ["Neutral Resistance %"] },
  { key: "fire resistance", label: "Fire Resistance %", grup: "Pertahanan", aliases: [], patterns: ["Fire resistance %"] },
  { key: "water resistance", label: "Water Resistance %", grup: "Pertahanan", aliases: [], patterns: ["Water resistance %"] },
  { key: "earth resistance", label: "Earth Resistance %", grup: "Pertahanan", aliases: [], patterns: ["Earth resistance %"] },
  { key: "wind resistance", label: "Wind Resistance %", grup: "Pertahanan", aliases: [], patterns: ["Wind resistance %"] },
  { key: "light resistance", label: "Light Resistance %", grup: "Pertahanan", aliases: [], patterns: ["Light resistance %", "Light Resistance"] },
  { key: "dark resistance", label: "Dark Resistance %", grup: "Pertahanan", aliases: [], patterns: ["Dark resistance %"] },
  { key: "thrust resistance", label: "Thrust Resistance %", grup: "Pertahanan", aliases: [], patterns: ["Thrust Resistance %"] },
  { key: "damage from boss", label: "Damage from Boss %", grup: "Pertahanan", aliases: ["dmg from boss"], patterns: ["Damage from Boss %"] },
  // --- barrier & reduce ---
  { key: "fractional barrier", label: "Fractional Barrier %", grup: "Barrier & Reduce", aliases: [], patterns: ["Fractional Barrier %"] },
  { key: "physical barrier", label: "Physical Barrier", grup: "Barrier & Reduce", aliases: [], patterns: ["Physical Barrier"] },
  { key: "magic barrier", label: "Magic Barrier", grup: "Barrier & Reduce", aliases: [], patterns: ["Magic Barrier"] },
  { key: "barrier cooldown", label: "Barrier Cooldown %", grup: "Barrier & Reduce", aliases: [], patterns: ["Barrier Cooldown %"] },
  { key: "reflect", label: "Reflect %", grup: "Barrier & Reduce", aliases: [], patterns: ["Reflect %"] },
  { key: "recoil", label: "Recoil %", grup: "Barrier & Reduce", aliases: [], patterns: ["Recoil %"] },
  { key: "reduce bowling", label: "Reduce Dmg (Bowling) %", grup: "Barrier & Reduce", aliases: ["reduce dmg bowling"], patterns: ["Reduce Dmg (Bowling) %"] },
  { key: "reduce bullet", label: "Reduce Dmg (Bullet) %", grup: "Barrier & Reduce", aliases: ["reduce dmg bullet"], patterns: ["Reduce Dmg (Bullet) %"] },
  { key: "reduce floor", label: "Reduce Dmg (Floor) %", grup: "Barrier & Reduce", aliases: ["reduce dmg floor"], patterns: ["Reduce Dmg (Floor) %"] },
  { key: "reduce meteor", label: "Reduce Dmg (Meteor) %", grup: "Barrier & Reduce", aliases: ["reduce dmg meteor"], patterns: ["Reduce Dmg (Meteor) %"] },
  { key: "reduce foe epicenter", label: "Reduce Dmg (Foe Epicenter) %", grup: "Barrier & Reduce", aliases: ["reduce dmg foe epicenter"], patterns: ["Reduce Dmg (Foe Epicenter) %"] },
  { key: "reduce player epicenter", label: "Reduce Dmg (Player Epicenter) %", grup: "Barrier & Reduce", aliases: ["reduce dmg player epicenter"], patterns: ["Reduce Dmg (Player Epicenter) %"] },
  { key: "reduce charge", label: "Reduce Dmg (Charge) %", grup: "Barrier & Reduce", aliases: ["reduce dmg charge"], patterns: ["Reduce Dmg (Charge) %"] },
  { key: "reduce straight line", label: "Reduce Dmg (Straight Line) %", grup: "Barrier & Reduce", aliases: ["reduce dmg straight line"], patterns: ["Reduce Dmg (Straight Line) %"] },
  { key: "reduce explosion", label: "Reduce Explosion %", grup: "Barrier & Reduce", aliases: [], patterns: ["Reduce Explosion %"] },
  { key: "reduce vortex", label: "Reduce Vortex %", grup: "Barrier & Reduce", aliases: [], patterns: ["Reduce Vortex %"] },
  // --- hp/mp & utilitas ---
  { key: "hp", label: "HP", grup: "HP/MP & Utilitas", aliases: [], patterns: ["HP %", "HP"] },
  { key: "maxhp", label: "MaxHP", grup: "HP/MP & Utilitas", aliases: ["max hp"], patterns: ["MaxHP %", "MaxHP"] },
  { key: "mp", label: "MP", grup: "HP/MP & Utilitas", aliases: [], patterns: ["MP %", "MP"] },
  { key: "maxmp", label: "MaxMP", grup: "HP/MP & Utilitas", aliases: ["max mp"], patterns: ["MaxMP %", "MaxMP"] },
  { key: "ampr", label: "Attack MP Recovery", grup: "HP/MP & Utilitas", aliases: ["attack mp recovery", "mp recovery"], patterns: ["Attack MP Recovery %", "Attack MP Recovery"] },
  { key: "aspd", label: "ASPD", grup: "HP/MP & Utilitas", aliases: ["attack speed"], patterns: ["ASPD %", "ASPD"] },
  { key: "cspd", label: "CSPD", grup: "HP/MP & Utilitas", aliases: ["cast speed"], patterns: ["CSPD %", "CSPD"] },
  { key: "motion", label: "Motion Speed %", grup: "HP/MP & Utilitas", aliases: ["motion speed"], patterns: ["Motion Speed %"] },
  { key: "aggro", label: "Aggro %", grup: "HP/MP & Utilitas", aliases: [], patterns: ["Aggro %"] },
  { key: "drop", label: "Drop Rate %", grup: "HP/MP & Utilitas", aliases: ["drop rate"], patterns: ["Drop Rate %"] },
  { key: "base drop", label: "Base Drop Rate %", grup: "HP/MP & Utilitas", aliases: ["base drop rate"], patterns: ["Base Drop Rate %"] },
  { key: "exp", label: "EXP Gain %", grup: "HP/MP & Utilitas", aliases: ["exp gain"], patterns: ["EXP Gain %"] },
  { key: "pet exp", label: "Pet EXP %", grup: "HP/MP & Utilitas", aliases: [], patterns: ["Pet EXP %"] },
  { key: "natural hp regen", label: "Natural HP Regen", grup: "HP/MP & Utilitas", aliases: ["hp regen"], patterns: ["Natural HP Regen %", "Natural HP Regen"] },
  { key: "natural mp regen", label: "Natural MP Regen", grup: "HP/MP & Utilitas", aliases: ["mp regen"], patterns: ["Natural MP Regen %", "Natural MP Regen"] },
  { key: "revive time", label: "Revive Time %", grup: "HP/MP & Utilitas", aliases: [], patterns: ["Revive Time %"] },
  { key: "invincible aid", label: "Invincible Aid (sec)", grup: "HP/MP & Utilitas", aliases: [], patterns: ["Invincible Aid (sec)"] },
  { key: "item cooldown", label: "Item Cooldown", grup: "HP/MP & Utilitas", aliases: [], patterns: ["Item Cooldown"] },
  { key: "refine success", label: "Refine Success Rate %", grup: "HP/MP & Utilitas", aliases: ["refine success rate"], patterns: ["Refine Success Rate %", "Refine Success Rate % (flat)"] },
  { key: "prevents degradation", label: "Prevents Degradation %", grup: "HP/MP & Utilitas", aliases: ["anti degradation", "anti-deg"], patterns: ["Prevents degradation %"] },
  { key: "gem dust", label: "Gem Dust Drop Amount %", grup: "HP/MP & Utilitas", aliases: ["gem dust drop"], patterns: ["Gem Dust Drop Amount %"] },
  // --- stat dasar ---
  { key: "str", label: "STR", grup: "Stat Dasar", aliases: [], patterns: ["STR %", "STR"] },
  { key: "int", label: "INT", grup: "Stat Dasar", aliases: [], patterns: ["INT %", "INT"] },
  { key: "vit", label: "VIT", grup: "Stat Dasar", aliases: [], patterns: ["VIT %", "VIT"] },
  { key: "agi", label: "AGI", grup: "Stat Dasar", aliases: [], patterns: ["AGI %", "AGI"] },
  { key: "dex", label: "DEX", grup: "Stat Dasar", aliases: [], patterns: ["DEX %", "DEX"] },
  // --- lainnya ---
  { key: "potential", label: "Potential", grup: "Lainnya", aliases: ["pot"], patterns: ["Potential"] },
  { key: "tumble unavailable", label: "Tumble Unavailable", grup: "Lainnya", aliases: ["anti tumble"], patterns: ["Tumble Unavailable"] },
  { key: "flinch unavailable", label: "Flinch Unavailable", grup: "Lainnya", aliases: ["anti flinch"], patterns: ["Flinch Unavailable"] },
  { key: "stun unavailable", label: "Stun Unavailable", grup: "Lainnya", aliases: ["anti stun"], patterns: ["Stun Unavailable"] },
  { key: "prevents ailment", label: "Prevents Ailment Once", grup: "Lainnya", aliases: [], patterns: ["Prevents ailment once. Invalid against immobilization."] },
  { key: "equipment lost", label: "Equipment Lost When Failed", grup: "Lainnya", aliases: [], patterns: ["Equipment lost when failed"] },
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

/**
 * Varian persen/flat sebuah stat, diturunkan dari patterns-nya:
 * pola berakhiran " %" adalah varian persen, sisanya varian flat.
 * Stat yang hanya punya satu jenis pola hanya punya satu varian.
 * Contoh: cr -> [Critical Rate %, Critical Rate flat];
 * pp -> [Physical Pierce %]; ampr -> [Attack MP Recovery flat].
 */
function variantsOf(stat) {
  const persen = stat.patterns.filter((p) => p.endsWith(" %"));
  const flat = stat.patterns.filter((p) => !p.endsWith(" %"));
  const labelDasar = stat.label.replace(/ %$/, "");
  const varian = [];
  if (persen.length) {
    varian.push({
      jenis: "persen",
      key: `${stat.key}:persen`,
      label: `${labelDasar} %`,
      grup: stat.grup,
      aliases: [],
      patterns: persen,
    });
  }
  if (flat.length) {
    varian.push({
      jenis: "flat",
      key: `${stat.key}:flat`,
      label: `${labelDasar} flat`,
      grup: stat.grup,
      aliases: [],
      patterns: flat,
    });
  }
  return varian;
}

/** Varian gabungan persen + flat (perilaku lama kata tanpa %). */
function variantSemua(stat) {
  const labelDasar = stat.label.replace(/ %$/, "");
  return {
    jenis: "semua",
    key: `${stat.key}:semua`,
    label: `${labelDasar} (persen + flat)`,
    grup: stat.grup,
    aliases: [],
    patterns: stat.patterns,
  };
}

const ALIAS_MAP = new Map();
for (const stat of STATS) {
  ALIAS_MAP.set(normalize(stat.key), stat);
  for (const alias of stat.aliases) ALIAS_MAP.set(normalize(alias), stat);
}
// Kata ketik untuk varian: "cr%" hanya persen, "cr flat" hanya flat
// (juga untuk stat yang belum punya entri % sendiri, mis. hp%, str flat).
for (const stat of STATS) {
  if (stat.key.endsWith("%")) continue;
  for (const varian of variantsOf(stat)) {
    if (varian.jenis === "persen" && !ALIAS_MAP.has(normalize(`${stat.key}%`))) {
      ALIAS_MAP.set(normalize(`${stat.key}%`), varian);
    }
    if (varian.jenis === "flat") {
      for (const kata of [stat.key, ...stat.aliases]) {
        const aliasFlat = normalize(`${kata} flat`);
        if (!ALIAS_MAP.has(aliasFlat)) ALIAS_MAP.set(aliasFlat, varian);
      }
    }
  }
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
      // Buang awalan syarat senjata/armor: "Shield only: Aggro %" -> "aggro %".
      nama: normalize(match[1].replace(/:$/, "").replace(/^.+?\bonly:\s*/i, "")),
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
  const keywords = [
    ...new Set(
      stat.patterns.map((p) =>
        p
          .replace(/^%\s*/, "")
          .replace(/\s*%$/, "")
          .split("(")[0]
          .trim(),
      ),
    ),
  ].filter(Boolean);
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

/** Tombol tap langsung (quick_reply), fallback teks berisi perintahnya. */
async function kirimTombolCepat(conn, m, text, tombol) {
  try {
    return await conn.sendButton(m.chat, {
      text,
      footer: config.OwnerName,
      buttons: tombol.map((t) => ({
        name: "quick_reply",
        buttonParamsJson: JSON.stringify({ display_text: t.label, id: t.id }),
      })),
      bottom_sheet: true,
      bottom_name: "Filter Stat Item",
    });
  } catch (err) {
    logWarn("itemfilter:tombol", "Tombol cepat gagal dikirim, memakai fallback teks.", { err });
    const daftar = tombol.map((t) => `• ${t.label}: ketik ${t.id}`).join("\n");
    return sendText(conn, m.chat, `${text}\n\n(Tombol tidak bisa ditampilkan)\n${daftar}`, m);
  }
}

// ---------- sesi menunggu ketikan nilai minimum ----------
// Kunci per chat+pengirim agar sesi orang lain di grup tidak terganggu.
// Balasan ber-prefix tidak pernah masuk ke sini (handler.js meneruskannya
// sebagai command), dan command lain membatalkan sesi (onCommandStart).
const SESI_MS = 2 * 60 * 1000;
const sesiNilai = new Map();

const kunciSesi = (m) => `${m.chat}|${m.sender || m.key?.participant || m.key?.remoteJid || ""}`;

function ambilSesi(m) {
  const sesi = sesiNilai.get(kunciSesi(m));
  if (!sesi) return null;
  if (Date.now() > sesi.kedaluwarsa) {
    sesiNilai.delete(kunciSesi(m));
    return null;
  }
  return sesi;
}

function hapusSesi(m) {
  sesiNilai.delete(kunciSesi(m));
}

/** Nilai minimum yang diketik pengguna: "20", "20%", "20,5", ">=20". */
function parseNilaiKetik(text) {
  const match = String(text || "").trim().match(/^(?:>=)?\s*([+-]?\d+(?:[.,]\d+)?)\s*%?$/);
  return match ? Number(match[1].replace(",", ".")) : null;
}

const KATA_GRUP = {
  Serangan: "serangan",
  "ATK/MATK UP & DOWN": "updown",
  "Damage to Element": "dte",
  Pertahanan: "pertahanan",
  "Barrier & Reduce": "barrier",
  "HP/MP & Utilitas": "utilitas",
  "Stat Dasar": "dasar",
  Lainnya: "lainnya",
};

/** Langkah 1: tombol grup stat. */
function menuGrup(conn, m) {
  const grups = [...new Set(STATS.map((s) => s.grup))];
  const text = [
    "*Filter Item Berdasarkan Stat*",
    "Pilih grup stat di tombol bawah, lalu pilih statnya. Kalau statnya punya versi persen dan flat, nanti dipilih juga lewat tombol. Terakhir kamu ketik sendiri nilai minimumnya, mis. 20.",
    "",
    "Jalan pintas ketik langsung juga bisa, contoh:",
    "• .itemfilter cr 20 — Critical Rate minimal 20",
    "• .itemfilter cd>=10 --add — Critical Damage ≥ 10 di Additional",
    "• .itemfilter dte fire 15 — DTE Fire minimal 15",
    "• .itemfilter atk% 10 --ohs — ATK % minimal 10 di 1 Handed Sword",
    "",
    "Bantuan lengkap + daftar kata stat: .itemfilter help",
  ].join("\n");
  return kirimPilihan(conn, m, {
    text,
    judulTombol: "Pilih Grup Stat",
    sections: [
      {
        title: "Grup Stat",
        rows: [
          ...grups.map((grup) => ({
            title: grup,
            description: `${STATS.filter((s) => s.grup === grup && !s.key.endsWith("%")).length} stat — ketuk untuk memilih`,
            id: `.itemfilter grup ${KATA_GRUP[grup]}`,
          })),
          {
            title: "Bantuan cara pakai",
            description: "Daftar kata stat yang bisa dituliskan",
            id: ".itemfilter help",
          },
        ],
      },
    ],
  });
}

const STAT_PER_HALAMAN = 20;

/** Langkah 2: tombol stat dalam satu grup (varian % digabung ke stat dasarnya). */
function menuStatGrup(conn, m, grup, halaman = 1) {
  const stats = STATS.filter((s) => s.grup === grup && !s.key.endsWith("%"));
  const totalHalaman = Math.max(1, Math.ceil(stats.length / STAT_PER_HALAMAN));
  const hal = Math.min(Math.max(1, halaman), totalHalaman);
  const tampil = stats.slice((hal - 1) * STAT_PER_HALAMAN, hal * STAT_PER_HALAMAN);
  const text = [
    `*Stat grup ${grup}*${totalHalaman > 1 ? ` (halaman ${hal}/${totalHalaman})` : ""}`,
    "Pilih stat di tombol bawah. Stat yang punya versi persen dan flat akan ditanya dulu mau yang mana, lalu kamu ketik nilai minimumnya.",
  ].join("\n");
  const rows = tampil.map((s) => {
    const varian = variantsOf(s);
    return {
      title: s.label.replace(/ %$/, ""),
      description:
        varian.length > 1
          ? "Ada versi persen dan flat — dipilih berikutnya"
          : `Versi ${varian[0].jenis} saja — lalu ketik nilai minimum`,
      id: `.itemfilter pilih ${s.key}`,
    };
  });
  if (hal < totalHalaman) {
    rows.push({
      title: "Stat berikutnya →",
      description: `Halaman ${hal + 1} dari ${totalHalaman} grup ${grup}`,
      id: `.itemfilter grup ${KATA_GRUP[grup]} ${hal + 1}`,
    });
  }
  if (hal > 1) {
    rows.push({
      title: "← Stat sebelumnya",
      description: `Halaman ${hal - 1} dari ${totalHalaman} grup ${grup}`,
      id: `.itemfilter grup ${KATA_GRUP[grup]} ${hal - 1}`,
    });
  }
  rows.push({
    title: "← Kembali ke grup",
    description: "Pilih grup stat lain",
    id: ".itemfilter",
  });
  return kirimPilihan(conn, m, {
    text,
    judulTombol: "Pilih Stat",
    sections: [{ title: grup, rows }],
  });
}

/** Langkah terakhir alur tombol: minta pengguna mengetik nilai minimum. */
function mintaNilai(conn, m, varian) {
  const kunci = kunciSesi(m);
  const sesi = { varian, kedaluwarsa: Date.now() + SESI_MS };
  sesiNilai.set(kunci, sesi);
  const timer = setTimeout(() => {
    if (sesiNilai.get(kunci) === sesi) sesiNilai.delete(kunci);
  }, SESI_MS);
  timer.unref?.();
  const text = [
    `Stat dipilih: *${varian.label}*`,
    "",
    "Sekarang ketik nilai minimumnya, angka saja. Contoh: *20*",
    "Boleh juga pakai persen/desimal, mis. 20% atau 20,5. Item diurutkan dari nilai terbesar.",
    "",
    "Ketik *batal* untuk membatalkan. Sesi ini berlaku 2 menit; perintah lain (diawali titik) tetap jalan seperti biasa.",
  ].join("\n");
  return kirimTombolCepat(conn, m, text, [
    { label: "Semua nilai", id: `.itemfilter pilih ${varian.key.split(":")[0]} ${varian.jenis} semua` },
    { label: "Batal", id: ".itemfilter batal" },
  ]);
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
    `Grup lain: .itemfilter help ${Object.values(KATA_GRUP).join(" / ")}`,
    "Bantuan lengkap: .itemfilter help",
  ].join("\n");
}

const GRUP_BANTUAN = {
  serangan: "Serangan",
  attack: "Serangan",
  updown: "ATK/MATK UP & DOWN",
  "up down": "ATK/MATK UP & DOWN",
  dte: "Damage to Element",
  elemen: "Damage to Element",
  pertahanan: "Pertahanan",
  defense: "Pertahanan",
  barrier: "Barrier & Reduce",
  reduce: "Barrier & Reduce",
  utilitas: "HP/MP & Utilitas",
  "hp/mp": "HP/MP & Utilitas",
  dasar: "Stat Dasar",
  "stat dasar": "Stat Dasar",
  lainnya: "Lainnya",
  lain: "Lainnya",
};

function teksBantuan() {
  const grups = [...new Set(STATS.map((s) => s.grup))];
  // Ringkas per grup (kata statnya saja) agar bantuan lengkap tetap
  // terbaca; label + alias + contoh tiap stat ada di bantuan per grup.
  const daftarStat = grups.flatMap((grup) => [
    `*${grup}* (${STATS.filter((s) => s.grup === grup).length} kata)`,
    STATS.filter((s) => s.grup === grup)
      .map((s) => s.key)
      .join(", "),
    "",
  ]);
  const daftarFlag = Object.entries(CATEGORY_FLAGS)
    .map(([flag, kategori]) => `${flag} (${kategori})`)
    .join(", ");
  return [
    "*Bantuan Filter Stat Item*",
    "Mencari item Toram berdasarkan stat, hasil diurutkan dari nilai terbesar (30 teratas), ketuk item untuk detailnya.",
    "",
    "*Cara pakai pakai tombol*",
    "• .itemfilter — tombol grup stat, lalu tombol statnya",
    "• Kalau stat punya versi persen dan flat (mis. ATK % vs ATK flat, Critical Rate % vs Critical Rate flat), pilih dulu lewat tombol",
    "• Terakhir bot minta kamu mengetik nilai minimumnya sendiri, angka saja mis. 20 (boleh 20% / 20,5), lalu hasil itemnya muncul sebagai tombol",
    "• Ketik batal untuk membatalkan sesi nilai; sesi berlaku 2 menit dan perintah lain tetap jalan",
    "",
    "*Cara pakai ketik langsung (jalan pintas)*",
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
    "Catatan persen/flat: kata tanpa % (atk, cr, cd, dst) mencari versi flat dan persen sekaligus; kata dengan % (atk%, cr%, hp%, dst) hanya versi persennya; kata ditambah flat (cr flat, atk flat, str flat) hanya versi flatnya.",
    "",
    "*Flag kategori* (tulis di akhir perintah)",
    daftarFlag,
    "",
    "*Bantuan per grup* (label, alias, dan contoh tiap stat)",
    `.itemfilter help ${Object.values(KATA_GRUP).join(" • ")}`,
    "Alias command: .filteritem, .statitem, .filterhelp",
  ].join("\n");
}

function menuBantuan(conn, m, argGrup = "") {
  const grup = GRUP_BANTUAN[normalize(argGrup)];
  if (grup) return sendText(conn, m.chat, teksBantuanGrup(grup), m);
  const grups = [...new Set(STATS.map((s) => s.grup))];
  return kirimPilihan(conn, m, {
    text: teksBantuan(),
    judulTombol: "Bantuan per Grup",
    sections: [
      {
        title: "Lihat kata stat per grup",
        rows: grups.map((g) => ({
          title: g,
          description: `${STATS.filter((s) => s.grup === g).length} kata stat + contoh`,
          id: `.itemfilter help ${KATA_GRUP[g]}`,
        })),
      },
    ],
  });
}

/** Jalankan pencarian dan kirim hasil sebagai tombol daftar item. */
async function jalankanFilter(conn, m, stat, operator = null, target = null, category = null) {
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
        "Coba turunkan nilai minimumnya atau ganti kategori. Ketik .itemfilter untuk memilih lagi lewat tombol.",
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
}

/**
 * Alur tombol setelah stat dipilih:
 *   .itemfilter pilih cr            -> tombol persen/flat/semua
 *   .itemfilter pilih cr persen     -> minta ketik nilai minimum
 *   .itemfilter pilih cr persen semua -> hasil tanpa nilai minimum
 * Stat satu varian (pp, ampr, dte fire, ...) langsung minta nilai.
 */
async function pilihStat(conn, m, sisaRaw) {
  const tokens = String(sisaRaw || "").trim().split(/\s+/).filter(Boolean);
  let modeSemua = false;
  let jenis = null;
  if (normalize(tokens[tokens.length - 1]) === "semua") {
    modeSemua = true;
    tokens.pop();
  }
  if (["persen", "flat", "semua"].includes(normalize(tokens[tokens.length - 1]))) {
    jenis = normalize(tokens.pop());
  }
  const stat = resolveStat(tokens.join(" "));
  if (!stat || stat.key.includes(":")) {
    return sendText(
      conn,
      m.chat,
      "Statnya tidak dikenali. Ketik .itemfilter untuk memilih lewat tombol, atau .itemfilter help untuk daftar kata stat.",
      m,
    );
  }
  // Entri % (atk%, cr%, ...) diarahkan ke stat dasarnya.
  const dasar = stat.key.endsWith("%")
    ? STATS.find((s) => s.key === stat.key.slice(0, -1)) || stat
    : stat;
  const varian = variantsOf(dasar);

  if (!jenis && varian.length > 1) {
    hapusSesi(m);
    const labelDasar = dasar.label.replace(/ %$/, "");
    return kirimPilihan(conn, m, {
      text: [
        `Stat dipilih: *${labelDasar}*`,
        "Mau versi persen atau flat? Pilih di tombol bawah, habis itu kamu ketik sendiri nilai minimumnya.",
      ].join("\n"),
      judulTombol: "Persen atau Flat",
      sections: [
        {
          title: labelDasar,
          rows: [
            ...varian.map((v) => ({
              title: v.label,
              description:
                v.jenis === "persen"
                  ? `Hanya ${labelDasar} % — lalu ketik nilai minimum`
                  : `Hanya ${labelDasar} flat — lalu ketik nilai minimum`,
              id: `.itemfilter pilih ${dasar.key} ${v.jenis}`,
            })),
            {
              title: `${labelDasar} persen + flat`,
              description: "Keduanya sekaligus — lalu ketik nilai minimum",
              id: `.itemfilter pilih ${dasar.key} semua`,
            },
          ],
        },
      ],
    });
  }

  const terpilih =
    jenis === "semua"
      ? variantSemua(dasar)
      : varian.find((v) => v.jenis === jenis) || varian[0];
  if (jenis && jenis !== "semua" && !varian.some((v) => v.jenis === jenis)) {
    return sendText(
      conn,
      m.chat,
      `${dasar.label.replace(/ %$/, "")} hanya punya versi ${varian[0].jenis}, tidak ada versi ${jenis}. Ketik .itemfilter untuk memilih lagi.`,
      m,
    );
  }
  if (modeSemua) {
    hapusSesi(m);
    return jalankanFilter(conn, m, terpilih);
  }
  return mintaNilai(conn, m, terpilih);
}

const handler = async (m, { conn, command }) => {
  try {
    const raw = String(m.text || "").replace(/^\S+\s*/, "").trim();
    // .filterhelp langsung membuka bantuan; .itemfilter help/bantuan/cara juga.
    if (normalize(command) === "filterhelp") {
      hapusSesi(m);
      return menuBantuan(conn, m, raw);
    }
    const [kataPertama, ...sisa] = raw.split(/\s+/);
    const kata = normalize(kataPertama);
    if (KATA_BANTUAN.includes(kata)) {
      hapusSesi(m);
      return menuBantuan(conn, m, sisa.join(" "));
    }
    if (!raw) {
      hapusSesi(m);
      return menuGrup(conn, m);
    }
    if (kata === "grup") {
      hapusSesi(m);
      const bagian = [...sisa];
      let halaman = 1;
      if (/^\d+$/.test(bagian[bagian.length - 1] || "")) {
        halaman = Number(bagian.pop());
      }
      const grup = GRUP_BANTUAN[normalize(bagian.join(" "))];
      if (!grup) return menuGrup(conn, m);
      return menuStatGrup(conn, m, grup, halaman);
    }
    if (kata === "pilih") return pilihStat(conn, m, sisa.join(" "));
    if (kata === "batal") {
      const ada = Boolean(ambilSesi(m));
      hapusSesi(m);
      return sendText(
        conn,
        m.chat,
        ada
          ? "Oke, sesi filter stat dibatalkan. Ketik .itemfilter kalau mau memilih lagi."
          : "Tidak ada sesi filter stat yang sedang berjalan. Ketik .itemfilter untuk mulai memilih stat.",
        m,
      );
    }

    // Jalan pintas ketik langsung, mis. .itemfilter cr 20.
    hapusSesi(m);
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
    return jalankanFilter(conn, m, stat, operator, target, category);
  } catch (err) {
    logError("itemfilter", "Gagal menjalankan filter stat item.", { err });
    return sendText(conn, m.chat, userErrorMessage("itemfilter"), m);
  }
};

/**
 * Apakah pesan teks biasa ini untuk sesi nilai? Dipakai handler.js agar
 * pesan non-command lain tidak diganggu (dan tidak memicu cek ban/mute).
 */
handler.onTextWants = (m, body) => {
  if (!ambilSesi(m)) return false;
  const teks = String(body || "").trim();
  return (
    ["batal", "cancel"].includes(normalize(teks)) ||
    parseNilaiKetik(teks) !== null ||
    /^[+-]?\d/.test(teks)
  );
};

/** Balasan angka/batal untuk sesi nilai. true = pesan sudah ditangani. */
handler.onText = async (conn, m, body) => {
  const sesi = ambilSesi(m);
  if (!sesi) return false;
  const teks = String(body || "").trim();
  try {
    if (["batal", "cancel"].includes(normalize(teks))) {
      hapusSesi(m);
      await sendText(
        conn,
        m.chat,
        "Oke, sesi filter stat dibatalkan. Ketik .itemfilter kalau mau memilih lagi.",
        m,
      );
      return true;
    }
    const nilai = parseNilaiKetik(teks);
    if (nilai === null) {
      if (/^[+-]?\d/.test(teks)) {
        await sendText(
          conn,
          m.chat,
          `Nilai "${teks}" tidak terbaca. Ketik angka saja untuk nilai minimum ${sesi.varian.label}, contoh: 20 (boleh 20% atau 20,5), atau ketik batal.`,
          m,
        );
        return true;
      }
      return false; // obrolan biasa, sesi tetap menunggu sampai kedaluwarsa
    }
    hapusSesi(m);
    await jalankanFilter(conn, m, sesi.varian, ">=", nilai);
    return true;
  } catch (err) {
    logError("itemfilter:nilai", "Gagal menjalankan filter stat dari ketikan nilai minimum.", { err });
    await sendText(conn, m.chat, userErrorMessage("itemfilter"), m);
    return true;
  }
};

/** Command lain membatalkan sesi nilai agar angka berikutnya tidak nyasar. */
handler.onCommandStart = (m, command) => {
  if (!["itemfilter", "filteritem", "statitem", "filterhelp"].includes(normalize(command))) {
    hapusSesi(m);
  }
};

handler.command = "itemfilter";
handler.alias = ["filteritem", "statitem", "filterhelp"];
handler.category = "Menu Toram";
handler.submenu = "Toram";

export default handler;

// Diekspor untuk pengujian logika tanpa database/WhatsApp.
export const __test = {
  STATS,
  CATEGORY_FLAGS,
  resolveStat,
  parseQuery,
  parseEffects,
  filterItems,
  teksBantuan,
  teksBantuanGrup,
  variantsOf,
  variantSemua,
  parseNilaiKetik,
  sesiNilai,
  ambilSesi,
  cache,
};
