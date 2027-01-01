// .spamadv — kalkulator spam Adventure's Diary (ADV) Toram Online.
//
// Algoritma (dihitung lokal, TIDAK bergantung API):
// 1. EXP yang dibutuhkan dari level L ke L+1:
//      req(L) = floor(L^4 / 40) + 2*L
//    (formula komunitas Toram; terverifikasi persis terhadap API Neura
//    neurapi.neurawiki.my.id/api/toram/spamadv pada 2027-01-02, mis.
//    req(259) = 112.497.032 sama dengan currentExp + expToNextLevel API.)
// 2. EXP awal = EXP kumulatif sampai level awal + floor(req(level) * persen / 100).
// 3. Satu "run" = pakai 1 Adventurer's Diary untuk reset Main Quest ke
//    chapter awal, lalu skip semua episode sampai chapter terakhir (15).
//    EXP per run = total EXP Main Quest dari chapter itu sampai tamat
//    (tabel CHAPTER di bawah, diturunkan dari data API Neura 2027-01-02).
// 4. Biaya skip MQ = 500.000 spina per episode yang di-skip
//    (mqcost = jumlah episode tersisa * 500.000; cocok dengan API:
//    chapter 1 = 127 episode = 63,5 jt, chapter 10 = 49 episode = 24,5 jt).
// 5. Runs diulang (tambah EXP per run) sampai level target tercapai;
//    level dibatasi cap 325, sisa EXP di cap dianggap EXP banked.

import { config } from "../../config.js";
import { sendText } from "../../src/config/message.js";
import { logError, userErrorMessage } from "../../src/lib/logger.js";

const LEVEL_CAP = 325;
const SKIP_COST_PER_EPISODE = 500_000;

// chapter -> { episodes: episode MQ tersisa sampai tamat, exp: total EXP MQ }
const CHAPTER = {
  1: { episodes: 127, exp: 5_828_339_020 },
  2: { episodes: 118, exp: 5_828_234_500 },
  3: { episodes: 110, exp: 5_826_917_300 },
  4: { episodes: 102, exp: 5_823_892_000 },
  5: { episodes: 94, exp: 5_817_479_000 },
  6: { episodes: 86, exp: 5_803_949_000 },
  7: { episodes: 77, exp: 5_775_920_000 },
  8: { episodes: 69, exp: 5_729_100_000 },
  9: { episodes: 59, exp: 5_630_200_000 },
  10: { episodes: 49, exp: 5_433_500_000 },
  11: { episodes: 41, exp: 5_185_600_000 },
  12: { episodes: 32, exp: 4_691_600_000 },
  13: { episodes: 23, exp: 3_962_800_000 },
  14: { episodes: 15, exp: 3_066_700_000 },
  15: { episodes: 8, exp: 1_849_200_000 },
};

/** EXP dari level L ke L+1. */
const reqExp = (level) => Math.floor(level ** 4 / 40) + 2 * level;

// EXP kumulatif untuk mencapai tiap level dari level 1 (0%).
const CUM_EXP = [0, 0];
for (let l = 1; l <= LEVEL_CAP; l++) CUM_EXP[l + 1] = CUM_EXP[l] + reqExp(l);

const angka = (n) => Number(n).toLocaleString("id-ID");
const spina = (n) => `${angka(n)} spina`;

/** Hitung spam ADV. Mengembalikan hasil + progres per run. */
export function hitungSpamAdv({ level, persen, target, chapter }) {
  const data = CHAPTER[chapter];
  let totalExp = CUM_EXP[level] + Math.floor((reqExp(level) * persen) / 100);
  const progress = [];
  let runs = 0;
  while (totalExp < CUM_EXP[target] && runs < 100) {
    totalExp += data.exp;
    runs++;
    let lv = level;
    while (lv < LEVEL_CAP && CUM_EXP[lv + 1] <= totalExp) lv++;
    const currentExp = totalExp - CUM_EXP[lv];
    progress.push({
      run: runs,
      level: lv,
      percent: Math.floor((currentExp * 100) / reqExp(lv)),
      currentExp,
      expToNextLevel: lv >= LEVEL_CAP ? 0 : reqExp(lv) - currentExp,
    });
  }
  const terakhir = progress[progress.length - 1];
  return {
    startLevel: level,
    startPercent: persen,
    targetLevel: target,
    chapter,
    expPerRun: data.exp,
    episodes: data.episodes,
    mqCostPerRun: data.episodes * SKIP_COST_PER_EPISODE,
    runs,
    totalMqCost: runs * data.episodes * SKIP_COST_PER_EPISODE,
    reachedTarget: totalExp >= CUM_EXP[target],
    finalLevel: terakhir ? terakhir.level : level,
    finalPercent: terakhir ? terakhir.percent : persen,
    finalExp: terakhir ? terakhir.currentExp : Math.floor((reqExp(level) * persen) / 100),
    progress,
  };
}

