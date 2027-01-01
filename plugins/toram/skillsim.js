// Skill Simulator Coryn Club (Toram Online) — scraping halaman HTML publik,
// TANPA API publik Coryn dan tanpa login.
//
// Pakai (semua langkah bisa diketuk lewat tombol/list, atau diketik manual):
//   .skillsim                     -> menu utama (tombol)
//   .skillsim buat                -> buat build sendiri: pilih tree -> pilih
//                                    skill satu-satu -> efek skill tampil ->
//                                    pilih level -> tambah lagi / RUN
//   .skillsim <kata kunci>        -> cari build publik (tombol daftar build)
//   .skillsim publik              -> build publik terbaru
//   .skillsim build <code|url>    -> ringkasan build publik + tombol skill-nya
//   .skillsim run <code>          -> hasil akhir build publik (semua skill+Lv)
//   .skillsim run-sendiri         -> hasil akhir build yang sedang dibuat
// Alias: .skillbuild, .simskill
//
// Sumber scraping (HTML saja):
//   - skill_builds.php?q=...      daftar build publik (kartu build)
//   - skill_simulator.php?code=.. judul/deskripsi build, daftar skill per tree
//                                 (new Skill(...)), level terpilih (load_all)
//   - skill_simulator.php         struktur tree/skill untuk buat build sendiri
//   - skill.php?tree=...          efek/deskripsi tiap skill
//
// Scraping sopan: user-agent jelas, timeout 20 detik, cache singkat di memori,
// hasil dibatasi. Error selalu Bahasa Indonesia yang jelas.

import * as cheerio from "cheerio";
import { config } from "../../config.js";
import { buildSelectButton, sendText } from "../../src/config/message.js";
import { logError, logInfo, maskJid } from "../../src/lib/logger.js";

const BASE = "https://coryn.club";
const TIMEOUT_MS = 20_000;
const USER_AGENT =
  "basescript-bot/1.0 (bot WhatsApp komunitas Toram; scraping Skill Simulator Coryn Club)";
const MAX_BUILD_TAMPIL = 10;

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

// ---------- daftar build publik: skill_builds.php ----------
export async function cariBuildPublik(kataKunci = "") {
  const kunci = `builds:${kataKunci.toLowerCase()}`;
  const dariCache = cacheAmbil(kunci);
  if (dariCache) return dariCache;

  const url = kataKunci
    ? `${BASE}/skill_builds.php?q=${encodeURIComponent(kataKunci)}`
    : `${BASE}/skill_builds.php`;
  const html = await ambilHtml(url);
  const $ = cheerio.load(html);

  const builds = [];
  $(".skill-build-card").each((_, el) => {
    const kartu = $(el);
    const judul = rapikan(kartu.find(".skill-build-card__title").text());
    const deskripsi = rapikan(kartu.find(".skill-build-card__desc").text());
    const chips = kartu
      .find(".skill-build-chip")
      .map((__, c) => rapikan($(c).text()))
      .get();
    const href = kartu.find("a.skill-build-card__link").first().attr("href") || "";
    const code = href.match(/code=([A-Za-z0-9]+)/)?.[1] || "";
    if (!judul || !code) return;
    builds.push({
      judul,
      deskripsi: deskripsi === "No description provided." ? "" : deskripsi,
      penulis: (chips.find((c) => c.startsWith("By ")) || "").replace(/^By /, ""),
      nomor: (chips.find((c) => c.startsWith("Build #")) || "").replace("Build ", ""),
      disimpan: (chips.find((c) => c.startsWith("Saved ")) || "").replace(/^Saved /, ""),
      code,
      url: `${BASE}/skill_simulator.php?code=${code}`,
    });
  });

  if (!builds.length && !/Showing 0|No public builds/i.test(html)) {
    throw new Error(
      "Format halaman daftar build Coryn Club berubah, kartu build tidak ditemukan.",
    );
  }
  return cacheSimpan(kunci, builds, 5 * 60_000);
}

