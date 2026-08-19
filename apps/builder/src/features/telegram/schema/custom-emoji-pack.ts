import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

export const telegramCustomEmojiPackItemResource = z.object({
  customEmojiId: z.string().regex(/^[1-9][0-9]{0,18}$/u),
  fallback: z.string().min(1).max(64),
  previewFileId: z.string().nullable(),
  previewFormat: z.enum(["image", "video"]).nullable(),
  needsRepainting: z.boolean(),
})

export const telegramCustomEmojiPackResource = z.object({
  id: zodBigintAsString(),
  name: z.string(),
  title: z.string(),
  sourceUrl: z.string(),
  emojis: z.array(telegramCustomEmojiPackItemResource).max(200),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export const listTelegramCustomEmojiPacksRequest = z.object({
  workspaceId: zodBigintAsString(),
})

export const listTelegramCustomEmojiPacksResponse = z.object({
  data: z.array(telegramCustomEmojiPackResource),
})

export const importTelegramCustomEmojiPackRequest = z.object({
  workspaceId: zodBigintAsString(),
  link: z.string().trim().min(1).max(2048),
})

export const mutateTelegramCustomEmojiPackRequest = z.object({
  workspaceId: zodBigintAsString(),
  packId: zodBigintAsString(),
})
