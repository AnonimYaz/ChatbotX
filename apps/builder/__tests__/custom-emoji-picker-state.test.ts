import { describe, expect, test } from "vitest"
import {
  CUSTOM_EMOJI_FAVORITES_LIMIT,
  CUSTOM_EMOJI_RECENTS_LIMIT,
  filterCustomEmojiPacks,
  getCustomEmojiPreviewPath,
  readCustomEmojiPickerPreferences,
  recordRecentCustomEmoji,
  toggleFavoriteCustomEmoji,
} from "../src/features/telegram/components/custom-emoji-picker-state"

const createMemoryStorage = (): Storage => {
  const values = new Map<string, string>()
  return {
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    get length() {
      return values.size
    },
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => values.set(key, value),
  }
}

const packs = [
  {
    id: "101",
    title: "Reaction Stars",
    name: "reaction_stars_by_example_bot",
    sourceUrl: "https://t.me/addemoji/reaction_stars_by_example_bot",
    createdAt: new Date("2026-08-19T00:00:00Z"),
    updatedAt: new Date("2026-08-19T00:00:00Z"),
    emojis: [
      {
        customEmojiId: "5368324170671202286",
        fallback: "👍",
        previewFileId: "thumb-1",
        previewFormat: "image" as const,
        needsRepainting: false,
      },
      {
        customEmojiId: "5368324170671202287",
        fallback: "⭐",
        previewFileId: "thumb-2",
        previewFormat: "image" as const,
        needsRepainting: false,
      },
    ],
  },
]

describe("custom emoji picker state", () => {
  test("keeps workspace-scoped favorites and bounded deduplicated recents", () => {
    const storage = createMemoryStorage()
    const workspaceId = "42"
    let preferences = readCustomEmojiPickerPreferences(storage, workspaceId)

    for (let index = 1; index <= CUSTOM_EMOJI_FAVORITES_LIMIT + 2; index += 1) {
      preferences = toggleFavoriteCustomEmoji(
        storage,
        workspaceId,
        preferences,
        String(index),
      )
    }
    expect(preferences.favoriteIds).toHaveLength(CUSTOM_EMOJI_FAVORITES_LIMIT)
    expect(preferences.favoriteIds.at(-1)).toBe(
      String(CUSTOM_EMOJI_FAVORITES_LIMIT + 2),
    )

    for (let index = 1; index <= CUSTOM_EMOJI_RECENTS_LIMIT + 2; index += 1) {
      preferences = recordRecentCustomEmoji(
        storage,
        workspaceId,
        preferences,
        String(index),
      )
    }
    preferences = recordRecentCustomEmoji(
      storage,
      workspaceId,
      preferences,
      String(CUSTOM_EMOJI_RECENTS_LIMIT),
    )
    expect(preferences.recentIds).toHaveLength(CUSTOM_EMOJI_RECENTS_LIMIT)
    expect(preferences.recentIds[0]).toBe(String(CUSTOM_EMOJI_RECENTS_LIMIT))
    expect(readCustomEmojiPickerPreferences(storage, "43")).toEqual({
      favoriteIds: [],
      recentIds: [],
    })
  })

  test("fails closed on malformed or oversized stored preferences", () => {
    const storage = createMemoryStorage()
    storage.setItem("chatbotx.telegram.custom-emoji-picker.v1.42", "not json")
    expect(readCustomEmojiPickerPreferences(storage, "42")).toEqual({
      favoriteIds: [],
      recentIds: [],
    })
    storage.setItem(
      "chatbotx.telegram.custom-emoji-picker.v1.42",
      JSON.stringify({ favoriteIds: ["01"], recentIds: [], extra: true }),
    )
    expect(readCustomEmojiPickerPreferences(storage, "42")).toEqual({
      favoriteIds: [],
      recentIds: [],
    })
  })

  test("filters by pack title, fallback, and custom emoji id", () => {
    expect(filterCustomEmojiPacks(packs, "reaction")[0]?.emojis).toHaveLength(2)
    expect(filterCustomEmojiPacks(packs, "⭐")[0]?.emojis).toEqual([
      packs[0]?.emojis[1],
    ])
    expect(
      filterCustomEmojiPacks(packs, "5368324170671202286")[0]?.emojis,
    ).toEqual([packs[0]?.emojis[0]])
    expect(filterCustomEmojiPacks(packs, "missing")).toEqual([])
  })

  test("builds only same-origin authenticated preview paths", () => {
    expect(
      getCustomEmojiPreviewPath({
        workspaceId: "42",
        packId: "101",
        customEmojiId: "5368324170671202286",
      }),
    ).toBe(
      "/api/workspaces/42/telegram/custom-emoji-packs/101/emojis/5368324170671202286/preview",
    )
  })
})
