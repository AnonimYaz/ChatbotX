import { describe, expect, test } from "vitest"
import {
  normalizeTelegramCustomEmojiPack,
  parseTelegramCustomEmojiPackName,
} from "../src/custom-emoji-pack"
import type { TelegramStickerSet } from "../src/schema"

const customEmojiSet = {
  name: "favorite_pack_by_example_bot",
  title: "Favorite pack",
  sticker_type: "custom_emoji",
  stickers: [
    {
      file_id: "animated-file",
      file_unique_id: "animated-unique",
      width: 100,
      height: 100,
      type: "custom_emoji",
      emoji: "👍",
      custom_emoji_id: "5368324170671202286",
      is_animated: true,
      thumbnail: {
        file_id: "animated-thumbnail",
        file_unique_id: "animated-thumbnail-unique",
        width: 100,
        height: 100,
      },
      needs_repainting: true,
    },
    {
      file_id: "static-file",
      file_unique_id: "static-unique",
      width: 100,
      height: 100,
      type: "custom_emoji",
      emoji: "⭐",
      custom_emoji_id: "5368324170671202287",
    },
  ],
} satisfies TelegramStickerSet

describe("Telegram custom emoji packs", () => {
  test.each([
    [
      "https://t.me/addemoji/favorite_pack_by_example_bot",
      "favorite_pack_by_example_bot",
    ],
    [
      "https://telegram.me/addemoji/favorite_pack_by_example_bot?ref=shared",
      "favorite_pack_by_example_bot",
    ],
    [
      "tg://addemoji?set=favorite_pack_by_example_bot",
      "favorite_pack_by_example_bot",
    ],
  ])("parses a supported custom emoji pack link", (link, expected) => {
    expect(parseTelegramCustomEmojiPackName(link)).toBe(expected)
  })

  test.each([
    "https://example.com/addemoji/favorite_pack_by_example_bot",
    "https://t.me/addstickers/favorite_pack_by_example_bot",
    "https://t.me/addemoji/../bad",
    "https://t.me/addemoji/name/extra",
    "favorite_pack_by_example_bot",
  ])("rejects an unsupported or malformed pack link", (link) => {
    expect(() => parseTelegramCustomEmojiPackName(link)).toThrowError(
      "Invalid Telegram custom emoji pack link",
    )
  })

  test("normalizes image-safe picker metadata without token URLs", () => {
    expect(
      normalizeTelegramCustomEmojiPack(
        customEmojiSet,
        "https://t.me/addemoji/favorite_pack_by_example_bot",
      ),
    ).toEqual({
      name: "favorite_pack_by_example_bot",
      title: "Favorite pack",
      sourceUrl: "https://t.me/addemoji/favorite_pack_by_example_bot",
      emojis: [
        {
          customEmojiId: "5368324170671202286",
          fallback: "👍",
          previewFileId: "animated-thumbnail",
          previewFormat: "image",
          needsRepainting: true,
        },
        {
          customEmojiId: "5368324170671202287",
          fallback: "⭐",
          previewFileId: "static-file",
          previewFormat: "image",
          needsRepainting: false,
        },
      ],
    })
  })

  test("rejects regular sticker sets", () => {
    expect(() =>
      normalizeTelegramCustomEmojiPack(
        { ...customEmojiSet, sticker_type: "regular" },
        "https://t.me/addemoji/favorite_pack_by_example_bot",
      ),
    ).toThrowError("Telegram pack is not a custom emoji pack")
  })

  test("drops unusable and duplicate custom emoji entries", () => {
    const normalized = normalizeTelegramCustomEmojiPack(
      {
        ...customEmojiSet,
        stickers: [
          customEmojiSet.stickers[0],
          customEmojiSet.stickers[0],
          {
            file_id: "regular-sticker",
            file_unique_id: "regular-sticker-unique",
            width: 100,
            height: 100,
          },
        ],
      },
      "https://t.me/addemoji/favorite_pack_by_example_bot",
    )

    expect(normalized.emojis).toHaveLength(1)
  })
})
