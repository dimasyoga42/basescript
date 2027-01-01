import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { logError, logInfo, logWarn } from "../src/lib/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const plugins = {};

async function loadDir(dir, stats) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    stats.failed++;
    logError(
      "pemuat-plugin",
      `Gagal membaca folder plugin "${path.relative(__dirname, dir) || "."}", folder ini dilewati.`,
      { err },
    );
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      await loadDir(fullPath, stats);
      continue;
    }

    if (!entry.name.endsWith(".js")) continue;

    if (entry.name === "index.js") continue;

    const rel = path.relative(__dirname, fullPath);
    try {
      const fileUrl = new URL(`file://${fullPath}`).href;
      const module = await import(fileUrl);

      if (typeof module.default === "function") {
        plugins[fullPath] = module.default;
        stats.loaded++;
        logInfo("pemuat-plugin", `Plugin dimuat: plugins/${rel}`);
      } else if (module.default) {
        stats.skipped++;
        logWarn(
          "pemuat-plugin",
          `Plugin "plugins/${rel}" dilewati: export default-nya bukan fungsi (tipe: ${typeof module.default}), jadi tidak bisa dijalankan sebagai perintah/peristiwa.`,
          {
            hint: "Pastikan berkas plugin mengekspor penangan dengan `export default async function handler(...) {...}`.",
          },
        );
      } else {
        stats.skipped++;
        logWarn(
          "pemuat-plugin",
          `Plugin "plugins/${rel}" dilewati: tidak punya export default (berkas kosong/belum diisi?).`,
          {
            hint: "Tambahkan `export default` berisi fungsi penangan, atau hapus berkas ini bila memang tidak dipakai.",
          },
        );
      }
    } catch (err) {
      stats.failed++;
      logError(
        "pemuat-plugin",
        `Gagal memuat plugin "plugins/${rel}", plugin ini tidak akan bisa dipakai sampai diperbaiki. Plugin lain tetap dimuat.`,
        { err },
      );
    }
  }
}

export async function loadPlugins() {
  const stats = { loaded: 0, skipped: 0, failed: 0 };
  await loadDir(__dirname, stats);
  const summary = `Selesai memuat plugin: ${stats.loaded} berhasil, ${stats.skipped} dilewati, ${stats.failed} gagal.`;
  if (stats.failed > 0) {
    logWarn("pemuat-plugin", summary, {
      hint: "Lihat log [ERROR][pemuat-plugin] di atas untuk file plugin yang gagal dan cara memperbaikinya.",
    });
  } else {
    logInfo("pemuat-plugin", summary);
  }
  return plugins;
}
