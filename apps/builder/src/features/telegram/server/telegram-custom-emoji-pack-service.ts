import {
  telegramCustomEmojiPackService,
  telegramIntegrationService,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { encryptedDataSchema, encryptUtils } from "@chatbotx.io/encryption"
import {
  getStickerSet,
  normalizeTelegramCustomEmojiPack,
  parseTelegramCustomEmojiPackName,
  type TelegramAuthValue,
} from "@chatbotx.io/integration-telegram"
import { secretTextAuthSchema } from "@chatbotx.io/sdk"

export type TelegramCustomEmojiPreviewSource = Readonly<{
  auth: TelegramAuthValue
  fileId: string
  format: "image" | "video"
}>

const getWorkspaceTelegramAuth = async (
  workspaceId: string,
): Promise<TelegramAuthValue> => {
  const integration =
    await telegramIntegrationService.findFirstByWorkspaceId(workspaceId)
  if (!integration) {
    throw new ChatbotXException(
      "Connect a Telegram bot before importing emoji packs",
    )
  }
  return await encryptUtils.decryptObject(
    encryptedDataSchema.parse(integration.auth),
    secretTextAuthSchema,
  )
}

const fetchAndStorePack = async (input: {
  workspaceId: string
  name: string
  sourceUrl: string
}) => {
  const auth = await getWorkspaceTelegramAuth(input.workspaceId)
  const stickerSet = await getStickerSet(auth, input.name)
  const normalized = normalizeTelegramCustomEmojiPack(
    stickerSet,
    input.sourceUrl,
  )
  if (normalized.emojis.length === 0) {
    throw new ChatbotXException(
      "The Telegram pack contains no usable custom emoji",
    )
  }
  return await telegramCustomEmojiPackService.upsert({
    workspaceId: input.workspaceId,
    name: normalized.name,
    title: normalized.title,
    sourceUrl: normalized.sourceUrl,
    emojis: [...normalized.emojis],
  })
}

export const listTelegramCustomEmojiPacks = (workspaceId: string) =>
  telegramCustomEmojiPackService.list(workspaceId)

export const importTelegramCustomEmojiPack = async (input: {
  workspaceId: string
  link: string
}) =>
  await fetchAndStorePack({
    workspaceId: input.workspaceId,
    name: parseTelegramCustomEmojiPackName(input.link),
    sourceUrl: input.link,
  })

export const refreshTelegramCustomEmojiPack = async (input: {
  workspaceId: string
  packId: string
}) => {
  const pack = await telegramCustomEmojiPackService.findByIdForWorkspace({
    id: input.packId,
    workspaceId: input.workspaceId,
  })
  if (!pack) {
    throw new ChatbotXException("Telegram custom emoji pack not found")
  }
  return await fetchAndStorePack({
    workspaceId: input.workspaceId,
    name: pack.name,
    sourceUrl: pack.sourceUrl,
  })
}

export const deleteTelegramCustomEmojiPack = async (input: {
  workspaceId: string
  packId: string
}): Promise<void> =>
  await telegramCustomEmojiPackService.delete({
    id: input.packId,
    workspaceId: input.workspaceId,
  })

export const getTelegramCustomEmojiPreviewSource = async (input: {
  workspaceId: string
  packId: string
  customEmojiId: string
}): Promise<TelegramCustomEmojiPreviewSource> => {
  const pack = await telegramCustomEmojiPackService.findByIdForWorkspace({
    id: input.packId,
    workspaceId: input.workspaceId,
  })
  const emoji = pack?.emojis.find(
    (candidate) => candidate.customEmojiId === input.customEmojiId,
  )
  if (!(emoji?.previewFileId && emoji.previewFormat)) {
    throw new ChatbotXException("Telegram custom emoji preview not found")
  }
  return {
    auth: await getWorkspaceTelegramAuth(input.workspaceId),
    fileId: emoji.previewFileId,
    format: emoji.previewFormat,
  }
}