// ---------- struktur simulator + detail build: skill_simulator.php ----------
function parseSimulator(html) {
  // Label tree dari header, mis. Blade -> "Weapon: Blade Skill"
  const labelTree = {};
  const reLabel =
    /data-tree='([^']+)'[^>]*>([^<]+?)\s*<span class="avoidwrap">/g;
  for (const m of html.matchAll(reLabel)) labelTree[m[1]] = rapikan(m[2]);

  // Skill per tree, urut sesuai kemunculan: new Tree('X', ...) lalu
  // skill[i] = new Skill(i, "Nama", prereq, "ikon.png", ...)
  const trees = {};
  let treeAktif = null;
  const reBaris =
    /currTree = new Tree\('([^']+)'|skill\[(\d+)\] = new Skill\(\d+,"((?:[^"\\]|\\.)*)",(-?\d+),/g;
  for (const m of html.matchAll(reBaris)) {
    if (m[1]) {
      treeAktif = m[1];
      trees[treeAktif] = trees[treeAktif] || {
        key: treeAktif,
        label: labelTree[treeAktif] || treeAktif,
        skills: [],
      };
    } else if (treeAktif) {
      trees[treeAktif].skills[Number(m[2])] = {
        index: Number(m[2]),
        nama: m[3].replace(/\\"/g, '"'),
        prereq: Number(m[4]),
      };
    }
  }
  for (const tree of Object.values(trees)) {
    tree.skills = tree.skills.filter(Boolean);
  }

  const maxSP = Number(html.match(/maximumSP = (\d+)/)?.[1] || 0) || null;

  // Level terpilih build tersimpan: load_all('{"Magic":{"0":5,...}}')
  let terpilih = {};
  const mLoad = html.match(/load_all\('(\{.*?\})'\)/s);
  if (mLoad) {
    try {
      terpilih = JSON.parse(mLoad[1]);
    } catch {
      terpilih = {};
    }
  }

  const $ = cheerio.load(html);
  const judul = rapikan($("#view_name").text());
  const deskripsi = $("#view_desc").text().trim();

  return { trees, maxSP, terpilih, judul, deskripsi };
}

export async function ambilStrukturSimulator() {
  const dariCache = cacheAmbil("simulator:struktur");
  if (dariCache) return dariCache;
  const html = await ambilHtml(`${BASE}/skill_simulator.php`);
  const hasil = parseSimulator(html);
  if (!Object.keys(hasil.trees).length) {
    throw new Error(
      "Format halaman Skill Simulator Coryn Club berubah, daftar skill tidak ditemukan.",
    );
  }
  return cacheSimpan("simulator:struktur", hasil, 60 * 60_000);
}

export async function ambilDetailBuild(code) {
  const kunci = `build:${code}`;
  const dariCache = cacheAmbil(kunci);
  if (dariCache) return dariCache;
  const html = await ambilHtml(`${BASE}/skill_simulator.php?code=${code}`);
  const hasil = parseSimulator(html);
  if (!hasil.judul && !Object.keys(hasil.terpilih).length) {
    throw new Error(
      "Build tidak ditemukan di Coryn Club. Periksa lagi code/tautannya ya.",
    );
  }
  const build = { code, url: `${BASE}/skill_simulator.php?code=${code}`, ...hasil };
  return cacheSimpan(kunci, build, 10 * 60_000);
}

// ---------- efek skill: skill.php?tree=... ----------
export async function ambilEfekTree(treeKey) {
  const kunci = `efek:${treeKey}`;
  const dariCache = cacheAmbil(kunci);
  if (dariCache) return dariCache;

  const html = await ambilHtml(
    `${BASE}/skill.php?tree=${encodeURIComponent(treeKey)}`,
  );
  const $ = cheerio.load(html);
  const efek = new Map();

  $(".card-container-1 > div").each((_, el) => {
    const kartu = $(el);
    const nama = rapikan(kartu.find(".card-title").first().text());
    if (!nama) return;
    const props = {};
    kartu.find(".monster-prop > div").each((__, div) => {
      const label = rapikan($(div).find(".accent-bold").first().text());
      const nilai = rapikan($(div).find("p").last().text());
      if (label && nilai && label !== nilai) props[label] = nilai;
    });
    const levelTier = rapikan(kartu.find("p.medium").first().text());
    efek.set(nama.toLowerCase(), { nama, levelTier, props });
  });

  if (!efek.size) {
    throw new Error(
      `Format halaman skill tree ${treeKey} di Coryn Club berubah, efek skill tidak ditemukan.`,
    );
  }
  return cacheSimpan(kunci, efek, 60 * 60_000);
}

