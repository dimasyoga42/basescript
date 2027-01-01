import { config } from "./config.js";
import { checkUnAfk } from "./plugins/_function/_afk.js";
import { isBan } from "./plugins/_function/_ban.js";
import { isMuted } from "./plugins/_function/_muted.js";
import { checkVip, cleanExpiredVip } from "./plugins/_function/_vip.js";
import { getUserData } from "./src/config/func.js";
import { checkGroupLimit } from "./src/config/limit.js";
import path from "path"
import { logError, logInfo, logWarn, maskJid, userErrorMessage } from "./src/lib/logger.js";
// Nama plugin disimpan sebagai path absolut; tampilkan relatif agar log ringkas.
function pluginLabel(name) {
  const rel = path.relative(process.cwd(), name);
  return rel && !rel.startsWith("..") ? rel : name;
}

function isMatch(pattern, command) {
  if (!pattern) return false;
  if (typeof pattern === "string") return pattern === command;
  if (Array.isArray(pattern)) return pattern.includes(command);
  if (pattern instanceof RegExp) {
    pattern.lastIndex = 0; // regex /g atau /y menyimpan posisi, reset agar match konsisten
    return pattern.test(command);
  }
  return false;
}

function extractBody(m) {
  const msg = m.message;
  if (!msg) return "";

  let interactiveId = "";
  const params =
    msg.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;

  if (params) {
    try {
      const parsed = JSON.parse(params);
      interactiveId = parsed.id || "";
    } catch (err) {
      interactiveId = "";
      logWarn(
        "handler:ambil-isi",
        "paramsJson pesan interaktif tidak bisa diparsing sebagai JSON, ID tombol diabaikan dan teks pesan biasa dipakai sebagai gantinya.",
        { err },
      );
    }
  }

  if (interactiveId) return interactiveId;
  return (
    msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    msg.documentMessage?.caption ||
    msg.buttonsResponseMessage?.selectedButtonId ||
    msg.buttonsResponseMessage?.selectedDisplayText ||
    msg.listResponseMessage?.singleSelectReply?.selectedRowId ||
    msg.templateButtonReplyMessage?.selectedId ||
    ""
  );
}

