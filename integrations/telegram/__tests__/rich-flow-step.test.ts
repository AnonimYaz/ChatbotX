import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  sendTelegramAnimation: vi.fn(),
  sendTelegramAudio: vi.fn(),
  sendTelegramDocument: vi.fn(),
  sendTelegramMessage: vi.fn(),
  sendTelegramPhoto: vi.fn(),
  sendTelegramRichMessage: vi.fn(),
  sendTelegramRichMessageDraft: vi.fn(),
  sendTelegramVideo: vi.fn(),
}))

vi.mock("../src/apis/bot", () => mocks)

vi.mock("../src/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}))

import { messageHandlers } from "../src/handlers/message"
import { sendFlowStep } from "../src/handlers/message/outgoing-message"
import {
  preflightFlowTelegramMetadata,
  type TelegramOutboundMetadataPlan,
} from "../src/handlers/message/outgoing-message/metadata-preflight"
import {
  convertFlowStepAudio,
  convertFlowStepFile,
  convertFlowStepImage,
  convertFlowStepVideo,
} from "../src/handlers/message/outgoing-message/send-attachment"
import { convertFlowStepCarousel } from "../src/handlers/message/outgoing-message/send-carousel"
import { convertFlowStepQuickReply } from "../src/handlers/message/outgoing-message/send-quick-reply"
import { convertFlowStepText } from "../src/handlers/message/outgoing-message/send-text"

const CUSTOM_EMOJI_ID = "5368324170671202286"
const auth = { secretText: "123456789:TEST_ONLY_BOT_TOKEN" }
const contact = { id: "contact-1", sourceId: "42" }

const sendStep = (
  step: Record<string, unknown>,
  quickReplies?: readonly Record<string, unknown>[],
  contactOverride: Record<string, unknown> = contact,
) => {
  const toTelegramCarrier = (value: Record<string, unknown>) => ({
    id: value.id,
    ...(value.telegram === undefined ? {} : { telegram: value.telegram }),
  })
  const stepButtons = Array.isArray(step.buttons)
    ? (step.buttons as Record<string, unknown>[])
    : []
  const cards = Array.isArray(step.cards)
    ? (step.cards as Record<string, unknown>[])
    : []
  const telegramMetadataEnvelope = JSON.stringify({
    root: toTelegramCarrier(step),
    buttons: [...stepButtons, ...(quickReplies ?? [])].map(toTelegramCarrier),
    cards: cards.map((card) => ({
      ...toTelegramCarrier(card),
      buttons: (Array.isArray(card.buttons)
        ? (card.buttons as Record<string, unknown>[])
        : []
      ).map(toTelegramCarrier),
    })),
  })

  return messageHandlers.sendFlowStep({
    ctx: { auth },
    data: {
      contact: contactOverride,
      flowId: "flow-1",
      flowVersionId: "flow-version-1",
      step,
      quickReplies,
      telegramMetadataEnvelope,
    },
  } as never)
}

const noButtons = [] as never[]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.sendTelegramMessage.mockResolvedValue(201)
  mocks.sendTelegramPhoto.mockResolvedValue(202)
  mocks.sendTelegramVideo.mockResolvedValue(203)
  mocks.sendTelegramAudio.mockResolvedValue(204)
  mocks.sendTelegramDocument.mockResolvedValue(205)
  mocks.sendTelegramAnimation.mockResolvedValue(206)
  mocks.sendTelegramRichMessage.mockResolvedValue(207)
  mocks.sendTelegramRichMessageDraft.mockResolvedValue(true)
})

