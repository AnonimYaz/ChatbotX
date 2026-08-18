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
  readOwnTelegramMetadata,
} from "./telegram-options"

type TelegramButtonAppearance = {
  icon_custom_emoji_id?: TelegramInlineKeyboardButton["icon_custom_emoji_id"]
  style?: TelegramInlineKeyboardButton["style"]
}

export type TelegramReplyKeyboardMarkup = {
  keyboard: Array<Array<{ text: string } & TelegramButtonAppearance>>
  one_time_keyboard: true
  resize_keyboard: true
}

const getButtonAppearance = (button: unknown): TelegramButtonAppearance => {
  const appearance = telegramButtonAppearanceSchema.safeParse(
    canonicalizeTelegramMetadata(readOwnTelegramMetadata(button, "telegram")),
  )
  if (!appearance.success) {
    return {}
  }

  return {
    ...(appearance.data.iconCustomEmojiId
      ? { icon_custom_emoji_id: appearance.data.iconCustomEmojiId }
      : {}),
    ...(appearance.data.style ? { style: appearance.data.style } : {}),
  }
}

export const buildInlineButton = (props: {
  flowId: string
  button: ButtonStepProps
}): TelegramInlineKeyboardButton => {
  const { flowId, button } = props
  const appearance = getButtonAppearance(button)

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

  const rows = chunk(allButtons, buttonsPerRow)

  return { inline_keyboard: rows }
}

export const buildCanonicalInlineButton = (
  button: MessageButtonTemplate,
): TelegramInlineKeyboardButton => {
  const appearance = getButtonAppearance(button)
  return button.buttonType === "url"
    ? { text: button.label, url: button.url, ...appearance }
    : {
        text: button.label,
        callback_data: button.postback,
        ...appearance,
      }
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
