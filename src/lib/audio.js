const AUDIO_TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 200;
const STICKER_AUDIO_FIELD = 26;
const STICKER_AUDIO_TAG = (STICKER_AUDIO_FIELD << 3) | 2;
const PATCHED = Symbol.for("sound-sticker-bot.encode-patched");

const pendingAudio = new Map();

const keyOf = (fileSha256) => Buffer.from(fileSha256).toString("base64");

const purgeExpired = () => {
  const now = Date.now();
  for (const [key, entry] of pendingAudio) {
    if (entry.expires <= now) pendingAudio.delete(key);
  }
};

const attachAudio = (fileSha256, audioMessageBytes) => {
  purgeExpired();
  if (pendingAudio.size >= MAX_ENTRIES) {
    pendingAudio.delete(pendingAudio.keys().next().value);
  }
  pendingAudio.set(keyOf(fileSha256), {
    bytes: audioMessageBytes,
    expires: Date.now() + AUDIO_TTL_MS,
  });
};

const detachAudio = (fileSha256) => {
  pendingAudio.delete(keyOf(fileSha256));
};

const getAudio = (fileSha256) => {
  const key = keyOf(fileSha256);
  const entry = pendingAudio.get(key);
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    pendingAudio.delete(key);
    return null;
  }
  return entry.bytes;
};

const installStickerAudioPatch = (proto) => {
  const StickerMessage = proto.Message.StickerMessage;
  if (StickerMessage.encode[PATCHED]) return;

  const originalEncode = StickerMessage.encode;
  const patchedEncode = function (message, writer) {
    const result = originalEncode.call(this, message, writer);
    try {
      if (message && message.fileSha256) {
        const audio = getAudio(message.fileSha256);
        if (audio) result.uint32(STICKER_AUDIO_TAG).bytes(audio);
      }
    } catch (error) {
      console.error("[sticker-audio]", error.message);
    }
    return result;
  };
  patchedEncode[PATCHED] = true;
  StickerMessage.encode = patchedEncode;
};

export {
  AUDIO_TTL_MS,
  STICKER_AUDIO_FIELD,
  STICKER_AUDIO_TAG,
  attachAudio,
  detachAudio,
  installStickerAudioPatch,
};
