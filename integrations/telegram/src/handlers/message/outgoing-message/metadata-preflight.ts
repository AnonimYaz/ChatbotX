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

const ownString = (carrier: unknown, key: string): string | undefined => {
  const property = readOwnDataProperty(carrier, key)
  return property?.present && typeof property.value === "string"
    ? property.value
    : undefined
}

const readCarrierArray = (value: unknown): object[] | undefined => {
  if (
    !Array.isArray(value) ||
    isProxy(value) ||
    value.length > MAX_OUTBOUND_METADATA_CARRIERS
  ) {
    return
  }

  const carriers: object[] = []
  for (let index = 0; index < value.length; index += 1) {
    const entry = readOwnDataProperty(value, String(index))
    if (
      !entry?.present ||
      typeof entry.value !== "object" ||
      entry.value === null ||
      isProxy(entry.value)
    ) {
      return
    }
    carriers.push(entry.value)
  }
  return carriers
}

const readOptionalCarrierArray = (
  carrier: object,
  key: string,
): object[] | undefined => {
  const property = readOwnDataProperty(carrier, key)
  if (!property) {
    return
  }
  if (!property.present || property.value === undefined) {
    return []
  }
  return readCarrierArray(property.value)
}

const registerCarrier = (props: {
  carrier: object
  expectedId: string
  identities: WeakSet<object>
  ids: Set<string>
}): boolean => {
  const id = ownString(props.carrier, "id")
  if (
    id !== props.expectedId ||
    props.identities.has(props.carrier) ||
    props.ids.has(id)
  ) {
    return false
  }
  props.identities.add(props.carrier)
  props.ids.add(id)
  return true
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

    const quickReplies =
      input.quickReplies === undefined
        ? []
        : readCarrierArray(input.quickReplies)
    if (
      !quickReplies ||
      parsedEnvelope.buttons.length !== quickReplies.length
    ) {
      return null
    }
    if (
      typeof input.contentAttributes !== "object" ||
      input.contentAttributes === null ||
      isProxy(input.contentAttributes)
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

    const identities = new WeakSet<object>()
    const ids = new Set<string>()
    if (
      !registerCarrier({
        carrier: step,
        expectedId: parsedEnvelope.root.id,
        identities,
        ids,
      })
    ) {
      return null
    }

    const stepButtons = readOptionalCarrierArray(step, "buttons")
    const quickReplies =
      input.quickReplies === undefined
        ? []
        : readCarrierArray(input.quickReplies)
    if (!(stepButtons && quickReplies)) {
      return null
    }

    const rootButtons = [...stepButtons, ...quickReplies]
    if (rootButtons.length !== parsedEnvelope.buttons.length) {
      return null
    }
    for (const [index, button] of rootButtons.entries()) {
      const envelopeButton = parsedEnvelope.buttons[index]
      if (!envelopeButton) {
        return null
      }
      if (
        !registerCarrier({
          carrier: button,
          expectedId: envelopeButton.id,
          identities,
          ids,
        })
      ) {
        return null
      }
    }

    const cards = readOptionalCarrierArray(step, "cards")
    if (!cards || cards.length !== parsedEnvelope.cards.length) {
      return null
    }

    const cardButtonsByCard = new WeakMap<object, object[]>()
    for (const [cardIndex, card] of cards.entries()) {
      const envelopeCard = parsedEnvelope.cards[cardIndex]
      if (!envelopeCard) {
        return null
      }
      if (
        !registerCarrier({
          carrier: card,
          expectedId: envelopeCard.id,
          identities,
          ids,
        })
      ) {
        return null
      }

      const cardButtons = readOptionalCarrierArray(card, "buttons")
      if (!cardButtons || cardButtons.length !== envelopeCard.buttons.length) {
        return null
      }
      for (const [buttonIndex, button] of cardButtons.entries()) {
        const envelopeButton = envelopeCard.buttons[buttonIndex]
        if (!envelopeButton) {
          return null
        }
        if (
          !registerCarrier({
            carrier: button,
            expectedId: envelopeButton.id,
            identities,
            ids,
          })
        ) {
          return null
        }
      }
      cardButtonsByCard.set(card, cardButtons)
    }

    const text = ownString(step, "text") ?? ownString(step, "message")
    const rootOptions = inspectTelegramOptions(parsedEnvelope.root, text)
    if (rootOptions.state === "invalid") {
      return null
    }

    const plan = createPlan()
    if (rootOptions.state === "valid") {
      plan.optionValues.set(step, freezeCanonicalTree(rootOptions.value))
    }

    for (const [index, button] of rootButtons.entries()) {
      const envelopeButton = parsedEnvelope.buttons[index]
      if (!envelopeButton) {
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
      const cardButtons = cardButtonsByCard.get(card)
      if (!(envelopeCard && cardButtons)) {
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

      for (const [buttonIndex, button] of cardButtons.entries()) {
        const envelopeButton = envelopeCard.buttons[buttonIndex]
        if (!envelopeButton) {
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