export async function ambilEfekSkill(treeKey, namaSkill) {
  const efekTree = await ambilEfekTree(treeKey);
  return efekTree.get(String(namaSkill).toLowerCase()) || null;
}

// ---------- ringkasan build ----------
function daftarTerpilih(trees, terpilih) {
  // -> [{ tree, label, skills: [{index, nama, lv}], sp }]
  const hasil = [];
  for (const [treeKey, isi] of Object.entries(terpilih || {})) {
    const tree = trees[treeKey];
    if (!tree || !isi) continue;
    const skills = Object.entries(isi)
      .map(([index, lv]) => ({
        index: Number(index),
        nama: tree.skills[Number(index)]?.nama || `Skill #${index}`,
        lv: Number(lv) || 0,
      }))
      .filter((s) => s.lv > 0)
      .sort((a, b) => a.index - b.index);
    if (skills.length) {
      hasil.push({
        tree: treeKey,
        label: tree.label,
        skills,
        sp: skills.reduce((total, s) => total + s.lv, 0),
      });
    }
  }
  return hasil;
}

function formatRingkasan(judul, deskripsi, trees, terpilih, maxSP, url) {
  const perTree = daftarTerpilih(trees, terpilih);
  const totalSP = perTree.reduce((total, t) => total + t.sp, 0);
  const baris = [`🛠️ *${judul || "Build Skill"}*`];
  if (deskripsi) baris.push("", deskripsi.slice(0, 800));
  baris.push(
    "",
    `Total SP terpakai: *${totalSP}*${maxSP ? ` / ${maxSP}` : ""}`,
  );
  for (const t of perTree) {
    baris.push("", `*${t.label}* (SP: ${t.sp})`);
    for (const s of t.skills) baris.push(`• ${s.nama} Lv${s.lv}`);
  }
  if (!perTree.length) baris.push("", "Belum ada skill yang dipilih di build ini.");
  if (url) baris.push("", `Buka di simulator: ${url}`);
  return baris.join("\n");
}

