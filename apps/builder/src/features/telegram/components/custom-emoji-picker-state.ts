import type { z } from "zod"
import type {
  telegramCustomEmojiPackItemResource,
  telegramCustomEmojiPackResource,
} from "../schema/custom-emoji-pack"

export const CUSTOM_EMOJI_FAVORITES_LIMIT = 64
export const CUSTOM_EMOJI_RECENTS_LIMIT = 24

const CUSTOM_EMOJI_PICKER_STORAGE_PREFIX =
  "chatbotx.telegram.custom-emoji-picker.v1"
const MAX_STORED_PREFERENCES_BYTES = 16_384
const CANONICAL_CUSTOM_EMOJI_ID = /^[1-9][0-9]{0,18}$/u
const MAX_SIGNED_64_BIT_ID = 9_223_372_036_854_775_807n

export type TelegramCustomEmojiPickerItem = z.infer<
  typeof telegramCustomEmojiPackItemResource
>
export type TelegramCustomEmojiPickerPack = z.infer<
  typeof telegramCustomEmojiPackResource
>
export type CustomEmojiPickerPreferences = Readonly<{
  favoriteIds: readonly string[]
  recentIds: readonly string[]
}>

const emptyPreferences = (): CustomEmojiPickerPreferences => ({
  favoriteIds: [],
  recentIds: [],
})

const storageKey = (workspaceId: string): string =>
  `${CUSTOM_EMOJI_PICKER_STORAGE_PREFIX}.${workspaceId}`

const isCustomEmojiId = (value: unknown): value is string => {
  if (typeof value !== "string" || !CANONICAL_CUSTOM_EMOJI_ID.test(value)) {
    return false
  }
  try {
    return BigInt(value) <= MAX_SIGNED_64_BIT_ID
  } catch {
    return false
  }
}

const normalizeIds = (
  value: unknown,
  limit: number,
): readonly string[] | null => {
  if (!(Array.isArray(value) && value.every(isCustomEmojiId))) {
    return null
  }
  return Array.from(new Set(value)).slice(-limit)
}

export const readCustomEmojiPickerPreferences = (
  storage: Pick<Storage, "getItem">,
  workspaceId: string,
): CustomEmojiPickerPreferences => {
  try {
    const serialized = storage.getItem(storageKey(workspaceId))
    if (!serialized || serialized.length > MAX_STORED_PREFERENCES_BYTES) {
      return emptyPreferences()
    }
    const parsed: unknown = JSON.parse(serialized)
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed) ||
      Object.keys(parsed).length !== 2 ||
      !("favoriteIds" in parsed) ||
      !("recentIds" in parsed)
    ) {
      return emptyPreferences()
    }
    const favoriteIds = normalizeIds(
      parsed.favoriteIds,
      CUSTOM_EMOJI_FAVORITES_LIMIT,
    )
    const recentIds = normalizeIds(parsed.recentIds, CUSTOM_EMOJI_RECENTS_LIMIT)
    return favoriteIds && recentIds
      ? { favoriteIds, recentIds }
      : emptyPreferences()
  } catch {
    return emptyPreferences()
  }
}

const persistPreferences = (
  storage: Pick<Storage, "setItem">,
  workspaceId: string,
  preferences: CustomEmojiPickerPreferences,
): void => {
  try {
    storage.setItem(storageKey(workspaceId), JSON.stringify(preferences))
  } catch {
    // Device storage can be blocked or full. Picker use still succeeds.
  }
}

export const toggleFavoriteCustomEmoji = (
  storage: Pick<Storage, "setItem">,
  workspaceId: string,
  preferences: CustomEmojiPickerPreferences,
  customEmojiId: string,
): CustomEmojiPickerPreferences => {
  if (!isCustomEmojiId(customEmojiId)) {
    return preferences
  }
  const isFavorite = preferences.favoriteIds.includes(customEmojiId)
  const favoriteIds = isFavorite
    ? preferences.favoriteIds.filter((id) => id !== customEmojiId)
    : [...preferences.favoriteIds, customEmojiId].slice(
        -CUSTOM_EMOJI_FAVORITES_LIMIT,
      )
  const next = { ...preferences, favoriteIds }
  persistPreferences(storage, workspaceId, next)
  return next
}

export const recordRecentCustomEmoji = (
  storage: Pick<Storage, "setItem">,
  workspaceId: string,
  preferences: CustomEmojiPickerPreferences,
  customEmojiId: string,
): CustomEmojiPickerPreferences => {
  if (!isCustomEmojiId(customEmojiId)) {
    return preferences
  }
  const recentIds = [
    customEmojiId,
    ...preferences.recentIds.filter((id) => id !== customEmojiId),
  ].slice(0, CUSTOM_EMOJI_RECENTS_LIMIT)
  const next = { ...preferences, recentIds }
  persistPreferences(storage, workspaceId, next)
  return next
}

export const filterCustomEmojiPacks = (
  packs: readonly TelegramCustomEmojiPickerPack[],
  query: string,
): readonly TelegramCustomEmojiPickerPack[] => {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  if (!normalizedQuery) {
    return packs
  }
  const result: TelegramCustomEmojiPickerPack[] = []
  for (const pack of packs) {
    if (
      pack.title.toLocaleLowerCase().includes(normalizedQuery) ||
      pack.name.toLocaleLowerCase().includes(normalizedQuery)
    ) {
      result.push(pack)
      continue
    }
    const emojis = pack.emojis.filter(
      (emoji) =>
        emoji.fallback.toLocaleLowerCase().includes(normalizedQuery) ||
        emoji.customEmojiId.includes(normalizedQuery),
    )
    if (emojis.length > 0) {
      result.push({ ...pack, emojis })
    }
  }
  return result
}

export const getCustomEmojiPreviewPath = (input: {
  workspaceId: string
  packId: string
  customEmojiId: string
}): string => {
  const workspaceId = encodeURIComponent(input.workspaceId)
  const packId = encodeURIComponent(input.packId)
  const customEmojiId = encodeURIComponent(input.customEmojiId)
  return `/api/workspaces/${workspaceId}/telegram/custom-emoji-packs/${packId}/emojis/${customEmojiId}/preview`
}
