// Cari crysta (xtal) Toram Online berdasarkan stat (tabel xtal di Supabase).
//
// Alur tombol seperti .itemfilter, maunya Tracy:
//   .statsxtal            -> grup stat muncul sebagai button
//   ketuk grup            -> stat dalam grup itu muncul sebagai button
//                            (20 per halaman, ada tombol berikutnya/sebelumnya)
//   ketuk stat            -> button persen / flat / semua (bila ada variannya)
//   ketik nilai minimum   -> angka saja, mis. 20 (sesi per chat+pengirim,
//                            5 menit, lewat hook onText di handler.js;
//                            .statsxtal 20 juga bisa)
// Hasil diurutkan nilai stat terbesar, ketuk xtal untuk detailnya (.xtal).
//
// Ketik langsung juga tetap bisa:
//   .statsxtal cr 20      -> Critical Rate minimal 20
//   .statsxtal cr% 5      -> Critical Rate % minimal 5
//   .statsxtal cr flat 20 -> Critical Rate flat minimal 20
//   .statsxtal cd>=10     -> operator >=, >, <=, <, = juga bisa
//   .statsxtal help       -> bantuan cara pakai + daftar kata stat
//
// Catatan perbaikan dari versi lama:
//   - Parsing per baris stat persis (newline, pemisah lama ";"/"|" tetap
//     diterima, format "Nama Stat +20" maupun "Nama Stat: 20"), termasuk
//     baris bersyarat seperti "Shield only: Aggro % +9". Versi lama memakai
//     ilike longgar + regex kata sehingga stat lain bisa ikut terbaca dan
//     persen/flat tidak dibedakan.
//   - Query diambil per halaman (range) agar tidak terpotong batas 1000
//     baris Supabase, lalu disaring persis di bot; hasil di-cache 5 menit.
//   - "mp" sekarang MaxMP (sama seperti .itemfilter); Magic Pierce
//     ditulis "mpierce". Versi lama memakai "mp" untuk Magic Pierce.
//   - Semua stat angka yang ada di crysta data Coryn Club dimasukkan
//     (533 crysta, 94 nama stat unik): termasuk DTE (% stronger against
//     Neutral/Fire/Water), Reduce Dmg (...), Barrier Cooldown, Reflect,
//     Recoil, MATK UP (AGI %), Tumble/Stun Unavailable, Revive Time, dan
//     Item Cooldown. Baris non-angka "Upgrade for ..." bukan stat, jadi
//     tidak dimasukkan.
// Alias command: .statxtal, .xtalstat

import { config } from "../../config.js";
import { sendText } from "../../src/config/message.js";
import { supa } from "../../src/config/supa.js";
import { logError, logWarn, userErrorMessage } from "../../src/lib/logger.js";

const MAX_TAMPIL = 30;
const UKURAN_HALAMAN_DB = 1000;
const MAKS_BARIS_DB = 10000;
const CACHE_MS = 5 * 60 * 1000;
const SESI_MS = 5 * 60 * 1000;

// ---------- daftar stat ----------
// Tiap stat dasar bisa punya varian persen dan/atau flat. Dari definisi ini
// dibangkitkan entri STATS: semua (key = dasar), persen (key = dasar%),
// flat (key = "dasar flat"). patterns = nama stat persis seperti tertulis
// di kolom stats tabel xtal.
function buatStat({ dasar, label, grup, aliases = [], persen = null, flat = null }) {
  const entries = [];
  if (persen && flat) {
    entries.push({
      key: dasar, dasar, label, labelDasar: label, grup, varian: "semua",
      aliases, patterns: [...persen, ...flat],
    });
    entries.push({
      key: `${dasar}%`, dasar, label: `${label} %`, labelDasar: label, grup,
      varian: "persen",
      aliases: aliases.map((a) => `${a}%`),
      patterns: persen,
    });
    entries.push({
      key: `${dasar} flat`, dasar, label: `${label} flat`, labelDasar: label,
      grup, varian: "flat",
      aliases: [`${dasar}flat`, ...aliases.map((a) => `${a} flat`)],
      patterns: flat,
    });
  } else if (persen) {
    entries.push({
      key: dasar, dasar, label: label.includes("%") ? label : `${label} %`,
      labelDasar: label, grup, varian: "persen", aliases, patterns: persen,
    });
  } else if (flat) {
    entries.push({
      key: dasar, dasar, label, labelDasar: label, grup, varian: "flat",
      aliases, patterns: flat,
    });
  }
  return entries;
}

