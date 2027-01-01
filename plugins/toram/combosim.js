// Combo Simulator Coryn Club (Toram Online) — scraping halaman HTML publik,
// TANPA API publik Coryn dan tanpa login.
//
// Pakai (semua langkah bisa diketuk lewat tombol/list, atau diketik manual):
//   .combosim                     -> menu utama (tombol)
//   .combosim buat                -> buat combo sendiri: pilih skill pembuka
//                                    satu-satu pakai tombol -> pilih tag combo
//                                    (Smite/Save/Consecutive/dll) -> tambah lagi
//                                    / RUN (hitung MP, damage, CP)
//   .combosim <kata kunci>        -> cari combo di build publik Coryn
//   .combosim publik              -> build publik terbaru yang memuat combo
//   .combosim build <code|url>    -> detail combo dari deskripsi build publik
//   .combosim run <code>          -> ringkasan akhir combo build publik
// Alias: .combo, .simcombo
//
// Sumber scraping (HTML saja):
//   - combo_simulator.php         struktur tree/skill combo (new Skill(...):
//                                 nama, MP, batasan senjata, daftar start/middle)
//                                 + daftar tag combo (effect)
//   - skill_builds.php?q=...      build publik (combo biasanya ditulis penulis
//                                 di deskripsi build; Coryn tidak punya halaman
//                                 daftar combo publik tersendiri)
//   - skill_simulator.php?code=.. deskripsi lengkap build publik
//
// Perhitungan MP/damage/CP mengikuti logika calculate() Combo Simulator
// Coryn (tag Save/Consecutive/Smite/dll, Magic: Impact = MP skill berikutnya
// setengah, sisa MP saving jadi penalti). Modifier setup senjata/buff khusus
// di halaman web (mis. Crescent Saber, Asura Aura) tidak dihitung di bot.
// Scraping sopan: user-agent jelas, timeout 20 detik, cache singkat di memori,
// hasil dibatasi. Error selalu Bahasa Indonesia yang jelas.

import { config } from "../../config.js";
import { buildSelectButton, sendText } from "../../src/config/message.js";
import { logError, maskJid } from "../../src/lib/logger.js";
import { ambilDetailBuild, cariBuildPublik } from "./skillsim.js";

const BASE = "https://coryn.club";
const TIMEOUT_MS = 20_000;
const USER_AGENT =
  "basescript-bot/1.0 (bot WhatsApp komunitas Toram; scraping Combo Simulator Coryn Club)";
const MAX_COMBO_TAMPIL = 10;
const MAKS_SKILL_COMBO = 10; // batas simulator Coryn (tombol Add Combo hilang di 10)

// Tag combo dari <select id="effectN"> di combo_simulator.php
export const TAG_COMBO = [
  { key: "none", nama: "No Effect", desc: "Tanpa tag combo" },
  { key: "consec", nama: "Consecutive", desc: "MP -100 per skill sebelumnya, damage turun" },
  { key: "mind", nama: "Mind's Eye", desc: "Tidak bisa miss, Absolute Accuracy naik" },
  { key: "save", nama: "Save", desc: "MP skill ini disimpan untuk skill berikutnya" },
  { key: "swift", nama: "Swift", desc: "Motion Speed jadi 150%" },
  { key: "smite", nama: "Smite", desc: "Damage +50%, skill berikutnya -50%" },
  { key: "tenac", nama: "Tenacity", desc: "Kekurangan MP dibayar pakai HP" },
  { key: "invinc", nama: "Invincible", desc: "Peluang [Invincible] saat animasi skill" },
  { key: "blood", nama: "Bloodsucker", desc: "Pulihkan HP dari damage skill ini" },
  { key: "spirit", nama: "Bloodsucker (Spirit)", desc: "Konsumsi HP, damage naik" },
  { key: "tough", nama: "Tough", desc: "Damage diterima -50% saat animasi" },
  { key: "reflec", nama: "Reflection", desc: "Counterattack sekali (damage diterima)" },
  { key: "reflec2", nama: "Reflection (no damage)", desc: "MP skill berikutnya -100" },
];
const tagDariKey = (key) => TAG_COMBO.find((t) => t.key === key) || TAG_COMBO[0];

