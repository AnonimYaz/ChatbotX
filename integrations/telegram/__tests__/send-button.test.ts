import type { MessageButtonTemplate } from "@chatbotx.io/sdk"
import { describe, expect, test } from "vitest"
import {
  buildCanonicalInlineButton,
  buildInlineKeyboardFromButtons,
  buildReplyKeyboardFromButtons,
  inspectTelegramButtonAppearance,
} from "../src/handlers/message/outgoing-message/send-button"

const postbackButton: MessageButtonTemplate = {
  id: "postback-1",
  label: "Continue",
  buttonType: "postback",
  postback: "flow-1::postback-1",
}

const urlButton: MessageButtonTemplate = {
  id: "url-1",
  label: "Open",
  buttonType: "url",
  url: "https://example.com/path",
}

describe("Telegram button conversion", () => {
  test("classifies absent, invalid, and canonical appearance carriers without invoking accessors", () => {
    expect(inspectTelegramButtonAppearance(null)).toEqual({ state: "invalid" })
    expect(inspectTelegramButtonAppearance({})).toEqual({ state: "absent" })
    expect(inspectTelegramButtonAppearance({ telegram: undefined })).toEqual({
      state: "absent",
    })

    let accessorCalls = 0
    const accessorCarrier = {}
    Object.defineProperty(accessorCarrier, "telegram", {
      enumerable: true,
      get: () => {
        accessorCalls += 1
        return { style: "primary" }
      },
    })
    expect(inspectTelegramButtonAppearance(accessorCarrier)).toEqual({
      state: "invalid",
    })
    expect(accessorCalls).toBe(0)

    expect(
      inspectTelegramButtonAppearance({ telegram: { style: "unsupported" } }),
    ).toEqual({ state: "invalid" })
    expect(
      inspectTelegramButtonAppearance({
        telegram: { iconCustomEmojiId: "123", style: "success" },
      }),
    ).toEqual({
      state: "valid",
      value: { icon_custom_emoji_id: "123", style: "success" },
    })
  })

  test("builds URL and callback buttons and preserves optional appearance", () => {
    expect(buildCanonicalInlineButton(urlButton)).toEqual({
      text: "Open",
      url: "https://example.com/path",
    })
    expect(
      buildCanonicalInlineButton(postbackButton, {
        icon_custom_emoji_id: "123",
        style: "danger",
      }),
    ).toEqual({
      text: "Continue",
      callback_data: "flow-1::postback-1",
      icon_custom_emoji_id: "123",
      style: "danger",
    })
  })

  test("chunks inline and reply keyboards while omitting absent appearance fields", () => {
    const plain = buildCanonicalInlineButton(postbackButton)
    const styled = buildCanonicalInlineButton(urlButton, {
      icon_custom_emoji_id: "456",
      style: "primary",
    })

    expect(buildInlineKeyboardFromButtons([plain, styled], 1)).toEqual({
      inline_keyboard: [[plain], [styled]],
    })
    expect(buildReplyKeyboardFromButtons([plain, styled], 1)).toEqual({
      keyboard: [
        [{ text: "Continue" }],
        [{ text: "Open", icon_custom_emoji_id: "456", style: "primary" }],
      ],
      one_time_keyboard: true,
      resize_keyboard: true,
    })
  })
})