const STATS = [
  // --- serangan ---
  ...buatStat({ dasar: "atk", label: "ATK", grup: "Serangan", aliases: ["attack"], persen: ["ATK %"], flat: ["ATK"] }),
  ...buatStat({ dasar: "matk", label: "MATK", grup: "Serangan", aliases: ["magic atk", "magic attack"], persen: ["MATK %"], flat: ["MATK"] }),
  ...buatStat({ dasar: "watk", label: "Weapon ATK", grup: "Serangan", aliases: ["weapon atk", "base atk"], persen: ["Weapon ATK %"], flat: ["Weapon ATK", "Base ATK"] }),
  ...buatStat({ dasar: "cr", label: "Critical Rate", grup: "Serangan", aliases: ["crt", "critical", "critical rate", "crit rate"], persen: ["Critical Rate %", "Cirtical Rate %"], flat: ["Critical Rate", "Cirtical Rate"] }),
  ...buatStat({ dasar: "cd", label: "Critical Damage", grup: "Serangan", aliases: ["cdmg", "critical damage", "crit damage"], persen: ["Critical Damage %"], flat: ["Critical Damage"] }),
  ...buatStat({ dasar: "pp", label: "Physical Pierce", grup: "Serangan", aliases: ["physical pierce", "pierce"], persen: ["Physical Pierce %"] }),
  ...buatStat({ dasar: "mpierce", label: "Magic Pierce", grup: "Serangan", aliases: ["magic pierce"], persen: ["Magic Pierce %"] }),
  ...buatStat({ dasar: "srd", label: "Short Range Damage", grup: "Serangan", aliases: ["short range", "short range damage"], persen: ["Short Range Damage %"] }),
  ...buatStat({ dasar: "lrd", label: "Long Range Damage", grup: "Serangan", aliases: ["long range", "long range damage"], persen: ["Long Range Damage %"] }),
  ...buatStat({ dasar: "unsheathe", label: "Unsheathe Attack", grup: "Serangan", aliases: ["unsheathe attack"], persen: ["Unsheathe Attack %"], flat: ["Unsheathe Attack"] }),
  ...buatStat({ dasar: "anticipate", label: "Anticipate", grup: "Serangan", persen: ["Anticipate %"] }),
  ...buatStat({ dasar: "accuracy", label: "Accuracy", grup: "Serangan", aliases: ["acc", "hit"], persen: ["Accuracy %"], flat: ["Accuracy"] }),
  ...buatStat({ dasar: "stability", label: "Stability", grup: "Serangan", aliases: ["stab"], persen: ["Stability %", "Base Stability %"] }),
  ...buatStat({ dasar: "addmelee", label: "Additional Melee", grup: "Serangan", aliases: ["additional melee"], persen: ["Additional Melee %"] }),
  ...buatStat({ dasar: "addmagic", label: "Additional Magic", grup: "Serangan", aliases: ["additional magic"], persen: ["Additional Magic %"] }),
  ...buatStat({ dasar: "absacc", label: "Absolute Accuracy", grup: "Serangan", aliases: ["absolute accuracy"], persen: ["Absolute Accuracy %"] }),
  ...buatStat({ dasar: "matk up agi", label: "MATK UP (AGI %)", grup: "Serangan", aliases: ["matk up (agi %)", "matk up agi%"], persen: ["MATK UP (AGI %)"] }),
  // --- damage to element (di crysta hanya Neutral/Fire/Water yang ada) ---
  ...buatStat({ dasar: "dte neutral", label: "DTE Neutral", grup: "Damage to Element", aliases: ["dte netral", "stronger against neutral", "% stronger against neutral"], persen: ["% stronger against Neutral"] }),
  ...buatStat({ dasar: "dte fire", label: "DTE Fire", grup: "Damage to Element", aliases: ["dte api", "stronger against fire", "% stronger against fire"], persen: ["% stronger against Fire"] }),
  ...buatStat({ dasar: "dte water", label: "DTE Water", grup: "Damage to Element", aliases: ["dte air", "stronger against water", "% stronger against water"], persen: ["% stronger against Water"] }),
  // --- pertahanan ---
  ...buatStat({ dasar: "def", label: "DEF", grup: "Pertahanan", aliases: ["base def"], persen: ["DEF %"], flat: ["DEF", "Base DEF"] }),
  ...buatStat({ dasar: "mdef", label: "MDEF", grup: "Pertahanan", persen: ["MDEF %"], flat: ["MDEF"] }),
  ...buatStat({ dasar: "pres", label: "Physical Resistance", grup: "Pertahanan", aliases: ["physical resistance"], persen: ["Physical Resistance %"] }),
  ...buatStat({ dasar: "mres", label: "Magic Resistance", grup: "Pertahanan", aliases: ["magic resistance"], persen: ["Magic Resistance %"] }),
  ...buatStat({ dasar: "ailment", label: "Ailment Resistance", grup: "Pertahanan", aliases: ["ailment resistance"], persen: ["Ailment Resistance %", "Ailment Resistence %"] }),
  ...buatStat({ dasar: "guard", label: "Guard Power", grup: "Pertahanan", aliases: ["guard power"], persen: ["Guard Power %"] }),
  ...buatStat({ dasar: "guardrecharge", label: "Guard Recharge", grup: "Pertahanan", aliases: ["guard recharge"], persen: ["Guard Recharge %"] }),
  ...buatStat({ dasar: "guardbreak", label: "Guard Break", grup: "Pertahanan", aliases: ["guard break"], persen: ["Guard Break %"] }),
  ...buatStat({ dasar: "evasion", label: "Evasion Recharge", grup: "Pertahanan", aliases: ["evasion recharge"], persen: ["Evasion Recharge %"] }),
  ...buatStat({ dasar: "dodge", label: "Dodge", grup: "Pertahanan", aliases: ["flee"], persen: ["Dodge %"], flat: ["Dodge"] }),
  ...buatStat({ dasar: "absdodge", label: "Absolute Dodge", grup: "Pertahanan", aliases: ["absolute dodge"], persen: ["Absolute Dodge %"] }),
  ...buatStat({ dasar: "fracbarrier", label: "Fractional Barrier", grup: "Barrier & Reduce", aliases: ["fractional barrier"], persen: ["Fractional Barrier %"] }),
  ...buatStat({ dasar: "pbarrier", label: "Physical Barrier", grup: "Barrier & Reduce", aliases: ["physical barrier"], flat: ["Physical Barrier"] }),
  ...buatStat({ dasar: "mbarrier", label: "Magic Barrier", grup: "Barrier & Reduce", aliases: ["magic barrier"], flat: ["Magic Barrier"] }),
  ...buatStat({ dasar: "barrier cooldown", label: "Barrier Cooldown", grup: "Barrier & Reduce", aliases: ["barrier cd"], persen: ["Barrier Cooldown %"] }),
  ...buatStat({ dasar: "reflect", label: "Reflect", grup: "Barrier & Reduce", persen: ["Reflect %"] }),
  ...buatStat({ dasar: "recoil", label: "Recoil", grup: "Barrier & Reduce", persen: ["Recoil %"] }),
  ...buatStat({ dasar: "reduce bowling", label: "Reduce Dmg (Bowling)", grup: "Barrier & Reduce", aliases: ["reduce dmg bowling", "reduce damage bowling"], persen: ["Reduce Dmg (Bowling) %", "Reduce Damage (Bowling) %"] }),
  ...buatStat({ dasar: "reduce bullet", label: "Reduce Dmg (Bullet)", grup: "Barrier & Reduce", aliases: ["reduce dmg bullet", "reduce damage bullet"], persen: ["Reduce Dmg (Bullet) %", "Reduce Damage (Bullet) %"] }),
  ...buatStat({ dasar: "reduce floor", label: "Reduce Dmg (Floor)", grup: "Barrier & Reduce", aliases: ["reduce dmg floor", "reduce damage floor"], persen: ["Reduce Dmg (Floor) %", "Reduce Damage (Floor) %"] }),
  ...buatStat({ dasar: "reduce charge", label: "Reduce Dmg (Charge)", grup: "Barrier & Reduce", aliases: ["reduce dmg charge", "reduce damage charge"], persen: ["Reduce Dmg (Charge) %", "Reduce Damage (Charge) %"] }),
  ...buatStat({ dasar: "reduce straight line", label: "Reduce Dmg (Straight Line)", grup: "Barrier & Reduce", aliases: ["reduce dmg straight line", "reduce damage straight line"], persen: ["Reduce Dmg (Straight Line) %", "Reduce Damage (Straight Line) %"] }),
  ...buatStat({ dasar: "reduce foe epicenter", label: "Reduce Dmg (Foe Epicenter)", grup: "Barrier & Reduce", aliases: ["reduce dmg foe epicenter", "reduce damage foe epicenter"], persen: ["Reduce Dmg (Foe Epicenter) %", "Reduce Damage (Foe Epicenter) %"] }),
  ...buatStat({ dasar: "reduce player epicenter", label: "Reduce Dmg (Player Epicenter)", grup: "Barrier & Reduce", aliases: ["reduce dmg player epicenter", "reduce damage player epicenter"], persen: ["Reduce Dmg (Player Epicenter) %", "Reduce Damage (Player Epicenter) %"] }),
  ...buatStat({ dasar: "reduce explosion", label: "Reduce Explosion", grup: "Barrier & Reduce", aliases: ["reduce dmg explosion"], persen: ["Reduce Explosion %"] }),
  ...buatStat({ dasar: "resist neutral", label: "Neutral Resistance", grup: "Pertahanan", aliases: ["neutral resistance", "resist netral"], persen: ["Neutral Resistance %"] }),
  ...buatStat({ dasar: "resist fire", label: "Fire Resistance", grup: "Pertahanan", aliases: ["fire resistance", "resist api"], persen: ["Fire Resistance %"] }),
  ...buatStat({ dasar: "resist water", label: "Water Resistance", grup: "Pertahanan", aliases: ["water resistance", "resist air"], persen: ["Water Resistance %"] }),
  ...buatStat({ dasar: "resist earth", label: "Earth Resistance", grup: "Pertahanan", aliases: ["earth resistance", "resist bumi"], persen: ["Earth Resistance %"] }),
  ...buatStat({ dasar: "resist wind", label: "Wind Resistance", grup: "Pertahanan", aliases: ["wind resistance", "resist angin"], persen: ["Wind Resistance %"] }),
  ...buatStat({ dasar: "resist light", label: "Light Resistance", grup: "Pertahanan", aliases: ["light resistance", "resist cahaya"], persen: ["Light Resistance %"] }),
  ...buatStat({ dasar: "resist dark", label: "Dark Resistance", grup: "Pertahanan", aliases: ["dark resistance", "resist gelap"], persen: ["Dark Resistance %"] }),
  // --- HP/MP & utilitas ---
  ...buatStat({ dasar: "hp", label: "MaxHP", grup: "HP/MP & Utilitas", aliases: ["maxhp", "max hp"], persen: ["MaxHP %", "HP %"], flat: ["MaxHP", "HP"] }),
  ...buatStat({ dasar: "mp", label: "MaxMP", grup: "HP/MP & Utilitas", aliases: ["maxmp", "max mp"], persen: ["MaxMP %"], flat: ["MaxMP", "MP"] }),
  ...buatStat({ dasar: "ampr", label: "Attack MP Recovery", grup: "HP/MP & Utilitas", aliases: ["attack mp recovery", "mp recovery"], persen: ["Attack MP Recovery %"], flat: ["Attack MP Recovery"] }),
  ...buatStat({ dasar: "aspd", label: "ASPD", grup: "HP/MP & Utilitas", aliases: ["attack speed"], persen: ["ASPD %"], flat: ["ASPD"] }),
  ...buatStat({ dasar: "cspd", label: "CSPD", grup: "HP/MP & Utilitas", aliases: ["cast speed"], persen: ["CSPD %"], flat: ["CSPD"] }),
  ...buatStat({ dasar: "motion", label: "Motion Speed", grup: "HP/MP & Utilitas", aliases: ["motion speed", "mspd"], persen: ["Motion Speed %"] }),
  ...buatStat({ dasar: "aggro", label: "Aggro", grup: "HP/MP & Utilitas", persen: ["Aggro %"] }),
  ...buatStat({ dasar: "hpregen", label: "Natural HP Regen", grup: "HP/MP & Utilitas", aliases: ["natural hp regen", "hp regen"], persen: ["Natural HP Regen %"], flat: ["Natural HP Regen"] }),
  ...buatStat({ dasar: "mpregen", label: "Natural MP Regen", grup: "HP/MP & Utilitas", aliases: ["natural mp regen", "mp regen"], persen: ["Natural MP Regen %"], flat: ["Natural MP Regen"] }),
  ...buatStat({ dasar: "drop", label: "Drop Rate", grup: "HP/MP & Utilitas", aliases: ["drop rate"], persen: ["Drop Rate %"] }),
  ...buatStat({ dasar: "exp", label: "EXP Gain", grup: "HP/MP & Utilitas", aliases: ["exp gain"], persen: ["EXP Gain %"] }),
  ...buatStat({ dasar: "revive time", label: "Revive Time", grup: "HP/MP & Utilitas", aliases: ["revive"], persen: ["Revive Time %"] }),
  ...buatStat({ dasar: "item cooldown", label: "Item Cooldown", grup: "HP/MP & Utilitas", aliases: ["item cd", "cooldown item"], flat: ["Item Cooldown"] }),
  // --- stat dasar ---
  ...buatStat({ dasar: "str", label: "STR", grup: "Stat Dasar", persen: ["STR %"], flat: ["STR"] }),
  ...buatStat({ dasar: "int", label: "INT", grup: "Stat Dasar", persen: ["INT %"], flat: ["INT"] }),
  ...buatStat({ dasar: "vit", label: "VIT", grup: "Stat Dasar", persen: ["VIT %"], flat: ["VIT"] }),
  ...buatStat({ dasar: "agi", label: "AGI", grup: "Stat Dasar", persen: ["AGI %"], flat: ["AGI"] }),
  ...buatStat({ dasar: "dex", label: "DEX", grup: "Stat Dasar", persen: ["DEX %"], flat: ["DEX"] }),
  // --- lainnya ---
  ...buatStat({ dasar: "tumble unavailable", label: "Tumble Unavailable", grup: "Lainnya", aliases: ["anti tumble", "tumble"], flat: ["Tumble Unavailable"] }),
  ...buatStat({ dasar: "stun unavailable", label: "Stun Unavailable", grup: "Lainnya", aliases: ["anti stun", "stun"], flat: ["Stun Unavailable"] }),
];

