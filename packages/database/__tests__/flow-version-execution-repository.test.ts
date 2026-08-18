import { afterEach, describe, expect, test, vi } from "vitest"
import {
  getFlowStepTelegramMetadataEnvelope,
  loadFlowVersionForExecution,
  MAX_FLOW_NODES_JSON_BYTES,
  MAX_TELEGRAM_METADATA_ENVELOPE_BYTES,
  parseFlowNodesText,
} from "../src/repositories/flow-version"

const BYTE_LIMIT_ERROR_PATTERN = /byte limit/i
const VALID_JSON_ERROR_PATTERN = /valid JSON/i

const makeButton = (
  id: string,
  telegram?: Record<string, unknown>,
): Record<string, unknown> => ({
  id,
  label: id,
  buttonType: null,
  beforeStep: null,
  steps: [],
  ...(telegram === undefined ? {} : { telegram }),
})

const makeFlow = (
  steps: Record<string, unknown>[],
  quickReplies: Record<string, unknown>[] = [],
) => [
  {
    id: "node-1",
    type: "sendMessage",
    position: { x: 0, y: 0 },
    measured: { width: 288, height: 100 },
    futureNodeField: { retained: true },
    data: {
      name: "Send Message",
      isStartNode: true,
      futureDataField: "compatible",
      details: {
        beforeStep: {
          id: "choose-1",
          stepType: "chooseChannel",
          channel: "omnichannel",
        },
        steps,
        quickReplies,
      },
    },
  },
]

const loadFlowVersion = async (raw: string) => {
  const chain = {
    from: vi.fn(),
    limit: vi.fn().mockResolvedValue([
      {
        id: "flow-version-1",
        flowId: "flow-1",
        workspaceId: "workspace-1",
        edges: [],
        nodesText: raw,
      },
    ]),
    where: vi.fn(),
  }
  chain.from.mockReturnValue(chain)
  chain.where.mockReturnValue(chain)
  const client = { select: vi.fn().mockReturnValue(chain) }

  const loaded = await loadFlowVersionForExecution({
    client: client as never,
    flowId: "flow-1",
    flowVersionId: "flow-version-1",
    workspaceId: "workspace-1",
  })
  if (!loaded.flowVersion) {
    throw new Error("expected a loaded flow version")
  }
  return loaded.flowVersion
}

