import { rescue, TelegramAPIException } from "../exception"
import { createTelegramClient } from "../lib/http-client"
import { logger } from "../lib/logger"
import type {
  TelegramApiResponse,
  TelegramAuthValue,
  TelegramBotInfo,
  TelegramGetCustomEmojiStickersRequest,
  TelegramGetFileResponse,
  TelegramGetStickerSetRequest,
  TelegramSendAnimationRequest,
  TelegramSendAudioRequest,
  TelegramSendChatActionRequest,
  TelegramSendDocumentRequest,
  TelegramSendMessageRequest,
  TelegramSendPhotoRequest,
  TelegramSendRichMessageDraftRequest,
  TelegramSendRichMessageRequest,
  TelegramSendVideoRequest,
  TelegramSticker,
  TelegramStickerSet,
} from "../schema"

export const sendTelegramMessage = (
  auth: TelegramAuthValue,
  payload: TelegramSendMessageRequest,
): Promise<number> =>
  rescue("sendMessage", async () => {
    const client = createTelegramClient(auth.secretText)
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendMessage", { json: payload })
    return response.result.message_id
  })

export const sendTelegramPhoto = (
  auth: TelegramAuthValue,
  payload: TelegramSendPhotoRequest,
): Promise<number> =>
  rescue("sendPhoto", async () => {
    const client = createTelegramClient(auth.secretText)
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendPhoto", { json: payload })
    return response.result.message_id
  })

export const sendTelegramDocument = (
  auth: TelegramAuthValue,
  payload: TelegramSendDocumentRequest,
): Promise<number> =>
  rescue("sendDocument", async () => {
    const client = createTelegramClient(auth.secretText)
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendDocument", { json: payload })
    return response.result.message_id
  })

export const sendTelegramAudio = (
  auth: TelegramAuthValue,
  payload: TelegramSendAudioRequest,
): Promise<number> =>
  rescue("sendAudio", async () => {
    const client = createTelegramClient(auth.secretText)
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendAudio", { json: payload })
    return response.result.message_id
  })

export const sendTelegramVideo = (
  auth: TelegramAuthValue,
  payload: TelegramSendVideoRequest,
): Promise<number> =>
  rescue("sendVideo", async () => {
    const client = createTelegramClient(auth.secretText)
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendVideo", { json: payload })
    return response.result.message_id
  })

export const sendTelegramAnimation = (
  auth: TelegramAuthValue,
  payload: TelegramSendAnimationRequest,
): Promise<number> =>
  rescue("sendAnimation", async () => {
    const client = createTelegramClient(auth.secretText)
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendAnimation", { json: payload })
    return response.result.message_id
  })

export const sendTelegramRichMessage = (
  auth: TelegramAuthValue,
  payload: TelegramSendRichMessageRequest,
): Promise<number> =>
  rescue("sendRichMessage", async () => {
    const client = createTelegramClient(auth.secretText)
    const response = await client.post<
      TelegramApiResponse<{ message_id: number }>
    >("sendRichMessage", { json: payload })
    return response.result.message_id
  })

export const sendTelegramRichMessageDraft = (
  auth: TelegramAuthValue,
  payload: TelegramSendRichMessageDraftRequest,
): Promise<boolean> =>
  rescue("sendRichMessageDraft", async () => {
    const client = createTelegramClient(auth.secretText)
    const response = await client.post<TelegramApiResponse<boolean>>(
      "sendRichMessageDraft",
      { json: payload },
    )
    return response.result
  })

export const getCustomEmojiStickers = (
  auth: TelegramAuthValue,
  customEmojiIds: string[],
): Promise<TelegramSticker[]> =>
  rescue("getCustomEmojiStickers", async () => {
    const client = createTelegramClient(auth.secretText)
    const payload = {
      custom_emoji_ids: customEmojiIds,
    } satisfies TelegramGetCustomEmojiStickersRequest
    const response = await client.post<TelegramApiResponse<TelegramSticker[]>>(
      "getCustomEmojiStickers",
      { json: payload },
    )
    return response.result
  })

