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

type TelegramSendOperation = () => Promise<number>

const withoutOwnTelegram = <T extends object>(value: T): T => {
  const descriptors = Object.getOwnPropertyDescriptors(value)
  Reflect.deleteProperty(descriptors, "telegram")
  return Object.create(Object.getPrototypeOf(value), descriptors) as T
}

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
      const configuredOptions = getTelegramOptions(
        message.contentAttributes,
        message.text ?? "",
      )
      const buttons = (quickReplies ?? []).map(buildCanonicalInlineButton)
      const prepare = (
        options?: TelegramOutgoingOptions,
      ): TelegramSendOperation[] => {
        const operations: TelegramSendOperation[] = []
        const replyMarkup = buildKeyboard(buttons, options)

        if (message.contentType === contentTypes.enum.text) {
          if (options?.richMessage) {
            const prepared = prepareTelegramRichOutput({
              chatId,
              options,
              replyMarkup,
              includeReplyMarkup: buttons.length > 0,
            })
            if (!prepared) {
              throw new TypeError("Telegram rich output could not be prepared")
            }
            operations.push(() => sendRichOutput({ auth: ctx.auth, prepared }))
          } else if (message.text || options?.html !== undefined) {
            const payload = buildTelegramTextPayload({
              chatId,
              text: message.text ?? "",
              options,
              replyMarkup,
              includeReplyMarkup: true,
            }) as Parameters<typeof sendTelegramMessage>[1]
            operations.push(() => sendTelegramMessage(ctx.auth, payload))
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

            if (isGifAttachment(attachment)) {
              const payload = buildTelegramMediaPayload({
                ...commonPayload,
                kind: "animation",
              }) as Parameters<typeof sendTelegramAnimation>[1]
              operations.push(() => sendTelegramAnimation(ctx.auth, payload))
              continue
            }

            switch (attachment.fileType) {
              case "image": {
                const payload = buildTelegramMediaPayload({
                  ...commonPayload,
                  kind: "photo",
                }) as Parameters<typeof sendTelegramPhoto>[1]
                operations.push(() => sendTelegramPhoto(ctx.auth, payload))
                break
              }
              case "video": {
                const payload = buildTelegramMediaPayload({
                  ...commonPayload,
                  kind: "video",
                }) as Parameters<typeof sendTelegramVideo>[1]
                operations.push(() => sendTelegramVideo(ctx.auth, payload))
                break
              }
              case "audio": {
                const payload = buildTelegramMediaPayload({
                  ...commonPayload,
                  kind: "audio",
                }) as Parameters<typeof sendTelegramAudio>[1]
                operations.push(() => sendTelegramAudio(ctx.auth, payload))
                break
              }
              default: {
                const payload = buildTelegramMediaPayload({
                  ...commonPayload,
                  kind: "document",
                }) as Parameters<typeof sendTelegramDocument>[1]
                operations.push(() => sendTelegramDocument(ctx.auth, payload))
                break
              }
            }
          }
        } else {
          const payload = buildTelegramTextPayload({
            chatId,
            text: message.text ?? "not handled yet",
            options,
          }) as Parameters<typeof sendTelegramMessage>[1]
          operations.push(() => sendTelegramMessage(ctx.auth, payload))
        }

        return operations
      }

      let operations: TelegramSendOperation[]
      try {
        operations = prepare(configuredOptions)
      } catch {
        operations = prepare()
      }

      for (const operation of operations) {
        const messageId = await operation()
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
      const prepare = (legacy: boolean): TelegramSendOperation[] => {
        const operations: TelegramSendOperation[] = []
        const legacyProps = legacy
          ? ({
              ...props,
              data: { ...props.data, step: withoutOwnTelegram(step) },
            } as typeof props)
          : props

        switch (step.stepType) {
          case stepTypes.enum.sendText: {
            const options = legacy
              ? undefined
              : getTelegramOptions(step, step.text)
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
                throw new TypeError(
                  "Telegram rich output could not be prepared",
                )
              }
              operations.push(() =>
                sendRichOutput({ auth: ctx.auth, prepared }),
              )
            } else {
              const payloads = Array.from(
                convertFlowStepText(
                  legacyProps as Parameters<
                    MessageHandlers<
                      TelegramAuthValue,
                      SendTextStepSchema
                    >["sendFlowStep"]
                  >[0],
                ),
              )
              for (const payload of payloads) {
                operations.push(() => sendTelegramMessage(ctx.auth, payload))
              }
            }
            break
          }
          case stepTypes.enum.sendImage: {
            const payloads = Array.from(
              convertFlowStepImage(
                legacyProps as Parameters<
                  MessageHandlers<
                    TelegramAuthValue,
                    SendImageStepSchema
                  >["sendFlowStep"]
                >[0],
              ),
            )
            for (const payload of payloads) {
              operations.push(() => sendTelegramPhoto(ctx.auth, payload))
            }
            break
          }
          case stepTypes.enum.sendVideo: {
            const payloads = Array.from(
              convertFlowStepVideo(
                legacyProps as Parameters<
                  MessageHandlers<
                    TelegramAuthValue,
                    SendVideoStepSchema
                  >["sendFlowStep"]
                >[0],
              ),
            )
            for (const payload of payloads) {
              operations.push(() => sendTelegramVideo(ctx.auth, payload))
            }
            break
          }
          case stepTypes.enum.sendAudio: {
            const payloads = Array.from(
              convertFlowStepAudio(
                legacyProps as Parameters<
                  MessageHandlers<
                    TelegramAuthValue,
                    SendAudioStepSchema
                  >["sendFlowStep"]
                >[0],
              ),
            )
            for (const payload of payloads) {
              operations.push(() => sendTelegramAudio(ctx.auth, payload))
            }
            break
          }
          case stepTypes.enum.sendFile: {
            const payloads = Array.from(
              convertFlowStepFile(
                legacyProps as Parameters<
                  MessageHandlers<
                    TelegramAuthValue,
                    SendFileStepSchema
                  >["sendFlowStep"]
                >[0],
              ),
            )
            for (const payload of payloads) {
              operations.push(() => sendTelegramDocument(ctx.auth, payload))
            }
            break
          }
          case stepTypes.enum.sendGif: {
            if ("url" in step) {
              const options = legacy ? undefined : getTelegramOptions(step)
              const buttons = (props.data.quickReplies ?? []).map(
                buildCanonicalInlineButton,
              )
              const payload = buildTelegramMediaPayload({
                chatId,
                kind: "animation",
                url: step.url as string,
                options,
                replyMarkup: buildKeyboard(buttons, options),
                includeReplyMarkup: buttons.length > 0,
              }) as Parameters<typeof sendTelegramAnimation>[1]
              operations.push(() => sendTelegramAnimation(ctx.auth, payload))
            }
            break
          }
          case stepTypes.enum.sendQuickReply: {
            const payloads = Array.from(
              convertFlowStepQuickReply(
                legacyProps as Parameters<
                  MessageHandlers<
                    TelegramAuthValue,
                    SendQuickReplyStepSchema
                  >["sendFlowStep"]
                >[0],
              ),
            )
            for (const payload of payloads) {
              operations.push(() => sendTelegramMessage(ctx.auth, payload))
            }
            break
          }
          case stepTypes.enum.sendCarousel: {
            const carouselProps = props as SendFlowStepProps<
              TelegramAuthValue,
              SendCarouselStepSchema
            >
            const payloads = Array.from(
              convertFlowStepCarousel(carouselProps, legacy ? null : undefined),
            )
            for (const payload of payloads) {
              if ("photo" in payload) {
                operations.push(() => sendTelegramPhoto(ctx.auth, payload))
              } else {
                operations.push(() => sendTelegramMessage(ctx.auth, payload))
              }
            }
            break
          }
          default:
            break
        }

        return operations
      }

      let operations: TelegramSendOperation[]
      try {
        operations = prepare(false)
      } catch {
        operations = prepare(true)
      }

      for (const operation of operations) {
        const messageId = await operation()
        messageIds.push(String(messageId))
      }
    } catch (error) {
      logger.error(error, "An error occurred while sending flow step")
      throw mapToChannelError(error)
    }

    return {
      messageIds,
    }
  }
