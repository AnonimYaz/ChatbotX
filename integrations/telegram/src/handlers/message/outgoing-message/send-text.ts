import type { SendTextStepSchema } from "@chatbotx.io/flow-config"
import type { MessageHandlers } from "@chatbotx.io/sdk"
import { MAX_INLINE_BUTTONS_PER_ROW } from "../../../constants"
import type {
  TelegramAuthValue,
  TelegramSendMessageRequest,
} from "../../../schema"
import type { TelegramOutboundMetadataPlan } from "./metadata-preflight"
import {
  buildCanonicalInlineButton,
  buildInlineButton,
  buildInlineKeyboardFromButtons,
  buildReplyKeyboardFromButtons,
} from "./send-button"
import {
  buildTelegramTextPayload,
  getTelegramOptions,
} from "./telegram-options"

export function* convertFlowStepText(
  props: Parameters<
    MessageHandlers<TelegramAuthValue, SendTextStepSchema>["sendFlowStep"]
  >[0],
  plan?: TelegramOutboundMetadataPlan | null,
): Generator<TelegramSendMessageRequest> {
  const {
    data: { step, contact },
  } = props
  const buttons = [
    ...step.buttons.map((button) =>
      buildInlineButton({
        flowId: props.data.flowId,
        button,
        appearance: plan?.appearances.get(button),
      }),
    ),
    ...(props.data.quickReplies ?? []).map((button) =>
      buildCanonicalInlineButton(button, plan?.appearances.get(button)),
    ),
  ]
  const options =
    plan === null
      ? undefined
      : (plan?.options.get(step) ?? getTelegramOptions(step, step.text))
  const replyMarkup =
    options?.keyboardMode === "reply"
      ? buildReplyKeyboardFromButtons(buttons, MAX_INLINE_BUTTONS_PER_ROW)
      : buildInlineKeyboardFromButtons(buttons, MAX_INLINE_BUTTONS_PER_ROW)

  yield buildTelegramTextPayload({
    chatId: contact.sourceId,
    text: step.text,
    options,
    replyMarkup,
    includeReplyMarkup: buttons.length > 0,
  }) as TelegramSendMessageRequest
}
