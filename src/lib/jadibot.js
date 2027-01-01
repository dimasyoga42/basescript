// Manajer sesi jadibot (multi-device) terpisah dari bot utama.
//
// Sesi pairing tiap nomor disimpan di folder tersendiri:
//   sessions/jadibot/<nomor>/   (bukan auth_save/ milik bot utama)
// Folder sessions/ masuk .gitignore agar kredensial tidak ter-commit.
//
// Alur: .jadibot <nomor> membuat soket Baileys baru untuk nomor itu,
// meminta pairing code, lalu pengguna memasukkan kode itu di WhatsApp
// (Perangkat tertaut -> Tautkan dengan nomor telepon). Setelah terhubung,
// bot jadibot memproses perintah plugin yang sama seperti bot utama lewat
// penangan pesan yang dipasang index.js (setJadibotBinder). Saat bot
// restart, sesi yang sudah terdaftar dimuat ulang otomatis
// (restoreJadibots).

import fs from "fs";
import path from "path";
import makeWASocket, {
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  DisconnectReason,
  proto,
  generateWAMessageFromContent,
  jidDecode,
  downloadContentFromMessage,
  prepareWAMessageMedia,
  generateMessageID,
  generateWAMessage,
} from "@ryuu-reinzz/baileys";
import haruka from "@ryuu-reinzz/luna-lib";
import { logError, logInfo, logWarn, maskJid } from "./logger.js";

const property = {
  proto,
  generateWAMessageFromContent,
  jidDecode,
  downloadContentFromMessage,
  prepareWAMessageMedia,
  generateMessageID,
  generateWAMessage,
};

// Dependensi soket, bisa diganti saat pengujian (conn palsu).
let deps = {
  makeSocket: makeWASocket,
  authState: useMultiFileAuthState,
  fetchVersion: fetchLatestBaileysVersion,
  addProperty: (sock) => haruka.addProperty(sock, property),
};
export function setJadibotDeps(partial) {
  deps = { ...deps, ...partial };
}

// Penangan pesan (messages.upsert dll.) dipasang index.js agar jadibot
// memakai logika yang persis sama dengan bot utama.
let binder = null;
export function setJadibotBinder(fn) {
  binder = fn;
}

// number -> entri sesi aktif { number, dir, sock, status, ownerJid, ... }
const registry = new Map();

const envInt = (name, fallback) => {
  const value = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

/** Folder khusus multi-device jadibot (terpisah dari auth_save bot utama). */
export function jadibotSessionRoot() {
  return process.env.JADIBOT_SESSION_DIR
    ? path.resolve(process.env.JADIBOT_SESSION_DIR)
    : path.resolve("sessions", "jadibot");
}

export function jadibotSessionDir(number) {
  return path.join(jadibotSessionRoot(), String(number));
}

/**
 * Normalisasi nomor ke format internasional hanya angka.
 * Menerima "+62 812-...", "62812...", dan "0812..." (diubah jadi 62...).
 * Mengembalikan { ok: true, number } atau { ok: false, error }.
 */
export function normalizePhoneNumber(input) {
  const raw = String(input || "").trim();
  if (!raw) {
    return { ok: false, error: "Nomornya kosong. Contoh: .jadibot 6281234567890" };
  }
  let digits = raw.replace(/[\s().-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) {
    return {
      ok: false,
      error: "Nomor hanya boleh berisi angka (format internasional). Contoh: .jadibot 6281234567890",
    };
  }
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (digits.length < 9 || digits.length > 15) {
    return {
      ok: false,
      error: "Panjang nomor tidak wajar (harus 9-15 angka, format internasional). Contoh: .jadibot 6281234567890",
    };
  }
  return { ok: true, number: digits };
}

/** Samarkan nomor untuk ditampilkan, mis. 62812****90. */
export function maskPhoneNumber(number) {
  const digits = String(number || "");
  if (digits.length <= 7) return "****";
  return `${digits.slice(0, 5)}****${digits.slice(-2)}`;
}

function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}

function readMeta(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "jadibot-meta.json"), "utf8"));
  } catch {
    return null;
  }
}

