import type {
  SendAudioStepSchema,
  SendFileStepSchema,
  SendImageStepSchema,
  SendVideoStepSchema,
} from "@chatbotx.io/flow-config"
import type { MessageHandlers } from "@chatbotx.io/sdk"
import { MAX_INLINE_BUTTONS_PER_ROW } from "../../../constants"
import type {
  TelegramAuthValue,
  TelegramSendAudioRequest,
  TelegramSendDocumentRequest,
  TelegramSendPhotoRequest,
  TelegramSendVideoRequest,
} from "../../../schema"
import type { TelegramOutboundMetadataPlan } from "./metadata-preflight"
import {
  buildCanonicalInlineButton,
  buildInlineButton,
  buildInlineKeyboardFromButtons,
  buildReplyKeyboardFromButtons,
} from "./send-button"
import {
  buildTelegramMediaPayload,
  getTelegramOptions,
  type TelegramOutgoingOptions,
} from "./telegram-options"

const buildButtons = (
  props: Parameters<
    MessageHandlers<
      TelegramAuthValue,
      | SendAudioStepSchema
      | SendFileStepSchema
      | SendImageStepSchema
      | SendVideoStepSchema
    >["sendFlowStep"]
  >[0],
  plan?: TelegramOutboundMetadataPlan | null,
) => [
  ...props.data.step.buttons.map((button) =>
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

const buildReplyMarkup = (
  buttons: ReturnType<typeof buildButtons>,
  options?: TelegramOutgoingOptions,
) =>
  options?.keyboardMode === "reply"
    ? buildReplyKeyboardFromButtons(buttons, MAX_INLINE_BUTTONS_PER_ROW)
    : buildInlineKeyboardFromButtons(buttons, MAX_INLINE_BUTTONS_PER_ROW)

export function* convertFlowStepImage(
  props: Parameters<
    MessageHandlers<TelegramAuthValue, SendImageStepSchema>["sendFlowStep"]
  >[0],
  plan?: TelegramOutboundMetadataPlan | null,
): Generator<TelegramSendPhotoRequest> {
  const {
    data: { step, contact },
  } = props
  const chatId = contact.sourceId
  if (!chatId) {
    return
  }

  const options =
    plan === null
      ? undefined
      : (plan?.options.get(step) ?? getTelegramOptions(step))
  const buttons = buildButtons(props, plan)
  yield buildTelegramMediaPayload({
    chatId,
    kind: "photo",
    url: step.url,
    options,
    replyMarkup: buildReplyMarkup(buttons, options),
    includeReplyMarkup: buttons.length > 0,
  }) as TelegramSendPhotoRequest
}

export function* convertFlowStepVideo(
  props: Parameters<
    MessageHandlers<TelegramAuthValue, SendVideoStepSchema>["sendFlowStep"]
  >[0],
  plan?: TelegramOutboundMetadataPlan | null,
): Generator<TelegramSendVideoRequest> {
  const {
    data: { step, contact },
  } = props
  const chatId = contact.sourceId
  if (!chatId) {
    return
  }

  const options =
    plan === null
      ? undefined
      : (plan?.options.get(step) ?? getTelegramOptions(step))
  const buttons = buildButtons(props, plan)
  yield buildTelegramMediaPayload({
    chatId,
    kind: "video",
    url: step.url,
    options,
    replyMarkup:
      buttons.length > 0 ? buildReplyMarkup(buttons, options) : undefined,
    includeReplyMarkup: true,
  }) as TelegramSendVideoRequest
}

export function* convertFlowStepAudio(
  props: Parameters<
    MessageHandlers<TelegramAuthValue, SendAudioStepSchema>["sendFlowStep"]
  >[0],
  plan?: TelegramOutboundMetadataPlan | null,
): Generator<TelegramSendAudioRequest> {
  const {
    data: { step, contact },
  } = props
  const chatId = contact.sourceId
  if (!chatId) {
    return
  }

  const options =
    plan === null
      ? undefined
      : (plan?.options.get(step) ?? getTelegramOptions(step))
  const buttons = buildButtons(props, plan)
  yield buildTelegramMediaPayload({
    chatId,
    kind: "audio",
    url: step.url,
    options,
    replyMarkup: buildReplyMarkup(buttons, options),
    includeReplyMarkup: buttons.length > 0,
  }) as TelegramSendAudioRequest
}

export function* convertFlowStepFile(
  props: Parameters<
    MessageHandlers<TelegramAuthValue, SendFileStepSchema>["sendFlowStep"]
  >[0],
  plan?: TelegramOutboundMetadataPlan | null,
): Generator<TelegramSendDocumentRequest> {
  const {
    data: { step, contact },
  } = props
  const chatId = contact.sourceId
  if (!chatId) {
    return
  }

  const options =
    plan === null
      ? undefined
      : (plan?.options.get(step) ?? getTelegramOptions(step))
  const buttons = buildButtons(props, plan)
  yield buildTelegramMediaPayload({
    chatId,
    kind: "document",
    url: step.url,
    options,
    replyMarkup: buildReplyMarkup(buttons, options),
    includeReplyMarkup: buttons.length > 0,
  }) as TelegramSendDocumentRequest
}