export const getStickerSet = (
  auth: TelegramAuthValue,
  name: string,
): Promise<TelegramStickerSet> =>
  rescue("getStickerSet", async () => {
    const client = createTelegramClient(auth.secretText)
    const payload = { name } satisfies TelegramGetStickerSetRequest
    const response = await client.post<TelegramApiResponse<TelegramStickerSet>>(
      "getStickerSet",
      { json: payload },
    )
    return response.result
  })

export const sendChatAction = (
  auth: TelegramAuthValue,
  payload: TelegramSendChatActionRequest,
): Promise<void> =>
  rescue("sendChatAction", async () => {
    const client = createTelegramClient(auth.secretText)
    await client.post<TelegramApiResponse<unknown>>("sendChatAction", {
      json: payload,
    })
  })

export const answerCallbackQuery = (
  auth: TelegramAuthValue,
  callbackQueryId: string,
): Promise<void> =>
  rescue("answerCallbackQuery", async () => {
    const client = createTelegramClient(auth.secretText)
    await client.post<TelegramApiResponse<unknown>>("answerCallbackQuery", {
      json: { callback_query_id: callbackQueryId },
    })
  })

export const getMe = (auth: TelegramAuthValue): Promise<TelegramBotInfo> =>
  rescue("getMe", async () => {
    const client = createTelegramClient(auth.secretText)
    const response =
      await client.get<TelegramApiResponse<TelegramBotInfo>>("getMe")
    return response.result
  })

export const deleteWebhook = (botToken: string): Promise<void> =>
  rescue("deleteWebhook", async () => {
    const client = createTelegramClient(botToken)
    await client.post<TelegramApiResponse<boolean>>("deleteWebhook", {
      json: { drop_pending_updates: false },
    })
    logger.debug("Deleted Telegram webhook")
  })

export const setWebhook = (
  botToken: string,
  webhookUrl: string,
  secretToken?: string,
): Promise<void> =>
  rescue("setWebhook", async () => {
    const client = createTelegramClient(botToken)
    await client.post<TelegramApiResponse<boolean>>("setWebhook", {
      json: {
        url: webhookUrl,
        ...(secretToken ? { secret_token: secretToken } : {}),
      },
    })
  })

export const connect = ({
  botToken,
}: {
  botToken: string
}): Promise<TelegramBotInfo> =>
  rescue("getMe", async () => {
    const client = createTelegramClient(botToken)
    const response =
      await client.get<TelegramApiResponse<TelegramBotInfo>>("getMe")

    if (!response.ok) {
      throw new TelegramAPIException("Invalid bot token")
    }

    return response.result
  })

export const registerWebhook = ({
  botToken,
  webhookUrl,
}: {
  botToken: string
  webhookUrl: string
}): Promise<void> =>
  rescue("setWebhook", async () => {
    const client = createTelegramClient(botToken)
    await client.post<TelegramApiResponse<boolean>>("setWebhook", {
      json: { url: webhookUrl },
    })
    logger.debug(`Registered Telegram webhook: ${webhookUrl}`)
  })

export const getTelegramFileUrl = async (
  auth: TelegramAuthValue,
  fileId: string,
  signal?: AbortSignal,
): Promise<string | undefined> => {
  try {
    return await rescue("getFile", async () => {
      const client = createTelegramClient(auth.secretText)
      const response = await client.get<
        TelegramApiResponse<TelegramGetFileResponse>
      >("getFile", {
        searchParams: { file_id: fileId },
        ...(signal ? { signal } : {}),
      })
      const filePath = response.result.file_path
      if (!filePath) {
        return
      }
      return `https://api.telegram.org/file/bot${auth.secretText}/${filePath}`
    })
  } catch (error) {
    if (error instanceof TelegramAPIException && error.httpStatusCode === 404) {
      return
    }
    throw error
  }
}
