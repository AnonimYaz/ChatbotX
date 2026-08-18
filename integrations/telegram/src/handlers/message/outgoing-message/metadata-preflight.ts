import { isProxy } from "node:util/types"
import {
  telegramButtonAppearanceSchema,
  telegramMessageOptionsSchema,
} from "@chatbotx.io/flow-config"
import { z } from "zod"
import type { TelegramButtonAppearance } from "./send-button"
import { inspectTelegramButtonAppearance } from "./send-button"
import {
  inspectTelegramOptions,
  type TelegramOutgoingOptions,
} from "./telegram-options"

type Carrier = object

const MAX_OUTBOUND_METADATA_CARRIERS = 2048
const MAX_MANUAL_METADATA_ENVELOPE_BYTES = 64 * 1024

const manualTelegramMetadataEnvelopeCarrierSchema = z.strictObject({
  root: telegramMessageOptionsSchema,
  buttons: z
    .array(telegramButtonAppearanceSchema)
    .max(MAX_OUTBOUND_METADATA_CARRIERS),
})

const manualTelegramMetadataEnvelopeSchema =
  manualTelegramMetadataEnvelopeCarrierSchema.extend({
    cards: z.array(z.never()).length(0),
  })

const flowTelegramMessageCarrierSchema = z.strictObject({
  id: z.string(),
  telegram: telegramMessageOptionsSchema.optional(),
})
const flowTelegramButtonCarrierSchema = z.strictObject({
  id: z.string(),
  telegram: telegramButtonAppearanceSchema.optional(),
})
const flowTelegramCardCarrierSchema = flowTelegramMessageCarrierSchema.extend({
  buttons: z
    .array(flowTelegramButtonCarrierSchema)
    .max(MAX_OUTBOUND_METADATA_CARRIERS),
})
const flowTelegramMetadataEnvelopeSchema = z.strictObject({
  root: flowTelegramMessageCarrierSchema,
  buttons: z
    .array(flowTelegramButtonCarrierSchema)
    .max(MAX_OUTBOUND_METADATA_CARRIERS),
  cards: z
    .array(flowTelegramCardCarrierSchema)
    .max(MAX_OUTBOUND_METADATA_CARRIERS),
})

const manualTelegramMetadataEnvelopeProvenance = Symbol(
  "manualTelegramMetadataEnvelopeProvenance",
)

type CanonicalManualTelegramMetadataEnvelope = z.infer<
  typeof manualTelegramMetadataEnvelopeSchema
> & {
  [manualTelegramMetadataEnvelopeProvenance]: true
}

type CanonicalFlowTelegramMetadataEnvelope = z.infer<
  typeof flowTelegramMetadataEnvelopeSchema
> & {
  [manualTelegramMetadataEnvelopeProvenance]: true
}

type ReadonlyIdentityLookup<Value> = Readonly<{
  get: (carrier: Carrier) => Value | undefined
}>

export type TelegramOutboundMetadataPlan = Readonly<{
  appearances: ReadonlyIdentityLookup<TelegramButtonAppearance>
  options: ReadonlyIdentityLookup<TelegramOutgoingOptions>
}>

type MutablePlan = {
  appearanceValues: WeakMap<Carrier, TelegramButtonAppearance>
  optionValues: WeakMap<Carrier, TelegramOutgoingOptions>
  output: TelegramOutboundMetadataPlan
}

const createReadonlyIdentityLookup = <Value>(
  values: WeakMap<Carrier, Value>,
): ReadonlyIdentityLookup<Value> =>
  Object.freeze({ get: (carrier: Carrier) => values.get(carrier) })

const createPlan = (): MutablePlan => {
  const appearanceValues = new WeakMap<Carrier, TelegramButtonAppearance>()
  const optionValues = new WeakMap<Carrier, TelegramOutgoingOptions>()
  return {
    appearanceValues,
    optionValues,
    output: Object.freeze({
      appearances: createReadonlyIdentityLookup(appearanceValues),
      options: createReadonlyIdentityLookup(optionValues),
    }),
  }
}

const freezeCanonicalTree = <Value>(
  value: Value,
  seen = new WeakSet<object>(),
): Value => {
  if (typeof value !== "object" || value === null || seen.has(value)) {
    return value
  }

  seen.add(value)
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (descriptor && "value" in descriptor) {
      freezeCanonicalTree(descriptor.value, seen)
    }
  }
  return Object.freeze(value)
}