function writeMeta(dir, meta) {
  try {
    fs.writeFileSync(path.join(dir, "jadibot-meta.json"), JSON.stringify(meta, null, 2));
  } catch (err) {
    logWarn("jadibot:meta", "Gagal menulis meta sesi jadibot, sesi tetap dilanjutkan.", { err });
  }
}

/** Sesi dianggap sudah terdaftar bila creds.json ada dan registered. */
export function isSessionRegistered(dir) {
  try {
    const creds = JSON.parse(fs.readFileSync(path.join(dir, "creds.json"), "utf8"));
    return creds?.registered === true;
  } catch {
    return false;
  }
}

function formatPairingCode(code) {
  const clean = String(code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

function clearTimers(entry) {
  if (entry.pairTimer) clearTimeout(entry.pairTimer);
  if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
  entry.pairTimer = null;
  entry.reconnectTimer = null;
}

function removeEntry(entry, { deleteFolder = false } = {}) {
  clearTimers(entry);
  if (registry.get(entry.number) === entry) registry.delete(entry.number);
  if (deleteFolder) {
    try {
      fs.rmSync(entry.dir, { recursive: true, force: true });
    } catch (err) {
      logWarn("jadibot:bersihkan", "Gagal menghapus folder sesi jadibot.", {
        err,
        context: { nomor: maskPhoneNumber(entry.number) },
      });
    }
  }
}

function endSocket(entry) {
  try {
    entry.sock?.end?.(undefined);
  } catch {
    // Soket mungkin sudah tertutup; abaikan.
  }
  try {
    entry.sock?.ws?.close?.();
  } catch {
    // Abaikan, soket sudah mati.
  }
}

async function launch(entry) {
  const { state, saveCreds } = await deps.authState(entry.dir);
  entry.registered = Boolean(state?.creds?.registered);
  let version;
  try {
    ({ version } = await deps.fetchVersion());
  } catch (err) {
    logWarn("jadibot:versi", "Gagal mengambil versi Baileys terbaru, memakai versi bawaan.", { err });
  }

  const sock = deps.makeSocket({
    version,
    auth: state,
    printQRInTerminal: false,
    browser: ["Ubuntu", "Chrome", "20.0.04"],
    syncFullHistory: false,
  });
  sock.isJadibot = true;
  sock.jadibotNumber = entry.number;
  try {
    deps.addProperty(sock);
  } catch (err) {
    logWarn("jadibot:soket", "Gagal memasang properti tambahan (tombol dll.) ke soket jadibot.", { err });
  }
  entry.sock = sock;

  sock.ev.on("creds.update", async () => {
    try {
      await saveCreds();
    } catch (err) {
      logError("jadibot:simpan-sesi", "Gagal menyimpan kredensial sesi jadibot.", {
        err,
        context: { nomor: maskPhoneNumber(entry.number) },
      });
    }
  });

  // Penangan pesan yang sama dengan bot utama (dipasang index.js).
  if (binder) {
    try {
      binder(sock, entry);
    } catch (err) {
      logError("jadibot:penangan", "Gagal memasang penangan pesan ke soket jadibot.", { err });
    }
  }

  sock.ev.on("connection.update", (update) => {
    try {
      handleConnectionUpdate(entry, update);
    } catch (err) {
      logError("jadibot:koneksi", "Gagal menangani perubahan status koneksi jadibot.", {
        err,
        context: { nomor: maskPhoneNumber(entry.number) },
      });
    }
  });

  return sock;
}

function handleConnectionUpdate(entry, { connection, lastDisconnect }) {
  if (connection === "open") {
    entry.status = "open";
    entry.registered = true;
    entry.attempts = 0;
    if (entry.pairTimer) clearTimeout(entry.pairTimer);
    entry.pairTimer = null;
    logInfo("jadibot:koneksi", "Bot jadibot berhasil terhubung dan siap menerima pesan.", {
      context: { nomor: maskPhoneNumber(entry.number) },
    });
    if (entry.onOpen && !entry.notifiedOpen) {
      entry.notifiedOpen = true;
      Promise.resolve(entry.onOpen(entry)).catch((err) =>
        logWarn("jadibot:beri-tahu", "Gagal memberi tahu pengguna bahwa jadibot sudah terhubung.", { err }),
      );
    }
    return;
  }

  if (connection !== "close") return;
  if (entry.intentionalStop) return; // stopJadibot yang membersihkan

  const reason = lastDisconnect?.error?.output?.statusCode;
  const reasonName =
    Object.entries(DisconnectReason).find(([, code]) => code === reason)?.[0] ||
    "tidak diketahui";

  if (reason === DisconnectReason.loggedOut) {
    logWarn(
      "jadibot:koneksi",
      `Sesi jadibot keluar permanen dari WhatsApp (alasan: ${reasonName}), folder sesinya dibersihkan. Buat lagi dengan .jadibot bila perlu.`,
      { context: { nomor: maskPhoneNumber(entry.number) } },
    );
    const onClose = entry.onClose;
    removeEntry(entry, { deleteFolder: true });
    if (onClose) {
      Promise.resolve(onClose(entry, "loggedOut")).catch(() => {});
    }
    return;
  }

  // Terputus sementara (termasuk restartRequired 515 setelah pairing
  // berhasil): sambung ulang dengan jeda bertahap maks 60 detik.
  entry.status = entry.registered || entry.codeIssued ? "connecting" : "pairing";
  entry.attempts += 1;
  const delay = Math.min(5000 * 2 ** Math.min(entry.attempts - 1, 4), 60000);
  logWarn(
    "jadibot:koneksi",
    `Koneksi jadibot terputus (alasan: ${reasonName}, kode: ${reason ?? "-"}). Menyambung ulang dalam ${Math.round(delay / 1000)} detik.`,
    { context: { nomor: maskPhoneNumber(entry.number) } },
  );
  if (entry.reconnectTimer) clearTimeout(entry.reconnectTimer);
  entry.reconnectTimer = setTimeout(() => {
    entry.reconnectTimer = null;
    if (entry.intentionalStop || registry.get(entry.number) !== entry) return;
    launch(entry).catch((err) => {
      logError("jadibot:sambung-ulang", "Percobaan menyambung ulang jadibot gagal, akan dicoba lagi.", {
        err,
        context: { nomor: maskPhoneNumber(entry.number) },
      });
      handleConnectionUpdate(entry, { connection: "close", lastDisconnect: { error: err } });
    });
  }, delay);
  entry.reconnectTimer.unref?.();
}

/**
 * Mulai jadibot untuk satu nomor.
 * Mengembalikan { status: "pairing", code, number } bila kode pairing baru
 * dibuat, atau { status: "resumed", number } bila sesi lama sudah
 * terdaftar dan tinggal menyambung ulang. Melempar Error ber-userMessage
 * (Bahasa Indonesia) bila tidak bisa dimulai.
 */
export async function startJadibot({ number, ownerJid, onOpen, onPairTimeout, onClose } = {}) {
  const normalized = normalizePhoneNumber(number);
  if (!normalized.ok) throw userError(normalized.error);
  const phone = normalized.number;

  const existing = registry.get(phone);
  if (existing) {
    throw userError(
      existing.status === "open"
        ? `Nomor ${maskPhoneNumber(phone)} sudah aktif sebagai jadibot. Pakai .stopjadibot ${phone} untuk memutusnya dulu.`
        : `Nomor ${maskPhoneNumber(phone)} sedang dalam proses pairing/penyambungan. Tunggu sebentar, atau putus dengan .stopjadibot ${phone}.`,
    );
  }
  for (const entry of registry.values()) {
    if (entry.ownerJid && entry.ownerJid === ownerJid && entry.status === "pairing") {
      throw userError(
        "Kamu masih punya proses pairing yang belum selesai. Selesaikan dulu (masukkan kodenya) atau tunggu sampai kedaluwarsa, baru buat lagi.",
      );
    }
  }
  const maxJadibot = envInt("JADIBOT_MAX", 10);
  if (registry.size >= maxJadibot) {
    throw userError(
      `Jumlah jadibot aktif sudah mencapai batas (${maxJadibot}). Putus salah satu dulu dengan .stopjadibot.`,
    );
  }

  const dir = jadibotSessionDir(phone);
  fs.mkdirSync(dir, { recursive: true });
  const meta = readMeta(dir);
  if (!meta) {
    writeMeta(dir, { number: phone, ownerJid: ownerJid || null, createdAt: new Date().toISOString() });
  }

  const entry = {
    number: phone,
    dir,
    sock: null,
    status: "connecting",
    ownerJid: ownerJid || meta?.ownerJid || null,
    startedAt: Date.now(),
    attempts: 0,
    registered: false,
    codeIssued: false,
    notifiedOpen: false,
    intentionalStop: false,
    pairTimer: null,
    reconnectTimer: null,
    onOpen,
    onPairTimeout,
    onClose,
  };
  registry.set(phone, entry);

  try {
    const sock = await launch(entry);

    if (entry.registered) {
      entry.status = "connecting";
      logInfo("jadibot:mulai", "Sesi jadibot lama ditemukan, menyambung ulang tanpa kode pairing baru.", {
        context: { nomor: maskPhoneNumber(phone), pemilik: maskJid(ownerJid) },
      });
      return { status: "resumed", number: phone };
    }

    entry.status = "pairing";
    // Beri soket waktu untuk tersambung sebelum meminta kode pairing.
    const pairDelay = envInt("JADIBOT_PAIR_DELAY_MS", 3000);
    if (pairDelay > 0) await new Promise((r) => setTimeout(r, pairDelay));
    if (typeof sock.requestPairingCode !== "function") {
      throw new Error("Soket Baileys tidak menyediakan requestPairingCode.");
    }
    const code = formatPairingCode(await sock.requestPairingCode(phone));
    entry.codeIssued = true;

    const pairTimeout = envInt("JADIBOT_PAIR_TIMEOUT_MS", 180000);
    entry.pairTimer = setTimeout(() => {
      if (entry.status === "open" || registry.get(phone) !== entry) return;
      logWarn("jadibot:pairing", "Kode pairing jadibot kedaluwarsa sebelum dipakai, sesi dibersihkan.", {
        context: { nomor: maskPhoneNumber(phone) },
      });
      endSocket(entry);
      removeEntry(entry, { deleteFolder: true });
      if (onPairTimeout) {
        Promise.resolve(onPairTimeout(entry)).catch(() => {});
      }
    }, pairTimeout);
    entry.pairTimer.unref?.();

    logInfo("jadibot:pairing", "Kode pairing jadibot dibuat, menunggu pengguna memasukkannya di WhatsApp.", {
      context: { nomor: maskPhoneNumber(phone), pemilik: maskJid(ownerJid) },
    });
    return { status: "pairing", code, number: phone, pairTimeoutMs: pairTimeout };
  } catch (err) {
    endSocket(entry);
    removeEntry(entry, { deleteFolder: !isSessionRegistered(dir) });
    if (err.userMessage) throw err;
    logError("jadibot:mulai", "Gagal memulai jadibot / meminta kode pairing.", {
      err,
      context: { nomor: maskPhoneNumber(phone), pemilik: maskJid(ownerJid) },
    });
    throw userError(
      "Gagal membuat kode pairing. Pastikan nomornya benar dan terdaftar di WhatsApp, lalu coba lagi beberapa saat lagi.",
    );
  }
}

/**
 * Putus dan hapus sesi jadibot milik sendiri.
 * Hanya pemilik (yang membuat) atau nomor itu sendiri yang boleh memutus.
 */
export async function stopJadibot({ number, requesterJid } = {}) {
  const normalized = normalizePhoneNumber(number);
  if (!normalized.ok) throw userError(normalized.error);
  const phone = normalized.number;
  const requesterNumber = String(requesterJid || "").split("@")[0].split(":")[0];

  const entry = registry.get(phone);
  const dir = jadibotSessionDir(phone);
  const ownerJid = entry?.ownerJid || readMeta(dir)?.ownerJid || null;
  const folderExists = fs.existsSync(dir);

  if (!entry && !folderExists) {
    throw userError(`Tidak ada sesi jadibot untuk nomor ${maskPhoneNumber(phone)}.`);
  }
  if (ownerJid && requesterJid !== ownerJid && requesterNumber !== phone) {
    throw userError("Sesi jadibot itu bukan milikmu, jadi tidak bisa kamu putus.");
  }

  if (entry) {
    entry.intentionalStop = true;
    clearTimers(entry);
    try {
      // Logout resmi agar perangkat terlepas dari WhatsApp pengguna.
      await Promise.race([
        entry.sock?.logout?.(),
        new Promise((r) => setTimeout(r, 5000)),
      ]);
    } catch (err) {
      logWarn("jadibot:berhenti", "Logout jadibot gagal, soket ditutup paksa dan folder sesi tetap dibersihkan.", {
        err,
        context: { nomor: maskPhoneNumber(phone) },
      });
    }
    endSocket(entry);
    removeEntry(entry, { deleteFolder: true });
  } else {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (err) {
      logError("jadibot:berhenti", "Gagal menghapus folder sesi jadibot yang tidak aktif.", { err });
      throw userError("Gagal menghapus folder sesi jadibot. Coba lagi, atau hapus manual di server.");
    }
  }

  logInfo("jadibot:berhenti", "Sesi jadibot diputus dan folder sesinya dibersihkan.", {
    context: { nomor: maskPhoneNumber(phone), peminta: maskJid(requesterJid) },
  });
  return { stopped: true, number: phone, wasActive: Boolean(entry) };
}

/** Daftar jadibot aktif (tanpa kredensial apa pun). */
export function listJadibots() {
  return [...registry.values()].map((entry) => ({
    number: entry.number,
    maskedNumber: maskPhoneNumber(entry.number),
    status: entry.status,
    ownerJid: entry.ownerJid,
    startedAt: entry.startedAt,
  }));
}

/**
 * Muat ulang semua sesi jadibot tersimpan saat bot restart.
 * Folder yang belum terdaftar (pairing tidak selesai) dibersihkan.
 */
export async function restoreJadibots() {
  const root = jadibotSessionRoot();
  let names = [];
  try {
    names = fs.readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  } catch {
    return 0; // folder belum ada, belum pernah ada jadibot
  }

  let started = 0;
  for (const name of names) {
    const normalized = normalizePhoneNumber(name);
    const dir = path.join(root, name);
    if (!normalized.ok || registry.has(normalized.number)) continue;
    if (!isSessionRegistered(dir)) {
      logInfo("jadibot:muat-ulang", "Folder sesi jadibot belum terdaftar (pairing tidak selesai) dibersihkan.", {
        context: { nomor: maskPhoneNumber(name) },
      });
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Abaikan, akan dicoba lagi saat restart berikutnya.
      }
      continue;
    }
    const meta = readMeta(dir);
    const entry = {
      number: normalized.number,
      dir,
      sock: null,
      status: "connecting",
      ownerJid: meta?.ownerJid || null,
      startedAt: Date.now(),
      attempts: 0,
      registered: true,
      codeIssued: false,
      notifiedOpen: true, // tidak perlu memberi tahu lagi setelah restart
      intentionalStop: false,
      pairTimer: null,
      reconnectTimer: null,
    };
    registry.set(entry.number, entry);
    try {
      await launch(entry);
      started += 1;
      logInfo("jadibot:muat-ulang", "Sesi jadibot tersimpan dimuat ulang.", {
        context: { nomor: maskPhoneNumber(entry.number) },
      });
    } catch (err) {
      logError("jadibot:muat-ulang", "Gagal memuat ulang satu sesi jadibot, sesi lain tetap dilanjutkan.", {
        err,
        context: { nomor: maskPhoneNumber(entry.number) },
      });
      removeEntry(entry);
    }
    // Jeda antar sesi agar tidak menyambung semuanya bersamaan.
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (started > 0) {
    logInfo("jadibot:muat-ulang", `Total ${started} sesi jadibot dimuat ulang dari folder multi-device.`);
  }
  return started;
}
