import { z } from "zod"

export const TELEGRAM_MESSAGE_MAX_TEXT_UTF16_CODE_UNITS = 4096
export const TELEGRAM_CAPTION_MAX_TEXT_UTF16_CODE_UNITS = 1024
export const TELEGRAM_URL_MAX_LENGTH = 2048
export const TELEGRAM_MESSAGE_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS = 16_384
export const TELEGRAM_CAPTION_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS = 4096
export const TELEGRAM_MESSAGE_MAX_ENTITIES = 4096
export const TELEGRAM_CAPTION_MAX_ENTITIES = 1024

const nonBlankStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "String must contain at least one non-whitespace character",
  })
const nonBlankTextSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Text must contain at least one non-whitespace character",
  })
const safeIntegerSchema = z
  .number()
  .int()
  .min(Number.MIN_SAFE_INTEGER)
  .max(Number.MAX_SAFE_INTEGER)

const createUtf16LengthGateSchema = (maximum: number) =>
  z.string().transform((value, ctx) => {
    if (value.length > maximum) {
      ctx.addIssue({
        code: "too_big",
        inclusive: true,
        maximum,
        origin: "string",
      })
      return z.NEVER
    }
    return value
  })

const createBoundedNonBlankTextSchema = (maximum: number) =>
  createUtf16LengthGateSchema(maximum).pipe(nonBlankTextSchema)

const telegramMessageTextSchema = createBoundedNonBlankTextSchema(
  TELEGRAM_MESSAGE_MAX_TEXT_UTF16_CODE_UNITS,
)
const telegramCaptionTextSchema = createBoundedNonBlankTextSchema(
  TELEGRAM_CAPTION_MAX_TEXT_UTF16_CODE_UNITS,
)
const telegramMessageFormattedSourceSchema = createBoundedNonBlankTextSchema(
  TELEGRAM_MESSAGE_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS,
)
const telegramCaptionFormattedSourceSchema = createBoundedNonBlankTextSchema(
  TELEGRAM_CAPTION_MAX_FORMATTED_SOURCE_UTF16_CODE_UNITS,
)

const canonicalizeBoundedPlainDenseArray = (
  value: unknown,
  maximum: number,
): unknown[] | undefined => {
  try {
    if (
      !Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Array.prototype
    ) {
      return
    }

    const ownKeys = Reflect.ownKeys(value)
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length")
    if (
      !(lengthDescriptor && "value" in lengthDescriptor) ||
      typeof lengthDescriptor.value !== "number" ||
      !Number.isSafeInteger(lengthDescriptor.value) ||
      lengthDescriptor.value < 0 ||
      lengthDescriptor.value > maximum
    ) {
      return
    }

    const length = lengthDescriptor.value
    if (ownKeys.length !== length + 1) {
      return
    }

    const expectedKeys = new Set<PropertyKey>(["length"])
    for (let index = 0; index < length; index += 1) {
      expectedKeys.add(String(index))
    }
    for (const key of ownKeys) {
      if (!expectedKeys.delete(key)) {
        return
      }
    }
    if (expectedKeys.size > 0) {
      return
    }

    const canonical = new Array<unknown>(length)
    for (let index = 0; index < length; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
      if (!(descriptor && "value" in descriptor)) {
        return
      }
      canonical[index] = descriptor.value
    }

    return canonical
  } catch {
    return
  }
}

const createBoundedPlainDenseArraySchema = <ElementSchema extends z.ZodType>(
  elementSchema: ElementSchema,
  maximum: number,
) =>
  z
    .unknown()
    .transform((value, ctx) => {
      const canonical = canonicalizeBoundedPlainDenseArray(value, maximum)
      if (canonical === undefined) {
        ctx.addIssue({
          code: "custom",
          message: `Array must be plain, dense, and contain at most ${maximum} items`,
        })
        return z.NEVER
      }
      return canonical
    })
    .pipe(z.array(elementSchema).max(maximum))

const safeTelegramUrlProtocols = new Set(["http:", "https:", "tg:"])

const hasSafeTelegramUrlProtocol = (value: string): boolean => {
  try {
    return safeTelegramUrlProtocols.has(new URL(value).protocol)
  } catch {
    return false
  }
}

const boundedTelegramUrlSchema = z
  .string()
  .max(TELEGRAM_URL_MAX_LENGTH)
  .pipe(z.url())

const safeTelegramUrlSchema = boundedTelegramUrlSchema.refine(
  hasSafeTelegramUrlProtocol,
  {
    message: "URL must use the http, https, or tg protocol",
  },
)

const TELEGRAM_SIGNED_64_BIT_MAX_DECIMAL = "9223372036854775807"

export const telegramCustomEmojiIdSchema = createUtf16LengthGateSchema(
  TELEGRAM_SIGNED_64_BIT_MAX_DECIMAL.length,
).pipe(
  z
    .string()
    .regex(/^[1-9][0-9]*$/)
    .refine(
      (value) =>
        value.length < TELEGRAM_SIGNED_64_BIT_MAX_DECIMAL.length ||
        value <= TELEGRAM_SIGNED_64_BIT_MAX_DECIMAL,
      {
        message: "Custom emoji ID must fit in a positive signed 64-bit integer",
      },
    ),
)

export const telegramMessageEntityTypes = z.enum([
  "mention",
  "hashtag",
  "cashtag",
  "bot_command",
  "url",
  "email",
  "phone_number",
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "spoiler",
  "blockquote",
  "expandable_blockquote",
  "code",
  "pre",
  "text_link",
  "text_mention",
  "custom_emoji",
  "date_time",
])
export type TelegramMessageEntityType = z.infer<
  typeof telegramMessageEntityTypes
>

export const telegramUserSchema = z.strictObject({
  id: safeIntegerSchema.positive().max(2 ** 52 - 1),
  isBot: z.boolean(),
  firstName: nonBlankStringSchema,
  lastName: nonBlankStringSchema.optional(),
  username: nonBlankStringSchema.optional(),
  languageCode: nonBlankStringSchema.optional(),
  isPremium: z.boolean().optional(),
  addedToAttachmentMenu: z.boolean().optional(),
  canJoinGroups: z.boolean().optional(),
  canReadAllGroupMessages: z.boolean().optional(),
  supportsGuestQueries: z.boolean().optional(),
  supportsInlineQueries: z.boolean().optional(),
  canConnectToBusiness: z.boolean().optional(),
  hasMainWebApp: z.boolean().optional(),
  hasTopicsEnabled: z.boolean().optional(),
  allowsUsersToCreateTopics: z.boolean().optional(),
  canManageBots: z.boolean().optional(),
  supportsJoinRequestQueries: z.boolean().optional(),
})
export type TelegramUser = z.infer<typeof telegramUserSchema>

const telegramMessageEntityRangeShape = {
  offset: safeIntegerSchema.nonnegative(),
  length: safeIntegerSchema.positive(),
}

const exactTelegramMessageEntitySchema = <
  const Type extends TelegramMessageEntityType,
>(
  type: Type,
) =>
  z.strictObject({
    type: z.literal(type),
    ...telegramMessageEntityRangeShape,
  })

export const telegramMessageEntitySchema = z.discriminatedUnion("type", [
  exactTelegramMessageEntitySchema("mention"),
  exactTelegramMessageEntitySchema("hashtag"),
  exactTelegramMessageEntitySchema("cashtag"),
  exactTelegramMessageEntitySchema("bot_command"),
  exactTelegramMessageEntitySchema("url"),
  exactTelegramMessageEntitySchema("email"),
  exactTelegramMessageEntitySchema("phone_number"),
  exactTelegramMessageEntitySchema("bold"),
  exactTelegramMessageEntitySchema("italic"),
  exactTelegramMessageEntitySchema("underline"),
  exactTelegramMessageEntitySchema("strikethrough"),
  exactTelegramMessageEntitySchema("spoiler"),
  exactTelegramMessageEntitySchema("blockquote"),
  exactTelegramMessageEntitySchema("expandable_blockquote"),
  exactTelegramMessageEntitySchema("code"),
  z.strictObject({
    type: z.literal("pre"),
    ...telegramMessageEntityRangeShape,
    language: nonBlankStringSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("text_link"),
    ...telegramMessageEntityRangeShape,
    url: safeTelegramUrlSchema,
  }),
  z.strictObject({
    type: z.literal("text_mention"),
    ...telegramMessageEntityRangeShape,
    user: telegramUserSchema,
  }),
  z.strictObject({
    type: z.literal("custom_emoji"),
    ...telegramMessageEntityRangeShape,
    customEmojiId: telegramCustomEmojiIdSchema,
  }),
  z.strictObject({
    type: z.literal("date_time"),
    ...telegramMessageEntityRangeShape,
    unixTime: safeIntegerSchema,
    dateTimeFormat: nonBlankStringSchema.optional(),
  }),
])
export type TelegramMessageEntity = z.infer<typeof telegramMessageEntitySchema>

const telegramEntityTypeNames = new Set<string>(
  telegramMessageEntityTypes.options,
)
const telegramFormattingEntityTypes = new Set<string>([
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "spoiler",
])
const telegramExclusiveEntityTypes = new Set<string>(["pre", "code"])

const telegramMessageEntitiesSchema = createBoundedPlainDenseArraySchema(
  telegramMessageEntitySchema,
  TELEGRAM_MESSAGE_MAX_ENTITIES,
)
const telegramCaptionEntitiesSchema = createBoundedPlainDenseArraySchema(
  telegramMessageEntitySchema,
  TELEGRAM_CAPTION_MAX_ENTITIES,
)

type TelegramEntityRange = Pick<TelegramMessageEntity, "offset" | "length">

const isHighSurrogate = (codeUnit: number): boolean =>
  codeUnit >= 0xd8_00 && codeUnit <= 0xdb_ff

const isLowSurrogate = (codeUnit: number): boolean =>
  codeUnit >= 0xdc_00 && codeUnit <= 0xdf_ff

const isUtf16CodePointBoundary = (text: string, index: number): boolean =>
  index === 0 ||
  index === text.length ||
  !(
    isHighSurrogate(text.charCodeAt(index - 1)) &&
    isLowSurrogate(text.charCodeAt(index))
  )

export const validateTelegramEntityRanges = (
  text: string,
  entities: readonly TelegramEntityRange[],
): boolean => {
  const ranges: { end: number; offset: number }[] = []

  for (const entity of entities) {
    const candidate: unknown = entity
    if (candidate === null || typeof candidate !== "object") {
      return false
    }

    const { length, offset } = candidate as Partial<TelegramEntityRange>
    if (typeof offset !== "number" || typeof length !== "number") {
      return false
    }

    const end = offset + length

    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(length) ||
      length <= 0 ||
      !Number.isSafeInteger(end) ||
      end > text.length ||
      !isUtf16CodePointBoundary(text, offset) ||
      !isUtf16CodePointBoundary(text, end)
    ) {
      return false
    }

    ranges.push({ end, offset })
  }

  ranges.sort(
    (left, right) => left.offset - right.offset || right.end - left.end,
  )

  const containingEnds: number[] = []
  for (const { end, offset } of ranges) {
    while (containingEnds.length > 0) {
      const containingEnd = containingEnds.at(-1)
      if (containingEnd === undefined || offset < containingEnd) {
        break
      }
      containingEnds.pop()
    }

    const containingEnd = containingEnds.at(-1)
    if (containingEnd !== undefined && end > containingEnd) {
      return false
    }
    containingEnds.push(end)
  }

  return true
}

type TelegramEntityNestingKind = "exclusive" | "formatting" | "nonFormatting"

type TelegramEntityNestingRange = {
  end: number
  kind: TelegramEntityNestingKind
  offset: number
}