// Ikon batasan senjata -> nama senjata
const IKON_SENJATA = {
  all: "Semua senjata",
  ohs: "1H Sword",
  ths: "2H Sword",
  bow: "Bow",
  bg: "Bowgun",
  staff: "Staff",
  md: "Magic Device",
  "md-main": "Magic Device (main)",
  mdsub: "Magic Device (sub)",
  knuckle: "Knuckle",
  "knuckle-main": "Knuckle (main)",
  halb: "Halberd",
  katana: "Katana",
  "katana-main": "Katana (main)",
  dw: "Dual Sword",
  shield: "Shield (sub)",
  dagger: "Dagger (sub)",
  arrow: "Arrow (sub)",
  barehand: "Bare Hand",
  nosub: "Tanpa sub-weapon",
  "ninjutsu-scroll": "Ninjutsu Scroll (sub)",
};

// ---------- cache singkat ----------
const cache = new Map();
function cacheAmbil(kunci) {
  const isi = cache.get(kunci);
  if (!isi) return null;
  if (Date.now() > isi.kedaluwarsa) {
    cache.delete(kunci);
    return null;
  }
  return isi.data;
}
function cacheSimpan(kunci, data, ttlMs) {
  cache.set(kunci, { data, kedaluwarsa: Date.now() + ttlMs });
  return data;
}

