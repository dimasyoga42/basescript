// Nama bot yang bisa diganti admin lewat perintah .setnamabot.
//
// Nama bawaan tetap di config.js (config.BotName). Nama hasil ganti
// disimpan sebagai override di db/botname.json (folder db/ tidak
// ter-track git) dan dimuat saat bot start, jadi tidak hilang saat
// restart dan config.js tidak pernah ditulis ulang oleh bot.

import fs from "fs";
import path from "path";
import { config } from "../../config.js";
import { logInfo, logWarn } from "./logger.js";

export const NAMA_BOT_BAWAAN = config.BotName;
export const PANJANG_NAMA_MAKS = 40;

const berkasNamaBot = () =>
  process.env.BOT_NAME_FILE
    ? path.resolve(process.env.BOT_NAME_FILE)
    : path.resolve("db", "botname.json");

/** Bersihkan dan periksa nama baru. Mengembalikan { nama } atau { galat }. */
export function periksaNamaBot(teks) {
  const nama = String(teks ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!nama) return { galat: "Nama bot tidak boleh kosong." };
  if (nama.length > PANJANG_NAMA_MAKS)
    return {
      galat: `Nama bot terlalu panjang, maksimal ${PANJANG_NAMA_MAKS} karakter (yang kamu tulis ${nama.length} karakter).`,
    };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(nama))
    return { galat: "Nama bot mengandung karakter yang tidak boleh dipakai." };
  return { nama };
}

/** Muat override nama bot dari db/botname.json ke config.BotName. */
export function muatNamaBot() {
  const berkas = berkasNamaBot();
  try {
    if (!fs.existsSync(berkas)) return config.BotName;
    const data = JSON.parse(fs.readFileSync(berkas, "utf-8"));
    const { nama, galat } = periksaNamaBot(data?.name);
    if (galat) {
      logWarn(
        "nama-bot",
        `Isi db/botname.json tidak valid (${galat}) Nama bawaan "${NAMA_BOT_BAWAAN}" tetap dipakai.`,
      );
      return config.BotName;
    }
    config.BotName = nama;
    logInfo("nama-bot", `Nama bot dimuat dari db/botname.json: "${nama}".`);
    return nama;
  } catch (err) {
    logWarn(
      "nama-bot",
      `Gagal membaca db/botname.json, nama bawaan "${NAMA_BOT_BAWAAN}" tetap dipakai.`,
      { err },
    );
    return config.BotName;
  }
}

/** Simpan nama baru ke db/botname.json dan langsung pakai di memori. */
export function simpanNamaBot(nama) {
  const berkas = berkasNamaBot();
  fs.mkdirSync(path.dirname(berkas), { recursive: true });
  // Tulis ke berkas sementara lalu ganti nama, agar berkas tidak rusak
  // bila bot mati di tengah penulisan.
  const sementara = `${berkas}.tmp`;
  fs.writeFileSync(
    sementara,
    JSON.stringify({ name: nama, diubahPada: new Date().toISOString() }, null, 2),
  );
  fs.renameSync(sementara, berkas);
  config.BotName = nama;
  return nama;
}

/** Kembalikan nama bot ke bawaan config.js dan hapus override. */
export function resetNamaBot() {
  const berkas = berkasNamaBot();
  if (fs.existsSync(berkas)) fs.unlinkSync(berkas);
  config.BotName = NAMA_BOT_BAWAAN;
  return config.BotName;
}

const normalisasiJid = (jid) =>
  String(jid ?? "").replace(/:\d+(?=@)/, "");

/** Admin/owner bot: config.owner dan config.admin. */
export function isAdminBot(m) {
  const pengirim = normalisasiJid(
    m?.sender || m?.key?.participant || m?.key?.remoteJid,
  );
  if (!pengirim) return false;
  const daftar = [
    ...(Array.isArray(config.owner) ? config.owner : [config.owner]),
    config.admin,
  ]
    .filter(Boolean)
    .map(normalisasiJid);
  return daftar.includes(pengirim);
}
