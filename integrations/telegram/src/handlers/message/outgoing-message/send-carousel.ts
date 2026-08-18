import type { SendCarouselStepSchema } from "@chatbotx.io/flow-config"
import type { MessageHandlers } from "@chatbotx.io/sdk"
import type {
  TelegramAuthValue,
  TelegramSendMessageRequest,
  TelegramSendPhotoRequest,
} from "../../../schema"
import type { TelegramOutboundMetadataPlan } from "./metadata-preflight"
import {
  buildInlineButton,
  buildInlineKeyboardFromButtons,
  buildReplyKeyboardFromButtons,
} from "./send-button"
import {
  buildTelegramMediaPayload,
  buildTelegramTextPayload,
  getTelegramOptions,
  type TelegramOutgoingOptions,
} from "./telegram-options"

export function* convertFlowStepCarousel(
  props: Parameters<
    MessageHandlers<TelegramAuthValue, SendCarouselStepSchema>["sendFlowStep"]
  >[0],
  optionsOverride?: TelegramOutgoingOptions | null,
  plan?: TelegramOutboundMetadataPlan | null,
): Generator<TelegramSendPhotoRequest | TelegramSendMessageRequest> {
  const {
    data: { step, contact },
  } = props

  const chatId = contact.sourceId
  if (!chatId) {
    return
  }

  for (const card of step.cards) {
    const text = [
      "title" in card ? card.title : undefined,
      "subtitle" in card ? card.subtitle : undefined,
    ]
      .filter(Boolean)
      .join("\n")
    const imageUrl = "image" in card ? card.image?.url : undefined
    const buttons =
      "buttons" in card
        ? card.buttons.map((button) =>
            buildInlineButton({
              flowId: props.data.flowId,
              button,
              appearance: plan?.appearances.get(button),
            }),
          )
        : []
    let options: TelegramOutgoingOptions | undefined
    if (optionsOverride === null || plan === null) {
      options = undefined
    } else if (optionsOverride !== undefined) {
      options = optionsOverride
    } else if (plan === undefined) {
      options = getTelegramOptions(card, text)
    } else {
      options = plan.options.get(card)
    }
    let replyMarkup:
      | ReturnType<typeof buildInlineKeyboardFromButtons>
      | ReturnType<typeof buildReplyKeyboardFromButtons>
      | undefined
    if (buttons.length > 0) {
      replyMarkup =
        options?.keyboardMode === "reply"
          ? buildReplyKeyboardFromButtons(buttons)
          : buildInlineKeyboardFromButtons(buttons)
    }

    if (imageUrl) {
      yield buildTelegramMediaPayload({
        chatId,
        kind: "photo",
        url: imageUrl,
        options,
        fallbackCaption: text || undefined,
        fallbackParseMode: "HTML",
        replyMarkup,
        includeReplyMarkup: true,
      }) as TelegramSendPhotoRequest
    } else if (text || options?.html !== undefined) {
      yield (
        options
          ? buildTelegramTextPayload({
              chatId,
              text,
              options,
              replyMarkup,
              includeReplyMarkup: true,
            })
          : {
              chat_id: chatId,
              text,
              parse_mode: "HTML",
              reply_markup: replyMarkup,
            }
      ) as TelegramSendMessageRequest
    }
  }
}