const getTelegramEntityNestingKind = (
  type: unknown,
): TelegramEntityNestingKind | undefined => {
  if (typeof type !== "string" || !telegramEntityTypeNames.has(type)) {
    return
  }
  if (telegramFormattingEntityTypes.has(type)) {
    return "formatting"
  }
  if (telegramExclusiveEntityTypes.has(type)) {
    return "exclusive"
  }
  return "nonFormatting"
}

export const validateTelegramEntityNesting = (
  entities: readonly TelegramMessageEntity[],
): boolean => {
  try {
    const ranges: TelegramEntityNestingRange[] = []

    for (const entity of entities) {
      const candidate: unknown = entity
      if (candidate === null || typeof candidate !== "object") {
        return false
      }

      const { length, offset, type } =
        candidate as Partial<TelegramMessageEntity>
      if (typeof offset !== "number" || typeof length !== "number") {
        return false
      }

      const end = offset + length
      const kind = getTelegramEntityNestingKind(type)
      if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        !Number.isSafeInteger(length) ||
        length <= 0 ||
        !Number.isSafeInteger(end) ||
        kind === undefined
      ) {
        return false
      }

      ranges.push({ end, kind, offset })
    }

    ranges.sort(
      (left, right) => left.offset - right.offset || right.end - left.end,
    )

    const activeRanges: TelegramEntityNestingRange[] = []
    let activeExclusiveCount = 0
    let activeNonFormattingCount = 0

    for (const range of ranges) {
      while (activeRanges.length > 0) {
        const activeRange = activeRanges.at(-1)
        if (activeRange === undefined || range.offset < activeRange.end) {
          break
        }

        activeRanges.pop()
        if (activeRange.kind === "exclusive") {
          activeExclusiveCount -= 1
        } else if (activeRange.kind === "nonFormatting") {
          activeNonFormattingCount -= 1
        }
      }

      const containingRange = activeRanges.at(-1)
      if (containingRange !== undefined && range.end > containingRange.end) {
        return false
      }

      if (
        (range.kind === "exclusive" && activeRanges.length > 0) ||
        (range.kind !== "exclusive" && activeExclusiveCount > 0) ||
        (range.kind === "nonFormatting" && activeNonFormattingCount > 0)
      ) {
        return false
      }

      activeRanges.push(range)
      if (range.kind === "exclusive") {
        activeExclusiveCount += 1
      } else if (range.kind === "nonFormatting") {
        activeNonFormattingCount += 1
      }
    }

    return true
  } catch {
    return false
  }
}

export const telegramMessageBlockSchema = z
  .strictObject({
    text: telegramMessageTextSchema,
    entities: telegramMessageEntitiesSchema,
  })
  .superRefine((block, ctx) => {
    if (!validateTelegramEntityRanges(block.text, block.entities)) {
      ctx.addIssue({
        code: "custom",
        message: "Entity ranges must fit within the block text",
        path: ["entities"],
      })
    }
    if (!validateTelegramEntityNesting(block.entities)) {
      ctx.addIssue({
        code: "custom",
        message: "Entity types must follow Telegram nesting rules",
        path: ["entities"],
      })
    }
  })
export type TelegramMessageBlock = z.infer<typeof telegramMessageBlockSchema>

export const TELEGRAM_RICH_MESSAGE_MAX_BLOCKS = 500
export const TELEGRAM_RICH_MESSAGE_MAX_MEDIA = 50
export const TELEGRAM_RICH_MESSAGE_MAX_MEDIA_ID_LENGTH = 64
export const TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH = 16
export const TELEGRAM_RICH_MESSAGE_MAX_TABLE_COLUMNS = 20
export const TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS = 32_768

const telegramRichTextTypes = [
  "bold",
  "italic",
  "underline",
  "strikethrough",
  "spoiler",
  "date_time",
  "text_mention",
  "subscript",
  "superscript",
  "marked",
  "code",
  "custom_emoji",
  "mathematical_expression",
  "url",
  "email_address",
  "phone_number",
  "bank_card_number",
  "mention",
  "hashtag",
  "cashtag",
  "bot_command",
  "anchor",
  "anchor_link",
  "reference",
  "reference_link",
] as const

type TelegramRawUser = {
  id: number
  is_bot: boolean
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
  is_premium?: true
  added_to_attachment_menu?: true
  can_join_groups?: boolean
  can_read_all_group_messages?: boolean
  supports_guest_queries?: boolean
  supports_inline_queries?: boolean
  can_connect_to_business?: true
  has_main_web_app?: true
  has_topics_enabled?: boolean
  allows_users_to_create_topics?: boolean
  can_manage_bots?: boolean
  supports_join_request_queries?: boolean
}

interface TelegramRichTextWithText<Type extends string> {
  text: TelegramRichText
  type: Type
}

type TelegramRichTextObject =
  | TelegramRichTextWithText<"bold">
  | TelegramRichTextWithText<"italic">
  | TelegramRichTextWithText<"underline">
  | TelegramRichTextWithText<"strikethrough">
  | TelegramRichTextWithText<"spoiler">
  | (TelegramRichTextWithText<"date_time"> & {
      unix_time: number
      date_time_format: string
    })
  | (TelegramRichTextWithText<"text_mention"> & { user: TelegramRawUser })
  | TelegramRichTextWithText<"subscript">
  | TelegramRichTextWithText<"superscript">
  | TelegramRichTextWithText<"marked">
  | TelegramRichTextWithText<"code">
  | {
      type: "custom_emoji"
      custom_emoji_id: string
      alternative_text: string
    }
  | { type: "mathematical_expression"; expression: string }
  | (TelegramRichTextWithText<"url"> & { url: string })
  | (TelegramRichTextWithText<"email_address"> & { email_address: string })
  | (TelegramRichTextWithText<"phone_number"> & { phone_number: string })
  | (TelegramRichTextWithText<"bank_card_number"> & {
      bank_card_number: string
    })
  | (TelegramRichTextWithText<"mention"> & { username: string })
  | (TelegramRichTextWithText<"hashtag"> & { hashtag: string })
  | (TelegramRichTextWithText<"cashtag"> & { cashtag: string })
  | (TelegramRichTextWithText<"bot_command"> & { bot_command: string })
  | { type: "anchor"; name: string }
  | (TelegramRichTextWithText<"anchor_link"> & { anchor_name: string })
  | (TelegramRichTextWithText<"reference"> & { name: string })
  | (TelegramRichTextWithText<"reference_link"> & {
      reference_name: string
    })

export type TelegramRichText =
  | string
  | [TelegramRichText, ...TelegramRichText[]]
  | TelegramRichTextObject

export const telegramRichBlockTypes = z.enum([
  "paragraph",
  "heading",
  "pre",
  "footer",
  "divider",
  "mathematical_expression",
  "anchor",
  "list",
  "blockquote",
  "pullquote",
  "collage",
  "slideshow",
  "table",
  "details",
  "map",
  "animation",
  "audio",
  "photo",
  "video",
  "voice_note",
  "thinking",
])
export type TelegramRichBlockType = z.infer<typeof telegramRichBlockTypes>

type TelegramJsonValue =
  | null
  | boolean
  | number
  | string
  | TelegramJsonValue[]
  | { [key: string]: TelegramJsonValue }

type TelegramJsonPath = (number | string)[]

type TelegramJsonViolation = {
  message: string
  path: TelegramJsonPath
}

type TelegramJsonCanonicalDestination =
  | { array: TelegramJsonValue[]; index: number }
  | { key: string; object: Record<string, TelegramJsonValue> }

type TelegramJsonCanonicalizationEntry = {
  depth: number
  destination?: TelegramJsonCanonicalDestination
  path: TelegramJsonPath
  value: unknown
}

type TelegramJsonCanonicalizationResult =
  | { value: TelegramJsonValue }
  | { violation: TelegramJsonViolation }

const TELEGRAM_JSON_MAX_DEPTH = 64
const TELEGRAM_JSON_MAX_NODES = 50_000
const TELEGRAM_JSON_MAX_PROPERTIES = 100_000
const TELEGRAM_JSON_MAX_STRING_CODE_POINTS = 1_000_000

const dangerousTelegramJsonKeys = new Set([
  "__proto__",
  "prototype",
  "constructor",
])

const jsonCompatibilityMessage =
  "Rich Message extension fields must contain only JSON-compatible values"

const addUnicodeCodePointsUpToLimit = (
  value: string,
  initialCount: number,
  limit: number,
): number => {
  let count = initialCount

  for (let index = 0; index < value.length; index += 1) {
    if (
      isHighSurrogate(value.charCodeAt(index)) &&
      isLowSurrogate(value.charCodeAt(index + 1))
    ) {
      index += 1
    }

    count += 1
    if (count > limit) {
      return count
    }
  }

  return count
}

type TelegramRichTextCanonicalDestination =
  | { array: TelegramRichText[]; index: number }
  | { key: string; object: Record<string, unknown> }

type TelegramRichTextCanonicalizationEntry = {
  depth: number
  destination?: TelegramRichTextCanonicalDestination
  path: TelegramJsonPath
  value: unknown
}

type TelegramRichTextCanonicalizationResult =
  | { value: TelegramRichText }
  | { violation: TelegramJsonViolation }

const richTextStructureMessage =
  "RichText must contain only strings, non-empty arrays, or official RichText objects"

type TelegramRichTextFieldKind =
  | "dateTimeFormat"
  | "integer"
  | "rawUser"
  | "richText"
  | "string"

type TelegramRichTextDescriptor = readonly (readonly [
  string,
  TelegramRichTextFieldKind,
])[]

const telegramRichTextDescriptors: Record<
  (typeof telegramRichTextTypes)[number],
  TelegramRichTextDescriptor
> = {
  bold: [["text", "richText"]],
  italic: [["text", "richText"]],
  underline: [["text", "richText"]],
  strikethrough: [["text", "richText"]],
  spoiler: [["text", "richText"]],
  date_time: [
    ["text", "richText"],
    ["unix_time", "integer"],
    ["date_time_format", "dateTimeFormat"],
  ],
  text_mention: [
    ["text", "richText"],
    ["user", "rawUser"],
  ],
  subscript: [["text", "richText"]],
  superscript: [["text", "richText"]],
  marked: [["text", "richText"]],
  code: [["text", "richText"]],
  custom_emoji: [
    ["custom_emoji_id", "string"],
    ["alternative_text", "string"],
  ],
  mathematical_expression: [["expression", "string"]],
  url: [
    ["text", "richText"],
    ["url", "string"],
  ],
  email_address: [
    ["text", "richText"],
    ["email_address", "string"],
  ],
  phone_number: [
    ["text", "richText"],
    ["phone_number", "string"],
  ],
  bank_card_number: [
    ["text", "richText"],
    ["bank_card_number", "string"],
  ],
  mention: [
    ["text", "richText"],
    ["username", "string"],
  ],
  hashtag: [
    ["text", "richText"],
    ["hashtag", "string"],
  ],
  cashtag: [
    ["text", "richText"],
    ["cashtag", "string"],
  ],
  bot_command: [
    ["text", "richText"],
    ["bot_command", "string"],
  ],
  anchor: [["name", "string"]],
  anchor_link: [
    ["text", "richText"],
    ["anchor_name", "string"],
  ],
  reference: [
    ["text", "richText"],
    ["name", "string"],
  ],
  reference_link: [
    ["text", "richText"],
    ["reference_name", "string"],
  ],
}

const telegramDateTimeFormatSchema = z.string().regex(/^(?:r|w?[dD]?[tT]?)$/)

const rawTelegramUserFields: Record<
  keyof TelegramRawUser,
  { kind: "boolean" | "id" | "string" | "true"; optional: boolean }