function formatEfek(treeLabel, skill, efek, lvDiBuild) {
  const baris = [
    `✨ *${skill.nama}*`,
    `Tree: ${treeLabel}${lvDiBuild ? ` • Di build ini: Lv${lvDiBuild}` : ""}`,
  ];
  if (efek?.levelTier) baris.push(efek.levelTier);
  if (efek) {
    for (const [label, nilai] of Object.entries(efek.props)) {
      baris.push(`${label}: ${nilai}`);
    }
  } else {
    baris.push(
      "",
      "Efek/deskripsi skill ini tidak ditemukan di halaman skill tree Coryn Club.",
    );
  }
  return baris.join("\n");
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
      bottom_name: "Skill Simulator",
    });
  } catch (err) {
    // Fallback bila tombol tidak didukung perangkat/versi WhatsApp pengguna.
    // ID tombol memang command berikutnya, jadi tinggal diketik manual.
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

/** Tombol cepat (quick_reply) + tombol tautan (cta_url), fallback teks. */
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
      bottom_name: "Skill Simulator",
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

// ---------- sesi buat build sendiri (di memori, per pengirim+chat) ----------
const sesiBuild = new Map();
const kunciSesi = (m) => `${m.chat}:${m.sender}`;
function ambilSesi(m) {
  if (!sesiBuild.has(kunciSesi(m))) sesiBuild.set(kunciSesi(m), {});
  return sesiBuild.get(kunciSesi(m));
}

/** Tambah skill ke sesi; prasyarat otomatis naik minimal Lv5 (seperti simulator). */
export function tambahSkillSesi(sesi, trees, treeKey, index, lv) {
  const tree = trees[treeKey];
  if (!tree?.skills[index]) return null;
  sesi[treeKey] = sesi[treeKey] || {};
  const ditambah = [];
  let idx = index;
  let level = lv;
  while (idx !== -1 && idx !== undefined) {
    const sekarang = sesi[treeKey][idx] || 0;
    if (level > sekarang) {
      sesi[treeKey][idx] = level;
      ditambah.push({ nama: tree.skills[idx].nama, lv: level, prereq: idx !== index });
    }
    idx = tree.skills[idx]?.prereq;
    level = 5; // prasyarat di simulator Coryn otomatis Lv5
  }
  return ditambah;
}

// ---------- handler ----------
const BANTUAN =
  "🛠️ *Skill Simulator Coryn Club*\n\n" +
  "• .skillsim buat — buat build sendiri, pilih skill satu-satu pakai tombol, lihat efeknya, lalu RUN\n" +
  "• .skillsim <kata kunci> — cari build publik, mis. .skillsim mage farmer\n" +
  "• .skillsim publik — build publik terbaru\n" +
  "• .skillsim build <code|url> — ringkasan build publik\n" +
  "• .skillsim run <code> — hasil akhir build publik\n\n" +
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
        judulTombol: "Skill Simulator",
        judulSeksi: "Pilih menu",
        rows: [
          {
            title: "🛠️ Buat Build Sendiri",
            description: "Pilih skill satu-satu pakai tombol, lalu RUN",
            id: ".skillsim buat",
          },
          {
            title: "🌐 Build Publik Terbaru",
            description: "Lihat build yang dibagikan pemain lain",
            id: ".skillsim publik",
          },
        ],
      });
    }

    // Buat build sendiri: mulai -> daftar tree
    if (sub === "buat" || sub === "tree-list") {
      if (sub === "buat") sesiBuild.set(kunciSesi(m), {});
      const { trees, maxSP } = await ambilStrukturSimulator();
      // Daftar tree panjang: kelompokkan per kategori jadi section list.
      const sections = [];
      for (const kategori of ["Weapon", "Buff", "Assist", "Other"]) {
        const rows = Object.values(trees)
          .filter((t) => t.skills.length && t.label.startsWith(`${kategori}:`))
          .map((t) => ({
            title: t.label.replace(new RegExp(`^${kategori}: `), ""),
            description: `${t.skills.length} skill`,
            id: `.skillsim tree ${t.key}`,
          }));
        if (rows.length) sections.push({ title: `${kategori} Skills`, rows });
      }
      return kirimPilihan(conn, m, {
        text:
          `🛠️ *Buat Build Sendiri*\nPilih skill tree dulu, nanti skill-nya dipilih satu-satu.` +
          (maxSP ? `\nMaks SP simulator saat ini: ${maxSP}.` : ""),
        judulTombol: "Pilih Skill Tree",
        sections,
      });
    }

    // Daftar skill dalam satu tree
    if (sub === "tree") {
      const treeKey = sisa[0] || "";
      const { trees } = await ambilStrukturSimulator();
      const tree = trees[treeKey];
      if (!tree) {
        return sendText(
          conn,
          m.chat,
          `❌ Skill tree "${treeKey}" tidak ditemukan. Ketik .skillsim buat untuk melihat daftarnya.`,
          m,
        );
      }
      const sesi = ambilSesi(m);
      const rows = tree.skills.map((s) => ({
        title: s.nama,
        description: sesi[treeKey]?.[s.index]
          ? `Sudah dipilih: Lv${sesi[treeKey][s.index]}`
          : "Ketuk untuk lihat efeknya",
        id: `.skillsim pilih ${treeKey} ${s.index}`,
      }));
      return kirimPilihan(conn, m, {
        text: `🌿 *${tree.label}*\nPilih satu skill, efeknya akan ditampilkan sebelum kamu menentukan levelnya.`,
        judulTombol: "Pilih Skill",
        judulSeksi: tree.label,
        rows,
      });
    }

    // Skill terpilih: tampilkan efek + tombol level
    if (sub === "pilih" || sub === "efek") {
      const [treeKey, indexRaw, code] = sisa;
      const index = Number(indexRaw);
      const { trees } = await ambilStrukturSimulator();
      const tree = trees[treeKey];
      const skill = tree?.skills[index];
      if (!skill) {
        return sendText(conn, m.chat, "❌ Skill itu tidak ditemukan di simulator.", m);
      }
      const efek = await ambilEfekSkill(treeKey, skill.nama).catch(() => null);

      if (sub === "efek") {
        // Efek skill dari build publik
        let lvDiBuild = null;
        if (code) {
          const build = await ambilDetailBuild(code).catch(() => null);
          lvDiBuild = build?.terpilih?.[treeKey]?.[index] || null;
        }
        const rows = [];
        if (code) {
          rows.push({
            title: "▶️ RUN Build Ini",
            description: "Tampilkan hasil akhir semua skill + level",
            id: `.skillsim run ${code}`,
          });
          rows.push({
            title: "↩️ Kembali ke Ringkasan Build",
            description: "Lihat lagi daftar skill di build ini",
            id: `.skillsim build ${code}`,
          });
        }
        if (!rows.length) {
          return sendText(conn, m.chat, formatEfek(tree.label, skill, efek, lvDiBuild), m);
        }
        return kirimTombolCepat(conn, m, {
          text: formatEfek(tree.label, skill, efek, lvDiBuild),
          tombol: rows.map((r) => ({ title: r.title, id: r.id })),
        });
      }

      return kirimPilihan(conn, m, {
        text:
          formatEfek(tree.label, skill, efek, null) +
          "\n\nAmbil skill ini di level berapa?",
        judulTombol: "Pilih Level",
        judulSeksi: skill.nama,
        rows: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lv) => ({
          title: `${skill.nama} Lv${lv}`,
          description: `Tambahkan ke build (SP +${lv}, prasyarat otomatis Lv5)`,
          id: `.skillsim lv ${treeKey} ${index} ${lv}`,
        })),
      });
    }

    // Level dipilih: masukkan ke sesi, tawarkan tambah lagi / RUN
    if (sub === "lv") {
      const [treeKey, indexRaw, lvRaw] = sisa;
      const index = Number(indexRaw);
      const lv = Math.min(10, Math.max(1, Number(lvRaw) || 0));
      const { trees, maxSP } = await ambilStrukturSimulator();
      const sesi = ambilSesi(m);
      const ditambah = tambahSkillSesi(sesi, trees, treeKey, index, lv);
      if (!ditambah) {
        return sendText(conn, m.chat, "❌ Skill itu tidak ditemukan di simulator.", m);
      }
      const perTree = daftarTerpilih(trees, sesi);
      const totalSP = perTree.reduce((total, t) => total + t.sp, 0);
      const rincian = ditambah
        .map((d) => `• ${d.nama} Lv${d.lv}${d.prereq ? " (prasyarat otomatis)" : ""}`)
        .join("\n");
      return kirimTombolCepat(conn, m, {
        text:
          `✅ Ditambahkan ke build:\n${rincian}\n\n` +
          `Total SP sekarang: *${totalSP}*${maxSP ? ` / ${maxSP}` : ""}\n` +
          "Mau tambah skill lagi atau langsung RUN?",
        tombol: [
          { title: "➕ Tambah Skill", id: ".skillsim tree-list" },
          { title: "▶️ RUN", id: ".skillsim run-sendiri" },
          { title: "🗑️ Reset", id: ".skillsim buat" },
        ],
      });
    }

    // RUN build sendiri
    if (sub === "run-sendiri") {
      const { trees, maxSP } = await ambilStrukturSimulator();
      const sesi = ambilSesi(m);
      if (!Object.keys(sesi).length) {
        return sendText(
          conn,
          m.chat,
          "Build kamu masih kosong. Ketik .skillsim buat untuk mulai memilih skill.",
          m,
        );
      }
      return kirimTombolCepat(conn, m, {
        text:
          "▶️ *HASIL RUN BUILD KAMU*\n\n" +
          formatRingkasan("Build Sendiri", "", trees, sesi, maxSP, null),
        tombol: [
          { title: "➕ Tambah Skill", id: ".skillsim tree-list" },
          { title: "🗑️ Reset", id: ".skillsim buat" },
        ],
        tautan: { title: "Buka Simulator Coryn", url: `${BASE}/skill_simulator.php` },
      });
    }

    // Ringkasan build publik + tombol skill di dalamnya
    if (sub === "build") {
      const code = argumen.match(/code=([A-Za-z0-9]+)/)?.[1] || argumen.split(/\s+/)[0];
      if (!code) {
        return sendText(
          conn,
          m.chat,
          "Pakai: .skillsim build <code|url build Coryn>\nContoh: .skillsim build 1702161907579ba16b",
          m,
        );
      }
      const build = await ambilDetailBuild(code);
      const perTree = daftarTerpilih(build.trees, build.terpilih);
      const rows = [
        {
          title: "▶️ RUN Build Ini",
          description: "Tampilkan hasil akhir semua skill + level",
          id: `.skillsim run ${code}`,
        },
        ...perTree.flatMap((t) =>
          t.skills.map((s) => ({
            title: `${s.nama} Lv${s.lv}`,
            description: `${t.label} — ketuk untuk lihat efeknya`,
            id: `.skillsim efek ${t.tree} ${s.index} ${code}`,
          })),
        ),
      ].slice(0, 30);
      return kirimPilihan(conn, m, {
        text:
          formatRingkasan(build.judul, build.deskripsi, build.trees, build.terpilih, build.maxSP, build.url) +
          "\n\nKetuk skill untuk lihat efeknya, atau RUN untuk hasil akhir.",
        judulTombol: "Skill di Build Ini",
        judulSeksi: build.judul || "Build Publik",
        rows,
      });
    }

    // RUN build publik
    if (sub === "run") {
      const code = argumen.match(/code=([A-Za-z0-9]+)/)?.[1] || argumen.split(/\s+/)[0];
      if (!code) {
        return sendText(conn, m.chat, "Pakai: .skillsim run <code build Coryn>", m);
      }
      const build = await ambilDetailBuild(code);
      return kirimTombolCepat(conn, m, {
        text:
          "▶️ *HASIL RUN BUILD*\n\n" +
          formatRingkasan(build.judul, build.deskripsi, build.trees, build.terpilih, build.maxSP, null),
        tombol: [{ title: "🛠️ Buat Build Sendiri", id: ".skillsim buat" }],
        tautan: { title: "Buka di Coryn Club", url: build.url },
      });
    }

    // Cari build publik (kata kunci bebas) / terbaru
    const kataKunci = sub === "publik" ? "" : input;
    const builds = await cariBuildPublik(kataKunci);
    if (!builds.length) {
      return sendText(
        conn,
        m.chat,
        `❌ Tidak ada build publik yang cocok dengan "${kataKunci}". Coba kata kunci lain ya.`,
        m,
      );
    }
    const tampil = builds.slice(0, MAX_BUILD_TAMPIL);
    return kirimPilihan(conn, m, {
      text:
        (kataKunci
          ? `🔎 Build publik untuk "*${kataKunci}*":`
          : "🌐 *Build Publik Terbaru* di Coryn Club:") +
        `\nMenampilkan ${tampil.length} dari ${builds.length} hasil di halaman pertama. Ketuk satu build untuk ringkasannya.`,
      judulTombol: "Pilih Build",
      judulSeksi: "Build Publik Coryn Club",
      rows: tampil.map((b) => ({
        title: b.judul.slice(0, 60),
        description: [b.penulis && `oleh ${b.penulis}`, b.nomor, b.disimpan]
          .filter(Boolean)
          .join(" • ")
          .slice(0, 72),
        id: `.skillsim build ${b.code}`,
      })),
    });
  } catch (err) {
    logError("skillsim", "Gagal menjalankan Skill Simulator Coryn Club.", {
      err,
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat), perintah: sub || "(menu)" },
    });
    const pesan = /Coryn Club|format halaman|tidak ditemukan/i.test(err.message)
      ? `❌ ${err.message}`
      : "❌ Gagal mengambil data Skill Simulator dari Coryn Club. Situsnya mungkin sedang sibuk, coba lagi beberapa saat lagi ya.";
    await sendText(conn, m.chat, pesan, m).catch(() => {});
  }
};

handler.command = "skillsim";
handler.alias = ["skillbuild", "simskill"];
handler.category = "Menu Toram";
handler.submenu = "Toram";
export default handler;