const parseTelegramMetadataEnvelope = <T>(
  envelope: unknown,
  schema: z.ZodType<T>,
): (T & { [manualTelegramMetadataEnvelopeProvenance]: true }) | undefined => {
  if (
    typeof envelope !== "string" ||
    new TextEncoder().encode(envelope).byteLength >
      MAX_MANUAL_METADATA_ENVELOPE_BYTES
  ) {
    return
  }

  const parsedEnvelope = schema.safeParse(JSON.parse(envelope))
  if (!parsedEnvelope.success) {
    return
  }

  Object.defineProperty(
    parsedEnvelope.data,
    manualTelegramMetadataEnvelopeProvenance,
    { value: true },
  )
  return freezeCanonicalTree(
    parsedEnvelope.data as T & {
      [manualTelegramMetadataEnvelopeProvenance]: true
    },
  )
}

const parseManualTelegramMetadataEnvelope = (
  envelope: unknown,
): CanonicalManualTelegramMetadataEnvelope | undefined =>
  parseTelegramMetadataEnvelope(envelope, manualTelegramMetadataEnvelopeSchema)

const parseFlowTelegramMetadataEnvelope = (
  envelope: unknown,
): CanonicalFlowTelegramMetadataEnvelope | undefined =>
  parseTelegramMetadataEnvelope(envelope, flowTelegramMetadataEnvelopeSchema)

const hasManualTelegramMetadataEnvelopeProvenance = (
  envelope:
    | CanonicalFlowTelegramMetadataEnvelope
    | CanonicalManualTelegramMetadataEnvelope,
) =>
  Object.getOwnPropertyDescriptor(
    envelope,
    manualTelegramMetadataEnvelopeProvenance,
  )?.value === true

const readOwnDataProperty = (
  value: unknown,
  key: string,
): { present: boolean; value?: unknown } | undefined => {
  if (typeof value !== "object" || value === null || isProxy(value)) {
    return
  }
  const descriptor = Object.getOwnPropertyDescriptor(value, key)
  if (!descriptor) {
    return { present: false }
  }
  if (!(descriptor.enumerable && "value" in descriptor)) {
    return
  }
  return { present: true, value: descriptor.value }
}

const visitArray = (
  value: unknown,
  visit: (entry: unknown) => void,
): boolean => {
  if (!Array.isArray(value) || isProxy(value)) {
    return false
  }
  if (value.length > MAX_OUTBOUND_METADATA_CARRIERS) {
    return false
  }
  for (let index = 0; index < value.length; index += 1) {
    const entry = readOwnDataProperty(value, String(index))
    if (!entry?.present) {
      return false
    }
    visit(entry.value)
  }
  return true
}

const ownString = (carrier: unknown, key: string): string | undefined => {
  const property = readOwnDataProperty(carrier, key)
  return property?.present && typeof property.value === "string"
    ? property.value
    : undefined
}

export const preflightManualTelegramMetadata = (input: {
  contentAttributes: unknown
  quickReplies?: readonly unknown[]
  telegramMetadataEnvelope?: string
  text: string
}): TelegramOutboundMetadataPlan | null => {
  try {
    const parsedEnvelope = parseManualTelegramMetadataEnvelope(
      input.telegramMetadataEnvelope,
    )
    if (
      !(
        parsedEnvelope &&
        hasManualTelegramMetadataEnvelopeProvenance(parsedEnvelope)
      )
    ) {
      return null
    }

    const quickReplies = input.quickReplies ?? []
    if (parsedEnvelope.buttons.length !== quickReplies.length) {
      return null
    }
    if (
      typeof input.contentAttributes !== "object" ||
      input.contentAttributes === null
    ) {
      return null
    }

    const optionsResult = inspectTelegramOptions(
      { telegram: parsedEnvelope.root },
      input.text,
    )
    if (optionsResult.state !== "valid") {
      return null
    }

    const plan = createPlan()
    plan.optionValues.set(
      input.contentAttributes,
      freezeCanonicalTree(optionsResult.value),
    )

    for (const [index, button] of quickReplies.entries()) {
      if (typeof button !== "object" || button === null) {
        return null
      }
      const appearanceResult = inspectTelegramButtonAppearance({
        telegram: parsedEnvelope.buttons[index],
      })
      if (appearanceResult.state !== "valid") {
        return null
      }
      plan.appearanceValues.set(
        button,
        freezeCanonicalTree(appearanceResult.value),
      )
    }

    return plan.output
  } catch {
    return null
  }
}