> = {
  id: { kind: "id", optional: false },
  is_bot: { kind: "boolean", optional: false },
  first_name: { kind: "string", optional: false },
  last_name: { kind: "string", optional: true },
  username: { kind: "string", optional: true },
  language_code: { kind: "string", optional: true },
  is_premium: { kind: "true", optional: true },
  added_to_attachment_menu: { kind: "true", optional: true },
  can_join_groups: { kind: "boolean", optional: true },
  can_read_all_group_messages: { kind: "boolean", optional: true },
  supports_guest_queries: { kind: "boolean", optional: true },
  supports_inline_queries: { kind: "boolean", optional: true },
  can_connect_to_business: { kind: "true", optional: true },
  has_main_web_app: { kind: "true", optional: true },
  has_topics_enabled: { kind: "boolean", optional: true },
  allows_users_to_create_topics: { kind: "boolean", optional: true },
  can_manage_bots: { kind: "boolean", optional: true },
  supports_join_request_queries: { kind: "boolean", optional: true },
}

type TelegramRichTextWorkState = {
  containerCount: number
  propertyCount: number
  textCodePoints: number
}

const partitionTelegramOwnKeys = (value: object) => {
  const stringKeys: string[] = []
  const symbolKeys: symbol[] = []

  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "string") {
      stringKeys.push(key)
    } else {
      symbolKeys.push(key)
    }
  }

  return { stringKeys, symbolKeys }
}

const chargeTelegramRichTextString = (
  value: string,
  work: TelegramRichTextWorkState,
): boolean => {
  work.textCodePoints = addUnicodeCodePointsUpToLimit(
    value,
    work.textCodePoints,
    TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
  )
  return work.textCodePoints <= TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS
}

const canonicalizeRawTelegramUser = (
  value: unknown,
  work: TelegramRichTextWorkState,
): TelegramRawUser | undefined => {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  ) {
    return
  }

  work.containerCount += 1
  if (work.containerCount > TELEGRAM_JSON_MAX_NODES) {
    return
  }

  const { stringKeys, symbolKeys } = partitionTelegramOwnKeys(value)
  work.propertyCount += stringKeys.length + symbolKeys.length
  if (
    work.propertyCount > TELEGRAM_JSON_MAX_PROPERTIES ||
    symbolKeys.length > 0
  ) {
    return
  }

  const allowedNames = new Set(Object.keys(rawTelegramUserFields))
  if (stringKeys.some((name) => !allowedNames.has(name))) {
    return
  }

  const descriptors = new Map<string, PropertyDescriptor>()
  for (const name of stringKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, name)
    if (!descriptor) {
      return
    }
    descriptors.set(name, descriptor)
  }

  const canonical: Record<string, unknown> = {}
  for (const [name, field] of Object.entries(rawTelegramUserFields)) {
    const descriptor = descriptors.get(name)
    if (!descriptor) {
      if (field.optional) {
        continue
      }
      return
    }
    if (!(descriptor.enumerable && "value" in descriptor)) {
      return
    }

    const fieldValue = descriptor.value
    const valid =
      (field.kind === "boolean" && typeof fieldValue === "boolean") ||
      (field.kind === "true" && fieldValue === true) ||
      (field.kind === "string" &&
        typeof fieldValue === "string" &&
        fieldValue.trim().length > 0) ||
      (field.kind === "id" &&
        typeof fieldValue === "number" &&
        Number.isSafeInteger(fieldValue) &&
        fieldValue > 0 &&
        fieldValue <= 2 ** 52 - 1)
    if (!valid) {
      return
    }
    if (
      field.kind === "string" &&
      !chargeTelegramRichTextString(fieldValue as string, work)
    ) {
      return
    }
    canonical[name] = fieldValue
  }

  return canonical as TelegramRawUser
}

const canonicalizeTelegramRichTextScalar = (
  kind: Exclude<TelegramRichTextFieldKind, "richText">,
  value: unknown,
  work: TelegramRichTextWorkState,
): unknown | undefined => {
  if (kind === "string") {
    return typeof value === "string" ? value : undefined
  }
  if (kind === "integer") {
    return typeof value === "number" && Number.isInteger(value)
      ? value
      : undefined
  }
  if (kind === "dateTimeFormat") {
    return telegramDateTimeFormatSchema.safeParse(value).success
      ? value
      : undefined
  }
  return canonicalizeRawTelegramUser(value, work)
}

const canonicalizeTelegramRichText = (
  root: unknown,
): TelegramRichTextCanonicalizationResult => {
  let canonicalRoot: TelegramRichText | undefined
  const work: TelegramRichTextWorkState = {
    containerCount: 0,
    propertyCount: 0,
    textCodePoints: 0,
  }
  const entries: TelegramRichTextCanonicalizationEntry[] = [
    { depth: 0, path: [], value: root },
  ]

  const assignCanonicalValue = (
    entry: TelegramRichTextCanonicalizationEntry,
    value: TelegramRichText,
  ): void => {
    const { destination } = entry
    if (!destination) {
      canonicalRoot = value
      return
    }

    if ("array" in destination) {
      destination.array[destination.index] = value
      return
    }

    destination.object[destination.key] = value
  }

  try {
    while (entries.length > 0) {
      const entry = entries.pop()
      if (!entry) {
        break
      }

      if (typeof entry.value === "string") {
        if (!chargeTelegramRichTextString(entry.value, work)) {
          return {
            violation: {
              message: `RichText supports at most ${TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS} cumulative Unicode code points`,
              path: entry.path,
            },
          }
        }
        assignCanonicalValue(entry, entry.value)
        continue
      }

      if (entry.value === null || typeof entry.value !== "object") {
        return {
          violation: { message: richTextStructureMessage, path: entry.path },
        }
      }

      const depth = entry.depth + 1
      if (depth > TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH) {
        return {
          violation: {
            message: `RichText supports at most ${TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH} levels of nesting`,
            path: entry.path,
          },
        }
      }

      work.containerCount += 1
      if (work.containerCount > TELEGRAM_JSON_MAX_NODES) {
        return {
          violation: {
            message: `RichText supports at most ${TELEGRAM_JSON_MAX_NODES} array or wrapper nodes`,
            path: entry.path,
          },
        }
      }

      if (Array.isArray(entry.value)) {
        if (Object.getPrototypeOf(entry.value) !== Array.prototype) {
          return {
            violation: { message: richTextStructureMessage, path: entry.path },
          }
        }

        const lengthDescriptor = Object.getOwnPropertyDescriptor(
          entry.value,
          "length",
        )
        if (
          !(lengthDescriptor && "value" in lengthDescriptor) ||
          typeof lengthDescriptor.value !== "number" ||
          !Number.isInteger(lengthDescriptor.value)
        ) {
          return {
            violation: { message: richTextStructureMessage, path: entry.path },
          }
        }

        const length = lengthDescriptor.value
        if (length < 1 || length > TELEGRAM_JSON_MAX_PROPERTIES) {
          return {
            violation: {
              message: `RichText arrays must contain between 1 and ${TELEGRAM_JSON_MAX_PROPERTIES} items`,
              path: entry.path,
            },
          }
        }

        const { stringKeys, symbolKeys } = partitionTelegramOwnKeys(entry.value)
        let hasLength = false
        let hasInvalidKey = symbolKeys.length > 0
        for (const key of stringKeys) {
          if (key === "length") {
            hasLength = true
            continue
          }
          const index = Number(key)
          if (
            !Number.isSafeInteger(index) ||
            index < 0 ||
            index >= length ||
            String(index) !== key
          ) {
            hasInvalidKey = true
            break
          }
        }
        if (hasInvalidKey || !hasLength || stringKeys.length !== length + 1) {
          return {
            violation: { message: richTextStructureMessage, path: entry.path },
          }
        }

        work.propertyCount += length
        if (work.propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
          return {
            violation: {
              message: `RichText supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} shared properties and array items`,
              path: entry.path,
            },
          }
        }

        const canonicalArray = new Array<TelegramRichText>(length)
        assignCanonicalValue(
          entry,
          canonicalArray as [TelegramRichText, ...TelegramRichText[]],
        )

        for (let index = length - 1; index >= 0; index -= 1) {
          const descriptor = Object.getOwnPropertyDescriptor(
            entry.value,
            String(index),
          )
          if (!(descriptor && "value" in descriptor)) {
            return {
              violation: {
                message: richTextStructureMessage,
                path: [...entry.path, index],
              },
            }
          }
          entries.push({
            depth,
            destination: { array: canonicalArray, index },
            path: [...entry.path, index],
            value: descriptor.value,
          })
        }
        continue
      }

      if (Object.getPrototypeOf(entry.value) !== Object.prototype) {
        return {
          violation: { message: richTextStructureMessage, path: entry.path },
        }
      }

      const { stringKeys: propertyNames, symbolKeys } =
        partitionTelegramOwnKeys(entry.value)
      work.propertyCount += propertyNames.length + symbolKeys.length
      if (work.propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
        return {
          violation: {
            message: `RichText supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} shared properties and array items`,
            path: entry.path,
          },
        }
      }

      const descriptors = new Map<string, PropertyDescriptor | undefined>()
      for (const name of propertyNames) {
        descriptors.set(
          name,
          Object.getOwnPropertyDescriptor(entry.value, name),
        )
      }
      const typeDescriptor = descriptors.get("type")
      if (
        symbolKeys.length > 0 ||
        !(typeDescriptor?.enumerable && "value" in typeDescriptor) ||
        typeof typeDescriptor.value !== "string" ||
        !Object.hasOwn(telegramRichTextDescriptors, typeDescriptor.value)
      ) {
        return {
          violation: { message: richTextStructureMessage, path: entry.path },
        }
      }

      const type =
        typeDescriptor.value as (typeof telegramRichTextTypes)[number]
      const fields = telegramRichTextDescriptors[type]
      if (propertyNames.length !== fields.length + 1) {
        return {
          violation: { message: richTextStructureMessage, path: entry.path },
        }
      }

      const canonicalObject: Record<string, unknown> = { type }
      const recursiveFields: { name: string; value: unknown }[] = []
      for (const [name, kind] of fields) {
        const descriptor = descriptors.get(name)
        if (!(descriptor?.enumerable && "value" in descriptor)) {
          return {
            violation: {
              message: richTextStructureMessage,
              path: [...entry.path, name],
            },
          }
        }
        if (kind === "richText") {
          canonicalObject[name] = ""
          recursiveFields.push({ name, value: descriptor.value })
          continue
        }

        const canonical = canonicalizeTelegramRichTextScalar(
          kind,
          descriptor.value,
          work,
        )
        if (canonical === undefined) {
          return {
            violation: {
              message: richTextStructureMessage,
              path: [...entry.path, name],
            },
          }
        }
        canonicalObject[name] = canonical

        if (
          typeof canonical === "string" &&
          (name === "alternative_text" || name === "expression") &&
          !chargeTelegramRichTextString(canonical, work)
        ) {
          return {
            violation: {
              message: `RichText supports at most ${TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS} cumulative Unicode code points`,
              path: [...entry.path, name],
            },
          }
        }
      }

      assignCanonicalValue(
        entry,
        canonicalObject as unknown as TelegramRichTextObject,
      )
      for (let index = recursiveFields.length - 1; index >= 0; index -= 1) {
        const field = recursiveFields[index]
        if (!field) {
          continue
        }
        entries.push({
          depth,
          destination: { key: field.name, object: canonicalObject },
          path: [...entry.path, field.name],
          value: field.value,
        })
      }
    }
  } catch {
    return {
      violation: { message: richTextStructureMessage, path: [] },
    }
  }

  if (canonicalRoot === undefined) {
    return {
      violation: { message: richTextStructureMessage, path: [] },
    }
  }

  return { value: canonicalRoot }
}