const normalize = (text = "") =>
  String(text).toLowerCase().replace(/\s*%\s*/g, "%").replace(/\s+/g, " ").trim();

const ALIAS_MAP = new Map();
for (const stat of STATS) {
  ALIAS_MAP.set(normalize(stat.key), stat);
  for (const alias of stat.aliases) ALIAS_MAP.set(normalize(alias), stat);
}

function resolveStat(keyword) {
  return ALIAS_MAP.get(normalize(keyword)) ?? null;
}

/** Stat dasar unik untuk menu tombol, urut sesuai STATS. */
function daftarDasar() {
  const seen = new Map();
  for (const stat of STATS) {
    if (!seen.has(stat.dasar)) {
      seen.set(stat.dasar, { dasar: stat.dasar, label: stat.labelDasar, grup: stat.grup });
    }
  }
  return [...seen.values()];
}

function varianDari(dasar) {
  return STATS.filter((s) => s.dasar === dasar);
}

/**
 * Urai satu baris stats menjadi { nama, nilai, teks }.
 * Menerima "Critical Rate +20", "Critical Rate%: 5", "Base DEF: 96",
 * "Shield only: Aggro % +9" (syarat di depan dibuang dari nama, teks asli
 * tetap disimpan), dan baris tanpa nilai ("Upgrade for Boss Roga").
 */
