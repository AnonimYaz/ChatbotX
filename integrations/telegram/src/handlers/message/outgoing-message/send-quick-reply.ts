import type { SendQuickReplyStepSchema } from "@chatbotx.io/flow-config"
import type { MessageHandlers } from "@chatbotx.io/sdk"
import { MAX_INLINE_BUTTONS_PER_ROW } from "../../../constants"
import type {
  TelegramAuthValue,
  TelegramSendMessageRequest,
} from "../../../schema"
import type { TelegramOutboundMetadataPlan } from "./metadata-preflight"
import {
  buildInlineButton,
  buildInlineKeyboardFromButtons,
  buildReplyKeyboardFromButtons,
} from "./send-button"
import {
  buildTelegramTextPayload,
  getTelegramOptions,
} from "./telegram-options"

export function* convertFlowStepQuickReply(
  props: Parameters<
    MessageHandlers<TelegramAuthValue, SendQuickReplyStepSchema>["sendFlowStep"]
  >[0],
  plan?: TelegramOutboundMetadataPlan | null,
): Generator<TelegramSendMessageRequest> {
  const {
    data: { step, contact },
  } = props

  const chatId = contact.sourceId
  if (!chatId) {
    return
  }

  const buttons = step.buttons.map((button) =>
    buildInlineButton({
      flowId: props.data.flowId,
      button,
      appearance: plan?.appearances.get(button),
    }),
  )
  const options =
    plan === null
      ? undefined
      : (plan?.options.get(step) ?? getTelegramOptions(step, step.message))
  const replyMarkup =
    options?.keyboardMode === "reply"
      ? buildReplyKeyboardFromButtons(buttons, MAX_INLINE_BUTTONS_PER_ROW)
      : buildInlineKeyboardFromButtons(buttons, MAX_INLINE_BUTTONS_PER_ROW)

  yield buildTelegramTextPayload({
    chatId,
    text: step.message,
    options,
    replyMarkup,
    includeReplyMarkup: true,
  }) as TelegramSendMessageRequest
}