// ---------- ambil HTML ----------
async function ambilHtml(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Coryn Club menjawab HTTP ${res.status} untuk ${url}`);
    }
    return await res.text();
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(
        `Coryn Club kehabisan waktu (${TIMEOUT_MS / 1000} detik). Coba lagi nanti ya.`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const rapikan = (s) => String(s || "").replace(/\s+/g, " ").trim();

// ---------- struktur Combo Simulator: combo_simulator.php ----------
export function parseComboSimulator(html) {
  // Label tree: <div>Weapon: Blade</div> ... id="startBlade"
  const labelTree = {};
  const reLabel =
    /<div>((?:Weapon|Buff|Assist|Other): [^<]+)<\/div>[\s\S]{0,200}?id="start([A-Za-z]+)"/g;
  for (const m of html.matchAll(reLabel)) labelTree[m[2]] = rapikan(m[1]);

  // Skill: arrSkill[N] = new Skill("Tree", id, ord, "Nama", "ikon.png",
  //         "P|M|N", mp, '<img ...>', "start|middle")
  const trees = {};
  const reSkill =
    /new Skill\("([^"]+)",\s*(\d+),\s*(\d+),\s*"((?:[^"\\]|\\.)*)",\s*"([^"]*)",\s*"([^"]*)",\s*(\d+),\s*'([^']*)',\s*"(start|middle)"\)/g;
  for (const m of html.matchAll(reSkill)) {
    const [, treeKey, id, ord, nama, , kind, mp, restriction, posisi] = m;
    trees[treeKey] = trees[treeKey] || {
      key: treeKey,
      label: labelTree[treeKey] || treeKey,
      ord: Number(ord),
      start: [],
      middle: [],
    };
    const senjata = [...restriction.matchAll(/icon\/([a-z0-9-]+)\.png/g)]
      .map((x) => IKON_SENJATA[x[1]] || x[1])
      .filter((v, i, a) => a.indexOf(v) === i);
    trees[treeKey][posisi].push({
      index: trees[treeKey][posisi].length,
      id: Number(id),
      nama: nama.replace(/\\"/g, '"'),
      kind,
      mp: Number(mp),
      senjata,
    });
  }
  return { trees };
}

export async function ambilStrukturCombo() {
  const dariCache = cacheAmbil("combo:struktur");
  if (dariCache) return dariCache;
  const html = await ambilHtml(`${BASE}/combo_simulator.php`);
  const hasil = parseComboSimulator(html);
  if (!Object.keys(hasil.trees).length) {
    throw new Error(
      "Format halaman Combo Simulator Coryn Club berubah, daftar skill tidak ditemukan.",
    );
  }
  return cacheSimpan("combo:struktur", hasil, 60 * 60_000);
}

// ---------- hitung combo (port logika calculate() Coryn, tanpa setup senjata) ----------
/**
 * urutan: [{ nama, tree, mp, tag }] — skill pertama tag-nya diabaikan
 * (di simulator, tag hanya untuk skill ke-2 dan seterusnya).
 * Hasil: { langkah: [{nama, tag, mp, dmg, hp, catatan}], totalMP, totalHP,
 *          totalCP, penalti }
 */
export function hitungCombo(urutan) {
  const langkah = urutan.map((s, i) => ({
    nama: s.nama,
    tree: s.tree,
    tag: i === 0 ? "none" : s.tag || "none",
    mpAwal: s.mp,
    mp: s.mp,
    dmg: 100,
    hp: 0,
    catatan: [],
  }));
  if (!langkah.length) {
    return { langkah, totalMP: 0, totalHP: 0, totalCP: 0, penalti: 0 };
  }

  let saved = 0;
  let impact = 1; // pembagi MP skill berikutnya (Magic: Impact/Exorcism)
  let skillCount = 0;
  let consCount = 0;
  let inviCount = 0;
  let reflectmp = 0;
  let totalCP = 0;

  const halfMP = (s) => s.nama === "Magic: Impact" || s.nama === "Exorcism";

  // Skill pembuka
  const pertama = langkah[0];
  if (pertama.nama === "Quick Aura") pertama.hp = 15;
  impact = halfMP(pertama) ? 2 : 1;
  if (impact === 2) {
    pertama.catatan.push("MP skill berikutnya jadi setengah");
  }
  skillCount++;

  for (let i = 1; i < langkah.length; i++) {
    const s = langkah[i];
    if (s.nama === "Quick Aura") s.hp = 15;
    s.mp = Math.ceil(s.mp / (impact * 100)) * 100;
    if (impact === 2) s.catatan.push("MP setengah dari skill sebelumnya");
    s.mp -= reflectmp * 100;
    reflectmp = 0;
    if (s.tag !== "none") totalCP++;

    if (s.tag === "save") {
      saved = s.mp;
      s.catatan.push(`Save: ${saved} MP disimpan`);
      s.mp = 0;
      let four = 4;
      for (let j = i; j < langkah.length && four > 0; j++, four--) {
        langkah[j].dmg -= four * 20;
        langkah[j].catatan.push(`Save: damage -${four * 20}%`);
      }
    } else if (s.tag === "consec") {
      consCount++;
      s.mp = Math.max(0, s.mp - skillCount * 100);
      s.dmg -= consCount * 10;
      s.catatan.push(
        `Consecutive: MP -${skillCount * 100}, damage -${consCount * 10}%`,
      );
    } else if (s.tag === "smite") {
      s.dmg += 50;
      s.catatan.push("Smite: damage +50%");
      if (i + 1 < langkah.length) {
        langkah[i + 1].dmg -= 50;
        langkah[i + 1].catatan.push("Smite: damage -50% (skill setelah Smite)");
      } else {
        s.mp *= 2;
        s.catatan.push("Smite di akhir combo: MP x2");
      }
    } else if (s.tag === "swift") {
      s.catatan.push("Swift: Motion Speed 150% (tidak berlaku untuk semua skill)");
    } else if (s.tag === "mind") {
      const acc = Math.min((skillCount + 1) * 10, 100);
      s.catatan.push(`Mind's Eye: tidak bisa miss, Absolute Accuracy +${acc}%`);
    } else if (s.tag === "invinc") {
      if (inviCount === 0) {
        const peluang = Math.min(skillCount * 20, 100);
        s.catatan.push(`Invincible: ${peluang}% peluang [Invincible] saat animasi`);
      } else {
        s.catatan.push("Invincible: tidak berpengaruh (bukan tag Invincible pertama)");
      }
      inviCount++;
    } else if (s.tag === "blood") {
      s.catatan.push(
        `Bloodsucker: pulihkan HP ${10 + skillCount + 1}% dari damage skill ini, buff Spirit 10 detik`,
      );
    } else if (s.tag === "spirit") {
      s.hp += 10 - (skillCount + 1);
      s.dmg += 10 + (skillCount + 1);
      s.catatan.push(
        `Spirit: konsumsi ${10 - (skillCount + 1)}% MaxHP, damage +${10 + (skillCount + 1)}%`,
      );
    } else if (s.tag === "tough") {
      s.catatan.push("Tough: damage diterima -50% saat animasi");
      if (i + 1 < langkah.length && langkah[i + 1].tag !== "tough") {
        langkah[i + 1].catatan.push("Tough: damage diterima -25% saat animasi");
      }
    } else if (s.tag === "reflec") {
      s.catatan.push("Reflection: counterattack sekali (damage tetap diterima)");
    } else if (s.tag === "reflec2") {
      reflectmp = 1;
      s.catatan.push("Reflection (no damage): MP skill berikutnya -100");
    } else if (s.tag === "tenac") {
      s.catatan.push("Tenacity: kekurangan MP dibayar 1% MaxHP per 10 MP");
    }

    // Pakai MP saving bila ada
    if (saved >= s.mp) {
      if (s.mp > 0) s.catatan.push(`${s.mp} MP diambil dari saving`);
      saved -= s.mp;
      s.mp = 0;
    } else if (saved > 0) {
      s.catatan.push(`${saved} MP diambil dari saving`);
      s.mp -= saved;
      saved = 0;
    }

    s.dmg = Math.min(150, Math.max(10, s.dmg));
    impact = halfMP(s) ? 2 : 1;
    if (impact === 2) s.catatan.push("MP skill berikutnya jadi setengah");
    skillCount++;
  }
  langkah[0].dmg = Math.min(150, Math.max(10, langkah[0].dmg));

  const penalti = saved; // sisa MP saving jadi penalti MP di akhir combo
  return {
    langkah,
    totalMP: langkah.reduce((t, s) => t + s.mp, 0) + penalti,
    totalHP: langkah.reduce((t, s) => t + s.hp, 0),
    totalCP,
    penalti,
  };
}

