import { describe, expect, test } from "vitest"
import {
  convertFlowStepAudio,
  convertFlowStepFile,
  convertFlowStepImage,
  convertFlowStepVideo,
} from "../src/handlers/message/outgoing-message/send-attachment"
import { convertFlowStepCarousel } from "../src/handlers/message/outgoing-message/send-carousel"
import { convertFlowStepQuickReply } from "../src/handlers/message/outgoing-message/send-quick-reply"
import { convertFlowStepText } from "../src/handlers/message/outgoing-message/send-text"

const withoutChatId = {
  data: {
    contact: { sourceId: undefined },
    flowId: "flow-1",
    step: {},
  },
} as never

const missingChatConverters: ReadonlyArray<
  readonly [string, () => Iterable<unknown>]
> = [
  ["image", () => convertFlowStepImage(withoutChatId)],
  ["video", () => convertFlowStepVideo(withoutChatId)],
  ["audio", () => convertFlowStepAudio(withoutChatId)],
  ["file", () => convertFlowStepFile(withoutChatId)],
  ["carousel", () => convertFlowStepCarousel(withoutChatId)],
  ["quick reply", () => convertFlowStepQuickReply(withoutChatId)],
  [
    "text",
    () =>
      convertFlowStepText({
        data: {
          contact: { sourceId: undefined },
          flowId: "flow-1",
          step: { buttons: [] },
        },
      } as never),
  ],
]

describe("Telegram flow converter guards", () => {
  test.each(
    missingChatConverters,
  )("omits %s payloads when the contact has no Telegram chat ID", (_label, convert) => {
    expect(Array.from(convert())).toEqual([])
  })

  test("uses an explicit carousel option override", () => {
    const [payload] = Array.from(
      convertFlowStepCarousel(
        {
          data: {
            contact: { sourceId: "chat-1" },
            flowId: "flow-1",
            step: {
              id: "carousel-1",
              stepType: "sendCarousel",
              cards: [{ id: "card-1", title: "Card", buttons: [] }],
            },
          },
        } as never,
        { disableNotification: true },
      ),
    )

    expect(payload).toMatchObject({
      chat_id: "chat-1",
      text: "Card",
      disable_notification: true,
    })
  })

  test("uses legacy quick-reply options when no canonical plan is supplied", () => {
    const [payload] = Array.from(
      convertFlowStepQuickReply({
        data: {
          contact: { sourceId: "chat-1" },
          flowId: "flow-1",
          step: {
            id: "quick-1",
            stepType: "sendQuickReply",
            message: "Choose",
            buttons: [],
          },
        },
      } as never),
    )

    expect(payload).toMatchObject({ chat_id: "chat-1", text: "Choose" })
  })

  test("omits video reply markup when there are no buttons", () => {
    const [payload] = Array.from(
      convertFlowStepVideo({
        data: {
          contact: { sourceId: "chat-1" },
          flowId: "flow-1",
          step: {
            id: "video-1",
            stepType: "sendVideo",
            url: "https://example.com/video.mp4",
            buttons: [],
          },
        },
      } as never),
    )

    expect(payload).toMatchObject({
      chat_id: "chat-1",
      video: "https://example.com/video.mp4",
    })
    expect(payload?.reply_markup).toBeUndefined()
  })
})
