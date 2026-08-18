import {
  type SendAudioStepSchema,
  type SendCarouselStepSchema,
  type SendFileStepSchema,
  type SendImageStepSchema,
  type SendQuickReplyStepSchema,
  type SendTextStepSchema,
  type SendVideoStepSchema,
  stepTypes,
} from "@chatbotx.io/flow-config"
import {
  contentTypes,
  type MessageHandlers,
  type SendFlowStepProps,
} from "@chatbotx.io/sdk"
import {
  sendTelegramAnimation,
  sendTelegramAudio,
  sendTelegramDocument,
  sendTelegramMessage,
  sendTelegramPhoto,
  sendTelegramRichMessage,
  sendTelegramRichMessageDraft,
  sendTelegramVideo,
} from "../../../apis/bot"
import { MAX_INLINE_BUTTONS_PER_ROW } from "../../../constants"
import { mapToChannelError } from "../../../lib/error-mapper"
import { logger } from "../../../lib/logger"
import type { TelegramAuthValue } from "../../../schema"
import {
  convertFlowStepAudio,
  convertFlowStepFile,
  convertFlowStepImage,
  convertFlowStepVideo,
} from "./send-attachment"
import {
  buildCanonicalInlineButton,
  buildInlineButton,
  buildInlineKeyboardFromButtons,
  buildReplyKeyboardFromButtons,
} from "./send-button"
import { convertFlowStepCarousel } from "./send-carousel"
import { convertFlowStepQuickReply } from "./send-quick-reply"
import { convertFlowStepText } from "./send-text"
import {
  buildTelegramMediaPayload,
  buildTelegramTextPayload,
  getTelegramOptions,
  isGifAttachment,
  prepareTelegramRichOutput,
  type TelegramOutgoingOptions,
  type TelegramPreparedRichOutput,
} from "./telegram-options"

type TelegramReplyMarkup =
  | ReturnType<typeof buildInlineKeyboardFromButtons>
  | ReturnType<typeof buildReplyKeyboardFromButtons>
  | undefined

const wait = async (durationMs: number): Promise<void> => {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, durationMs)
  })
}

const sendRichOutput = async (props: {
  auth: TelegramAuthValue
  prepared: TelegramPreparedRichOutput
}): Promise<number> => {
  const { auth, prepared } = props

  for (const [index, payload] of prepared.drafts.payloads.entries()) {
    await sendTelegramRichMessageDraft(
      auth,
      payload as Parameters<typeof sendTelegramRichMessageDraft>[1],
    )
    if (
      prepared.drafts.intervalMs > 0 &&
      index < prepared.drafts.payloads.length - 1
    ) {
      await wait(prepared.drafts.intervalMs)
    }
  }

  return await sendTelegramRichMessage(
    auth,
    prepared.finalPayload as Parameters<typeof sendTelegramRichMessage>[1],
  )
}

const buildKeyboard = (
  buttons: ReturnType<typeof buildCanonicalInlineButton>[],
  options?: TelegramOutgoingOptions,
): TelegramReplyMarkup => {
  if (buttons.length === 0) {
    return
  }
  return options?.keyboardMode === "reply"
    ? buildReplyKeyboardFromButtons(buttons, MAX_INLINE_BUTTONS_PER_ROW)
    : buildInlineKeyboardFromButtons(buttons, MAX_INLINE_BUTTONS_PER_ROW)
}

