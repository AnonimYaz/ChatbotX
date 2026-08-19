import type { TelegramStickerSet } from "./schema"

export const TELEGRAM_CUSTOM_EMOJI_PACK_ITEM_LIMIT = 200

const TELEGRAM_PACK_NAME = /^[A-Za-z0-9_]{1,64}$/u
const TELEGRAM_CUSTOM_EMOJI_ID = /^[1-9][0-9]{0,18}$/u
const TELEGRAM_WEB_PACK_HOSTS = new Set(["t.me", "telegram.me"])
const MAX_SIGNED_64_BIT_ID = 9_223_372_036_854_775_807n
const DEFAULT_CUSTOM_EMOJI_FALLBACK = "🙂"
const MAX_FALLBACK_CODE_UNITS = 64

export type TelegramCustomEmojiPackItem = Readonly<{
  customEmojiId: string
  fallback: string
  previewFileId: string | null
  previewFormat: "image" | "video" | null
  needsRepainting: boolean
}>

export type NormalizedTelegramCustomEmojiPack = Readonly<{
  name: string
  title: string
  sourceUrl: string
  emojis: readonly TelegramCustomEmojiPackItem[]
}>

const isCanonicalCustomEmojiId = (value: string): boolean => {
  if (!TELEGRAM_CUSTOM_EMOJI_ID.test(value)) {
    return false
  }
  try {
    return BigInt(value) <= MAX_SIGNED_64_BIT_ID
  } catch {
    return false
  }
}

const validatePackName = (value: string | null): string => {
  if (!(value && TELEGRAM_PACK_NAME.test(value))) {
    throw new Error("Invalid Telegram custom emoji pack link")
  }
  return value
}

export const parseTelegramCustomEmojiPackName = (link: string): string => {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    throw new Error("Invalid Telegram custom emoji pack link")
  }

  if (
    url.protocol === "tg:" &&
    url.hostname === "addemoji" &&
    (url.pathname === "" || url.pathname === "/")
  ) {
    return validatePackName(url.searchParams.get("set"))
  }

  if (
    url.protocol !== "https:" ||
    !TELEGRAM_WEB_PACK_HOSTS.has(url.hostname) ||
    url.username !== "" ||
    url.password !== "" ||
    url.port !== ""
  ) {
    throw new Error("Invalid Telegram custom emoji pack link")
  }

  const segments = url.pathname.split("/").filter(Boolean)
  if (segments.length !== 2 || segments[0] !== "addemoji") {
    throw new Error("Invalid Telegram custom emoji pack link")
  }
  return validatePackName(segments[1] ?? null)
}

export const normalizeTelegramCustomEmojiPack = (
  stickerSet: TelegramStickerSet,
  sourceUrl: string,
): NormalizedTelegramCustomEmojiPack => {
  if (stickerSet.sticker_type !== "custom_emoji") {
    throw new Error("Telegram pack is not a custom emoji pack")
  }

  const emojis: TelegramCustomEmojiPackItem[] = []
  const seen = new Set<string>()
  for (const sticker of stickerSet.stickers) {
    const customEmojiId = sticker.custom_emoji_id
    if (
      !(customEmojiId && isCanonicalCustomEmojiId(customEmojiId)) ||
      seen.has(customEmojiId)
    ) {
      continue
    }
    seen.add(customEmojiId)

    let previewFileId: string | null = null
    let previewFormat: "image" | "video" | null = null
    if (sticker.thumbnail) {
      previewFileId = sticker.thumbnail.file_id
      previewFormat = "image"
    } else if (sticker.is_video) {
      previewFileId = sticker.file_id
      previewFormat = "video"
    } else if (!sticker.is_animated) {
      previewFileId = sticker.file_id
      previewFormat = "image"
    }

    const fallback =
      sticker.emoji && sticker.emoji.length <= MAX_FALLBACK_CODE_UNITS
        ? sticker.emoji
        : DEFAULT_CUSTOM_EMOJI_FALLBACK
    emojis.push({
      customEmojiId,
      fallback,
      previewFileId,
      previewFormat,
      needsRepainting: sticker.needs_repainting ?? false,
    })
    if (emojis.length >= TELEGRAM_CUSTOM_EMOJI_PACK_ITEM_LIMIT) {
      break
    }
  }

  return {
    name: stickerSet.name,
    title: stickerSet.title,
    sourceUrl,
    emojis,
  }
}
