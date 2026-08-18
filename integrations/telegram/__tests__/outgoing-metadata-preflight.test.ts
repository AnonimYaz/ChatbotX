import { describe, expect, test } from "vitest"

import { preflightFlowTelegramMetadata } from "../src/handlers/message/outgoing-message/metadata-preflight"
import {
  canonicalizeTelegramMetadata,
  MAX_TELEGRAM_PREFLIGHT_DEPTH,
  MAX_TELEGRAM_PREFLIGHT_NODES,
  MAX_TELEGRAM_PREFLIGHT_PROPERTIES,
  MAX_TELEGRAM_PREFLIGHT_STRING_LENGTH,
  MAX_TELEGRAM_PREFLIGHT_TOTAL_STRING_LENGTH,
} from "../src/handlers/message/outgoing-message/telegram-options"

const nestedToDepth = (depth: number): Record<string, unknown> => {
  const root: Record<string, unknown> = {}
  let current = root
  for (let index = 0; index < depth; index += 1) {
    const child: Record<string, unknown> = {}
    current.child = child
    current = child
  }
  return root
}

describe("Telegram outgoing metadata preflight limits", () => {
  test("accepts the exact node maximum and rejects maximum plus one", () => {
    const exact = {
      nodes: Array.from(
        { length: MAX_TELEGRAM_PREFLIGHT_NODES - 2 },
        () => ({}),
      ),
    }
    const over = {
      nodes: Array.from(
        { length: MAX_TELEGRAM_PREFLIGHT_NODES - 1 },
        () => ({}),
      ),
    }

    expect(canonicalizeTelegramMetadata(exact)).toEqual(exact)
    expect(canonicalizeTelegramMetadata(over)).toBeUndefined()
  })

  test("accepts the exact property maximum and rejects maximum plus one", () => {
    const exact = Object.create(null) as Record<string, unknown>
    const over = Object.create(null) as Record<string, unknown>
    for (
      let index = 0;
      index <= MAX_TELEGRAM_PREFLIGHT_PROPERTIES;
      index += 1
    ) {
      if (index < MAX_TELEGRAM_PREFLIGHT_PROPERTIES) {
        exact[`key${index}`] = null
      }
      over[`key${index}`] = null
    }

    expect(canonicalizeTelegramMetadata(exact)).toEqual(exact)
    expect(canonicalizeTelegramMetadata(over)).toBeUndefined()
  })

  test("accepts exact depth and string budgets and rejects each plus one", () => {
    expect(
      canonicalizeTelegramMetadata(nestedToDepth(MAX_TELEGRAM_PREFLIGHT_DEPTH)),
    ).toBeDefined()
    expect(
      canonicalizeTelegramMetadata(
        nestedToDepth(MAX_TELEGRAM_PREFLIGHT_DEPTH + 1),
      ),
    ).toBeUndefined()

    expect(
      canonicalizeTelegramMetadata({
        value: "x".repeat(MAX_TELEGRAM_PREFLIGHT_STRING_LENGTH),
      }),
    ).toBeDefined()
    expect(
      canonicalizeTelegramMetadata({
        value: "x".repeat(MAX_TELEGRAM_PREFLIGHT_STRING_LENGTH + 1),
      }),
    ).toBeUndefined()

    const exactTotal = Array.from(
      {
        length:
          MAX_TELEGRAM_PREFLIGHT_TOTAL_STRING_LENGTH /
          MAX_TELEGRAM_PREFLIGHT_STRING_LENGTH,
      },
      () => "x".repeat(MAX_TELEGRAM_PREFLIGHT_STRING_LENGTH),
    )
    expect(canonicalizeTelegramMetadata({ exactTotal })).toBeDefined()
    expect(
      canonicalizeTelegramMetadata({ exactTotal, extra: "x" }),
    ).toBeUndefined()
  })

  test("rejects dangerous and inherited keys and copies only the enumerable JSON shape", () => {
    for (const key of ["__proto__", "constructor", "prototype"]) {
      const value = Object.create(null) as Record<string, unknown>
      Object.defineProperty(value, key, { enumerable: true, value: true })
      expect(canonicalizeTelegramMetadata(value)).toBeUndefined()
    }

    const inherited = Object.create({ inherited: true })
    inherited.safe = true
    expect(canonicalizeTelegramMetadata(inherited)).toBeUndefined()

    const hidden = { safe: true }
    Object.defineProperty(hidden, "hidden", { value: true })
    expect(canonicalizeTelegramMetadata(hidden)).toEqual({ safe: true })
    expect(
      canonicalizeTelegramMetadata({ safe: true, [Symbol("hidden")]: true }),
    ).toEqual({ safe: true })

    const arrayWithHidden = [true]
    Object.defineProperty(arrayWithHidden, "hidden", { value: true })
    expect(canonicalizeTelegramMetadata({ arrayWithHidden })).toEqual({
      arrayWithHidden: [true],
    })
    expect(
      canonicalizeTelegramMetadata({ values: [true, Symbol("hidden")] }),
    ).toBeUndefined()

    const arrayWithSymbol = [true]
    Object.defineProperty(arrayWithSymbol, Symbol("hidden"), { value: true })
    expect(canonicalizeTelegramMetadata({ arrayWithSymbol })).toEqual({
      arrayWithSymbol: [true],
    })
  })

  test("rejects proxies before invoking enumeration or descriptor traps", () => {
    let trapCalls = 0
    const value = new Proxy(
      { safe: true },
      {
        getOwnPropertyDescriptor: () => {
          trapCalls += 1
          throw new Error("must not run")
        },
        ownKeys: () => {
          trapCalls += 1
          throw new Error("must not run")
        },
      },
    )

    expect(canonicalizeTelegramMetadata(value)).toBeUndefined()
    expect(trapCalls).toBe(0)
  })
})