const TEKS_BANTUAN = `*📖 Spam Adventure's Diary (.spamadv)*

Hitung berapa kali run ADV (reset Main Quest pakai Adventurer's Diary lalu skip MQ pakai spina) untuk mencapai level target.

*Cara pakai:*
.spamadv <level> <exp%> <level target> <chapter awal>

*Contoh:*
• .spamadv 120 0 315 10
  Level 120 (0%) → target 315, reset dari chapter 10
• .spamadv 265 50 325 10
  Level 265 (50%) → cap 325, reset dari chapter 10
• .spamadv 1 0 325 1
  Level 1 → cap 325, reset dari chapter 1

*Keterangan:*
• level: 1–${LEVEL_CAP}, exp%: 0–99
• level target: lebih besar dari level, maks ${LEVEL_CAP}
• chapter awal: 1–15 (chapter tempat reset MQ)
• 1 run = 1 Adventurer's Diary + biaya skip MQ
• Biaya skip = 500.000 spina per episode
  (chapter 1: 63,5 jt/run, chapter 10: 24,5 jt/run)

Dihitung lokal dari formula EXP Toram, tanpa API.`;

async function kirimBantuan(conn, m) {
  try {
    await conn.sendButton(m.chat, {
      text: TEKS_BANTUAN,
      footer: config.OwnerName,
      buttons: [
        { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "Contoh 120 → 315 Ch.10", id: ".spamadv 120 0 315 10" }) },
        { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "Contoh 265 → 325 Ch.10", id: ".spamadv 265 50 325 10" }) },
        { name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text: "Contoh 1 → 325 Ch.1", id: ".spamadv 1 0 325 1" }) },
      ],
      bottom_sheet: true,
      bottom_name: "Spam ADV",
    });
  } catch {
    await sendText(conn, m.chat, TEKS_BANTUAN, m);
  }
}

const handler = async (m, { conn }) => {
  try {
    const args = (m.text || "").trim().split(/\s+/).slice(1);
    if (!args.length || ["help", "bantuan", "cara", "panduan"].includes(args[0].toLowerCase()))
      return kirimBantuan(conn, m);

    if (args.length !== 4)
      return sendText(conn, m.chat, `Formatnya kurang tepat.\n\n${TEKS_BANTUAN}`, m);

    const [level, persen, target, chapter] = args.map((a) => Number(a.replace(",", ".")));
    const salah = (pesan) => sendText(conn, m.chat, `⚠️ ${pesan}\n\nContoh: .spamadv 120 0 315 10\nKetik .spamadv help untuk bantuan.`, m);

    if (![level, persen, target, chapter].every(Number.isFinite))
      return salah("Semua isian harus berupa angka.");
    if (!Number.isInteger(level) || level < 1 || level > LEVEL_CAP)
      return salah(`Level harus bilangan bulat 1–${LEVEL_CAP}.`);
    if (persen < 0 || persen > 99)
      return salah("EXP % harus 0–99.");
    if (!Number.isInteger(target) || target <= level || target > LEVEL_CAP)
      return salah(`Level target harus lebih besar dari level sekarang dan maks ${LEVEL_CAP}.`);
    if (!Number.isInteger(chapter) || !CHAPTER[chapter])
      return salah("Chapter awal harus bilangan bulat 1–15.");

    const r = hitungSpamAdv({ level, persen, target, chapter });
    const progres = r.progress
      .map((v) => v.level >= LEVEL_CAP
        ? `• Run ${v.run}: Lv ${v.level} (cap, EXP banked ${angka(v.currentExp)})`
        : `• Run ${v.run}: Lv ${v.level} (${v.percent}%)`)
      .join("\n");

    const teks = `*📖 Spam Adventure's Diary*

*Kondisi awal*
• Level: ${r.startLevel} (${r.startPercent}%)
• Target: Lv ${r.targetLevel}
• Reset MQ dari: Chapter ${r.chapter} (${r.episodes} episode)

*Hasil hitungan*
• Run ADV dibutuhkan: *${r.runs}x* (${r.runs} Adventurer's Diary)
• EXP per run: ${angka(r.expPerRun)}
• Biaya skip MQ: ${spina(r.mqCostPerRun)}/run
• Total biaya skip: *${spina(r.totalMqCost)}*
• Level akhir: *Lv ${r.finalLevel}${r.finalLevel >= LEVEL_CAP ? " (cap tercapai)" : ` (${r.finalPercent}%)`}*
• ${r.finalLevel >= LEVEL_CAP ? "EXP banked di cap" : "Sisa EXP di level akhir"}: ${angka(r.finalExp)}

*Progres per run*
${progres}

_Dihitung lokal: EXP/level = floor(L⁴/40) + 2L, skip MQ 500 ribu spina/episode._`;
    await sendText(conn, m.chat, teks, m);
  } catch (err) {
    logError("spamadv", "Gagal menghitung spam Adventure's Diary", { err, context: { chat: m.chat } });
    await sendText(conn, m.chat, userErrorMessage("spamadv"), m);
  }
};

handler.command = ["spamadv"];
handler.category = "Menu Toramlator";
handler.submenu = "Simulator";
export default handler;