export const sendMessage: MessageHandlers<TelegramAuthValue>["sendMessage"] =
  async (props) => {
    const {
      ctx,
      data: { contact, message, quickReplies },
    } = props

    const chatId = contact.sourceId
    if (typeof chatId !== "string" || chatId.trim().length === 0) {
      return { messageIds: [] }
    }

    const messageIds: string[] = []

    try {
      let options = getTelegramOptions(
        message.contentAttributes,
        message.text ?? "",
      )
      const buttons = (quickReplies ?? []).map(buildCanonicalInlineButton)
      let replyMarkup = buildKeyboard(buttons, options)
      const preparedRichOutput = options?.richMessage
        ? prepareTelegramRichOutput({
            chatId,
            options,
            replyMarkup,
            includeReplyMarkup: buttons.length > 0,
          })
        : undefined
      if (options?.richMessage && !preparedRichOutput) {
        options = undefined
        replyMarkup = buildKeyboard(buttons)
      }

      if (message.contentType === contentTypes.enum.text) {
        if (options?.richMessage && preparedRichOutput) {
          const messageId = await sendRichOutput({
            auth: ctx.auth,
            prepared: preparedRichOutput,
          })
          messageIds.push(String(messageId))
        } else if (message.text || options?.html !== undefined) {
          const messageId = await sendTelegramMessage(
            ctx.auth,
            buildTelegramTextPayload({
              chatId,
              text: message.text ?? "",
              options,
              replyMarkup,
              includeReplyMarkup: true,
            }) as Parameters<typeof sendTelegramMessage>[1],
          )
          messageIds.push(String(messageId))
        }

        for (const [index, attachment] of (
          message.attachments ?? []
        ).entries()) {
          const url = attachment.url as string
          const commonPayload = {
            chatId,
            url,
            options,
            includeCaption: index === 0,
          }
          let messageId: number

          if (isGifAttachment(attachment)) {
            messageId = await sendTelegramAnimation(
              ctx.auth,
              buildTelegramMediaPayload({
                ...commonPayload,
                kind: "animation",
              }) as Parameters<typeof sendTelegramAnimation>[1],
            )
          } else {
            switch (attachment.fileType) {
              case "image":
                messageId = await sendTelegramPhoto(
                  ctx.auth,
                  buildTelegramMediaPayload({
                    ...commonPayload,
                    kind: "photo",
                  }) as Parameters<typeof sendTelegramPhoto>[1],
                )
                break
              case "video":
                messageId = await sendTelegramVideo(
                  ctx.auth,
                  buildTelegramMediaPayload({
                    ...commonPayload,
                    kind: "video",
                  }) as Parameters<typeof sendTelegramVideo>[1],
                )
                break
              case "audio":
                messageId = await sendTelegramAudio(
                  ctx.auth,
                  buildTelegramMediaPayload({
                    ...commonPayload,
                    kind: "audio",
                  }) as Parameters<typeof sendTelegramAudio>[1],
                )
                break
              default:
                messageId = await sendTelegramDocument(
                  ctx.auth,
                  buildTelegramMediaPayload({
                    ...commonPayload,
                    kind: "document",
                  }) as Parameters<typeof sendTelegramDocument>[1],
                )
                break
            }
          }

          messageIds.push(String(messageId))
        }
      } else {
        const messageId = await sendTelegramMessage(
          ctx.auth,
          buildTelegramTextPayload({
            chatId,
            text: message.text ?? "not handled yet",
            options,
          }) as Parameters<typeof sendTelegramMessage>[1],
        )
        messageIds.push(String(messageId))
      }
    } catch (error) {
      logger.error(error, "An error occurred while sending the message")
      throw mapToChannelError(error)
    }

    return {
      messageIds,
    }
  }

