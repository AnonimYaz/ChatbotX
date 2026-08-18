import {
  type ButtonStepProps,
  buttonTypes,
  encodeButtonPayload,
  telegramButtonAppearanceSchema,
} from "@chatbotx.io/flow-config"
import type { MessageButtonTemplate } from "@chatbotx.io/sdk"
import { chunk } from "remeda"
import type {
  TelegramInlineKeyboardButton,
  TelegramInlineKeyboardMarkup,
} from "../../../schema"

import {
  canonicalizeTelegramMetadata,
  type TelegramMetadataResult,
} from "./telegram-options"

export type TelegramButtonAppearance = {
  icon_custom_emoji_id?: TelegramInlineKeyboardButton["icon_custom_emoji_id"]
  style?: TelegramInlineKeyboardButton["style"]
}

export type TelegramReplyKeyboardMarkup = {
  keyboard: Array<Array<{ text: string } & TelegramButtonAppearance>>
  one_time_keyboard: true
  resize_keyboard: true
}

export const inspectTelegramButtonAppearance = (
  button: unknown,
): TelegramMetadataResult<TelegramButtonAppearance> => {
  if (typeof button !== "object" || button === null) {
    return { state: "invalid" }
  }
  const descriptor = Object.getOwnPropertyDescriptor(button, "telegram")
  if (
    !descriptor ||
    ("value" in descriptor && descriptor.value === undefined)
  ) {
    return { state: "absent" }
  }
  if (!(descriptor.enumerable && "value" in descriptor)) {
    return { state: "invalid" }
  }
  const appearance = telegramButtonAppearanceSchema.safeParse(
    canonicalizeTelegramMetadata(descriptor.value),
  )
  if (!appearance.success) {
    return { state: "invalid" }
  }
  return {
    state: "valid",
    value: {
      ...(appearance.data.iconCustomEmojiId
        ? { icon_custom_emoji_id: appearance.data.iconCustomEmojiId }
        : {}),
      ...(appearance.data.style ? { style: appearance.data.style } : {}),
    },
  }
}

export const buildInlineButton = (props: {
  flowId: string
  button: ButtonStepProps
  appearance?: TelegramButtonAppearance
}): TelegramInlineKeyboardButton => {
  const { flowId, button, appearance = {} } = props
  switch (button.buttonType) {
    case buttonTypes.enum.openWebsite:
      return {
        text: button.label,
        url: button.beforeStep.url,
        ...appearance,
      }
    default:
      return {
        text: button.label,
        callback_data: encodeButtonPayload({ flowId, buttonId: button.id }),
        ...appearance,
      }
  }
}

export const buildInlineKeyboard = (props: {
  flowId: string
  buttons: ButtonStepProps[]
  buttonsPerRow?: number
}): TelegramInlineKeyboardMarkup => {
  const { flowId, buttons, buttonsPerRow = 3 } = props
  const allButtons = buttons.map((button) =>
    buildInlineButton({ flowId, button }),
  )
  return { inline_keyboard: chunk(allButtons, buttonsPerRow) }
}

export const buildCanonicalInlineButton = (
  button: MessageButtonTemplate,
  appearance: TelegramButtonAppearance = {},
): TelegramInlineKeyboardButton =>
  button.buttonType === "url"
    ? { text: button.label, url: button.url, ...appearance }
    : {
        text: button.label,
        callback_data: button.postback,
        ...appearance,
      }

export const buildInlineKeyboardFromButtons = (
  buttons: TelegramInlineKeyboardButton[],
  buttonsPerRow = 3,
): TelegramInlineKeyboardMarkup => ({
  inline_keyboard: chunk(buttons, buttonsPerRow),
})

export const buildReplyKeyboardFromButtons = (
  buttons: TelegramInlineKeyboardButton[],
  buttonsPerRow = 3,
): TelegramReplyKeyboardMarkup => ({
  keyboard: chunk(
    buttons.map((button) => {
      const styledButton = button as TelegramInlineKeyboardButton &
        TelegramButtonAppearance
      return {
        text: styledButton.text,
        ...(styledButton.icon_custom_emoji_id
          ? { icon_custom_emoji_id: styledButton.icon_custom_emoji_id }
          : {}),
        ...(styledButton.style ? { style: styledButton.style } : {}),
      }
    }),
    buttonsPerRow,
  ),
  resize_keyboard: true,
  one_time_keyboard: true,
})