const parseEnvelopeForStep = async (
  raw: string,
  stepIndex = 0,
): Promise<Record<string, unknown> | undefined> => {
  const flowVersion = await loadFlowVersion(raw)
  const node = flowVersion.nodes[0] as {
    data: { details: { steps: object[] } }
  }
  const envelope = getFlowStepTelegramMetadataEnvelope(
    flowVersion,
    node.data.details.steps[stepIndex],
  )
  return envelope ? JSON.parse(envelope) : undefined
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("flow-version JSONB text ingress", () => {
  test("rejects an oversized UTF-8 payload before JSON.parse", () => {
    const parse = vi.spyOn(JSON, "parse")
    const oversized = `["${"é".repeat(MAX_FLOW_NODES_JSON_BYTES)}"]`.replace(
      "\u0010",
      "",
    )

    expect(() => parseFlowNodesText(oversized)).toThrow(
      BYTE_LIMIT_ERROR_PATTERN,
    )
    expect(parse).not.toHaveBeenCalled()
  })

  test("rejects malformed JSON", () => {
    expect(() => parseFlowNodesText('[{"id":"node-1"}')).toThrow(
      VALID_JSON_ERROR_PATTERN,
    )
  })

  test("creates a raw complete-tree envelope for valid root, card, and button metadata", async () => {
    const step = {
      id: "carousel-1",
      stepType: "sendCarousel",
      layout: "horizontal",
      telegram: { protectContent: true },
      buttons: [makeButton("root-button", { style: "primary" })],
      cards: [
        {
          id: "card-1",
          stepType: "sendCard",
          title: "Card",
          telegram: { disableNotification: true },
          buttons: [
            makeButton("card-button-1", {
              iconCustomEmojiId: "5368324170671202286",
              style: "success",
            }),
          ],
        },
      ],
    }
    const quickReplies = [makeButton("quick-1", { style: "danger" })]

    const flowVersion = await loadFlowVersion(
      JSON.stringify(makeFlow([step], quickReplies)),
    )
    const parsedNode = flowVersion.nodes[0] as unknown as {
      futureNodeField: { retained: boolean }
      data: {
        futureDataField: string
        details: { steps: object[] }
      }
    }
    const envelopeText = getFlowStepTelegramMetadataEnvelope(
      flowVersion,
      parsedNode.data.details.steps[0],
    )

    expect(typeof envelopeText).toBe("string")
    expect(Buffer.byteLength(envelopeText ?? "", "utf8")).toBeLessThan(
      Buffer.byteLength(JSON.stringify(makeFlow([step], quickReplies)), "utf8"),
    )
    expect(JSON.parse(envelopeText ?? "null")).toEqual({
      root: { id: "carousel-1", telegram: { protectContent: true } },
      buttons: [{ id: "root-button", telegram: { style: "primary" } }],
      cards: [
        {
          id: "card-1",
          telegram: { disableNotification: true },
          buttons: [
            {
              id: "card-button-1",
              telegram: {
                iconCustomEmojiId: "5368324170671202286",
                style: "success",
              },
            },
          ],
        },
      ],
    })
    expect(parsedNode.futureNodeField).toEqual({ retained: true })
    expect(parsedNode.data.futureDataField).toBe("compatible")
  })

  test("makes only the invalid operation legacy when one nested child is invalid", async () => {
    const validStep = {
      id: "valid-1",
      stepType: "sendText",
      text: "Valid",
      buttons: [],
      telegram: { protectContent: true },
    }
    const invalidStep = {
      id: "invalid-1",
      stepType: "sendCarousel",
      layout: "horizontal",
      cards: [
        {
          id: "card-1",
          stepType: "sendCard",
          title: "Card",
          buttons: [makeButton("bad-button-1", { style: "sparkly" })],
        },
      ],
    }
    const flowVersion = await loadFlowVersion(
      JSON.stringify(makeFlow([validStep, invalidStep])),
    )
    const node = flowVersion.nodes[0] as {
      data: { details: { steps: object[] } }
    }

    expect(
      getFlowStepTelegramMetadataEnvelope(
        flowVersion,
        node.data.details.steps[0],
      ),
    ).toBeTypeOf("string")
    expect(
      getFlowStepTelegramMetadataEnvelope(
        flowVersion,
        node.data.details.steps[1],
      ),
    ).toBeUndefined()
  })

  test("omits an operation envelope that exceeds the 64 KiB construction cap", async () => {
    const step = {
      id: "large-1",
      stepType: "sendText",
      text: "Large",
      buttons: [],
      telegram: { html: "x".repeat(MAX_TELEGRAM_METADATA_ENVELOPE_BYTES) },
    }

    expect(
      await parseEnvelopeForStep(JSON.stringify(makeFlow([step]))),
    ).toBeUndefined()
  })

  test("does not enrich a direct flow object without repository provenance", () => {
    const directFlowVersion = { nodes: makeFlow([]) }

    expect(
      getFlowStepTelegramMetadataEnvelope(directFlowVersion as never, {}),
    ).toBeUndefined()
  })

  test("cannot carry hidden or symbol metadata across the JSON boundary", async () => {
    const step = {
      id: "text-1",
      stepType: "sendText",
      text: "Hello",
      buttons: [],
      telegram: { protectContent: true },
    }
    Object.defineProperty(step, "hidden", {
      enumerable: false,
      value: { telegram: { protectContent: "invalid" } },
    })
    Object.defineProperty(step, Symbol("hidden"), {
      enumerable: true,
      value: { telegram: { protectContent: "invalid" } },
    })

    expect(
      await parseEnvelopeForStep(JSON.stringify(makeFlow([step]))),
    ).toEqual({
      root: { id: "text-1", telegram: { protectContent: true } },
      buttons: [],
      cards: [],
    })
  })

  test("does not expose a mutable metadata map from the exported parser", () => {
    const parsed = parseFlowNodesText(
      JSON.stringify(
        makeFlow([
          {
            id: "text-1",
            stepType: "sendText",
            text: "Hello",
            buttons: [],
            telegram: { protectContent: true },
          },
        ]),
      ),
    ) as unknown as Record<string, unknown>

    expect(parsed.telegramMetadataByStep).toBeUndefined()
  })

  test("keeps loaded-flow provenance off every discoverable property", async () => {
    const flowVersion = await loadFlowVersion(
      JSON.stringify(
        makeFlow([
          {
            id: "text-1",
            stepType: "sendText",
            text: "Hello",
            buttons: [],
            telegram: { protectContent: true },
          },
        ]),
      ),
    )

    expect(Object.getOwnPropertySymbols(flowVersion)).toEqual([])
  })

  test("cannot forge provenance by copying every flow property", async () => {
    const flowVersion = await loadFlowVersion(
      JSON.stringify(
        makeFlow([
          {
            id: "text-1",
            stepType: "sendText",
            text: "Hello",
            buttons: [],
            telegram: { protectContent: true },
          },
        ]),
      ),
    )
    const step = (
      flowVersion.nodes[0] as { data: { details: { steps: object[] } } }
    ).data.details.steps[0]
    const copiedFlow = Object.defineProperties(
      {},
      Object.getOwnPropertyDescriptors(flowVersion),
    )

    expect(
      getFlowStepTelegramMetadataEnvelope(copiedFlow, step),
    ).toBeUndefined()
  })

  test("cannot forge or erase provenance through casted set and delete", async () => {
    const flowVersion = await loadFlowVersion(
      JSON.stringify(
        makeFlow([
          {
            id: "text-1",
            stepType: "sendText",
            text: "Hello",
            buttons: [],
            telegram: { protectContent: true },
          },
        ]),
      ),
    )
    const step = (
      flowVersion.nodes[0] as { data: { details: { steps: object[] } } }
    ).data.details.steps[0]
    const genuineEnvelope = getFlowStepTelegramMetadataEnvelope(
      flowVersion,
      step,
    )
    const arbitraryStep = {}

    for (const symbol of Object.getOwnPropertySymbols(flowVersion)) {
      const leaked = (flowVersion as Record<symbol, unknown>)[
        symbol
      ] as Partial<WeakMap<object, string>>
      leaked.set?.(arbitraryStep, "forged")
      leaked.delete?.(step)
    }

    expect(
      getFlowStepTelegramMetadataEnvelope(flowVersion, arbitraryStep),
    ).toBeUndefined()
    expect(getFlowStepTelegramMetadataEnvelope(flowVersion, step)).toBe(
      genuineEnvelope,
    )
  })

  test("binds envelopes to the exact loaded flow and parsed step identities", async () => {
    const raw = JSON.stringify(
      makeFlow([
        {
          id: "text-1",
          stepType: "sendText",
          text: "Hello",
          buttons: [],
          telegram: { protectContent: true },
        },
      ]),
    )
    const firstFlow = await loadFlowVersion(raw)
    const secondFlow = await loadFlowVersion(raw)
    const firstStep = (
      firstFlow.nodes[0] as { data: { details: { steps: object[] } } }
    ).data.details.steps[0]
    const secondStep = (
      secondFlow.nodes[0] as { data: { details: { steps: object[] } } }
    ).data.details.steps[0]

    expect(
      getFlowStepTelegramMetadataEnvelope(firstFlow, firstStep),
    ).toBeTypeOf("string")
    expect(
      getFlowStepTelegramMetadataEnvelope(firstFlow, secondStep),
    ).toBeUndefined()
    expect(
      getFlowStepTelegramMetadataEnvelope(secondFlow, firstStep),
    ).toBeUndefined()
    expect(getFlowStepTelegramMetadataEnvelope({}, firstStep)).toBeUndefined()
  })

  test("attaches node quick replies only to the same reverse Telegram carrier envelope", async () => {
    const quickReplies = [makeButton("quick-1", { style: "danger" })]
    const flowVersion = await loadFlowVersion(
      JSON.stringify(
        makeFlow(
          [
            {
              id: "text-1",
              stepType: "sendText",
              text: "Earlier metadata remains valid",
              buttons: [],
              telegram: { protectContent: true },
            },
            {
              id: "image-1",
              stepType: "sendImage",
              mode: "url",
              url: "https://example.com/image.png",
              buttons: [],
              telegram: { disableNotification: true },
            },
          ],
          quickReplies,
        ),
      ),
    )
    const steps = (
      flowVersion.nodes[0] as { data: { details: { steps: object[] } } }
    ).data.details.steps
    const earlierEnvelope = JSON.parse(
      getFlowStepTelegramMetadataEnvelope(flowVersion, steps[0]) ?? "null",
    )
    const reverseCarrierEnvelope = JSON.parse(
      getFlowStepTelegramMetadataEnvelope(flowVersion, steps[1]) ?? "null",
    )

    expect(earlierEnvelope).toEqual({
      root: { id: "text-1", telegram: { protectContent: true } },
      buttons: [],
      cards: [],
    })
    expect(reverseCarrierEnvelope).toEqual({
      root: {
        id: "image-1",
        telegram: { disableNotification: true },
      },
      buttons: [{ id: "quick-1", telegram: { style: "danger" } }],
      cards: [],
    })
  })
})
