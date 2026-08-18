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
  preflightFlowTelegramMetadata,
  preflightManualTelegramMetadata,
  type TelegramOutboundMetadataPlan,
} from "./metadata-preflight"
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

const getPlannedOptions = (
  plan: TelegramOutboundMetadataPlan | null,
  carrier: unknown,
): TelegramOutgoingOptions | undefined =>
  typeof carrier === "object" && carrier !== null
    ? plan?.options.get(carrier)
    : undefined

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

const sendMessageInternal = async (
  props: Parameters<MessageHandlers<TelegramAuthValue>["sendMessage"]>[0],
  preflight: boolean,
): Promise<{ messageIds: string[] }> => {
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
    const prepare = (
      plan: TelegramOutboundMetadataPlan | null,
    ): TelegramSendOperation[] => {
      const operations: TelegramSendOperation[] = []
      const options = getPlannedOptions(plan, message.contentAttributes)
      const buttons = (quickReplies ?? []).map((button) =>
        buildCanonicalInlineButton(button, plan?.appearances.get(button)),
      )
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

    const plan = preflight
      ? preflightManualTelegramMetadata({
          contentAttributes: message.contentAttributes,
          quickReplies,
          telegramMetadataEnvelope: props.data.telegramMetadataEnvelope,
          text: message.text ?? "",
        })
      : null
    let operations: TelegramSendOperation[]
    try {
      operations = prepare(plan)
    } catch {
      operations = prepare(null)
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

// Direct imports are a legacy/lower-level seam used by converter tests. They
// deliberately receive a null plan, so arbitrary callers cannot opt into a
// partial nested Telegram-metadata walk. The registered messageHandlers entry
// uses the canonical worker-DTO boundary instead.
export const sendMessage: MessageHandlers<TelegramAuthValue>["sendMessage"] = (
  props,
) => sendMessageInternal(props, false)

export const sendCanonicalMessage: MessageHandlers<TelegramAuthValue>["sendMessage"] =
  (props) => sendMessageInternal(props, true)

const sendFlowStepInternal = async (
  props: Parameters<MessageHandlers<TelegramAuthValue>["sendFlowStep"]>[0],
  preflight: boolean,
): Promise<{ messageIds: string[] }> => {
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
    const prepare = (
      plan: TelegramOutboundMetadataPlan | null,
    ): TelegramSendOperation[] => {
      const operations: TelegramSendOperation[] = []

      switch (step.stepType) {
        case stepTypes.enum.sendText: {
          const options = plan?.options.get(step)
          if (options?.richMessage) {
            const buttons = [
              ...step.buttons.map((button) =>
                buildInlineButton({
                  flowId: props.data.flowId,
                  button,
                  appearance: plan?.appearances.get(button),
                }),
              ),
              ...(props.data.quickReplies ?? []).map((button) =>
                buildCanonicalInlineButton(
                  button,
                  plan?.appearances.get(button),
                ),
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
              throw new TypeError("Telegram rich output could not be prepared")
            }
            operations.push(() => sendRichOutput({ auth: ctx.auth, prepared }))
          } else {
            const payloads = Array.from(
              convertFlowStepText(
                props as Parameters<
                  MessageHandlers<
                    TelegramAuthValue,
                    SendTextStepSchema
                  >["sendFlowStep"]
                >[0],
                plan,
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
              props as Parameters<
                MessageHandlers<
                  TelegramAuthValue,
                  SendImageStepSchema
                >["sendFlowStep"]
              >[0],
              plan,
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
              props as Parameters<
                MessageHandlers<
                  TelegramAuthValue,
                  SendVideoStepSchema
                >["sendFlowStep"]
              >[0],
              plan,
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
              props as Parameters<
                MessageHandlers<
                  TelegramAuthValue,
                  SendAudioStepSchema
                >["sendFlowStep"]
              >[0],
              plan,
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
              props as Parameters<
                MessageHandlers<
                  TelegramAuthValue,
                  SendFileStepSchema
                >["sendFlowStep"]
              >[0],
              plan,
            ),
          )
          for (const payload of payloads) {
            operations.push(() => sendTelegramDocument(ctx.auth, payload))
          }
          break
        }
        case stepTypes.enum.sendGif: {
          if ("url" in step) {
            const options = plan?.options.get(step)
            const buttons = (props.data.quickReplies ?? []).map((button) =>
              buildCanonicalInlineButton(button, plan?.appearances.get(button)),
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
              props as Parameters<
                MessageHandlers<
                  TelegramAuthValue,
                  SendQuickReplyStepSchema
                >["sendFlowStep"]
              >[0],
              plan,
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
            convertFlowStepCarousel(carouselProps, undefined, plan),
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

    const plan = preflight
      ? preflightFlowTelegramMetadata({
          quickReplies: props.data.quickReplies,
          step,
          telegramMetadataEnvelope: props.data.telegramMetadataEnvelope,
        })
      : null
    let operations: TelegramSendOperation[]
    try {
      operations = prepare(plan)
    } catch {
      operations = prepare(null)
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

// Keep the direct lower-level export fail-closed for nested metadata; production
// integration dispatch registers sendCanonicalFlowStep via messageHandlers.
export const sendFlowStep: MessageHandlers<TelegramAuthValue>["sendFlowStep"] =
  (props) => sendFlowStepInternal(props, false)

export const sendCanonicalFlowStep: MessageHandlers<TelegramAuthValue>["sendFlowStep"] =
  (props) => sendFlowStepInternal(props, true)
