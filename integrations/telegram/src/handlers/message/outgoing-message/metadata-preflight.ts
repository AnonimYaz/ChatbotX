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

const manualTelegramMetadataEnvelopeSchema = z.strictObject({
  root: telegramMessageOptionsSchema,
  buttons: z
    .array(telegramButtonAppearanceSchema)
    .max(MAX_OUTBOUND_METADATA_CARRIERS),
  cards: z.array(z.never()).length(0),
})

const manualTelegramMetadataEnvelopeProvenance = Symbol(
  "manualTelegramMetadataEnvelopeProvenance",
)

type CanonicalManualTelegramMetadataEnvelope = z.infer<
  typeof manualTelegramMetadataEnvelopeSchema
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
  carriers: number
  optionValues: WeakMap<Carrier, TelegramOutgoingOptions>
  output: TelegramOutboundMetadataPlan
  valid: boolean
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
    carriers: 0,
    optionValues,
    output: Object.freeze({
      appearances: createReadonlyIdentityLookup(appearanceValues),
      options: createReadonlyIdentityLookup(optionValues),
    }),
    valid: true,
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

const parseManualTelegramMetadataEnvelope = (
  envelope: unknown,
): CanonicalManualTelegramMetadataEnvelope | undefined => {
  if (
    typeof envelope !== "string" ||
    new TextEncoder().encode(envelope).byteLength >
      MAX_MANUAL_METADATA_ENVELOPE_BYTES
  ) {
    return
  }

  const parsedEnvelope = manualTelegramMetadataEnvelopeSchema.safeParse(
    JSON.parse(envelope),
  )
  if (!parsedEnvelope.success) {
    return
  }

  Object.defineProperty(
    parsedEnvelope.data,
    manualTelegramMetadataEnvelopeProvenance,
    { value: true },
  )
  return freezeCanonicalTree(
    parsedEnvelope.data as CanonicalManualTelegramMetadataEnvelope,
  )
}

const hasManualTelegramMetadataEnvelopeProvenance = (
  envelope: CanonicalManualTelegramMetadataEnvelope,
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

const visitCarrier = (plan: MutablePlan): boolean => {
  plan.carriers += 1
  if (plan.carriers > MAX_OUTBOUND_METADATA_CARRIERS) {
    plan.valid = false
  }
  return plan.valid
}

const preflightOptions = (
  plan: MutablePlan,
  carrier: unknown,
  text?: string,
): void => {
  if (!(plan.valid && visitCarrier(plan))) {
    return
  }
  if (carrier === undefined || carrier === null) {
    return
  }
  const result = inspectTelegramOptions(carrier, text)
  if (result.state === "invalid") {
    plan.valid = false
  } else if (result.state === "valid") {
    plan.optionValues.set(carrier as Carrier, result.value)
  }
}

const preflightButton = (plan: MutablePlan, button: unknown): void => {
  if (!(plan.valid && visitCarrier(plan))) {
    return
  }
  const result = inspectTelegramButtonAppearance(button)
  if (result.state === "invalid") {
    plan.valid = false
  } else if (result.state === "valid") {
    plan.appearanceValues.set(button as Carrier, result.value)
  }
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

const preflightButtonsProperty = (
  plan: MutablePlan,
  carrier: unknown,
): void => {
  const property = readOwnDataProperty(carrier, "buttons")
  if (!property) {
    plan.valid = false
    return
  }
  if (!property.present || property.value === undefined) {
    return
  }
  if (!visitArray(property.value, (button) => preflightButton(plan, button))) {
    plan.valid = false
  }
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
}): TelegramOutboundMetadataPlan | null => {
  const plan = createPlan()
  try {
    const step = input.step
    if (typeof step !== "object" || step === null || isProxy(step)) {
      return null
    }
    const text = ownString(step, "text") ?? ownString(step, "message")
    preflightOptions(plan, step, text)
    preflightButtonsProperty(plan, step)
    if (
      input.quickReplies !== undefined &&
      !visitArray(input.quickReplies, (button) => preflightButton(plan, button))
    ) {
      plan.valid = false
    }

    const cards = readOwnDataProperty(step, "cards")
    if (!cards) {
      plan.valid = false
    } else if (
      cards.present &&
      cards.value !== undefined &&
      !visitArray(cards.value, (card) => {
        if (typeof card !== "object" || card === null || isProxy(card)) {
          plan.valid = false
          return
        }
        const cardText = [ownString(card, "title"), ownString(card, "subtitle")]
          .filter((value): value is string => Boolean(value))
          .join("\n")
        preflightOptions(plan, card, cardText)
        preflightButtonsProperty(plan, card)
      })
    ) {
      plan.valid = false
    }
  } catch {
    plan.valid = false
  }
  return plan.valid ? plan.output : null
}