export const telegramRichTextSchema: z.ZodType<TelegramRichText> = z
  .unknown()
  .transform((value, ctx) => {
    const result = canonicalizeTelegramRichText(value)
    if ("violation" in result) {
      ctx.addIssue({
        code: "custom",
        message: result.violation.message,
        path: result.violation.path,
      })
      return z.NEVER
    }
    return result.value
  })

const canonicalizeTelegramJson = (
  root: unknown,
): TelegramJsonCanonicalizationResult => {
  let canonicalRoot: TelegramJsonValue | undefined
  let nodeCount = 0
  let propertyCount = 0
  let stringCodePoints = 0
  const seenObjects = new WeakSet<object>()
  const entries: TelegramJsonCanonicalizationEntry[] = [
    { depth: 0, path: [], value: root },
  ]

  const assignCanonicalValue = (
    entry: TelegramJsonCanonicalizationEntry,
    value: TelegramJsonValue,
  ): void => {
    const { destination } = entry
    if (!destination) {
      canonicalRoot = value
      return
    }
    if ("array" in destination) {
      destination.array[destination.index] = value
      return
    }
    destination.object[destination.key] = value
  }

  try {
    while (entries.length > 0) {
      const entry = entries.pop()
      if (!entry) {
        break
      }

      const { depth, path, value } = entry
      if (depth > TELEGRAM_JSON_MAX_DEPTH) {
        return {
          violation: {
            message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_DEPTH} levels of nesting`,
            path,
          },
        }
      }

      if (value === null || typeof value === "boolean") {
        assignCanonicalValue(entry, value)
        continue
      }

      if (typeof value === "string") {
        stringCodePoints = addUnicodeCodePointsUpToLimit(
          value,
          stringCodePoints,
          TELEGRAM_JSON_MAX_STRING_CODE_POINTS,
        )
        if (stringCodePoints > TELEGRAM_JSON_MAX_STRING_CODE_POINTS) {
          return {
            violation: {
              message: `Rich Message JSON strings support at most ${TELEGRAM_JSON_MAX_STRING_CODE_POINTS} cumulative Unicode code points`,
              path,
            },
          }
        }
        assignCanonicalValue(entry, value)
        continue
      }

      if (typeof value === "number") {
        if (!Number.isFinite(value)) {
          return { violation: { message: jsonCompatibilityMessage, path } }
        }
        assignCanonicalValue(entry, value)
        continue
      }

      if (typeof value !== "object") {
        return { violation: { message: jsonCompatibilityMessage, path } }
      }

      nodeCount += 1
      if (nodeCount > TELEGRAM_JSON_MAX_NODES) {
        return {
          violation: {
            message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_NODES} object or array nodes`,
            path,
          },
        }
      }
      if (seenObjects.has(value)) {
        return {
          violation: {
            message:
              "Rich Message extension fields cannot contain circular values",
            path,
          },
        }
      }
      seenObjects.add(value)

      if (Array.isArray(value)) {
        if (Object.getPrototypeOf(value) !== Array.prototype) {
          return {
            violation: {
              message:
                'Property key "__proto__" is not allowed in Rich Message JSON',
              path: [...path, "__proto__"],
            },
          }
        }

        const ownKeys = Reflect.ownKeys(value)
        const lengthDescriptor = Object.getOwnPropertyDescriptor(
          value,
          "length",
        )
        if (
          !(lengthDescriptor && "value" in lengthDescriptor) ||
          typeof lengthDescriptor.value !== "number" ||
          !Number.isSafeInteger(lengthDescriptor.value) ||
          lengthDescriptor.value < 0
        ) {
          return { violation: { message: jsonCompatibilityMessage, path } }
        }
        const length = lengthDescriptor.value
        if (length > TELEGRAM_JSON_MAX_PROPERTIES) {
          return {
            violation: {
              message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} properties and array elements`,
              path,
            },
          }
        }
        const expectedKeys = new Set<PropertyKey>(["length"])
        for (let index = 0; index < length; index += 1) {
          expectedKeys.add(String(index))
        }
        for (const key of ownKeys) {
          if (!expectedKeys.delete(key)) {
            const keyPath = typeof key === "string" ? [...path, key] : path
            return {
              violation: {
                message:
                  typeof key === "string" && dangerousTelegramJsonKeys.has(key)
                    ? `Property key "${key}" is not allowed in Rich Message JSON`
                    : jsonCompatibilityMessage,
                path: keyPath,
              },
            }
          }
        }
        if (expectedKeys.size > 0) {
          return { violation: { message: jsonCompatibilityMessage, path } }
        }

        propertyCount += length
        if (propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
          return {
            violation: {
              message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} properties and array elements`,
              path,
            },
          }
        }

        const canonicalArray = new Array<TelegramJsonValue>(length)
        assignCanonicalValue(entry, canonicalArray)
        for (let index = length - 1; index >= 0; index -= 1) {
          const descriptor = Object.getOwnPropertyDescriptor(
            value,
            String(index),
          )
          if (!(descriptor && "value" in descriptor)) {
            return {
              violation: {
                message: jsonCompatibilityMessage,
                path: [...path, index],
              },
            }
          }
          entries.push({
            depth: depth + 1,
            destination: { array: canonicalArray, index },
            path: [...path, index],
            value: descriptor.value,
          })
        }
        continue
      }

      const prototype = Object.getPrototypeOf(value)
      if (prototype !== Object.prototype && prototype !== null) {
        return {
          violation: {
            message:
              'Property key "__proto__" is not allowed in Rich Message JSON',
            path: [...path, "__proto__"],
          },
        }
      }

      const ownKeys = Reflect.ownKeys(value)
      if (ownKeys.some((key) => typeof key === "symbol")) {
        return { violation: { message: jsonCompatibilityMessage, path } }
      }
      const keys = (ownKeys as string[]).sort()
      propertyCount += keys.length
      if (propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
        return {
          violation: {
            message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} properties and array elements`,
            path,
          },
        }
      }

      const canonicalObject: Record<string, TelegramJsonValue> = {}
      assignCanonicalValue(entry, canonicalObject)
      for (let index = keys.length - 1; index >= 0; index -= 1) {
        const key = keys[index]
        if (!key) {
          continue
        }
        if (dangerousTelegramJsonKeys.has(key)) {
          return {
            violation: {
              message: `Property key "${key}" is not allowed in Rich Message JSON`,
              path: [...path, key],
            },
          }
        }
        const descriptor = Object.getOwnPropertyDescriptor(value, key)
        if (!(descriptor?.enumerable && "value" in descriptor)) {
          return {
            violation: {
              message: jsonCompatibilityMessage,
              path: [...path, key],
            },
          }
        }
        entries.push({
          depth: depth + 1,
          destination: { key, object: canonicalObject },
          path: [...path, key],
          value: descriptor.value,
        })
      }
    }
  } catch {
    return {
      violation: { message: jsonCompatibilityMessage, path: [] },
    }
  }

  return canonicalRoot === undefined
    ? { violation: { message: jsonCompatibilityMessage, path: [] } }
    : { value: canonicalRoot }
}

const telegramSafeJsonGuardSchema: z.ZodType<unknown> = z
  .unknown()
  .transform((value, ctx) => {
    const result = canonicalizeTelegramJson(value)
    if ("violation" in result) {
      ctx.addIssue({
        code: "custom",
        message: result.violation.message,
        path: result.violation.path,
      })
      return z.NEVER
    }
    return result.value
  })

const telegramJsonValueSchema = z
  .unknown()
  .transform((value) => value as TelegramJsonValue)

const telegramInputRichBlockShapeSchema = z
  .object({ type: telegramRichBlockTypes })
  .catchall(telegramJsonValueSchema)

/**
 * Compatibility boundary retained for callers that store future Telegram
 * block fields before this package knows their official shape. Rich Message
 * schemas below intentionally do not use this loose boundary.
 */
export const telegramInputRichBlockSchema = telegramSafeJsonGuardSchema.pipe(
  telegramInputRichBlockShapeSchema,
)
export type TelegramInputRichBlock = z.infer<
  typeof telegramInputRichBlockSchema
>

const telegramRichMessageMediaTypes = z.enum([
  "animation",
  "audio",
  "photo",
  "video",
  "voice_note",
])

const telegramRichObjectKnownKeys = new Set([
  "added_to_attachment_menu",
  "align",
  "allows_users_to_create_topics",
  "alternative_text",
  "anchor_name",
  "animation",
  "audio",
  "bank_card_number",
  "blocks",
  "bot_command",
  "can_connect_to_business",
  "can_join_groups",
  "can_manage_bots",
  "can_read_all_group_messages",
  "caption",
  "caption_entities",
  "cashtag",
  "cells",
  "codec",
  "colspan",
  "cover",
  "credit",
  "custom_emoji_id",
  "date_time_format",
  "duration",
  "email_address",
  "expression",
  "file_id",
  "file_name",
  "file_size",
  "file_unique_id",
  "first_name",
  "has_checkbox",
  "hashtag",
  "has_main_web_app",
  "has_spoiler",
  "has_topics_enabled",
  "heading",
  "height",
  "horizontal_accuracy",
  "id",
  "is_bot",
  "is_bordered",
  "is_checked",
  "is_header",
  "is_open",
  "is_premium",
  "is_striped",
  "items",
  "label",
  "language",
  "language_code",
  "last_name",
  "latitude",
  "length",
  "live_period",
  "location",
  "longitude",
  "media",
  "mime_type",
  "name",
  "offset",
  "parse_mode",
  "performer",
  "phone_number",
  "photo",
  "proximity_alert_radius",
  "qualities",
  "reference_name",
  "rowspan",
  "show_caption_above_media",
  "size",
  "start_timestamp",
  "summary",
  "supports_guest_queries",
  "supports_inline_queries",
  "supports_join_request_queries",
  "supports_streaming",
  "text",
  "thumbnail",
  "title",
  "type",
  "unix_time",
  "url",
  "user",
  "username",
  "valign",
  "value",
  "video",
  "voice_note",
  "width",
  "zoom",
])

const createTelegramExtensibleObjectSchema = <Shape extends z.ZodRawShape>(
  shape: Shape,
) => {
  const strictSchema = z.strictObject(shape)
  return z.unknown().transform((value, ctx) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Expected a Telegram JSON object",
      })
      return z.NEVER
    }

    const extensions: Record<string, TelegramJsonValue> = {}
    const knownProjection: Record<string, unknown> = {}
    let hasReservedExtension = false
    for (const [key, fieldValue] of Object.entries(value)) {
      if (Object.hasOwn(shape, key)) {
        knownProjection[key] = fieldValue
      } else if (telegramRichObjectKnownKeys.has(key)) {
        hasReservedExtension = true
        ctx.addIssue({
          code: "custom",
          message: `Field ${key} is not valid for this Telegram object`,
          path: [key],
        })
      } else {
        extensions[key] = fieldValue as TelegramJsonValue
      }
    }

    const parsed = strictSchema.safeParse(knownProjection)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          code: "custom",
          message: issue.message,
          path: issue.path,
        })
      }
      return z.NEVER
    }
    if (hasReservedExtension) {
      return z.NEVER
    }

    return { ...extensions, ...parsed.data }
  })
}

const createTelegramDiscriminatorSchema = <
  Registry extends Record<string, z.ZodType>,
>(
  registry: Registry,
  message: string,
) =>
  z.unknown().transform((value, ctx) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      ctx.addIssue({ code: "custom", message })
      return z.NEVER
    }

    const type = (value as Record<string, unknown>).type
    const branch =
      typeof type === "string" && Object.hasOwn(registry, type)
        ? registry[type]
        : undefined
    if (!branch) {
      ctx.addIssue({ code: "custom", message, path: ["type"] })
      return z.NEVER
    }

    const parsed = branch.safeParse(value)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          code: "custom",
          message: issue.message,
          path: issue.path,
        })
      }
      return z.NEVER
    }
    return parsed.data as z.output<Registry[keyof Registry]>
  })

const telegramTrueSchema = z.literal(true)
const telegramRichBlockCaptionSchema = createTelegramExtensibleObjectSchema({
  credit: telegramRichTextSchema.optional(),
  text: telegramRichTextSchema,
})

const telegramLocationSchema = createTelegramExtensibleObjectSchema({
  heading: safeIntegerSchema.min(1).max(360).optional(),
  horizontal_accuracy: z.number().finite().min(0).max(1500).optional(),
  latitude: z.number().finite(),
  live_period: safeIntegerSchema.optional(),
  longitude: z.number().finite(),
  proximity_alert_radius: safeIntegerSchema.optional(),
})

const telegramRawUserSchema = createTelegramExtensibleObjectSchema({
  added_to_attachment_menu: telegramTrueSchema.optional(),
  allows_users_to_create_topics: z.boolean().optional(),
  can_connect_to_business: telegramTrueSchema.optional(),
  can_join_groups: z.boolean().optional(),
  can_manage_bots: z.boolean().optional(),
  can_read_all_group_messages: z.boolean().optional(),
  first_name: nonBlankStringSchema,
  has_main_web_app: telegramTrueSchema.optional(),
  has_topics_enabled: z.boolean().optional(),
  id: safeIntegerSchema.positive().max(2 ** 52 - 1),
  is_bot: z.boolean(),
  is_premium: telegramTrueSchema.optional(),
  language_code: nonBlankStringSchema.optional(),
  last_name: nonBlankStringSchema.optional(),
  supports_guest_queries: z.boolean().optional(),
  supports_inline_queries: z.boolean().optional(),
  supports_join_request_queries: z.boolean().optional(),
  username: nonBlankStringSchema.optional(),
})

const telegramRawMessageEntityBaseShape = {
  length: safeIntegerSchema.positive(),
  offset: safeIntegerSchema.nonnegative(),
}
const createTelegramRawMessageEntitySchema = <
  const Type extends TelegramMessageEntityType,
  const ExtraShape extends z.ZodRawShape = Record<never, never>,
>(
  type: Type,
  extraShape: ExtraShape = {} as ExtraShape,
) =>
  createTelegramExtensibleObjectSchema({
    ...extraShape,
    ...telegramRawMessageEntityBaseShape,
    type: z.literal(type),
  })

const telegramRawMessageEntityRegistry = {
  blockquote: createTelegramRawMessageEntitySchema("blockquote"),
  bold: createTelegramRawMessageEntitySchema("bold"),
  bot_command: createTelegramRawMessageEntitySchema("bot_command"),
  cashtag: createTelegramRawMessageEntitySchema("cashtag"),
  code: createTelegramRawMessageEntitySchema("code"),
  custom_emoji: createTelegramRawMessageEntitySchema("custom_emoji", {
    custom_emoji_id: z.string(),
  }),
  date_time: createTelegramRawMessageEntitySchema("date_time", {
    date_time_format: z.string().optional(),
    unix_time: safeIntegerSchema,
  }),
  email: createTelegramRawMessageEntitySchema("email"),
  expandable_blockquote: createTelegramRawMessageEntitySchema(
    "expandable_blockquote",
  ),
  hashtag: createTelegramRawMessageEntitySchema("hashtag"),
  italic: createTelegramRawMessageEntitySchema("italic"),
  mention: createTelegramRawMessageEntitySchema("mention"),
  phone_number: createTelegramRawMessageEntitySchema("phone_number"),
  pre: createTelegramRawMessageEntitySchema("pre", {
    language: z.string().optional(),
  }),
  spoiler: createTelegramRawMessageEntitySchema("spoiler"),
  strikethrough: createTelegramRawMessageEntitySchema("strikethrough"),
  text_link: createTelegramRawMessageEntitySchema("text_link", {
    url: z.string(),
  }),
  text_mention: createTelegramRawMessageEntitySchema("text_mention", {
    user: telegramRawUserSchema,
  }),
  underline: createTelegramRawMessageEntitySchema("underline"),
  url: createTelegramRawMessageEntitySchema("url"),
} satisfies Record<TelegramMessageEntityType, z.ZodType>
const telegramRawMessageEntitySchema = createTelegramDiscriminatorSchema(
  telegramRawMessageEntityRegistry,
  "Expected an official Telegram MessageEntity",
)

const telegramInputMediaCommonShape = {
  caption: z.string().max(1024).optional(),
  caption_entities: z.array(telegramRawMessageEntitySchema).optional(),
  media: z.string(),
  parse_mode: z.string().optional(),
}
const telegramInputMediaThumbnailShape = {
  thumbnail: z.string().optional(),
}
const telegramInputMediaAnimationSchema = createTelegramExtensibleObjectSchema({
  ...telegramInputMediaCommonShape,
  ...telegramInputMediaThumbnailShape,
  duration: safeIntegerSchema.optional(),
  has_spoiler: z.boolean().optional(),
  height: safeIntegerSchema.optional(),
  show_caption_above_media: z.boolean().optional(),
  type: z.literal("animation"),
  width: safeIntegerSchema.optional(),
})
const telegramInputMediaAudioSchema = createTelegramExtensibleObjectSchema({
  ...telegramInputMediaCommonShape,
  ...telegramInputMediaThumbnailShape,
  duration: safeIntegerSchema.optional(),
  performer: z.string().optional(),
  title: z.string().optional(),
  type: z.literal("audio"),
})
const telegramInputMediaPhotoSchema = createTelegramExtensibleObjectSchema({
  ...telegramInputMediaCommonShape,
  has_spoiler: z.boolean().optional(),
  show_caption_above_media: z.boolean().optional(),
  type: z.literal("photo"),
})
const telegramInputMediaVideoSchema = createTelegramExtensibleObjectSchema({
  ...telegramInputMediaCommonShape,
  ...telegramInputMediaThumbnailShape,
  cover: z.string().optional(),
  duration: safeIntegerSchema.optional(),
  has_spoiler: z.boolean().optional(),
  height: safeIntegerSchema.optional(),
  show_caption_above_media: z.boolean().optional(),
  start_timestamp: safeIntegerSchema.optional(),
  supports_streaming: z.boolean().optional(),
  type: z.literal("video"),
  width: safeIntegerSchema.optional(),
})
const telegramInputMediaVoiceNoteSchema = createTelegramExtensibleObjectSchema({
  ...telegramInputMediaCommonShape,
  duration: safeIntegerSchema.optional(),
  type: z.literal("voice_note"),
})
const telegramInputMediaRegistry = {
  animation: telegramInputMediaAnimationSchema,
  audio: telegramInputMediaAudioSchema,
  photo: telegramInputMediaPhotoSchema,
  video: telegramInputMediaVideoSchema,
  voice_note: telegramInputMediaVoiceNoteSchema,
} satisfies Record<z.infer<typeof telegramRichMessageMediaTypes>, z.ZodType>
const telegramInputMediaSchema = createTelegramDiscriminatorSchema(
  telegramInputMediaRegistry,
  "Expected an official Telegram rich-message InputMedia object",
)

const telegramFileBaseShape = {
  file_id: z.string(),
  file_unique_id: z.string(),
}
const telegramPhotoSizeSchema = createTelegramExtensibleObjectSchema({
  ...telegramFileBaseShape,
  file_size: safeIntegerSchema.optional(),
  height: safeIntegerSchema,
  width: safeIntegerSchema,
})
const telegramAnimationSchema = createTelegramExtensibleObjectSchema({
  ...telegramFileBaseShape,
  duration: safeIntegerSchema,
  file_name: z.string().optional(),
  file_size: safeIntegerSchema.optional(),
  height: safeIntegerSchema,
  mime_type: z.string().optional(),
  thumbnail: telegramPhotoSizeSchema.optional(),
  width: safeIntegerSchema,
})
const telegramAudioSchema = createTelegramExtensibleObjectSchema({
  ...telegramFileBaseShape,
  duration: safeIntegerSchema,
  file_name: z.string().optional(),
  file_size: safeIntegerSchema.optional(),
  mime_type: z.string().optional(),
  performer: z.string().optional(),
  thumbnail: telegramPhotoSizeSchema.optional(),
  title: z.string().optional(),
})
const telegramVideoQualitySchema = createTelegramExtensibleObjectSchema({
  ...telegramFileBaseShape,
  codec: z.string(),
  file_size: safeIntegerSchema.optional(),
  height: safeIntegerSchema,
  width: safeIntegerSchema,
})
const telegramVideoSchema = createTelegramExtensibleObjectSchema({
  ...telegramFileBaseShape,
  cover: z.array(telegramPhotoSizeSchema).optional(),
  duration: safeIntegerSchema,
  file_name: z.string().optional(),
  file_size: safeIntegerSchema.optional(),
  height: safeIntegerSchema,
  mime_type: z.string().optional(),
  qualities: z.array(telegramVideoQualitySchema).optional(),
  start_timestamp: safeIntegerSchema.optional(),
  thumbnail: telegramPhotoSizeSchema.optional(),
  width: safeIntegerSchema,
})
const telegramVoiceSchema = createTelegramExtensibleObjectSchema({
  ...telegramFileBaseShape,
  duration: safeIntegerSchema,
  file_size: safeIntegerSchema.optional(),
  mime_type: z.string().optional(),
})

export type TelegramRichBlockCaption = {
  text: TelegramRichText
  credit?: TelegramRichText
}
export type TelegramLocation = {
  latitude: number
  longitude: number
  horizontal_accuracy?: number
  live_period?: number
  heading?: number
  proximity_alert_radius?: number
}
type TelegramInputMedia =
  | z.infer<typeof telegramInputMediaAnimationSchema>
  | z.infer<typeof telegramInputMediaAudioSchema>
  | z.infer<typeof telegramInputMediaPhotoSchema>
  | z.infer<typeof telegramInputMediaVideoSchema>
  | z.infer<typeof telegramInputMediaVoiceNoteSchema>
type TelegramIncomingAnimation = z.infer<typeof telegramAnimationSchema>
type TelegramIncomingAudio = z.infer<typeof telegramAudioSchema>
type TelegramIncomingPhotoSize = z.infer<typeof telegramPhotoSizeSchema>
type TelegramIncomingVideo = z.infer<typeof telegramVideoSchema>
type TelegramIncomingVoice = z.infer<typeof telegramVoiceSchema>

export type TelegramRichBlockTableCell = {
  text?: TelegramRichText
  is_header?: true
  colspan?: number
  rowspan?: number
  align: "left" | "center" | "right"
  valign: "top" | "middle" | "bottom"
}

type TelegramInputListItem<Block> = {
  blocks: Block[]
  label: string
  has_checkbox?: true
  is_checked?: true
  value?: number
  type?: "a" | "A" | "i" | "I" | "1"
}

type TelegramScalarBlock =
  | { type: "paragraph"; text: TelegramRichText }
  | { type: "heading"; text: TelegramRichText; size: number }
  | { type: "pre"; text: TelegramRichText; language?: string }
  | { type: "footer"; text: TelegramRichText }
  | { type: "divider" }
  | { type: "mathematical_expression"; expression: string }
  | { type: "anchor"; name: string }
  | { type: "pullquote"; text: TelegramRichText; credit?: TelegramRichText }
  | {
      type: "table"
      cells: TelegramRichBlockTableCell[][]
      is_bordered?: true
      is_striped?: true
      caption?: TelegramRichText
    }
  | {
      type: "map"
      location: TelegramLocation
      zoom: number
      width: number
      height: number
      caption?: TelegramRichBlockCaption
    }

type TelegramInputMediaBlock =
  | {
      type: "animation"
      animation: Extract<TelegramInputMedia, { type: "animation" }>
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "audio"
      audio: Extract<TelegramInputMedia, { type: "audio" }>
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "photo"
      photo: Extract<TelegramInputMedia, { type: "photo" }>
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "video"
      video: Extract<TelegramInputMedia, { type: "video" }>
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "voice_note"
      voice_note: Extract<TelegramInputMedia, { type: "voice_note" }>
      caption?: TelegramRichBlockCaption
    }

type TelegramFinalRecursiveBlock =
  | {
      type: "list"
      items: TelegramInputListItem<TelegramFinalInputRichBlock>[]
    }
  | {
      type: "blockquote"
      blocks: TelegramFinalInputRichBlock[]
      credit?: TelegramRichText
    }
  | {
      type: "collage"
      blocks: TelegramFinalInputRichBlock[]
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "slideshow"
      blocks: TelegramFinalInputRichBlock[]
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "details"
      summary: TelegramRichText
      blocks: TelegramFinalInputRichBlock[]
      is_open?: true
    }
export type TelegramFinalInputRichBlock =
  | TelegramScalarBlock
  | TelegramInputMediaBlock
  | TelegramFinalRecursiveBlock

type TelegramDraftRecursiveBlock =
  | {
      type: "list"
      items: TelegramInputListItem<TelegramDraftInputRichBlock>[]
    }
  | {
      type: "blockquote"
      blocks: TelegramDraftInputRichBlock[]
      credit?: TelegramRichText
    }
  | {
      type: "collage"
      blocks: TelegramDraftInputRichBlock[]
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "slideshow"
      blocks: TelegramDraftInputRichBlock[]
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "details"
      summary: TelegramRichText
      blocks: TelegramDraftInputRichBlock[]
      is_open?: true
    }
export type TelegramDraftInputRichBlock =
  | TelegramScalarBlock
  | TelegramInputMediaBlock
  | TelegramDraftRecursiveBlock
  | { type: "thinking"; text: TelegramRichText }

type TelegramIncomingRecursiveBlock =
  | {
      type: "list"
      items: TelegramInputListItem<TelegramIncomingRichBlock>[]
    }
  | {
      type: "blockquote"
      blocks: TelegramIncomingRichBlock[]
      credit?: TelegramRichText
    }
  | {
      type: "collage"
      blocks: TelegramIncomingRichBlock[]
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "slideshow"
      blocks: TelegramIncomingRichBlock[]
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "details"
      summary: TelegramRichText
      blocks: TelegramIncomingRichBlock[]
      is_open?: true
    }
type TelegramIncomingMediaBlock =
  | {
      type: "animation"
      animation: TelegramIncomingAnimation
      caption?: TelegramRichBlockCaption
      has_spoiler?: true
    }
  | {
      type: "audio"
      audio: TelegramIncomingAudio
      caption?: TelegramRichBlockCaption
    }
  | {
      type: "photo"
      photo: TelegramIncomingPhotoSize[]
      caption?: TelegramRichBlockCaption
      has_spoiler?: true
    }
  | {
      type: "video"
      video: TelegramIncomingVideo
      caption?: TelegramRichBlockCaption
      has_spoiler?: true
    }
  | {
      type: "voice_note"
      voice_note: TelegramIncomingVoice
      caption?: TelegramRichBlockCaption
    }
export type TelegramIncomingRichBlock =
  | TelegramScalarBlock
  | TelegramIncomingRecursiveBlock
  | TelegramIncomingMediaBlock

const telegramTableCellSchema = createTelegramExtensibleObjectSchema({
  align: z.enum(["left", "center", "right"]),
  colspan: safeIntegerSchema.min(2).optional(),
  is_header: telegramTrueSchema.optional(),
  rowspan: safeIntegerSchema.min(2).optional(),
  text: telegramRichTextSchema.optional(),
  valign: z.enum(["top", "middle", "bottom"]),
})

type TelegramRichBlockContext = "draft" | "final" | "incoming"

const createTelegramRichBlockSchema = (
  childSchema: z.ZodType,
  context: TelegramRichBlockContext,
) => {
  const listItemSchema = createTelegramExtensibleObjectSchema({
    blocks: z.array(childSchema),
    has_checkbox: telegramTrueSchema.optional(),
    is_checked: telegramTrueSchema.optional(),
    label: z.string(),
    type: z.enum(["a", "A", "i", "I", "1"]).optional(),
    value: safeIntegerSchema.optional(),
  })
  const caption = telegramRichBlockCaptionSchema.optional()
  const registry: Record<string, z.ZodType> = {
    anchor: createTelegramExtensibleObjectSchema({
      name: z.string(),
      type: z.literal("anchor"),
    }),
    blockquote: createTelegramExtensibleObjectSchema({
      blocks: z.array(childSchema),
      credit: telegramRichTextSchema.optional(),
      type: z.literal("blockquote"),
    }),
    collage: createTelegramExtensibleObjectSchema({
      blocks: z.array(childSchema),
      caption,
      type: z.literal("collage"),
    }),
    details: createTelegramExtensibleObjectSchema({
      blocks: z.array(childSchema),
      is_open: telegramTrueSchema.optional(),
      summary: telegramRichTextSchema,
      type: z.literal("details"),
    }),
    divider: createTelegramExtensibleObjectSchema({
      type: z.literal("divider"),
    }),
    footer: createTelegramExtensibleObjectSchema({
      text: telegramRichTextSchema,
      type: z.literal("footer"),
    }),
    heading: createTelegramExtensibleObjectSchema({
      size: safeIntegerSchema.min(1).max(6),
      text: telegramRichTextSchema,
      type: z.literal("heading"),
    }),
    list: createTelegramExtensibleObjectSchema({
      items: z.array(listItemSchema),
      type: z.literal("list"),
    }),
    mathematical_expression: createTelegramExtensibleObjectSchema({
      expression: z.string(),
      type: z.literal("mathematical_expression"),
    }),
    paragraph: createTelegramExtensibleObjectSchema({
      text: telegramRichTextSchema,
      type: z.literal("paragraph"),
    }),
    pre: createTelegramExtensibleObjectSchema({
      language: z.string().optional(),
      text: telegramRichTextSchema,
      type: z.literal("pre"),
    }),
    pullquote: createTelegramExtensibleObjectSchema({
      credit: telegramRichTextSchema.optional(),
      text: telegramRichTextSchema,
      type: z.literal("pullquote"),
    }),
    slideshow: createTelegramExtensibleObjectSchema({
      blocks: z.array(childSchema),
      caption,
      type: z.literal("slideshow"),
    }),
    table: createTelegramExtensibleObjectSchema({
      caption: telegramRichTextSchema.optional(),
      cells: z.array(z.array(telegramTableCellSchema)),
      is_bordered: telegramTrueSchema.optional(),
      is_striped: telegramTrueSchema.optional(),
      type: z.literal("table"),
    }),
  }

  if (context === "incoming") {
    Object.assign(registry, {
      animation: createTelegramExtensibleObjectSchema({
        animation: telegramAnimationSchema,
        caption,
        has_spoiler: telegramTrueSchema.optional(),
        type: z.literal("animation"),
      }),
      audio: createTelegramExtensibleObjectSchema({
        audio: telegramAudioSchema,
        caption,
        type: z.literal("audio"),
      }),
      map: createTelegramExtensibleObjectSchema({
        caption,
        height: safeIntegerSchema,
        location: telegramLocationSchema,
        type: z.literal("map"),
        width: safeIntegerSchema,
        zoom: safeIntegerSchema.min(13).max(20),
      }),
      photo: createTelegramExtensibleObjectSchema({
        caption,
        has_spoiler: telegramTrueSchema.optional(),
        photo: z.array(telegramPhotoSizeSchema),
        type: z.literal("photo"),
      }),
      video: createTelegramExtensibleObjectSchema({
        caption,
        has_spoiler: telegramTrueSchema.optional(),
        type: z.literal("video"),
        video: telegramVideoSchema,
      }),
      voice_note: createTelegramExtensibleObjectSchema({
        caption,
        type: z.literal("voice_note"),
        voice_note: telegramVoiceSchema,
      }),
    })
  } else {
    const inputMapSchema = createTelegramExtensibleObjectSchema({
      caption,
      height: safeIntegerSchema.min(0).max(10_000),
      location: telegramLocationSchema,
      type: z.literal("map"),
      width: safeIntegerSchema.min(0).max(10_000),
      zoom: safeIntegerSchema.min(0).max(24),
    }).superRefine((value, ctx) => {
      if (value.width + value.height > 10_000) {
        ctx.addIssue({
          code: "custom",
          message: "Map width and height total must be at most 10000",
          path: ["width"],
        })
      }
      if (
        Math.max(value.width, value.height) >
        20 * Math.min(value.width, value.height)
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Map aspect ratio must be at most 20",
          path: ["width"],
        })
      }
    })
    Object.assign(registry, {
      animation: createTelegramExtensibleObjectSchema({
        animation: telegramInputMediaAnimationSchema,
        caption,
        type: z.literal("animation"),
      }),
      audio: createTelegramExtensibleObjectSchema({
        audio: telegramInputMediaAudioSchema,
        caption,
        type: z.literal("audio"),
      }),
      map: inputMapSchema,
      photo: createTelegramExtensibleObjectSchema({
        caption,
        photo: telegramInputMediaPhotoSchema,
        type: z.literal("photo"),
      }),
      video: createTelegramExtensibleObjectSchema({
        caption,
        type: z.literal("video"),
        video: telegramInputMediaVideoSchema,
      }),
      voice_note: createTelegramExtensibleObjectSchema({
        caption,
        type: z.literal("voice_note"),
        voice_note: telegramInputMediaVoiceNoteSchema,
      }),
    })
    if (context === "draft") {
      registry.thinking = createTelegramExtensibleObjectSchema({
        text: telegramRichTextSchema,
        type: z.literal("thinking"),
      })
    }
  }

  return createTelegramDiscriminatorSchema(
    registry,
    `Expected an official Telegram ${context} RichBlock`,
  )
}

let telegramFinalInputRichBlockCoreSchema: z.ZodType
let telegramDraftInputRichBlockCoreSchema: z.ZodType
let telegramIncomingRichBlockCoreSchema: z.ZodType
const telegramFinalInputRichBlockLazySchema = z.lazy(
  () => telegramFinalInputRichBlockCoreSchema,
)
const telegramDraftInputRichBlockLazySchema = z.lazy(
  () => telegramDraftInputRichBlockCoreSchema,
)
const telegramIncomingRichBlockLazySchema = z.lazy(
  () => telegramIncomingRichBlockCoreSchema,
)
telegramFinalInputRichBlockCoreSchema = createTelegramRichBlockSchema(
  telegramFinalInputRichBlockLazySchema,
  "final",
)
telegramDraftInputRichBlockCoreSchema = createTelegramRichBlockSchema(
  telegramDraftInputRichBlockLazySchema,
  "draft",
)
telegramIncomingRichBlockCoreSchema = createTelegramRichBlockSchema(
  telegramIncomingRichBlockLazySchema,
  "incoming",
)

export const telegramFinalInputRichBlockSchema = telegramSafeJsonGuardSchema
  .pipe(telegramFinalInputRichBlockCoreSchema)
  .transform((value) => value as TelegramFinalInputRichBlock)
export const telegramDraftInputRichBlockSchema = telegramSafeJsonGuardSchema
  .pipe(telegramDraftInputRichBlockCoreSchema)
  .transform((value) => value as TelegramDraftInputRichBlock)
export const telegramIncomingRichBlockSchema = telegramSafeJsonGuardSchema
  .pipe(telegramIncomingRichBlockCoreSchema)
  .transform((value) => value as TelegramIncomingRichBlock)

const telegramInputRichMessageMediaShapeSchema = z.strictObject({
  id: z
    .string()
    .min(1)
    .max(TELEGRAM_RICH_MESSAGE_MAX_MEDIA_ID_LENGTH)
    .regex(/^[A-Za-z0-9_-]+$/),
  media: telegramInputMediaSchema,
})
export type TelegramInputRichMessageMedia = {
  id: string
  media: TelegramInputMedia
}
export const telegramInputRichMessageMediaSchema = telegramSafeJsonGuardSchema
  .pipe(telegramInputRichMessageMediaShapeSchema)
  .transform((value) => value as TelegramInputRichMessageMedia)

type TelegramRichMessageViolation = {
  message: string
  path: TelegramJsonPath
}

type TelegramRichBlockInspectionEntry = {
  blockDepth: number
  path: TelegramJsonPath
  value: unknown
}

type TelegramRichTextInspectionEntry = {
  baseBlockDepth: number
  path: TelegramJsonPath
  value: unknown
}

type TelegramRichTextTraversalEntry = TelegramRichTextInspectionEntry & {
  richTextDepth: number
}

type TelegramAttachInspectionEntry = {
  path: TelegramJsonPath
  value: unknown
}

const telegramInputFileReferencePropertyNames = new Set([
  "cover",
  "media",
  "thumbnail",
])

const telegramRichTextTypeNames = new Set<string>(telegramRichTextTypes)

const telegramNestedRichBlockTypes = new Set<TelegramRichBlockType>([
  "blockquote",
  "collage",
  "slideshow",
  "details",
])

const telegramRichBlockCaptionTypes = new Set<TelegramRichBlockType>([
  "collage",
  "slideshow",
  "map",
  "animation",
  "audio",
  "photo",
  "video",
  "voice_note",
])

const countUnicodeCodePointsUpToRichTextLimit = (value: string): number =>
  addUnicodeCodePointsUpToLimit(
    value,
    0,
    TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
  )

const isTelegramJsonObject = (
  value: unknown,
): value is { [key: string]: unknown } =>
  value !== null && typeof value === "object" && !Array.isArray(value)

const appendTelegramRichTextEntry = (
  entries: TelegramRichTextInspectionEntry[],
  baseBlockDepth: number,
  path: TelegramJsonPath,
  object: { [key: string]: unknown },
  key: string,
): void => {
  const value = object[key]
  if (value !== undefined) {
    entries.push({ baseBlockDepth, path, value })
  }
}

const inspectTelegramRichBlocks = (
  blocks: readonly unknown[],
): {
  blockCount: number
  hasThinkingPath?: TelegramJsonPath
  maxDepth: number
  richTextEntries: TelegramRichTextInspectionEntry[]
  textCodePoints: number
  violations: TelegramRichMessageViolation[]
} => {
  let blockCount = 0
  let hasThinkingPath: TelegramJsonPath | undefined
  let maxDepth = 0
  let textCodePoints = 0
  const richTextEntries: TelegramRichTextInspectionEntry[] = []
  const violations: TelegramRichMessageViolation[] = []
  const entries: TelegramRichBlockInspectionEntry[] = blocks.map(
    (value, index) => ({
      blockDepth: 1,
      path: ["blocks", index],
      value,
    }),
  )

  inspection: while (entries.length > 0) {
    const entry = entries.pop()
    if (!entry) {
      break
    }

    const parsedBlock = telegramInputRichBlockShapeSchema.safeParse(entry.value)
    if (!parsedBlock.success) {
      violations.push({
        message: "Nested blocks must use an official Rich Message block type",
        path: entry.path,
      })
      continue
    }

    const block = parsedBlock.data
    const sourceBlock = entry.value as { [key: string]: unknown }
    blockCount += 1
    if (blockCount > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS) {
      break
    }

    maxDepth = Math.max(maxDepth, entry.blockDepth)
    if (maxDepth > TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH) {
      break
    }

    if (block.type === "thinking" && !hasThinkingPath) {
      hasThinkingPath = [...entry.path, "type"]
    }

    for (const key of ["text", "summary", "credit"] as const) {
      appendTelegramRichTextEntry(
        richTextEntries,
        entry.blockDepth,
        [...entry.path, key],
        sourceBlock,
        key,
      )
    }

    if (
      block.type === "mathematical_expression" &&
      typeof block.expression === "string"
    ) {
      textCodePoints = addUnicodeCodePointsUpToLimit(
        block.expression,
        textCodePoints,
        TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
      )
      if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
        break
      }
    }

    const nestedBlocks = block.blocks
    if (
      telegramNestedRichBlockTypes.has(block.type) &&
      Array.isArray(nestedBlocks)
    ) {
      for (let index = nestedBlocks.length - 1; index >= 0; index -= 1) {
        entries.push({
          blockDepth: entry.blockDepth + 1,
          path: [...entry.path, "blocks", index],
          value: nestedBlocks[index],
        })
      }
    }

    if (block.type === "list" && Array.isArray(block.items)) {
      for (
        let itemIndex = block.items.length - 1;
        itemIndex >= 0;
        itemIndex -= 1
      ) {
        const item = block.items[itemIndex]
        if (!(isTelegramJsonObject(item) && Array.isArray(item.blocks))) {
          continue
        }
        for (
          let blockIndex = item.blocks.length - 1;
          blockIndex >= 0;
          blockIndex -= 1
        ) {
          entries.push({
            blockDepth: entry.blockDepth + 1,
            path: [...entry.path, "items", itemIndex, "blocks", blockIndex],
            value: item.blocks[blockIndex],
          })
        }
      }
    }

    if (block.type === "table" && Array.isArray(block.cells)) {
      appendTelegramRichTextEntry(
        richTextEntries,
        entry.blockDepth,
        [...entry.path, "caption"],
        sourceBlock,
        "caption",
      )

      for (let rowIndex = 0; rowIndex < block.cells.length; rowIndex += 1) {
        const row = block.cells[rowIndex]
        if (!Array.isArray(row)) {
          continue
        }

        if (row.length > TELEGRAM_RICH_MESSAGE_MAX_TABLE_COLUMNS) {
          violations.push({
            message: `Rich Message tables support at most ${TELEGRAM_RICH_MESSAGE_MAX_TABLE_COLUMNS} columns`,
            path: [...entry.path, "cells", rowIndex],
          })
          break inspection
        }

        for (let cellIndex = 0; cellIndex < row.length; cellIndex += 1) {
          const cell = row[cellIndex]
          if (!isTelegramJsonObject(cell)) {
            continue
          }
          appendTelegramRichTextEntry(
            richTextEntries,
            entry.blockDepth,
            [...entry.path, "cells", rowIndex, cellIndex, "text"],
            cell,
            "text",
          )
        }
      }
    }

    if (
      telegramRichBlockCaptionTypes.has(block.type) &&
      isTelegramJsonObject(block.caption)
    ) {
      for (const key of ["text", "credit"] as const) {
        appendTelegramRichTextEntry(
          richTextEntries,
          entry.blockDepth,
          [...entry.path, "caption", key],
          block.caption,
          key,
        )
      }
    }
  }

  return {
    blockCount,
    hasThinkingPath,
    maxDepth,
    richTextEntries,
    textCodePoints,
    violations,
  }
}

const inspectTelegramRichText = (
  values: readonly TelegramRichTextInspectionEntry[],
  initialTextCodePoints: number,
): {
  maxDepth: number
  textCodePoints: number
} => {
  let maxDepth = 0
  let textCodePoints = initialTextCodePoints
  if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
    return { maxDepth, textCodePoints }
  }

  const entries: TelegramRichTextTraversalEntry[] = values.map((entry) => ({
    ...entry,
    richTextDepth: 0,
  }))

  while (entries.length > 0) {
    const entry = entries.pop()
    if (!entry) {
      break
    }

    if (typeof entry.value === "string") {
      textCodePoints = addUnicodeCodePointsUpToLimit(
        entry.value,
        textCodePoints,
        TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
      )
      if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
        break
      }
      continue
    }

    if (Array.isArray(entry.value)) {
      for (let index = entry.value.length - 1; index >= 0; index -= 1) {
        entries.push({
          baseBlockDepth: entry.baseBlockDepth,
          path: [...entry.path, index],
          richTextDepth: entry.richTextDepth,
          value: entry.value[index],
        })
      }
      continue
    }

    if (!isTelegramJsonObject(entry.value)) {
      continue
    }

    if (
      typeof entry.value.type !== "string" ||
      !telegramRichTextTypeNames.has(entry.value.type)
    ) {
      continue
    }

    const richTextDepth = entry.richTextDepth + 1
    maxDepth = Math.max(maxDepth, entry.baseBlockDepth + richTextDepth)
    if (maxDepth > TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH) {
      break
    }

    if (
      entry.value.type === "custom_emoji" &&
      typeof entry.value.alternative_text === "string"
    ) {
      textCodePoints = addUnicodeCodePointsUpToLimit(
        entry.value.alternative_text,
        textCodePoints,
        TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
      )
      if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
        break
      }
    }
    if (
      entry.value.type === "mathematical_expression" &&
      typeof entry.value.expression === "string"
    ) {
      textCodePoints = addUnicodeCodePointsUpToLimit(
        entry.value.expression,
        textCodePoints,
        TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
      )
      if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
        break
      }
    }

    if (entry.value.text !== undefined) {
      entries.push({
        baseBlockDepth: entry.baseBlockDepth,
        path: [...entry.path, "text"],
        richTextDepth,
        value: entry.value.text,
      })
    }
  }

  return { maxDepth, textCodePoints }
}

const findTelegramAttachMediaPath = (
  values: readonly TelegramAttachInspectionEntry[],
): TelegramJsonPath | undefined => {
  const entries = [...values]

  while (entries.length > 0) {
    const entry = entries.pop()
    if (!entry) {
      break
    }

    if (Array.isArray(entry.value)) {
      for (let index = entry.value.length - 1; index >= 0; index -= 1) {
        entries.push({
          path: [...entry.path, index],
          value: entry.value[index],
        })
      }
      continue
    }

    if (!isTelegramJsonObject(entry.value)) {
      continue
    }

    for (const [key, value] of Object.entries(entry.value)) {
      const path = [...entry.path, key]
      if (
        telegramInputFileReferencePropertyNames.has(key) &&
        typeof value === "string" &&
        value.startsWith("attach://")
      ) {
        return path
      }
      entries.push({ path, value })
    }
  }

  return
}

type TelegramRichMessageCommon = {
  isRtl?: boolean
  skipEntityDetection?: boolean
}

type TelegramRichMessageRepresentation<Block> =
  | {
      html: string
      markdown?: never
      blocks?: never
      media?: TelegramInputRichMessageMedia[]
    }
  | {
      html?: never
      markdown: string
      blocks?: never
      media?: TelegramInputRichMessageMedia[]
    }
  | {
      html?: never
      markdown?: never
      blocks: Block[]
      media?: never
    }

type TelegramRichMessageContract = TelegramRichMessageCommon &
  TelegramRichMessageRepresentation<TelegramFinalInputRichBlock>
type TelegramRichDraftMessageContract = TelegramRichMessageCommon &
  TelegramRichMessageRepresentation<TelegramDraftInputRichBlock>
export type TelegramIncomingRichMessage = {
  blocks: TelegramIncomingRichBlock[]
  isRtl?: boolean
}

const telegramRichMessageCommonShape = {
  isRtl: z.boolean().optional(),
  skipEntityDetection: z.boolean().optional(),
}
const telegramRichMessageMediaSchema = z
  .array(telegramInputRichMessageMediaShapeSchema)
  .max(TELEGRAM_RICH_MESSAGE_MAX_MEDIA)
  .optional()

const createTelegramRichMessageBaseSchema = (blockSchema: z.ZodType) =>
  z.union([
    z.strictObject({
      ...telegramRichMessageCommonShape,
      html: nonBlankTextSchema,
      markdown: z.never().optional(),
      blocks: z.never().optional(),
      media: telegramRichMessageMediaSchema,
    }),
    z.strictObject({
      ...telegramRichMessageCommonShape,
      html: z.never().optional(),
      markdown: nonBlankTextSchema,
      blocks: z.never().optional(),
      media: telegramRichMessageMediaSchema,
    }),
    z.strictObject({
      ...telegramRichMessageCommonShape,
      html: z.never().optional(),
      markdown: z.never().optional(),
      blocks: z.array(blockSchema).min(1).max(TELEGRAM_RICH_MESSAGE_MAX_BLOCKS),
      media: z.never().optional(),
    }),
  ])

const createTelegramRichMessageSchema = ({
  allowAttachMedia,
  allowThinking,
  blockSchema,
}: {
  allowAttachMedia: boolean
  allowThinking: boolean
  blockSchema: z.ZodType
}) =>
  telegramSafeJsonGuardSchema.pipe(
    createTelegramRichMessageBaseSchema(blockSchema).superRefine(
      (message, ctx) => {
        const representations = [
          message.html,
          message.markdown,
          message.blocks,
        ].filter((value) => value !== undefined)

        if (representations.length !== 1) {
          ctx.addIssue({
            code: "custom",
            message: "Exactly one rich-message representation is required",
          })
        }

        const directText = message.html ?? message.markdown
        if (
          directText !== undefined &&
          countUnicodeCodePointsUpToRichTextLimit(directText) >
            TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS
        ) {
          ctx.addIssue({
            code: "custom",
            message: `Rich Message text supports at most ${TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS} Unicode code points`,
            path: [message.html === undefined ? "markdown" : "html"],
          })
        }

        const attachEntries: TelegramAttachInspectionEntry[] = []
        if (message.blocks) {
          attachEntries.push({ path: ["blocks"], value: message.blocks })

          const blockInspection = inspectTelegramRichBlocks(message.blocks)
          for (const violation of blockInspection.violations) {
            ctx.addIssue({
              code: "custom",
              message: violation.message,
              path: violation.path,
            })
          }
          if (blockInspection.blockCount > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS) {
            ctx.addIssue({
              code: "custom",
              message: `Rich Messages support at most ${TELEGRAM_RICH_MESSAGE_MAX_BLOCKS} recursive blocks`,
              path: ["blocks"],
            })
          }
          if (!allowThinking && blockInspection.hasThinkingPath) {
            ctx.addIssue({
              code: "custom",
              message:
                "Thinking blocks are allowed only in Rich Message drafts",
              path: blockInspection.hasThinkingPath,
            })
          }

          const richTextInspection = inspectTelegramRichText(
            blockInspection.richTextEntries,
            blockInspection.textCodePoints,
          )
          const textCodePoints = richTextInspection.textCodePoints
          if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
            ctx.addIssue({
              code: "custom",
              message: `Rich Message text supports at most ${TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS} Unicode code points`,
              path: ["blocks"],
            })
          }

          const maxDepth = Math.max(
            blockInspection.maxDepth,
            richTextInspection.maxDepth,
          )
          if (maxDepth > TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH) {
            ctx.addIssue({
              code: "custom",
              message: `Rich Messages support at most ${TELEGRAM_RICH_MESSAGE_MAX_NESTING_DEPTH} levels of nesting`,
              path: ["blocks"],
            })
          }
        }

        if (message.media) {
          attachEntries.push({ path: ["media"], value: message.media })
        }

        const attachMediaPath = findTelegramAttachMediaPath(attachEntries)
        if (!allowAttachMedia && attachMediaPath) {
          ctx.addIssue({
            code: "custom",
            message:
              "Rich Message drafts cannot use attach:// media references",
            path: attachMediaPath,
          })
        }
      },
    ),
  )

export const telegramRichMessageSchema = createTelegramRichMessageSchema({
  allowAttachMedia: true,
  allowThinking: false,
  blockSchema: telegramFinalInputRichBlockCoreSchema,
}) as z.ZodType<TelegramRichMessageContract>
export type TelegramRichMessage = z.infer<typeof telegramRichMessageSchema>

export const telegramIncomingRichMessageSchema = telegramSafeJsonGuardSchema
  .pipe(
    z.strictObject({
      blocks: z
        .array(telegramIncomingRichBlockCoreSchema)
        .min(1)
        .max(TELEGRAM_RICH_MESSAGE_MAX_BLOCKS),
      isRtl: z.boolean().optional(),
    }),
  )
  .pipe(z.any())
  .pipe(
    createTelegramRichMessageSchema({
      allowAttachMedia: true,
      allowThinking: false,
      blockSchema: telegramIncomingRichBlockCoreSchema,
    }),
  )
  .transform((value) => value as TelegramIncomingRichMessage)

export const telegramRichDraftMessageSchema = createTelegramRichMessageSchema({
  allowAttachMedia: false,
  allowThinking: true,
  blockSchema: telegramDraftInputRichBlockCoreSchema,
}) as z.ZodType<TelegramRichDraftMessageContract>
export type TelegramRichDraftMessage = z.infer<
  typeof telegramRichDraftMessageSchema
>

const TELEGRAM_OPAQUE_ID_MAX_CODE_POINTS = 256
const TELEGRAM_OPAQUE_ID_MAX_UTF16_CODE_UNITS =
  TELEGRAM_OPAQUE_ID_MAX_CODE_POINTS * 2

const telegramOpaqueIdSchema = createUtf16LengthGateSchema(
  TELEGRAM_OPAQUE_ID_MAX_UTF16_CODE_UNITS,
).pipe(
  nonBlankStringSchema.refine(
    (value) =>
      addUnicodeCodePointsUpToLimit(
        value,
        0,
        TELEGRAM_OPAQUE_ID_MAX_CODE_POINTS,
      ) <= TELEGRAM_OPAQUE_ID_MAX_CODE_POINTS,
    {
      message: `ID must contain at most ${TELEGRAM_OPAQUE_ID_MAX_CODE_POINTS} Unicode code points`,
    },
  ),
)

const telegramLinkPreviewUrlSchema = boundedTelegramUrlSchema.refine(
  (value) => {
    try {
      const protocol = new URL(value).protocol
      return protocol === "http:" || protocol === "https:"
    } catch {
      return false
    }
  },
  { message: "Link preview URL must use the http or https protocol" },
)

type TelegramCaptionMediaOptions = {
  hasSpoiler?: boolean
  showCaptionAboveMedia?: boolean
}

type TelegramCaptionHtmlOptions = TelegramCaptionMediaOptions & {
  html: string
  text?: never
  entities?: never
}

type TelegramCaptionTextOptions = TelegramCaptionMediaOptions & {
  html?: never
  text: string
  entities?: TelegramMessageEntity[]
}

type TelegramCaptionMediaOnlyOptions = TelegramCaptionMediaOptions & {
  html?: never
  text?: never
  entities?: never
}

export type TelegramCaptionOptions =
  | TelegramCaptionHtmlOptions
  | TelegramCaptionTextOptions
  | TelegramCaptionMediaOnlyOptions

const telegramCaptionMediaOptionsShape = {
  hasSpoiler: z.boolean().optional(),
  showCaptionAboveMedia: z.boolean().optional(),
}

const telegramCaptionTextOptionsSchema = z
  .strictObject({
    ...telegramCaptionMediaOptionsShape,
    html: z.never().optional(),
    text: telegramCaptionTextSchema,
    entities: telegramCaptionEntitiesSchema.optional(),
  })
  .superRefine(({ entities, text }, ctx) => {
    if (entities) {
      if (!validateTelegramEntityRanges(text, entities)) {
        ctx.addIssue({
          code: "custom",
          message: "Entity ranges must fit and nest within the caption text",
          path: ["entities"],
        })
      }
      if (!validateTelegramEntityNesting(entities)) {
        ctx.addIssue({
          code: "custom",
          message: "Entity types must follow Telegram nesting rules",
          path: ["entities"],
        })
      }
    }
  })

const telegramForbiddenCaptionEntitiesSchema = z.never({
  error: "Caption entities require explicit text",
})

export const telegramCaptionOptionsSchema: z.ZodType<TelegramCaptionOptions> =
  z.union([
    z.strictObject({
      ...telegramCaptionMediaOptionsShape,
      html: telegramCaptionFormattedSourceSchema,
      text: z.never().optional(),
      entities: telegramForbiddenCaptionEntitiesSchema.optional(),
    }),
    telegramCaptionTextOptionsSchema,
    z.strictObject({
      ...telegramCaptionMediaOptionsShape,
      html: z.never().optional(),
      text: z.never().optional(),
      entities: telegramForbiddenCaptionEntitiesSchema.optional(),
    }),
  ])

export const telegramLinkPreviewOptionsSchema = z
  .strictObject({
    isDisabled: z.boolean().optional(),
    url: telegramLinkPreviewUrlSchema.optional(),
    preferSmallMedia: z.boolean().optional(),
    preferLargeMedia: z.boolean().optional(),
    showAboveText: z.boolean().optional(),
  })
  .refine(
    ({ preferLargeMedia, preferSmallMedia }) =>
      !(preferLargeMedia && preferSmallMedia),
    { message: "Small and large link-preview media cannot both be preferred" },
  )
export type TelegramLinkPreviewOptions = z.infer<
  typeof telegramLinkPreviewOptionsSchema
>

export const telegramDraftSequenceSchema = z.strictObject({
  draftId: safeIntegerSchema
    .positive()
    .max(2 ** 31 - 1)
    .optional(),
  intervalMs: safeIntegerSchema.nonnegative().max(2000).optional(),
  updates: z.array(telegramRichDraftMessageSchema).min(1).max(10),
})
export type TelegramDraftSequence = z.infer<typeof telegramDraftSequenceSchema>

export const telegramButtonAppearanceSchema = z.strictObject({
  iconCustomEmojiId: telegramCustomEmojiIdSchema.optional(),
  style: z.enum(["primary", "success", "danger"]).optional(),
})
export type TelegramButtonAppearance = z.infer<
  typeof telegramButtonAppearanceSchema
>

export const telegramMessageOptionsSchema = z
  .strictObject({
    html: telegramMessageFormattedSourceSchema.optional(),
    entities: telegramMessageEntitiesSchema.optional(),
    richMessage: telegramRichMessageSchema.optional(),
    caption: telegramCaptionOptionsSchema.optional(),
    linkPreviewOptions: telegramLinkPreviewOptionsSchema.optional(),
    messageEffectId: telegramOpaqueIdSchema.optional(),
    disableNotification: z.boolean().optional(),
    protectContent: z.boolean().optional(),
    keyboardMode: z.enum(["inline", "reply"]).optional(),
    draftSequence: telegramDraftSequenceSchema.optional(),
  })
  .superRefine(({ draftSequence, entities, html, richMessage }, ctx) => {
    const representationCount = [html, entities, richMessage].filter(
      (representation) => representation !== undefined,
    ).length

    if (representationCount > 1) {
      ctx.addIssue({
        code: "custom",
        message:
          "HTML, entities, and Rich Message representations cannot be combined",
      })
    }

    if (draftSequence !== undefined && richMessage === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "Draft sequences require a final Rich Message representation",
        path: ["draftSequence"],
      })
    }
  })
export type TelegramMessageOptions = z.infer<
  typeof telegramMessageOptionsSchema
>