describe("Telegram flow metadata carrier matching", () => {
  const envelope = (input: {
    buttons?: { id: string }[]
    cards?: { buttons: { id: string }[]; id: string }[]
    rootId?: string
  }) =>
    JSON.stringify({
      root: { id: input.rootId ?? "step-1" },
      buttons: input.buttons ?? [],
      cards: input.cards ?? [],
    })

  test("rejects sparse carrier arrays by their actual length", () => {
    const sparseButtons = new Array(1)

    expect(
      preflightFlowTelegramMetadata({
        step: { id: "step-1", stepType: "sendText", buttons: sparseButtons },
        telegramMetadataEnvelope: envelope({ buttons: [] }),
      }),
    ).toBeNull()
  })

  test.each([
    [
      "non-object root button",
      { id: "step-1", stepType: "sendText", buttons: [null] },
      envelope({ buttons: [] }),
    ],
    [
      "proxy card",
      {
        id: "step-1",
        stepType: "sendCarousel",
        buttons: [],
        cards: [new Proxy({ id: "card-1", buttons: [] }, {})],
      },
      envelope({ cards: [] }),
    ],
  ])("rejects a %s instead of shrinking the carrier count", (_label, step, telegramMetadataEnvelope) => {
    expect(
      preflightFlowTelegramMetadata({ step, telegramMetadataEnvelope }),
    ).toBeNull()
  })

  test("rejects duplicate carrier object identities operation-wide", () => {
    const repeated = { id: "button-1" }

    expect(
      preflightFlowTelegramMetadata({
        step: {
          id: "step-1",
          stepType: "sendText",
          buttons: [repeated, repeated],
        },
        telegramMetadataEnvelope: envelope({
          buttons: [{ id: "button-1" }, { id: "button-1" }],
        }),
      }),
    ).toBeNull()
  })

  test.each([
    [
      "root buttons",
      {
        step: {
          id: "step-1",
          stepType: "sendText",
          buttons: [{ id: "duplicate" }, { id: "duplicate" }],
        },
        telegramMetadataEnvelope: envelope({
          buttons: [{ id: "duplicate" }, { id: "duplicate" }],
        }),
      },
    ],
    [
      "quick replies",
      {
        step: { id: "step-1", stepType: "sendText", buttons: [] },
        quickReplies: [{ id: "duplicate" }, { id: "duplicate" }],
        telegramMetadataEnvelope: envelope({
          buttons: [{ id: "duplicate" }, { id: "duplicate" }],
        }),
      },
    ],
    [
      "cards",
      {
        step: {
          id: "step-1",
          stepType: "sendCarousel",
          buttons: [],
          cards: [
            { id: "duplicate", buttons: [] },
            { id: "duplicate", buttons: [] },
          ],
        },
        telegramMetadataEnvelope: envelope({
          cards: [
            { id: "duplicate", buttons: [] },
            { id: "duplicate", buttons: [] },
          ],
        }),
      },
    ],
    [
      "card buttons",
      {
        step: {
          id: "step-1",
          stepType: "sendCarousel",
          buttons: [],
          cards: [
            {
              id: "card-1",
              buttons: [{ id: "duplicate" }, { id: "duplicate" }],
            },
          ],
        },
        telegramMetadataEnvelope: envelope({
          cards: [
            {
              id: "card-1",
              buttons: [{ id: "duplicate" }, { id: "duplicate" }],
            },
          ],
        }),
      },
    ],
  ])("rejects duplicate positional IDs across %s", (_label, input) => {
    expect(preflightFlowTelegramMetadata(input)).toBeNull()
  })
})