export const preflightFlowTelegramMetadata = (input: {
  quickReplies?: readonly unknown[]
  step: unknown
  telegramMetadataEnvelope?: string
}): TelegramOutboundMetadataPlan | null => {
  try {
    const parsedEnvelope = parseFlowTelegramMetadataEnvelope(
      input.telegramMetadataEnvelope,
    )
    if (
      !(
        parsedEnvelope &&
        hasManualTelegramMetadataEnvelopeProvenance(parsedEnvelope)
      )
    ) {
      return null
    }

    const step = input.step
    if (typeof step !== "object" || step === null || isProxy(step)) {
      return null
    }
    if (ownString(step, "id") !== parsedEnvelope.root.id) {
      return null
    }

    const stepButtons: object[] = []
    const stepButtonsProperty = readOwnDataProperty(step, "buttons")
    if (!stepButtonsProperty) {
      return null
    }
    if (
      stepButtonsProperty.present &&
      stepButtonsProperty.value !== undefined &&
      !visitArray(stepButtonsProperty.value, (button) => {
        if (typeof button === "object" && button !== null) {
          stepButtons.push(button)
        }
      })
    ) {
      return null
    }

    const quickReplies: object[] = []
    if (
      input.quickReplies !== undefined &&
      !visitArray(input.quickReplies, (button) => {
        if (typeof button === "object" && button !== null) {
          quickReplies.push(button)
        }
      })
    ) {
      return null
    }
    const rootButtons = [...stepButtons, ...quickReplies]
    if (
      rootButtons.length !== parsedEnvelope.buttons.length ||
      rootButtons.length !== stepButtons.length + quickReplies.length
    ) {
      return null
    }

    const text = ownString(step, "text") ?? ownString(step, "message")
    const rootOptions = inspectTelegramOptions(parsedEnvelope.root, text)
    if (rootOptions.state === "invalid") {
      return null
    }

    const cards: object[] = []
    const cardsProperty = readOwnDataProperty(step, "cards")
    if (!cardsProperty) {
      return null
    }
    if (
      cardsProperty.present &&
      cardsProperty.value !== undefined &&
      !visitArray(cardsProperty.value, (card) => {
        if (typeof card === "object" && card !== null && !isProxy(card)) {
          cards.push(card)
        }
      })
    ) {
      return null
    }
    if (cards.length !== parsedEnvelope.cards.length) {
      return null
    }

    const plan = createPlan()
    if (rootOptions.state === "valid") {
      plan.optionValues.set(step, freezeCanonicalTree(rootOptions.value))
    }

    for (const [index, button] of rootButtons.entries()) {
      const envelopeButton = parsedEnvelope.buttons[index]
      if (!envelopeButton || ownString(button, "id") !== envelopeButton.id) {
        return null
      }
      const appearance = inspectTelegramButtonAppearance(envelopeButton)
      if (appearance.state === "invalid") {
        return null
      }
      if (appearance.state === "valid") {
        plan.appearanceValues.set(button, freezeCanonicalTree(appearance.value))
      }
    }

    for (const [cardIndex, card] of cards.entries()) {
      const envelopeCard = parsedEnvelope.cards[cardIndex]
      if (!envelopeCard) {
        return null
      }
      if (ownString(card, "id") !== envelopeCard.id) {
        return null
      }
      const cardText = [ownString(card, "title"), ownString(card, "subtitle")]
        .filter((value): value is string => Boolean(value))
        .join("\n")
      const cardOptions = inspectTelegramOptions(envelopeCard, cardText)
      if (cardOptions.state === "invalid") {
        return null
      }
      if (cardOptions.state === "valid") {
        plan.optionValues.set(card, freezeCanonicalTree(cardOptions.value))
      }

      const cardButtons: object[] = []
      const cardButtonsProperty = readOwnDataProperty(card, "buttons")
      if (!cardButtonsProperty) {
        return null
      }
      if (
        cardButtonsProperty.present &&
        cardButtonsProperty.value !== undefined &&
        !visitArray(cardButtonsProperty.value, (button) => {
          if (typeof button === "object" && button !== null) {
            cardButtons.push(button)
          }
        })
      ) {
        return null
      }
      if (cardButtons.length !== envelopeCard.buttons.length) {
        return null
      }
      for (const [buttonIndex, button] of cardButtons.entries()) {
        const envelopeButton = envelopeCard.buttons[buttonIndex]
        if (!envelopeButton || ownString(button, "id") !== envelopeButton.id) {
          return null
        }
        const appearance = inspectTelegramButtonAppearance(envelopeButton)
        if (appearance.state === "invalid") {
          return null
        }
        if (appearance.state === "valid") {
          plan.appearanceValues.set(
            button,
            freezeCanonicalTree(appearance.value),
          )
        }
      }
    }

    return plan.output
  } catch {
    return null
  }
}