export async function runCommand(conn, m, plugins) {
  const db = path.resolve("db", "prefix.json");
  const data = getUserData(db);
  const pref = Array.isArray(data) ? data.find((item) => item?.id === m.chat) : null;
  const prefix = (typeof pref?.prefix === "string" && pref.prefix) || config.prefix;
  const body = extractBody(m);

  if (!body) return;
  if (!body.startsWith(prefix)) {
    // Pesan teks biasa hanya diteruskan ke plugin yang memang sedang
    // menunggu balasan (mis. sesi ketik nilai .itemfilter) dan menyatakan
    // pesan ini untuknya lewat onTextWants; obrolan lain tidak diganggu.
    for (const name in plugins) {
      const plugin = plugins[name];
      if (typeof plugin !== "function" || typeof plugin.onText !== "function") continue;
      let wants = false;
      try {
        wants = typeof plugin.onTextWants === "function" && plugin.onTextWants(m, body);
      } catch (err) {
        logWarn("handler:teks", `Plugin "${pluginLabel(name)}" gagal memeriksa pesan teks biasa, pesan diabaikan untuk plugin ini.`, { err });
      }
      if (!wants) continue;
      if (isMuted(m)) return;
      if (await isBan(conn, m)) return;
      try {
        if (await plugin.onText(conn, m, body)) return;
      } catch (err) {
        logError("handler:teks", `Plugin "${pluginLabel(name)}" gagal menangani balasan teks biasa.`, {
          err,
          context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
        });
      }
      return;
    }
    return;
  }
  //if (!m.chat?.endsWith("@g.us")) return;
  if (isMuted(m)) return;
  if (await isBan(conn, m)) return;

  const input = body.slice(prefix.length).trim();
  if (!input) return; // pesan hanya berisi prefix, bukan command
  const [rawCommand, ...args] = input.split(/\s+/);
  const command = rawCommand.toLowerCase();
  const text = args.join(" ");

  // Beri tahu plugin yang punya sesi menunggu balasan bahwa pengguna
  // menjalankan command (mis. .itemfilter membatalkan sesi nilainya
  // bila command-nya bukan itemfilter), agar sesi tidak mengganggu.
  for (const name in plugins) {
    const plugin = plugins[name];
    if (typeof plugin !== "function" || typeof plugin.onCommandStart !== "function") continue;
    try {
      plugin.onCommandStart(m, command);
    } catch (err) {
      logWarn("handler:teks", `Plugin "${pluginLabel(name)}" gagal menangani awal perintah "${prefix}${command}", perintah tetap dilanjutkan.`, { err });
    }
  }

  // // 🔥 command whitelist (tidak butuh VIP)
  // const noVipCmd = ["cekvip", "setvip", "menu", "lv", "lvl", "xtall", "regist"];

  // // 🔥 bypass owner
  // const isOwner = config.OwnerName?.includes(m.sender);

  // // 🔥 clean VIP (tidak setiap message)
  // if (Math.random() < 0.02) cleanExpiredVip(); // 2% chance

  // // 🔥 cek VIP hanya jika bukan whitelist & bukan owner
  // if (!noVipCmd.includes(command) && !isOwner) {
  //   const isVip = checkVip(m.chat);

  //   if (!isVip) {
  //     return conn.sendMessage(
  //       m.chat,
  //       {
  //         text: "Grup belum VIP.\nHubungi owner:\n085664393331 (dimas)",
  //       },
  //       { quoted: m }
  //     );
  //   }
  // }

  const isButtonResponse =
    m.message?.buttonsResponseMessage ||
    m.message?.interactiveResponseMessage ||
    m.message?.listResponseMessage ||
    m.message?.templateButtonReplyMessage;

  if (isButtonResponse) {
    logInfo("handler:tombol", `Respons tombol diterima, diteruskan sebagai perintah "${command}".`, {
      context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
    });
  }

  for (const name in plugins) {
    const plugin = plugins[name];
    if (typeof plugin !== "function") continue;

    const matched =
      isMatch(plugin.command, command) || isMatch(plugin.alias, command);
    if (!matched) continue;

    try {
      await plugin(m, { conn, args, text, command });
    } catch (err) {
      logError(
        "handler:jalankan-perintah",
        `Plugin "${pluginLabel(name)}" gagal saat menjalankan perintah "${prefix}${command}".`,
        {
          err,
          context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) },
        },
      );
      // Beri tahu pengguna dengan jelas, tanpa jejak tumpukan/detail internal.
      try {
        await conn.sendMessage(m.chat, { text: userErrorMessage(command) }, { quoted: m });
      } catch (sendErr) {
        logWarn(
          "handler:jalankan-perintah",
          `Pesan pemberitahuan kesalahan untuk perintah "${prefix}${command}" juga gagal terkirim ke pengguna.`,
          { err: sendErr, context: { chat: maskJid(m.chat) } },
        );
      }
    }
    return;
  }

  logInfo(
    "handler:jalankan-perintah",
    `Perintah "${prefix}${command}" tidak dikenal (tidak ada plugin yang cocok), pesan diabaikan.`,
    { context: { pengirim: maskJid(m.sender), chat: maskJid(m.chat) } },
  );
}

export async function runEvent(conn, event, plugins) {
  for (const name in plugins) {
    const plugin = plugins[name];
    if (typeof plugin !== "function") continue;
    if (plugin.on !== event.type) continue;
    try {
      await plugin(event, { conn });
    } catch (err) {
      logError(
        "handler:jalankan-peristiwa",
        `Plugin "${pluginLabel(name)}" gagal menangani peristiwa "${event.type}". Peristiwa untuk plugin lain tetap dilanjutkan.`,
        {
          err,
          context: {
            chat: maskJid(event.id || event.chat),
            aksi: event.action,
          },
        },
      );
    }
  }
}