describe("Telegram rich flow steps", () => {
  const expectNoBotApiCalls = () => {
    for (const mock of Object.values(mocks)) {
      expect(mock).not.toHaveBeenCalled()
    }
  }

  const expectExactLegacyFallback = async (
    telegram: unknown,
    sourceId = "42",
  ) => {
    const result = await sendFlowStep({
      ctx: { auth },
      data: {
        contact: { id: "contact-atomic", sourceId },
        flowId: "flow-1",
        flowVersionId: "flow-version-1",
        step: {
          id: "atomic-flow",
          stepType: "sendText",
          text: "Atomic flow fallback",
          buttons: [],
          telegram,
        },
      },
    } as never)
    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(1)
    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: sourceId,
      text: "Atomic flow fallback",
    })
    expect(mocks.sendTelegramRichMessageDraft).not.toHaveBeenCalled()
    expect(mocks.sendTelegramRichMessage).not.toHaveBeenCalled()
    expect(result).toEqual({ messageIds: ["201"] })
  }

  test("fails closed at the flow production seam without invoking hostile metadata", async () => {
    let accessorCalls = 0
    const accessor = { richMessage: { html: "unsafe" }, protectContent: true }
    Object.defineProperty(accessor, "disableNotification", {
      enumerable: true,
      get() {
        accessorCalls += 1
        return true
      },
    })
    const repeated = { html: "same identity" }
    const revoked = Proxy.revocable(
      { richMessage: { html: "unsafe" }, protectContent: true },
      {},
    )
    revoked.revoke()
    const hostileValues: unknown[] = [
      { richMessage: { html: "unsafe", extra: true }, protectContent: true },
      accessor,
      {
        richMessage: { html: "unsafe" },
        protectContent: true,
        [Symbol("hidden")]: true,
      },
      { richMessage: { blocks: new Array(1) }, protectContent: true },
      {
        richMessage: { html: "final" },
        protectContent: true,
        draftSequence: { draftId: 1, updates: [repeated, repeated] },
      },
      revoked.proxy,
      new Proxy(
        { richMessage: { html: "unsafe" }, protectContent: true },
        {
          getPrototypeOf: () => {
            throw new Error("must be contained")
          },
        },
      ),
    ]

    for (const telegram of hostileValues) {
      vi.clearAllMocks()
      await expectExactLegacyFallback(telegram)
    }
    expect(accessorCalls).toBe(0)
  })

  test.each([
    "chat-name",
    "1e2",
    "42.5",
  ])("falls back before any flow rich call for draft chat id %s", async (sourceId) => {
    await expectExactLegacyFallback(
      {
        richMessage: { html: "final" },
        protectContent: true,
        draftSequence: { draftId: 4, updates: [{ html: "draft" }] },
      },
      sourceId,
    )
  })

  test("prevalidates every flow draft and final payload before the first call", async () => {
    await expectExactLegacyFallback({
      richMessage: { blocks: [{ type: "thinking", text: "invalid final" }] },
      protectContent: true,
      draftSequence: { draftId: 4, updates: [{ html: "valid draft" }] },
    })
  })

  test("rebuilds invalid flow media metadata as the exact legacy payload before calling Telegram", async () => {
    const result = await sendStep({
      id: "atomic-image",
      stepType: "sendImage",
      url: "https://example.com/atomic.jpg",
      buttons: [],
      telegram: {
        caption: {
          text: "short",
          entities: [{ type: "bold", offset: 4, length: 9 }],
        },
        protectContent: true,
      },
    })

    expect(mocks.sendTelegramPhoto).toHaveBeenCalledTimes(1)
    expect(mocks.sendTelegramPhoto).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      photo: "https://example.com/atomic.jpg",
    })
    expect(result).toEqual({ messageIds: ["202"] })
  })

  test("keeps legacy converter payloads deeply equal when Telegram options are absent", () => {
    const baseData = { contact, flowId: "flow-1" }

    const [text] = Array.from(
      convertFlowStepText({
        data: {
          ...baseData,
          step: {
            id: "text-1",
            stepType: "sendText",
            text: "Legacy text",
            buttons: noButtons,
          },
        },
      } as never),
    )
    const [image] = Array.from(
      convertFlowStepImage({
        data: {
          ...baseData,
          step: {
            id: "image-1",
            stepType: "sendImage",
            url: "https://example.com/photo.jpg",
            buttons: noButtons,
          },
        },
      } as never),
    )
    const [video] = Array.from(
      convertFlowStepVideo({
        data: {
          ...baseData,
          step: {
            id: "video-1",
            stepType: "sendVideo",
            url: "https://example.com/video.mp4",
            buttons: noButtons,
          },
        },
      } as never),
    )
    const [audio] = Array.from(
      convertFlowStepAudio({
        data: {
          ...baseData,
          step: {
            id: "audio-1",
            stepType: "sendAudio",
            url: "https://example.com/audio.mp3",
            buttons: noButtons,
          },
        },
      } as never),
    )
    const [file] = Array.from(
      convertFlowStepFile({
        data: {
          ...baseData,
          step: {
            id: "file-1",
            stepType: "sendFile",
            url: "https://example.com/file.pdf",
            buttons: noButtons,
          },
        },
      } as never),
    )
    const [carousel, textOnlyCarousel] = Array.from(
      convertFlowStepCarousel({
        data: {
          ...baseData,
          step: {
            id: "carousel-1",
            stepType: "sendCarousel",
            cards: [
              {
                id: "card-1",
                stepType: "sendCard",
                title: "Legacy card",
                subtitle: "Legacy subtitle",
                image: { url: "https://example.com/card.jpg" },
                buttons: noButtons,
              },
              {
                id: "card-2",
                stepType: "sendCard",
                title: "Legacy text card",
                buttons: noButtons,
              },
            ],
          },
        },
      } as never),
    )

    expect({
      text,
      image,
      video,
      audio,
      file,
      carousel,
      textOnlyCarousel,
    }).toEqual({
      text: { chat_id: "42", text: "Legacy text" },
      image: { chat_id: "42", photo: "https://example.com/photo.jpg" },
      video: {
        chat_id: "42",
        video: "https://example.com/video.mp4",
        reply_markup: undefined,
      },
      audio: { chat_id: "42", audio: "https://example.com/audio.mp3" },
      file: { chat_id: "42", document: "https://example.com/file.pdf" },
      carousel: {
        chat_id: "42",
        photo: "https://example.com/card.jpg",
        caption: "Legacy card\nLegacy subtitle",
        parse_mode: "HTML",
        reply_markup: undefined,
      },
      textOnlyCarousel: {
        chat_id: "42",
        text: "Legacy text card",
        parse_mode: "HTML",
        reply_markup: undefined,
      },
    })
  })

  test.each([
    [
      "text",
      convertFlowStepText,
      {
        id: "text-plan-miss",
        stepType: "sendText",
        text: "Text",
        buttons: [],
        telegram: { protectContent: true },
      },
    ],
    [
      "image",
      convertFlowStepImage,
      {
        id: "image-plan-miss",
        stepType: "sendImage",
        url: "https://example.com/image.jpg",
        buttons: [],
        telegram: { protectContent: true },
      },
    ],
    [
      "video",
      convertFlowStepVideo,
      {
        id: "video-plan-miss",
        stepType: "sendVideo",
        url: "https://example.com/video.mp4",
        buttons: [],
        telegram: { protectContent: true },
      },
    ],
    [
      "audio",
      convertFlowStepAudio,
      {
        id: "audio-plan-miss",
        stepType: "sendAudio",
        url: "https://example.com/audio.mp3",
        buttons: [],
        telegram: { protectContent: true },
      },
    ],
    [
      "file",
      convertFlowStepFile,
      {
        id: "file-plan-miss",
        stepType: "sendFile",
        url: "https://example.com/file.pdf",
        buttons: [],
        telegram: { protectContent: true },
      },
    ],
    [
      "quick reply",
      convertFlowStepQuickReply,
      {
        id: "quick-plan-miss",
        stepType: "sendQuickReply",
        message: "Choose",
        buttons: [],
        telegram: { protectContent: true },
      },
    ],
    [
      "carousel card",
      (
        props: Parameters<typeof convertFlowStepCarousel>[0],
        plan: TelegramOutboundMetadataPlan,
      ) => convertFlowStepCarousel(props, undefined, plan),
      {
        id: "carousel-plan-miss",
        stepType: "sendCarousel",
        cards: [
          {
            id: "card-plan-miss",
            stepType: "sendCard",
            title: "Card",
            buttons: [],
            telegram: { protectContent: true },
          },
        ],
      },
    ],
  ] as const)("does not read raw %s Telegram metadata after a canonical plan lookup misses", (_label, converter, step) => {
    const cards = "cards" in step ? step.cards : []
    const plan = preflightFlowTelegramMetadata({
      step,
      telegramMetadataEnvelope: JSON.stringify({
        root: { id: step.id },
        buttons: [],
        cards: cards.map((card) => ({ id: card.id, buttons: [] })),
      }),
    })
    expect(plan).not.toBeNull()

    const convert = converter as unknown as (
      props: unknown,
      plan: TelegramOutboundMetadataPlan,
    ) => Iterable<Record<string, unknown>>
    const [payload] = Array.from(
      convert(
        {
          data: {
            contact,
            flowId: "flow-1",
            step,
          },
        },
        plan as TelegramOutboundMetadataPlan,
      ),
    )

    expect(payload).not.toHaveProperty("protect_content")
  })

  test.each([
    ["Rich Message", { richMessage: { html: 42 } }],
    ["HTML", { html: ["<b>Wrong type</b>"] }],
    ["entities", { entities: [{ type: "bold", offset: 0, length: "6" }] }],
    [
      "delivery controls",
      {
        disableNotification: "yes",
        protectContent: 1,
        messageEffectId: false,
      },
    ],
  ])("falls back to the exact legacy flow payload for malformed %s metadata", async (_field, telegram) => {
    const result = await sendStep({
      id: "malformed-options",
      stepType: "sendText",
      text: "Legacy flow fallback",
      buttons: [],
      telegram,
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(1)
    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Legacy flow fallback",
    })
    expect(mocks.sendTelegramRichMessageDraft).not.toHaveBeenCalled()
    expect(mocks.sendTelegramRichMessage).not.toHaveBeenCalled()
    expect(result).toEqual({ messageIds: ["201"] })
  })

  test("drops malformed flow-button appearance without changing its legacy action payload", async () => {
    await sendStep({
      id: "malformed-button",
      stepType: "sendText",
      text: "Legacy button",
      buttons: [
        {
          id: "continue",
          label: "Continue",
          buttonType: null,
          beforeStep: null,
          steps: [],
          telegram: {
            iconCustomEmojiId: 42,
            style: "sparkly",
          },
        },
      ],
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Legacy button",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Continue",
              callback_data: "flow-1::continue",
            },
          ],
        ],
      },
    })
  })

  test("does not yield or call Telegram for a quick reply without an authoritative source id", async () => {
    const result = await sendFlowStep({
      ctx: { auth },
      data: {
        contact: { id: "contact-without-source-id" },
        flowId: "flow-1",
        flowVersionId: "flow-version-1",
        step: {
          id: "quick-reply-without-source-id",
          stepType: "sendQuickReply",
          message: "Choose",
          buttons: [
            {
              id: "continue",
              label: "Continue",
              buttonType: null,
              beforeStep: null,
              steps: [],
            },
          ],
        },
      },
    } as never)

    expect(mocks.sendTelegramMessage).not.toHaveBeenCalled()
    expect(result).toEqual({ messageIds: [] })
  })

  test("the direct lower-level seam never inspects nested flow-button metadata", async () => {
    let getterCalls = 0
    const button = {
      id: "legacy",
      label: "Legacy",
      buttonType: null,
      beforeStep: null,
      steps: [],
    }
    Object.defineProperty(button, "telegram", {
      enumerable: true,
      get() {
        getterCalls += 1
        return { style: "success" }
      },
    })

    await sendFlowStep({
      ctx: { auth },
      data: {
        contact,
        flowId: "flow-1",
        flowVersionId: "flow-version-1",
        step: {
          id: "legacy-direct",
          stepType: "sendText",
          text: "Legacy direct",
          buttons: [button],
        },
      },
    } as never)

    expect(getterCalls).toBe(0)
    expect(mocks.sendTelegramMessage.mock.calls[0]?.[1]).toMatchObject({
      reply_markup: {
        inline_keyboard: [
          [{ callback_data: "flow-1::legacy", text: "Legacy" }],
        ],
      },
    })
  })

  test("the canonical seam ignores direct metadata without a repository envelope", async () => {
    await messageHandlers.sendFlowStep({
      ctx: { auth },
      data: {
        contact,
        flowId: "flow-1",
        flowVersionId: "flow-version-1",
        step: {
          id: "unprovenanced",
          stepType: "sendText",
          text: "Legacy only",
          buttons: [],
          telegram: { html: "<b>Must not render</b>", protectContent: true },
        },
      },
    } as never)

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Legacy only",
    })
  })

  test("uses already-resolved HTML exactly and preserves inline button actions and appearance", async () => {
    await sendStep(
      {
        id: "text-rich",
        stepType: "sendText",
        text: "Hello Ada",
        telegram: {
          html: "<b>Hello Ada</b>",
          linkPreviewOptions: {
            isDisabled: true,
            preferSmallMedia: true,
          },
          disableNotification: true,
          protectContent: true,
          messageEffectId: "flow-effect",
        },
        buttons: [
          {
            id: "open",
            label: "Open",
            buttonType: "openWebsite",
            beforeStep: { url: "https://example.com/open" },
            steps: [],
            telegram: {
              iconCustomEmojiId: CUSTOM_EMOJI_ID,
              style: "primary",
            },
          },
        ],
      },
      [
        {
          id: "continue",
          label: "Continue",
          buttonType: "postback",
          postback: "flow-1::continue",
          telegram: { style: "success" },
        },
      ],
    )

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "<b>Hello Ada</b>",
      parse_mode: "HTML",
      link_preview_options: {
        is_disabled: true,
        prefer_small_media: true,
      },
      disable_notification: true,
      protect_content: true,
      message_effect_id: "flow-effect",
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Open",
              url: "https://example.com/open",
              icon_custom_emoji_id: CUSTOM_EMOJI_ID,
              style: "primary",
            },
            {
              text: "Continue",
              callback_data: "flow-1::continue",
              style: "success",
            },
          ],
        ],
      },
    })
  })

  test("emits reply-keyboard rows without inline actions when keyboardMode is reply", async () => {
    await sendStep({
      id: "quick-reply",
      stepType: "sendQuickReply",
      message: "Choose",
      telegram: { keyboardMode: "reply" },
      buttons: [
        {
          id: "one",
          label: "One",
          buttonType: null,
          beforeStep: null,
          steps: [],
          telegram: {
            iconCustomEmojiId: CUSTOM_EMOJI_ID,
            style: "success",
          },
        },
        {
          id: "two",
          label: "Two",
          buttonType: "openWebsite",
          beforeStep: { url: "https://example.com/two" },
          steps: [],
          telegram: { style: "danger" },
        },
      ],
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Choose",
      reply_markup: {
        keyboard: [
          [
            {
              text: "One",
              icon_custom_emoji_id: CUSTOM_EMOJI_ID,
              style: "success",
            },
            { text: "Two", style: "danger" },
          ],
        ],
        resize_keyboard: true,
        one_time_keyboard: true,
      },
    })
  })

  test("serializes supported and unsupported caption presentation fields for every flow media kind", async () => {
    const caption = {
      text: "Media 👍",
      entities: [
        { type: "bold", offset: 0, length: 5 },
        {
          type: "custom_emoji",
          offset: 6,
          length: 2,
          customEmojiId: CUSTOM_EMOJI_ID,
        },
      ],
      hasSpoiler: true,
      showCaptionAboveMedia: true,
    }
    const delivery = {
      disableNotification: true,
      protectContent: true,
      messageEffectId: "media-effect",
    }

    await sendStep({
      id: "image-rich",
      stepType: "sendImage",
      url: "https://example.com/photo.jpg",
      buttons: [],
      telegram: { caption, ...delivery },
    })
    await sendStep({
      id: "video-rich",
      stepType: "sendVideo",
      url: "https://example.com/video.mp4",
      buttons: [],
      telegram: { caption, ...delivery },
    })
    await sendStep({
      id: "audio-rich",
      stepType: "sendAudio",
      url: "https://example.com/audio.mp3",
      buttons: [],
      telegram: { caption, ...delivery },
    })
    await sendStep({
      id: "file-rich",
      stepType: "sendFile",
      url: "https://example.com/file.pdf",
      buttons: [],
      telegram: { caption, ...delivery },
    })

    const captionFields = {
      caption: "Media 👍",
      caption_entities: [
        { type: "bold", offset: 0, length: 5 },
        {
          type: "custom_emoji",
          offset: 6,
          length: 2,
          custom_emoji_id: CUSTOM_EMOJI_ID,
        },
      ],
      disable_notification: true,
      protect_content: true,
      message_effect_id: "media-effect",
    }
    expect(mocks.sendTelegramPhoto).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      photo: "https://example.com/photo.jpg",
      ...captionFields,
      has_spoiler: true,
      show_caption_above_media: true,
    })
    expect(mocks.sendTelegramVideo).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      video: "https://example.com/video.mp4",
      reply_markup: undefined,
      ...captionFields,
      has_spoiler: true,
      show_caption_above_media: true,
    })
    expect(mocks.sendTelegramAudio).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      audio: "https://example.com/audio.mp3",
      ...captionFields,
    })
    expect(mocks.sendTelegramDocument).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      document: "https://example.com/file.pdf",
      ...captionFields,
    })
  })

  test("routes GIF steps to sendAnimation with caption, spoiler, delivery, and canonical quick replies", async () => {
    await sendStep(
      {
        id: "gif-rich",
        stepType: "sendGif",
        url: "https://example.com/animation.gif",
        telegram: {
          caption: {
            html: "<i>Animated</i>",
            hasSpoiler: true,
            showCaptionAboveMedia: true,
          },
          disableNotification: true,
        },
      },
      [
        {
          id: "continue",
          label: "Continue",
          buttonType: "postback",
          postback: "flow-1::continue",
          telegram: {
            iconCustomEmojiId: CUSTOM_EMOJI_ID,
            style: "primary",
          },
        },
      ],
    )

    expect(mocks.sendTelegramAnimation).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      animation: "https://example.com/animation.gif",
      caption: "<i>Animated</i>",
      parse_mode: "HTML",
      has_spoiler: true,
      show_caption_above_media: true,
      disable_notification: true,
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Continue",
              callback_data: "flow-1::continue",
              icon_custom_emoji_id: CUSTOM_EMOJI_ID,
              style: "primary",
            },
          ],
        ],
      },
    })
    expect(mocks.sendTelegramDocument).not.toHaveBeenCalled()
  })

  test("uses each carousel card's Telegram options for photo captions, text HTML, and styled buttons", async () => {
    await sendStep({
      id: "carousel-rich",
      stepType: "sendCarousel",
      cards: [
        {
          id: "photo-card",
          stepType: "sendCard",
          title: "Photo fallback",
          subtitle: "Subtitle fallback",
          image: { url: "https://example.com/card.jpg" },
          telegram: {
            caption: {
              html: "<b>Photo card</b>",
              hasSpoiler: true,
              showCaptionAboveMedia: true,
            },
            protectContent: true,
          },
          buttons: [
            {
              id: "photo-button",
              label: "Photo action",
              buttonType: "openWebsite",
              beforeStep: { url: "https://example.com/photo" },
              steps: [],
              telegram: { style: "danger" },
            },
          ],
        },
        {
          id: "text-card",
          stepType: "sendCard",
          title: "Text fallback",
          telegram: {
            html: "<u>Text card</u>",
            linkPreviewOptions: { isDisabled: true },
          },
          buttons: [],
        },
      ],
    })

    expect(mocks.sendTelegramPhoto).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      photo: "https://example.com/card.jpg",
      caption: "<b>Photo card</b>",
      parse_mode: "HTML",
      has_spoiler: true,
      show_caption_above_media: true,
      protect_content: true,
      reply_markup: {
        inline_keyboard: [
          [
            {
              text: "Photo action",
              url: "https://example.com/photo",
              style: "danger",
            },
          ],
        ],
      },
    })
    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "<u>Text card</u>",
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: undefined,
    })
  })

  test("drops every carousel enrichment when a later nested button is malformed", async () => {
    await sendStep({
      id: "atomic-carousel",
      stepType: "sendCarousel",
      cards: [
        {
          id: "valid-card",
          stepType: "sendCard",
          title: "Valid",
          image: { url: "https://example.com/valid.jpg" },
          telegram: { protectContent: true },
          buttons: [
            {
              id: "valid-button",
              label: "Valid action",
              buttonType: null,
              beforeStep: null,
              steps: [],
              telegram: { style: "success" },
            },
          ],
        },
        {
          id: "invalid-card",
          stepType: "sendCard",
          title: "Invalid",
          telegram: { protectContent: true },
          buttons: [
            {
              id: "invalid-button",
              label: "Invalid action",
              buttonType: null,
              beforeStep: null,
              steps: [],
              telegram: { style: "sparkly" },
            },
          ],
        },
      ],
    })

    expect(mocks.sendTelegramPhoto).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      photo: "https://example.com/valid.jpg",
      caption: "Valid",
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "Valid action", callback_data: "flow-1::valid-button" }],
        ],
      },
    })
    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Invalid",
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [{ text: "Invalid action", callback_data: "flow-1::invalid-button" }],
        ],
      },
    })
  })

  test("sends all rich draft representations before one final blocks message", async () => {
    const result = await sendStep({
      id: "rich-draft-flow",
      stepType: "sendText",
      text: "Fallback",
      buttons: [],
      telegram: {
        richMessage: {
          blocks: [{ type: "paragraph", text: "Final blocks" }],
        },
        draftSequence: {
          draftId: 91,
          intervalMs: 0,
          updates: [
            { html: "<b>HTML draft</b>" },
            { markdown: "**Markdown draft**" },
            { blocks: [{ type: "thinking", text: "Blocks draft" }] },
          ],
        },
      },
    })

    expect(mocks.sendTelegramRichMessageDraft.mock.calls).toEqual([
      [
        auth,
        {
          chat_id: 42,
          draft_id: 91,
          rich_message: { html: "<b>HTML draft</b>" },
        },
      ],
      [
        auth,
        {
          chat_id: 42,
          draft_id: 91,
          rich_message: { markdown: "**Markdown draft**" },
        },
      ],
      [
        auth,
        {
          chat_id: 42,
          draft_id: 91,
          rich_message: {
            blocks: [{ type: "thinking", text: "Blocks draft" }],
          },
        },
      ],
    ])
    expect(mocks.sendTelegramRichMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      rich_message: {
        blocks: [{ type: "paragraph", text: "Final blocks" }],
      },
    })
    const lastDraftCallOrder =
      mocks.sendTelegramRichMessageDraft.mock.invocationCallOrder.at(-1) ??
      Number.POSITIVE_INFINITY
    const finalCallOrder =
      mocks.sendTelegramRichMessage.mock.invocationCallOrder[0] ??
      Number.NEGATIVE_INFINITY
    expect(lastDraftCallOrder).toBeLessThan(finalCallOrder)
    expect(result).toEqual({ messageIds: ["207"] })
  })

  test.each([
    [
      "conflicting HTML and entities",
      {
        html: "<b>Hi Ada</b>",
        entities: [{ type: "bold", offset: 0, length: 6 }],
      },
    ],
    [
      "stale entity offsets after variable resolution",
      { entities: [{ type: "bold", offset: 100, length: 3 }] },
    ],
    [
      "an invalid rich representation",
      { richMessage: { html: "<b>Hi Ada</b>", blocks: [] } },
    ],
    [
      "invalid draft bounds",
      {
        richMessage: { html: "<b>Hi Ada</b>" },
        draftSequence: {
          draftId: 0,
          intervalMs: 2001,
          updates: [{ html: "<i>Preparing</i>" }],
        },
      },
    ],
  ])("falls back to exact legacy flow text for %s", async (_label, telegram) => {
    const result = await sendStep({
      id: "malformed-semantic-metadata",
      stepType: "sendText",
      text: "Hi Ada",
      buttons: [],
      telegram,
    })

    expect(mocks.sendTelegramMessage).toHaveBeenCalledTimes(1)
    expect(mocks.sendTelegramMessage).toHaveBeenCalledWith(auth, {
      chat_id: "42",
      text: "Hi Ada",
    })
    expect(mocks.sendTelegramRichMessageDraft).not.toHaveBeenCalled()
    expect(mocks.sendTelegramRichMessage).not.toHaveBeenCalled()
    expect(result).toEqual({ messageIds: ["201"] })
  })

  test.each([
    ["text", { id: "text", stepType: "sendText", text: "Hello", buttons: [] }],
    [
      "rich drafts and final",
      {
        id: "rich",
        stepType: "sendText",
        text: "Fallback",
        buttons: [],
        telegram: {
          richMessage: { html: "<b>Final</b>" },
          draftSequence: {
            draftId: 1,
            intervalMs: 0,
            updates: [{ html: "<i>Draft</i>" }],
          },
        },
      },
    ],
    [
      "image attachment",
      {
        id: "image",
        stepType: "sendImage",
        url: "https://example.com/image.jpg",
        buttons: [],
      },
    ],
    [
      "video attachment",
      {
        id: "video",
        stepType: "sendVideo",
        url: "https://example.com/video.mp4",
        buttons: [],
      },
    ],
    [
      "audio attachment",
      {
        id: "audio",
        stepType: "sendAudio",
        url: "https://example.com/audio.mp3",
        buttons: [],
      },
    ],
    [
      "file attachment",
      {
        id: "file",
        stepType: "sendFile",
        url: "https://example.com/file.pdf",
        buttons: [],
      },
    ],
    [
      "direct GIF animation",
      {
        id: "gif",
        stepType: "sendGif",
        url: "https://example.com/animation.gif",
      },
    ],
    [
      "quick reply",
      {
        id: "quick",
        stepType: "sendQuickReply",
        message: "Choose",
        buttons: [],
      },
    ],
    [
      "carousel",
      {
        id: "carousel",
        stepType: "sendCarousel",
        cards: [
          { id: "card", stepType: "sendCard", title: "Card", buttons: [] },
        ],
      },
    ],
  ])("does not call Telegram for flow %s without an authoritative source id", async (_label, step) => {
    for (const sourceId of [undefined, "", "   "]) {
      vi.clearAllMocks()
      const result = await sendStep(step, undefined, {
        id: "contact-without-chat",
        sourceId,
      })

      expect(result).toEqual({ messageIds: [] })
      expectNoBotApiCalls()
    }
  })
})
