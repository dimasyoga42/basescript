// Logger bersama agar semua pesan error/warn/info konsisten dan jelas.
//
// Format satu baris konteks + penyebab + saran, contoh:
//   [ERROR][handler:runCommand] Plugin "plugins/tools/menu.js" gagal saat
//   menjalankan command ".menu" dari 62812****@s.whatsapp.net
//     Penyebab: TypeError: Cannot read properties of undefined (reading 'x')
//     Saran   : Periksa data yang diakses plugin ... (jejak tumpukan lengkap di bawah)
//     <jejak tumpukan>
//
// Level: [ERROR] = gagal & butuh tindakan, [WARN] = dilewati/dipulihkan,
//        [INFO]  = kejadian normal (plugin dimuat, bot terhubung, dll).

const LEVELS = {
  ERROR: console.error,
  WARN: console.warn,
  INFO: console.log,
};

/** Samarkan nomor/JID agar log tidak membocorkan nomor lengkap. */
export function maskJid(jid) {
  if (!jid || typeof jid !== "string") return "-";
  const [user, domain] = jid.split("@");
  if (!domain) return "***";
  const head = user.slice(0, 5);
  return `${head}****@${domain}`;
}

/** Saran perbaikan singkat berdasarkan jenis error yang umum terjadi. */
export function hintForError(err) {
  const msg = String(err?.message || err || "");
  const code = err?.code || err?.output?.statusCode;

  if (code === "ERR_MODULE_NOT_FOUND" || code === "MODULE_NOT_FOUND" || /Cannot find (module|package)/i.test(msg))
    return "Ada modul/paket yang tidak ditemukan. Jalankan `npm install`, lalu periksa ejaan nama paket di package.json dan path import-nya.";
  if (err instanceof SyntaxError || /Unexpected token|Unexpected identifier/i.test(msg))
    return "Ada kesalahan sintaks JavaScript. Buka berkas & baris pada jejak tumpukan di bawah, lalu cek dengan `node --check <berkas>`.";
  if (code === "ENOENT" || /no such file or directory/i.test(msg))
    return "Berkas/folder yang dibutuhkan tidak ada. Periksa jalur berkasnya dan pastikan berkas tersebut memang ada di repo/server.";
  if (code === "EACCES" || code === "EPERM" || /permission denied/i.test(msg))
    return "Izin akses berkas/folder ditolak. Periksa izin folder (mis. auth_save/, db/) untuk user yang menjalankan bot.";
  if (["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"].includes(code) || /fetch failed|network|socket hang up/i.test(msg))
    return "Koneksi jaringan/API gagal. Periksa internet server dan apakah API tujuan sedang online, lalu coba lagi.";
  if (code === 401 || /logged ?out|unauthorized/i.test(msg))
    return "Sesi WhatsApp tidak valid/sudah keluar. Hapus folder auth_save lalu jalankan bot dan pindai QR ulang.";
  if (code === 403 || /forbidden/i.test(msg))
    return "Akses ditolak (403). Periksa API key/izin, atau API tujuan mungkin memblokir permintaan ini.";
  if (code === 429 || /rate limit|too many requests/i.test(msg))
    return "Kena batas permintaan (429). Tunggu beberapa saat sebelum mencoba lagi, kurangi frekuensi permintaan.";
  if (/JSON|Unexpected end of JSON/i.test(msg))
    return "Data JSON tidak valid/rusak. Periksa isi berkas JSON terkait (mis. di db/) atau tanggapan API yang dibaca.";
  if (err instanceof TypeError && /undefined|null/i.test(msg))
    return "Kode mengakses data yang kosong (undefined/null). Periksa data pesan/plugin pada jejak tumpukan, tambahkan pengecekan sebelum mengaksesnya.";
  if (/timed? ?out/i.test(msg))
    return "Operasi kehabisan waktu. Periksa koneksi/API tujuan, lalu coba lagi.";
  return "Lihat jejak tumpukan di bawah untuk berkas & baris penyebabnya, perbaiki di sana lalu jalankan ulang bot.";
}

function formatContext(context) {
  if (!context) return "";
  const parts = Object.entries(context)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}=${v}`);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

function log(level, scope, message, { err, hint, context } = {}) {
  const write = LEVELS[level] || console.log;
  const lines = [`[${level}][${scope}] ${message}${formatContext(context)}`];
  if (err) {
    const cause = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    lines.push(`  Penyebab: ${cause}`);
    lines.push(`  Saran   : ${hint || hintForError(err)}`);
    if (err instanceof Error && err.stack) lines.push(err.stack);
  } else if (hint) {
    lines.push(`  Saran   : ${hint}`);
  }
  write(lines.join("\n"));
}

/** Error yang gagal total / butuh tindakan. Selalu sertakan err bila ada. */
export function logError(scope, message, options = {}) {
  log("ERROR", scope, message, options);
}

/** Kejadian tidak normal tapi bot tetap jalan (dilewati/dipulihkan). */
export function logWarn(scope, message, options = {}) {
  log("WARN", scope, message, options);
}

/** Kejadian normal. */
export function logInfo(scope, message, options = {}) {
  log("INFO", scope, message, options);
}

/**
 * Pesan error untuk pengguna WhatsApp: jelas soal apa yang gagal dan
 * apa yang bisa dilakukan, TANPA jejak tumpukan / detail internal / rahasia.
 */
export function userErrorMessage(command) {
  const cmd = command ? ` ".${command}"` : "";
  return (
    `❌ Maaf, perintah${cmd} gagal dijalankan karena ada kesalahan di bot.\n` +
    `Silakan coba lagi beberapa saat lagi. ` +
    `Kalau tetap gagal, laporkan ke pemilik bot dengan menyebut perintah yang dipakai.`
  );
}