export const sendFlowStep: MessageHandlers<TelegramAuthValue>["sendFlowStep"] =
  async (props) => {
    const {
      ctx,
      data: { contact, step },
    } = props

    const chatId = contact.sourceId
    if (typeof chatId !== "string" || chatId.trim().length === 0) {
      return { messageIds: [] }
    }

    const messageIds: string[] = []

    try {
      switch (step.stepType) {
        case stepTypes.enum.sendText: {
          const options = getTelegramOptions(step, step.text)
          if (options?.richMessage) {
            const buttons = [
              ...step.buttons.map((button) =>
                buildInlineButton({ flowId: props.data.flowId, button }),
              ),
              ...(props.data.quickReplies ?? []).map(
                buildCanonicalInlineButton,
              ),
            ]
            const replyMarkup = buildKeyboard(buttons, options)
            const prepared = prepareTelegramRichOutput({
              chatId,
              options,
              replyMarkup,
              includeReplyMarkup: buttons.length > 0,
            })
            if (!prepared) {
              const legacyReplyMarkup = buildKeyboard(buttons)
              const legacyPayload: Record<string, unknown> = {
                chat_id: chatId,
                text: step.text,
              }
              if (buttons.length > 0) {
                legacyPayload.reply_markup = legacyReplyMarkup
              }
              const messageId = await sendTelegramMessage(
                ctx.auth,
                legacyPayload as Parameters<typeof sendTelegramMessage>[1],
              )
              messageIds.push(String(messageId))
              break
            }
            const messageId = await sendRichOutput({
              auth: ctx.auth,
              prepared,
            })
            messageIds.push(String(messageId))
          } else {
            for (const payload of convertFlowStepText(
              props as Parameters<
                MessageHandlers<
                  TelegramAuthValue,
                  SendTextStepSchema
                >["sendFlowStep"]
              >[0],
            )) {
              const messageId = await sendTelegramMessage(ctx.auth, payload)
              messageIds.push(String(messageId))
            }
          }
          break
        }
        case stepTypes.enum.sendImage: {
          for (const payload of convertFlowStepImage(
            props as Parameters<
              MessageHandlers<
                TelegramAuthValue,
                SendImageStepSchema
              >["sendFlowStep"]
            >[0],
          )) {
            const messageId = await sendTelegramPhoto(ctx.auth, payload)
            messageIds.push(String(messageId))
          }
          break
        }
        case stepTypes.enum.sendVideo: {
          for (const payload of convertFlowStepVideo(
            props as Parameters<
              MessageHandlers<
                TelegramAuthValue,
                SendVideoStepSchema
              >["sendFlowStep"]
            >[0],
          )) {
            const messageId = await sendTelegramVideo(ctx.auth, payload)
            messageIds.push(String(messageId))
          }
          break
        }
        case stepTypes.enum.sendAudio: {
          for (const payload of convertFlowStepAudio(
            props as Parameters<
              MessageHandlers<
                TelegramAuthValue,
                SendAudioStepSchema
              >["sendFlowStep"]
            >[0],
          )) {
            const messageId = await sendTelegramAudio(ctx.auth, payload)
            messageIds.push(String(messageId))
          }
          break
        }
        case stepTypes.enum.sendFile: {
          for (const payload of convertFlowStepFile(
            props as Parameters<
              MessageHandlers<
                TelegramAuthValue,
                SendFileStepSchema
              >["sendFlowStep"]
            >[0],
          )) {
            const messageId = await sendTelegramDocument(ctx.auth, payload)
            messageIds.push(String(messageId))
          }
          break
        }
        case stepTypes.enum.sendGif: {
          if ("url" in step) {
            const options = getTelegramOptions(step)
            const buttons = (props.data.quickReplies ?? []).map(
              buildCanonicalInlineButton,
            )
            const messageId = await sendTelegramAnimation(
              ctx.auth,
              buildTelegramMediaPayload({
                chatId,
                kind: "animation",
                url: step.url as string,
                options,
                replyMarkup: buildKeyboard(buttons, options),
                includeReplyMarkup: buttons.length > 0,
              }) as Parameters<typeof sendTelegramAnimation>[1],
            )
            messageIds.push(String(messageId))
          }
          break
        }
        case stepTypes.enum.sendQuickReply: {
          for (const payload of convertFlowStepQuickReply(
            props as Parameters<
              MessageHandlers<
                TelegramAuthValue,
                SendQuickReplyStepSchema
              >["sendFlowStep"]
            >[0],
          )) {
            const messageId = await sendTelegramMessage(ctx.auth, payload)
            messageIds.push(String(messageId))
          }
          break
        }
        case stepTypes.enum.sendCarousel: {
          for (const payload of convertFlowStepCarousel(
            props as SendFlowStepProps<
              TelegramAuthValue,
              SendCarouselStepSchema
            >,
          )) {
            if ("photo" in payload) {
              const messageId = await sendTelegramPhoto(ctx.auth, payload)
              messageIds.push(String(messageId))
            } else {
              const messageId = await sendTelegramMessage(ctx.auth, payload)
              messageIds.push(String(messageId))
            }
          }
          break
        }
        default:
          break
      }
    } catch (error) {
      logger.error(error, "An error occurred while sending flow step")
      throw mapToChannelError(error)
    }

    return {
      messageIds,
    }
  }