function formatCombo(urutan, judul = "Combo Kamu") {
  const hasil = hitungCombo(urutan);
  const baris = [`⚔️ *${judul}*`, ""];
  hasil.langkah.forEach((s, i) => {
    const tag = s.tag !== "none" ? ` (${tagDariKey(s.tag).nama})` : "";
    baris.push(
      `${i + 1}. *${s.nama}*${tag} — ${s.mp} MP, damage ${s.dmg}%` +
        (s.hp ? `, HP ${s.hp}%` : ""),
    );
    for (const c of s.catatan) baris.push(`   _${c}_`);
  });
  baris.push(
    "",
    `Total MP dibutuhkan: *${hasil.totalMP}*` +
      (hasil.penalti ? ` (termasuk penalti sisa saving ${hasil.penalti} MP)` : ""),
    `Total CP (tag terpakai): *${hasil.totalCP}*` +
      (hasil.totalHP ? ` • Total HP: *${hasil.totalHP}%*` : ""),
    "",
    "_Hitungan mengikuti Combo Simulator Coryn; modifier setup senjata/buff khusus di web tidak dihitung._",
  );
  return baris.join("\n");
}

// ---------- combo dari build publik ----------
/** Ambil baris-baris deskripsi build yang memuat combo/tag combo. */
export function ekstrakBarisCombo(deskripsi) {
  const teks = String(deskripsi || "");
  const baris = teks
    .split(/\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  const polaTag =
    /\((?:smite|save|swift|cons(?:ecutive)?|invincible|tenacity|bloodsucker|tough|reflection|mind'?s eye)\)/i;
  const hasil = baris.filter(
    (b) => /combo/i.test(b) || polaTag.test(b) || /[>→]/.test(b),
  );
  return (hasil.length ? hasil : baris).slice(0, 25);
}

async function cariComboPublik(kataKunci) {
  // Coryn tidak punya daftar combo publik; combo ditulis di deskripsi build.
  if (!kataKunci) return cariBuildPublik("combo");
  const langsung = await cariBuildPublik(`${kataKunci} combo`);
  if (langsung.length) return langsung;
  // Cadangan: cari kata kuncinya saja, saring yang deskripsinya memuat combo.
  const builds = await cariBuildPublik(kataKunci);
  return builds.filter((b) =>
    /combo|\((?:smite|save|swift|cons|invincible)\)/i.test(b.deskripsi),
  );
}

// ---------- kirim pilihan tombol + fallback teks ----------
async function kirimPilihan(conn, m, { text, judulTombol, judulSeksi, rows, sections }) {
  const semuaRows = sections ? sections.flatMap((s) => s.rows) : rows;
  try {
    const tombol = sections
      ? {
          name: "single_select",
          buttonParamsJson: JSON.stringify({ title: judulTombol, sections }),
        }
      : buildSelectButton(judulTombol, judulSeksi, rows);
    return await conn.sendButton(m.chat, {
      text,
      footer: config.OwnerName,
      buttons: [tombol],
      bottom_sheet: true,
      bottom_name: "Combo Simulator",
    });
  } catch (err) {
    const daftar = semuaRows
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

async function kirimTombolCepat(conn, m, { text, tombol = [], tautan = null }) {
  const buttons = tombol.map((t) => ({
    name: "quick_reply",
    buttonParamsJson: JSON.stringify({ display_text: t.title, id: t.id }),
  }));
  if (tautan) {
    buttons.push({
      name: "cta_url",
      buttonParamsJson: JSON.stringify({
        display_text: tautan.title,
        url: tautan.url,
      }),
    });
  }
  try {
    return await conn.sendButton(m.chat, {
      text,
      footer: config.OwnerName,
      buttons,
      bottom_sheet: true,
      bottom_name: "Combo Simulator",
    });
  } catch (err) {
    const daftar = tombol.map((t) => `• ${t.title} — ketik: ${t.id}`).join("\n");
    return sendText(
      conn,
      m.chat,
      text +
        (daftar ? `\n\n(Tombol tidak bisa ditampilkan)\n${daftar}` : "") +
        (tautan ? `\n${tautan.title}: ${tautan.url}` : ""),
      m,
    );
  }
}

// ---------- sesi buat combo sendiri (di memori, per pengirim+chat) ----------
const sesiCombo = new Map();
const kunciSesi = (m) => `${m.chat}:${m.sender}`;
function ambilSesi(m) {
  if (!sesiCombo.has(kunciSesi(m))) sesiCombo.set(kunciSesi(m), []);
  return sesiCombo.get(kunciSesi(m));
}

function ringkasSesi(sesi) {
  if (!sesi.length) return "Combo kamu masih kosong.";
  const hasil = hitungCombo(sesi);
  const urutan = sesi
    .map((s, i) => {
      const tag = i > 0 && s.tag !== "none" ? ` (${tagDariKey(s.tag).nama})` : "";
      return `${s.nama}${tag}`;
    })
    .join(" > ");
  return `Combo sementara (${sesi.length} skill, ${hasil.totalMP} MP, CP ${hasil.totalCP}):\n${urutan}`;
}

// ---------- handler ----------
const BANTUAN =
  "⚔️ *Combo Simulator Coryn Club*\n\n" +
  "• .combosim buat — buat combo sendiri, pilih skill satu-satu pakai tombol, pilih tag-nya, lalu RUN untuk hitungan MP/damage/CP\n" +
  "• .combosim <kata kunci> — cari combo di build publik, mis. .combosim finale\n" +
  "• .combosim publik — build publik terbaru yang memuat combo\n" +
  "• .combosim build <code|url> — detail combo dari build publik\n" +
  "• .combosim run <code> — ringkasan akhir combo build publik\n\n" +
  "Data di-scrape langsung dari halaman Coryn Club (tanpa API publik).";

const handler = async (m, { conn, text }) => {
  const input = (text || "").trim();
  const [subRaw, ...sisa] = input.split(/\s+/);
  const sub = (subRaw || "").toLowerCase();
  const argumen = sisa.join(" ").trim();

  try {
    // Menu utama
    if (!input) {
      return kirimPilihan(conn, m, {
        text: BANTUAN + "\n\nMau mulai dari mana?",
        judulTombol: "Combo Simulator",
        judulSeksi: "Pilih menu",
        rows: [
          {
            title: "⚔️ Buat Combo Sendiri",
            description: "Pilih skill + tag satu-satu pakai tombol, lalu RUN",
            id: ".combosim buat",
          },
          {
            title: "🌐 Combo dari Build Publik",
            description: "Lihat combo yang ditulis pemain lain di build-nya",
            id: ".combosim publik",
          },
        ],
      });
    }

    // Buat combo sendiri: mulai -> daftar tree
    if (sub === "buat" || sub === "tree-list") {
      if (sub === "buat") sesiCombo.set(kunciSesi(m), []);
      const sesi = ambilSesi(m);
      const { trees } = await ambilStrukturCombo();
      const posisi = sesi.length === 0 ? "start" : "middle";
      const sections = [];
      for (const kategori of ["Weapon", "Buff", "Assist", "Other"]) {
        const rows = Object.values(trees)
          .filter((t) => t[posisi].length && t.label.startsWith(`${kategori}:`))
          .map((t) => ({
            title: t.label.replace(new RegExp(`^${kategori}: `), ""),
            description: `${t[posisi].length} skill`,
            id: `.combosim tree ${t.key}`,
          }));
        if (rows.length) sections.push({ title: `${kategori} Skills`, rows });
      }
      return kirimPilihan(conn, m, {
        text:
          `⚔️ *Buat Combo Sendiri*\n${ringkasSesi(sesi)}\n\n` +
          (sesi.length === 0
            ? "Pilih skill tree untuk skill pembuka combo."
            : `Pilih skill tree untuk skill ke-${sesi.length + 1}.`),
        judulTombol: "Pilih Skill Tree",
        sections,
      });
    }

    // Daftar skill dalam satu tree
    if (sub === "tree") {
      const treeKey = sisa[0] || "";
      const sesi = ambilSesi(m);
      const { trees } = await ambilStrukturCombo();
      const tree = trees[treeKey];
      if (!tree) {
        return sendText(
          conn,
          m.chat,
          `❌ Skill tree "${treeKey}" tidak ditemukan. Ketik .combosim buat untuk melihat daftarnya.`,
          m,
        );
      }
      const posisi = sesi.length === 0 ? "start" : "middle";
      const sudahDipakai = new Set(sesi.map((s) => s.nama));
      const rows = tree[posisi]
        .filter((s) => !sudahDipakai.has(s.nama))
        .map((s) => ({
          title: s.nama,
          description: `${s.mp} MP${s.senjata.length ? ` • ${s.senjata.join("/")}` : ""}`.slice(0, 72),
          id: `.combosim pilih ${treeKey} ${s.index}`,
        }));
      return kirimPilihan(conn, m, {
        text:
          `🌿 *${tree.label}*\n${ringkasSesi(sesi)}\n\n` +
          (sesi.length === 0
            ? "Pilih skill pembuka combo."
            : `Pilih skill ke-${sesi.length + 1}, setelah itu tag combo-nya dipilih.`),
        judulTombol: "Pilih Skill",
        judulSeksi: tree.label,
        rows,
      });
    }

    // Skill terpilih: pembuka langsung masuk, skill berikutnya pilih tag dulu
    if (sub === "pilih") {
      const [treeKey, indexRaw] = sisa;
      const index = Number(indexRaw);
      const sesi = ambilSesi(m);
      const { trees } = await ambilStrukturCombo();
      const tree = trees[treeKey];
      const posisi = sesi.length === 0 ? "start" : "middle";
      const skill = tree?.[posisi]?.find((s) => s.index === index);
      if (!skill) {
        return sendText(conn, m.chat, "❌ Skill itu tidak ditemukan di Combo Simulator.", m);
      }
      if (sesi.length >= MAKS_SKILL_COMBO) {
        return sendText(
          conn,
          m.chat,
          `Combo sudah ${MAKS_SKILL_COMBO} skill (batas simulator). Ketik .combosim run-sendiri untuk hasil akhirnya.`,
          m,
        );
      }
      if (sesi.length === 0) {
        sesi.push({ nama: skill.nama, tree: treeKey, mp: skill.mp, tag: "none" });
        return kirimTombolCepat(conn, m, {
          text:
            `✅ Skill pembuka: *${skill.nama}* (${skill.mp} MP)\n\n${ringkasSesi(sesi)}\n\n` +
            "Tambah skill berikutnya atau langsung RUN?",
          tombol: [
            { title: "➕ Tambah Skill", id: ".combosim tree-list" },
            { title: "▶️ RUN", id: ".combosim run-sendiri" },
            { title: "🗑️ Reset", id: ".combosim buat" },
          ],
        });
      }
      return kirimPilihan(conn, m, {
        text:
          `⚔️ Skill ke-${sesi.length + 1}: *${skill.nama}* (${skill.mp} MP` +
          `${skill.senjata.length ? `, ${skill.senjata.join("/")}` : ""})\n\n` +
          "Pakai tag combo apa untuk skill ini?",
        judulTombol: "Pilih Tag Combo",
        judulSeksi: skill.nama,
        rows: TAG_COMBO.map((t) => ({
          title: `${skill.nama} (${t.nama})`,
          description: t.desc,
          id: `.combosim tag ${treeKey} ${index} ${t.key}`,
        })),
      });
    }

    // Tag dipilih: masukkan skill ke sesi
    if (sub === "tag") {
      const [treeKey, indexRaw, tagKey] = sisa;
      const index = Number(indexRaw);
      const sesi = ambilSesi(m);
      const { trees } = await ambilStrukturCombo();
      const tree = trees[treeKey];
      const skill = tree?.middle?.find((s) => s.index === index);
      if (!skill || sesi.length === 0) {
        return sendText(
          conn,
          m.chat,
          "❌ Sesi combo kosong atau skill tidak ditemukan. Ketik .combosim buat untuk mulai lagi.",
          m,
        );
      }
      if (sesi.length >= MAKS_SKILL_COMBO) {
        return sendText(
          conn,
          m.chat,
          `Combo sudah ${MAKS_SKILL_COMBO} skill (batas simulator). Ketik .combosim run-sendiri untuk hasil akhirnya.`,
          m,
        );
      }
      sesi.push({
        nama: skill.nama,
        tree: treeKey,
        mp: skill.mp,
        tag: tagDariKey(tagKey).key,
      });
      return kirimTombolCepat(conn, m, {
        text:
          `✅ Ditambahkan: *${skill.nama}* (${tagDariKey(tagKey).nama})\n\n${ringkasSesi(sesi)}\n\n` +
          (sesi.length >= MAKS_SKILL_COMBO
            ? "Combo sudah penuh, langsung RUN ya."
            : "Tambah skill lagi atau langsung RUN?"),
        tombol: [
          ...(sesi.length < MAKS_SKILL_COMBO
            ? [{ title: "➕ Tambah Skill", id: ".combosim tree-list" }]
            : []),
          { title: "▶️ RUN", id: ".combosim run-sendiri" },
          { title: "↩️ Hapus Terakhir", id: ".combosim hapus" },
          { title: "🗑️ Reset", id: ".combosim buat" },
        ],
      });
    }

    // Hapus skill terakhir dari sesi
    if (sub === "hapus") {
      const sesi = ambilSesi(m);
      const terhapus = sesi.pop();
      return kirimTombolCepat(conn, m, {
        text:
          (terhapus ? `↩️ *${terhapus.nama}* dihapus dari combo.\n\n` : "") +
          ringkasSesi(sesi),
        tombol: [
          { title: "➕ Tambah Skill", id: ".combosim tree-list" },
          { title: "▶️ RUN", id: ".combosim run-sendiri" },
          { title: "🗑️ Reset", id: ".combosim buat" },
        ],
      });
    }

    // RUN combo sendiri
    if (sub === "run-sendiri") {
      const sesi = ambilSesi(m);
      if (!sesi.length) {
        return sendText(
          conn,
          m.chat,
          "Combo kamu masih kosong. Ketik .combosim buat untuk mulai memilih skill.",
          m,
        );
      }
      return kirimTombolCepat(conn, m, {
        text: "▶️ *HASIL RUN COMBO KAMU*\n\n" + formatCombo(sesi),
        tombol: [
          { title: "➕ Tambah Skill", id: ".combosim tree-list" },
          { title: "↩️ Hapus Terakhir", id: ".combosim hapus" },
          { title: "🗑️ Reset", id: ".combosim buat" },
        ],
        tautan: {
          title: "Buka Combo Simulator Coryn",
          url: `${BASE}/combo_simulator.php`,
        },
      });
    }

    // Detail combo dari build publik
    if (sub === "build" || sub === "run") {
      const code = argumen.match(/code=([A-Za-z0-9]+)/)?.[1] || argumen.split(/\s+/)[0];
      if (!code) {
        return sendText(
          conn,
          m.chat,
          `Pakai: .combosim ${sub} <code|url build Coryn>\nContoh: .combosim build 265026b126b53b8663`,
          m,
        );
      }
      const build = await ambilDetailBuild(code);
      const barisCombo = ekstrakBarisCombo(build.deskripsi);
      const teks =
        (sub === "run" ? "▶️ *HASIL RUN COMBO BUILD*\n\n" : "") +
        `⚔️ *${build.judul || "Build Publik"}*\n\n` +
        (barisCombo.length
          ? `Combo dari deskripsi build:\n${barisCombo.join("\n")}`
          : "Penulis build ini tidak menulis combo di deskripsinya.") +
        `\n\nBuka build: ${build.url}`;
      return kirimTombolCepat(conn, m, {
        text: teks.slice(0, 3500),
        tombol:
          sub === "build"
            ? [
                { title: "▶️ RUN Combo Ini", id: `.combosim run ${code}` },
                { title: "⚔️ Buat Combo Sendiri", id: ".combosim buat" },
              ]
            : [{ title: "⚔️ Buat Combo Sendiri", id: ".combosim buat" }],
        tautan: { title: "Buka di Coryn Club", url: build.url },
      });
    }

    // Cari combo di build publik (kata kunci bebas) / terbaru
    const kataKunci = sub === "publik" ? "" : input;
    const builds = await cariComboPublik(kataKunci);
    if (!builds.length) {
      return sendText(
        conn,
        m.chat,
        `❌ Tidak ada build publik berisi combo yang cocok dengan "${kataKunci}". Coba kata kunci lain ya.`,
        m,
      );
    }
    const tampil = builds.slice(0, MAX_COMBO_TAMPIL);
    return kirimPilihan(conn, m, {
      text:
        (kataKunci
          ? `🔎 Combo di build publik untuk "*${kataKunci}*":`
          : "🌐 *Combo dari Build Publik Terbaru* di Coryn Club:") +
        `\nMenampilkan ${tampil.length} dari ${builds.length} hasil di halaman pertama. Ketuk satu build untuk detail combo-nya.`,
      judulTombol: "Pilih Build",
      judulSeksi: "Build Publik Coryn Club",
      rows: tampil.map((b) => ({
        title: b.judul.slice(0, 60),
        description: [b.penulis && `oleh ${b.penulis}`, b.nomor, b.disimpan]
          .filter(Boolean)
          .join(" • ")
          .slice(0, 72),
        id: `.combosim build ${b.code}`,
      })),
    });
  } catch (err) {
    logError("combosim", "Gagal menjalankan Combo Simulator Coryn Club.", {
      err,
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat), perintah: sub || "(menu)" },
    });
    const pesan = /Coryn Club|format halaman|tidak ditemukan/i.test(err.message)
      ? `❌ ${err.message}`
      : "❌ Gagal mengambil data Combo Simulator dari Coryn Club. Situsnya mungkin sedang sibuk, coba lagi beberapa saat lagi ya.";
    await sendText(conn, m.chat, pesan, m).catch(() => {});
  }
};

handler.command = "combosim";
handler.alias = ["combo", "simcombo"];
handler.category = "Menu Toram";
handler.submenu = "Toram";
export default handler;
