import { describe, expect, it } from "vitest"
import { buttonStepSchema } from "../src/steps/button"
import {
  sendAudioStepDefaultFn,
  sendAudioStepSchema,
} from "../src/steps/send-audio"
import {
  sendCardStepDefaultFn,
  sendCardStepSchema,
} from "../src/steps/send-card"
import {
  sendFileStepDefaultFn,
  sendFileStepSchema,
} from "../src/steps/send-file"
import { sendGifStepDefaultFn, sendGifStepSchema } from "../src/steps/send-gif"
import {
  sendImageStepDefaultFn,
  sendImageStepSchema,
} from "../src/steps/send-image"
import {
  sendQuickReplyStepDefaultFn,
  sendQuickReplyStepSchema,
} from "../src/steps/send-quick-reply"
import {
  sendTextStepDefaultFn,
  sendTextStepSchema,
} from "../src/steps/send-text"
import {
  sendVideoStepDefaultFn,
  sendVideoStepSchema,
} from "../src/steps/send-video"

const telegramFixture = {
  html: "<b>Hello</b>",
  linkPreviewOptions: { isDisabled: true },
  disableNotification: true,
}

const telegramButtonFixture = {
  iconCustomEmojiId: "5368324170671202286",
  style: "success",
}

const stepCases = [
  {
    name: "send text",
    schema: sendTextStepSchema,
    validStep: sendTextStepDefaultFn({ text: "Hello" }),
    legacyDefault: sendTextStepDefaultFn(),
  },
  {
    name: "send image",
    schema: sendImageStepSchema,
    validStep: {
      ...sendImageStepDefaultFn(),
      url: "https://example.com/image.png",
    },
    legacyDefault: sendImageStepDefaultFn(),
  },
  {
    name: "send video",
    schema: sendVideoStepSchema,
    validStep: {
      ...sendVideoStepDefaultFn(),
      url: "https://example.com/video.mp4",
    },
    legacyDefault: sendVideoStepDefaultFn(),
  },
  {
    name: "send file",
    schema: sendFileStepSchema,
    validStep: {
      ...sendFileStepDefaultFn(),
      url: "https://example.com/document.pdf",
    },
    legacyDefault: sendFileStepDefaultFn(),
  },
  {
    name: "send audio",
    schema: sendAudioStepSchema,
    validStep: sendAudioStepDefaultFn({
      url: "https://example.com/audio.mp3",
    }),
    legacyDefault: sendAudioStepDefaultFn(),
  },
  {
    name: "send GIF",
    schema: sendGifStepSchema,
    validStep: {
      ...sendGifStepDefaultFn(),
      url: "https://example.com/animation.gif",
    },
    legacyDefault: sendGifStepDefaultFn(),
  },
  {
    name: "send card",
    schema: sendCardStepSchema,
    validStep: {
      ...sendCardStepDefaultFn(),
      title: "Hello",
      image: undefined,
    },
    legacyDefault: sendCardStepDefaultFn(),
  },
  {
    name: "send quick reply",
    schema: sendQuickReplyStepSchema,
    validStep: sendQuickReplyStepDefaultFn({ message: "Hello" }),
    legacyDefault: sendQuickReplyStepDefaultFn(),
  },
]

describe.each(stepCases)("$name Telegram wiring", ({ schema, validStep }) => {
  it("round-trips Telegram message options", () => {
    const input = { ...validStep, telegram: telegramFixture }

    expect(schema.parse(input)).toEqual(input)
  })

  it("rejects an invalid Telegram keyboard mode", () => {
    expect(
      schema.safeParse({
        ...validStep,
        telegram: { keyboardMode: "invalid" },
      }).success,
    ).toBe(false)
  })
})

describe("sendCardStepSchema Telegram wiring", () => {
  it("keeps Telegram options only at the card level", () => {
    const input = {
      ...sendCardStepDefaultFn(),
      title: "Hello",
      image: {
        ...sendImageStepDefaultFn(),
        url: "https://example.com/image.png",
        telegram: { keyboardMode: "reply" },
      },
      telegram: telegramFixture,
    }

    const parsed = sendCardStepSchema.parse(input)

    expect(parsed.telegram).toEqual(telegramFixture)
    expect(parsed.image).not.toHaveProperty("buttons")
    expect(parsed.image).not.toHaveProperty("telegram")
  })
})

describe("legacy step defaults", () => {
  it.each(stepCases)("keeps $name free of Telegram options", ({
    legacyDefault,
  }) => {
    expect(legacyDefault).not.toHaveProperty("telegram")
  })
})

describe("buttonStepSchema Telegram wiring", () => {
  it("round-trips Telegram button appearance", () => {
    const input = {
      id: "1",
      label: "Continue",
      buttonType: null,
      beforeStep: null,
      steps: [],
      telegram: telegramButtonFixture,
    }

    expect(buttonStepSchema.parse(input)).toEqual(input)
  })
})