function parseStatLine(line) {
  const teks = String(line || "").trim();
  if (!teks) return null;
  const match = teks.match(/^(.*?)[\s:]*([+-]?\d+(?:[.,]\d+)?)\s*%?$/);
  if (match && match[1].trim()) {
    let nama = match[1].replace(/:$/, "").trim();
    const syarat = nama.match(/^.+?\bonly:\s*(.+)$/i);
    if (syarat) nama = syarat[1].trim();
    return {
      nama: normalize(nama),
      nilai: Number(match[2].replace(",", ".")),
      teks,
    };
  }
  return { nama: normalize(teks), nilai: null, teks };
}

function parseStats(stats) {
  return String(stats || "")
    .split(/[\n;|]+/)
    .map(parseStatLine)
    .filter(Boolean);
}

/** Nilai stat terbesar pada xtal untuk stat terpilih, atau null bila tidak ada. */
function extractStat(xtal, stat) {
  const wanted = new Set(stat.patterns.map(normalize));
  let best = null;
  for (const baris of parseStats(xtal.stats)) {
    if (!wanted.has(baris.nama)) continue;
    if (!best || (baris.nilai ?? -Infinity) > (best.nilai ?? -Infinity)) {
      best = baris;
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

/** Saring + urutkan xtal (nilai stat terbesar dulu). Murni, mudah diuji. */
function filterXtal(items, stat, operator = null, target = null) {
  const hasil = [];
  for (const item of items || []) {
    const baris = extractStat(item, stat);
    if (!baris) continue;
    if (operator && !compareValue(baris.nilai, operator, target)) continue;
    hasil.push({ item, baris });
  }
  hasil.sort((a, b) => (b.baris.nilai ?? -Infinity) - (a.baris.nilai ?? -Infinity));
  return hasil;
}

/**
 * Urai query ketik langsung: "cr", "cr 20", "cr>=20", "critical rate > 20",
 * "cr flat 20", "cr% 5".
 */
function parseQuery(raw) {
  const query = String(raw || "").trim();
  if (!query) return { stat: null, operator: null, target: null, query };

  const withOperator = query.match(/^(.+?)\s*(>=|<=|>|<|=)\s*(-?\d+(?:[.,]\d+)?)$/);
  if (withOperator) {
    const stat = resolveStat(withOperator[1]);
    if (stat) {
      return {
        stat,
        operator: withOperator[2],
        target: Number(withOperator[3].replace(",", ".")),
        query,
      };
    }
  }

  const whole = resolveStat(query);
  if (whole) return { stat: whole, operator: null, target: null, query };

  const withMinimum = query.match(/^(.+?)\s+(-?\d+(?:[.,]\d+)?)$/);
  if (withMinimum) {
    const stat = resolveStat(withMinimum[1]);
    if (stat) {
      return {
        stat,
        operator: ">=",
        target: Number(withMinimum[2].replace(",", ".")),
        query,
      };
    }
  }

  return { stat: null, operator: null, target: null, query };
}

/** Query hanya angka/operator+angka, untuk sesi setelah memilih tombol. */
function parseNilaiSaja(raw) {
  const match = String(raw || "").trim().match(/^(>=|<=|>|<|=)?\s*(-?\d+(?:[.,]\d+)?)\s*%?$/);
  if (!match) return null;
  return {
    operator: match[1] || ">=",
    target: Number(match[2].replace(",", ".")),
  };
}

// ---------- sesi pilih stat (per chat+pengirim, di memori) ----------
const sesiPilih = new Map();

function kunciSesi(m) {
  return `${m.chat}|${m.sender || m.chat}`;
}

function simpanSesi(m, stat) {
  sesiPilih.set(kunciSesi(m), { statKey: stat.key, waktu: Date.now() });
}

function ambilSesi(m) {
  const sesi = sesiPilih.get(kunciSesi(m));
  if (!sesi) return null;
  if (Date.now() - sesi.waktu > SESI_MS) {
    sesiPilih.delete(kunciSesi(m));
    return null;
  }
  return resolveStat(sesi.statKey);
}

function hapusSesi(m) {
  sesiPilih.delete(kunciSesi(m));
}

// ---------- ambil data dari Supabase (per halaman + cache singkat) ----------
const cache = new Map();

async function fetchXtal(stat) {
  const cached = cache.get(stat.key);
  if (cached && Date.now() - cached.waktu < CACHE_MS) return cached.data;

  // Kata kunci ilike memakai nama stat tanpa "%" agar hasil kasarnya sempit;
  // penyaringan persis per baris dilakukan filterXtal(). Nama berkurung
  // seperti "Reduce Dmg (Bowling) %" dipotong sebelum kurungnya, karena
  // ilike "%Reduce Dmg Bowling%" tidak akan mengenai teks aslinya.
  const keywords = [
    ...new Set(
      stat.patterns.map((p) =>
        p.replace(/\s*%$/, "").split("(")[0].replace(/^%\s*/, "").trim(),
      ),
    ),
  ].filter(Boolean);
  const orFilter = keywords
    .map((k) => `stats.ilike.%${k.replace(/[%(),_\\]/g, "")}%`)
    .join(",");

  const semua = [];
  for (let from = 0; from < MAKS_BARIS_DB; from += UKURAN_HALAMAN_DB) {
    const { data, error } = await supa
      .from("xtal")
      .select("name, type, stats")
      .or(orFilter)
      .range(from, from + UKURAN_HALAMAN_DB - 1);
    if (error) throw error;
    if (!data?.length) break;
    semua.push(...data);
    if (data.length < UKURAN_HALAMAN_DB) break;
  }

  cache.set(stat.key, { waktu: Date.now(), data: semua });
  return semua;
}

// ---------- kirim tombol + fallback teks ----------
async function kirimPilihan(conn, m, { text, judulTombol, sections, bottomName }) {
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
      bottom_name: bottomName || "Stat Xtal",
    });
  } catch (err) {
    logWarn("statsxtal:tombol", "Tombol list gagal dikirim, memakai fallback teks.", { err });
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

// Kata kunci grup untuk tombol/bantuan, urut tampil di menu.
const GRUP_BANTUAN = {
  serangan: "Serangan",
  dte: "Damage to Element",
  pertahanan: "Pertahanan",
  barrier: "Barrier & Reduce",
  utilitas: "HP/MP & Utilitas",
  dasar: "Stat Dasar",
  lainnya: "Lainnya",
};
const KATA_GRUP = Object.fromEntries(
  Object.entries(GRUP_BANTUAN).map(([key, grup]) => [grup, key]),
);
const STAT_PER_HALAMAN = 20;

function menuStat(conn, m) {
  const dasar = daftarDasar();
  const grups = Object.values(GRUP_BANTUAN).filter((grup) =>
    dasar.some((d) => d.grup === grup),
  );
  const sections = [
    {
      title: "Grup Stat",
      rows: [
        ...grups.map((grup) => ({
          title: grup,
          description: `${dasar.filter((d) => d.grup === grup).length} stat — ketuk untuk memilih`,
          id: `.statsxtal grup ${KATA_GRUP[grup]}`,
        })),
        {
          title: "Bantuan cara pakai",
          description: "Daftar kata stat yang bisa dituliskan",
          id: ".statsxtal help",
        },
      ],
    },
  ];
  const text = [
    "*Cari Xtal Berdasarkan Stat*",
    "Pilih grup stat di tombol bawah, lalu ketuk stat yang ingin dicari. Setelah itu pilih persen/flat-nya, lalu ketik sendiri nilai minimumnya.",
    "",
    "Bisa juga diketik langsung, contoh:",
    "• .statsxtal cr 20 — Critical Rate minimal 20",
    "• .statsxtal cr% 5 — Critical Rate % minimal 5",
    "• .statsxtal cd>=10 — Critical Damage ≥ 10",
    "• .statsxtal dte fire 5 — % stronger against Fire minimal 5",
    "• .statsxtal reduce bowling 10 — Reduce Dmg (Bowling) % minimal 10",
    "",
    "Bantuan lengkap + daftar kata stat: .statsxtal help",
  ].join("\n");
  return kirimPilihan(conn, m, { text, judulTombol: "Pilih Grup Stat", sections });
}

/** Tombol stat dalam satu grup, 20 per halaman. */
function menuGrup(conn, m, grup, halaman = 1) {
  const dasar = daftarDasar().filter((d) => d.grup === grup);
  const totalHalaman = Math.max(1, Math.ceil(dasar.length / STAT_PER_HALAMAN));
  const hal = Math.min(Math.max(1, halaman), totalHalaman);
  const tampil = dasar.slice((hal - 1) * STAT_PER_HALAMAN, hal * STAT_PER_HALAMAN);
  const rows = tampil.map((d) => {
    const varians = varianDari(d.dasar);
    return {
      title: d.label,
      description:
        varians.length > 1
          ? "Ada versi persen dan flat — dipilih berikutnya"
          : `Cari xtal dengan ${d.label}, lalu ketik nilai minimum`,
      id: `.statsxtal pilih ${d.dasar}`,
    };
  });
  if (hal < totalHalaman) {
    rows.push({
      title: "Stat berikutnya →",
      description: `Halaman ${hal + 1} dari ${totalHalaman} grup ${grup}`,
      id: `.statsxtal grup ${KATA_GRUP[grup]} ${hal + 1}`,
    });
  }
  if (hal > 1) {
    rows.push({
      title: "← Stat sebelumnya",
      description: `Halaman ${hal - 1} dari ${totalHalaman} grup ${grup}`,
      id: `.statsxtal grup ${KATA_GRUP[grup]} ${hal - 1}`,
    });
  }
  rows.push({
    title: "← Kembali ke grup",
    description: "Pilih grup stat lain",
    id: ".statsxtal",
  });
  const text = [
    `*Stat grup ${grup}*${totalHalaman > 1 ? ` (halaman ${hal}/${totalHalaman})` : ""}`,
    "Pilih stat yang ingin dicari di tombol bawah. Stat yang punya versi persen dan flat akan ditanya dulu mau yang mana, lalu kamu ketik nilai minimumnya.",
  ].join("\n");
  return kirimPilihan(conn, m, {
    text,
    judulTombol: "Pilih Stat",
    sections: [{ title: grup, rows }],
  });
}

function menuVarian(conn, m, dasar) {
  const varians = varianDari(dasar);
  const labelDasar = varians[0]?.labelDasar || dasar;
  const namaVarian = { persen: `${labelDasar} % (persen)`, flat: `${labelDasar} flat`, semua: `${labelDasar} semua (persen + flat)` };
  const sections = [
    {
      title: labelDasar,
      rows: varians.map((s) => ({
        title: namaVarian[s.varian],
        description: `Cari xtal ${s.label}, nilai minimum diketik sendiri`,
        id: `.statsxtal varian ${s.key}`,
      })),
    },
  ];
  const text = [
    `*${labelDasar}*`,
    "Mau yang persen, flat, atau semua? Pilih di tombol bawah.",
    "Habis itu ketik sendiri nilai minimumnya (angka saja), contoh: 20",
  ].join("\n");
  return kirimPilihan(conn, m, { text, judulTombol: "Persen / Flat", sections });
}

function promptNilai(conn, m, stat) {
  simpanSesi(m, stat);
  const sections = [
    {
      title: stat.label,
      rows: [
        {
          title: "Lihat semua (tanpa nilai minimum)",
          description: `Xtal ${stat.label} terbesar dulu`,
          id: `.statsxtal ${stat.key}`,
        },
      ],
    },
  ];
  const text = [
    `*${stat.label}* dipilih.`,
    "Sekarang ketik sendiri nilai minimumnya (angka saja), contoh:",
    `• 20 — ${stat.label} minimal 20`,
    `• >=10 — ${stat.label} ≥ 10`,
    "Ketik batal untuk membatalkan.",
    "",
    "Atau ketuk tombol bawah untuk melihat semua tanpa nilai minimum.",
    "(Pilihan ini berlaku 5 menit untuk kamu di chat ini)",
  ].join("\n");
  return kirimPilihan(conn, m, { text, judulTombol: stat.label, sections });
}

async function tampilkanHasil(conn, m, stat, operator, target) {
  const data = await fetchXtal(stat);
  const hasil = filterXtal(data, stat, operator, target);

  if (!hasil.length) {
    const syarat = operator ? ` dengan syarat ${stat.label} ${operator} ${target}` : "";
    return sendText(
      conn,
      m.chat,
      `Tidak ada xtal yang cocok${syarat}.\nCoba nilai yang lebih kecil, atau pilih stat lain: .statsxtal`,
      m,
    );
  }

  const tampil = hasil.slice(0, MAX_TAMPIL);
  const syarat = operator ? ` (${stat.label} ${operator} ${target})` : "";
  const text = [
    `Ditemukan *${hasil.length}* xtal${syarat}, diurutkan dari nilai terbesar.`,
    hasil.length > MAX_TAMPIL ? `Menampilkan ${MAX_TAMPIL} teratas.` : "",
    "Ketuk xtal untuk melihat detailnya:",
  ]
    .filter(Boolean)
    .join("\n");

  return kirimPilihan(conn, m, {
    text,
    judulTombol: "List Xtal",
    bottomName: "List Xtal",
    sections: [
      {
        title: stat.label,
        rows: tampil.map(({ item, baris }) => ({
          title: `${item.name}${item.type ? ` ${item.type}` : ""}`,
          description: baris.teks.slice(0, 72),
          id: `.xtal ${item.name}`,
        })),
      },
    ],
  });
}

// ---------- bantuan cara pakai + daftar kata stat ----------
// Dibangkitkan dari STATS di atas agar daftarnya selalu sama persis dengan
// yang benar-benar bisa dituliskan.
const KATA_BANTUAN = ["help", "bantuan", "cara", "panduan", "tolong"];

function barisBantuanStat(stat) {
  const alias = stat.aliases.length ? ` (juga: ${stat.aliases.join(", ")})` : "";
  return `• .statsxtal ${stat.key} — ${stat.label}${alias}`;
}

function teksBantuanGrup(grup) {
  const stats = STATS.filter((s) => s.grup === grup);
  return [
    `*Kata Stat Xtal — ${grup}*`,
    "Tulis kata statnya setelah .statsxtal, boleh ditambah nilai minimum:",
    "",
    ...stats.map(barisBantuanStat),
    "",
    "Contoh: .statsxtal cr 20, .statsxtal cr% 5, .statsxtal cr flat 20, .statsxtal cd>=10, .statsxtal dte fire 5, .statsxtal reduce bowling 10",
    "Bantuan lengkap: .statsxtal help",
  ].join("\n");
}

function teksBantuan() {
  const grups = [...new Set(STATS.map((s) => s.grup))];
  const bagian = [
    "*Bantuan Cari Xtal Berdasarkan Stat*",
    "",
    "*Cara pakai pakai tombol:*",
    "1. .statsxtal — pilih grup stat, lalu stat yang ingin dicari muncul sebagai button, ketuk satu.",
    "2. Ketuk persen / flat / semua (bila statnya punya varian).",
    "3. Ketik sendiri nilai minimumnya (angka saja), contoh: 20",
    "   (berlaku 5 menit untuk kamu di chat ini; operator juga bisa: >=10;",
    "   ketik batal untuk membatalkan; perintah lain tetap jalan)",
    "",
    "*Cara ketik langsung:*",
    "• .statsxtal cr — semua xtal Critical Rate, terbesar dulu",
    "• .statsxtal cr 20 — Critical Rate minimal 20",
    "• .statsxtal cr% 5 — Critical Rate % saja, minimal 5",
    "• .statsxtal cr flat 20 — Critical Rate flat saja, minimal 20",
    "• .statsxtal cd>=10 — operator >=, >, <=, <, = juga bisa",
    "• .statsxtal critical rate > 25 — nama panjang juga bisa",
    "• .statsxtal dte fire 5 — % stronger against Fire minimal 5 (dte neutral/fire/water)",
    "• .statsxtal reduce bowling 10 — Reduce Dmg (Bowling) % minimal 10",
    "",
    "Catatan: kata tanpa % (mis. cr) mencari persen + flat sekaligus;",
    "tambah % untuk persen saja, tambah kata flat untuk flat saja.",
    "\"mp\" artinya MaxMP; Magic Pierce ditulis \"mpierce\".",
    "",
    "*Daftar kata stat yang bisa dituliskan:*",
  ];
  for (const grup of grups) {
    bagian.push("", `*${grup}*`, ...STATS.filter((s) => s.grup === grup).map(barisBantuanStat));
  }
  bagian.push(
    "",
    `Bantuan satu grup saja: .statsxtal help ${Object.keys(GRUP_BANTUAN).join(" / ")}`,
  );
  return bagian.join("\n");
}

async function kirimBantuan(conn, m, grupKey) {
  const grup = grupKey ? GRUP_BANTUAN[normalize(grupKey)] : null;
  if (grupKey && !grup) {
    return sendText(
      conn,
      m.chat,
      `Grup bantuan "${grupKey}" tidak dikenal.\nPilihannya: ${Object.keys(GRUP_BANTUAN).join(", ")}.\nContoh: .statsxtal help serangan`,
      m,
    );
  }
  const text = grup ? teksBantuanGrup(grup) : teksBantuan();
  const sections = [
    {
      title: "Bantuan per Grup",
      rows: Object.entries(GRUP_BANTUAN).map(([key, nama]) => ({
        title: nama,
        description: `Kata stat grup ${nama}`,
        id: `.statsxtal help ${key}`,
      })),
    },
  ];
  return kirimPilihan(conn, m, { text, judulTombol: "Bantuan per Grup", sections });
}

// ---------- handler ----------
const handler = async (m, { conn, text }) => {
  try {
    const query = (
      text ??
      String(m.text || "").replace(/^\.(statsxtal|statxtal|xtalstat)\s*/i, "")
    ).trim();

    if (!query) return menuStat(conn, m);

    const [kataPertama, ...sisa] = query.split(/\s+/);
    const kata = normalize(kataPertama);

    if (KATA_BANTUAN.includes(kata)) {
      return kirimBantuan(conn, m, sisa.join(" "));
    }

    // Tombol grup -> tombol stat dalam grup itu (20 per halaman).
    if (kata === "grup") {
      const bagian = [...sisa];
      let halaman = 1;
      if (bagian.length > 1 && /^\d+$/.test(bagian[bagian.length - 1])) {
        halaman = Number(bagian.pop());
      }
      const grup =
        GRUP_BANTUAN[normalize(bagian.join(" "))] ||
        Object.values(GRUP_BANTUAN).find(
          (g) => normalize(g) === normalize(bagian.join(" ")),
        );
      if (!grup) {
        return sendText(
          conn,
          m.chat,
          `Grup stat "${sisa.join(" ")}" tidak dikenal.\nPilih grupnya pakai tombol: .statsxtal\nPilihannya: ${Object.keys(GRUP_BANTUAN).join(", ")}`,
          m,
        );
      }
      return menuGrup(conn, m, grup, halaman);
    }

    // Tombol stat dasar -> menu persen/flat (atau langsung prompt nilai).
    if (kata === "pilih") {
      const dasar = normalize(sisa.join(" "));
      const varians = varianDari(dasar);
      if (!varians.length) {
        return sendText(
          conn,
          m.chat,
          `Stat "${sisa.join(" ")}" tidak dikenal.\nLihat daftarnya: .statsxtal help`,
          m,
        );
      }
      if (varians.length === 1) return promptNilai(conn, m, varians[0]);
      return menuVarian(conn, m, dasar);
    }

    // Tombol varian persen/flat/semua -> prompt ketik nilai minimum.
    if (kata === "varian") {
      const stat = resolveStat(sisa.join(" "));
      if (!stat) {
        return sendText(
          conn,
          m.chat,
          `Varian stat "${sisa.join(" ")}" tidak dikenal.\nLihat daftarnya: .statsxtal help`,
          m,
        );
      }
      return promptNilai(conn, m, stat);
    }

    if (["batal", "cancel"].includes(kata)) {
      const ada = Boolean(ambilSesi(m));
      hapusSesi(m);
      return sendText(
        conn,
        m.chat,
        ada
          ? "Oke, sesi cari xtal dibatalkan. Ketik .statsxtal kalau mau memilih lagi."
          : "Tidak ada sesi cari xtal yang berjalan. Ketik .statsxtal untuk memilih stat.",
        m,
      );
    }

    // Hanya angka: nilai minimum untuk stat yang barusan dipilih tombol.
    const nilaiSaja = parseNilaiSaja(query);
    if (nilaiSaja) {
      const stat = ambilSesi(m);
      if (!stat) {
        return sendText(
          conn,
          m.chat,
          [
            "Kamu belum memilih stat, atau pilihanmu sudah kedaluwarsa (5 menit).",
            "Pilih dulu statnya pakai tombol: .statsxtal",
            "Atau ketik langsung, contoh: .statsxtal cr 20",
          ].join("\n"),
          m,
        );
      }
      return tampilkanHasil(conn, m, stat, nilaiSaja.operator, nilaiSaja.target);
    }

    const { stat, operator, target } = parseQuery(query);
    if (!stat) {
      return sendText(
        conn,
        m.chat,
        [
          `Stat "${query}" tidak dikenal.`,
          "Pilih statnya pakai tombol: .statsxtal",
          "Lihat daftar kata stat yang bisa dituliskan: .statsxtal help",
        ].join("\n"),
        m,
      );
    }
    return tampilkanHasil(conn, m, stat, operator, target);
  } catch (err) {
    logError("statsxtal", "Gagal menjalankan cari xtal berdasarkan stat.", { err });
    return sendText(conn, m.chat, userErrorMessage("statsxtal"), m);
  }
};

/**
 * Apakah pesan teks biasa ini untuk sesi nilai? Dipakai handler.js agar
 * pesan non-command lain tidak diganggu.
 */
handler.onTextWants = (m, body) => {
  if (!ambilSesi(m)) return false;
  const teks = String(body || "").trim();
  return (
    ["batal", "cancel"].includes(normalize(teks)) ||
    parseNilaiSaja(teks) !== null ||
    /^[+-]?\d/.test(teks)
  );
};

/** Balasan angka/batal untuk sesi nilai. true = pesan sudah ditangani. */
handler.onText = async (conn, m, body) => {
  const stat = ambilSesi(m);
  if (!stat) return false;
  const teks = String(body || "").trim();
  try {
    if (["batal", "cancel"].includes(normalize(teks))) {
      hapusSesi(m);
      await sendText(
        conn,
        m.chat,
        "Oke, sesi cari xtal dibatalkan. Ketik .statsxtal kalau mau memilih lagi.",
        m,
      );
      return true;
    }
    const nilai = parseNilaiSaja(teks);
    if (!nilai) {
      if (/^[+-]?\d/.test(teks)) {
        await sendText(
          conn,
          m.chat,
          `Nilai "${teks}" tidak terbaca. Ketik angka saja untuk nilai minimum ${stat.label}, contoh: 20 (boleh 20% atau 20,5), atau ketik batal.`,
          m,
        );
        return true;
      }
      return false; // obrolan biasa, sesi tetap menunggu sampai kedaluwarsa
    }
    hapusSesi(m);
    await tampilkanHasil(conn, m, stat, nilai.operator, nilai.target);
    return true;
  } catch (err) {
    logError("statsxtal:nilai", "Gagal menjalankan cari xtal dari ketikan nilai minimum.", { err });
    await sendText(conn, m.chat, userErrorMessage("statsxtal"), m);
    return true;
  }
};

/** Command lain membatalkan sesi nilai agar angka berikutnya tidak nyasar. */
handler.onCommandStart = (m, command) => {
  if (!["statsxtal", "statxtal", "xtalstat"].includes(normalize(command))) {
    hapusSesi(m);
  }
};

handler.command = "statsxtal";
handler.alias = ["statxtal", "xtalstat"];
handler.category = "Menu Toram";
handler.submenu = "Toram";

export default handler;

// Untuk pengujian logika murni tanpa WhatsApp/Supabase.
export const __test = {
  STATS,
  GRUP_BANTUAN,
  daftarDasar,
  menuStat,
  menuGrup,
  varianDari,
  resolveStat,
  parseStatLine,
  parseStats,
  extractStat,
  filterXtal,
  parseQuery,
  parseNilaiSaja,
  teksBantuan,
  teksBantuanGrup,
  simpanSesi,
  ambilSesi,
};
