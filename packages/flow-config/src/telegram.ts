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
  is_premium?: boolean
  added_to_attachment_menu?: boolean
  can_join_groups?: boolean
  can_read_all_group_messages?: boolean
  supports_guest_queries?: boolean
  supports_inline_queries?: boolean
  can_connect_to_business?: boolean
  has_main_web_app?: boolean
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

type TelegramJsonInspectionEntry = {
  depth: number
  path: TelegramJsonPath
  value: unknown
}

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
  { kind: "boolean" | "id" | "string"; optional: boolean }
> = {
  id: { kind: "id", optional: false },
  is_bot: { kind: "boolean", optional: false },
  first_name: { kind: "string", optional: false },
  last_name: { kind: "string", optional: true },
  username: { kind: "string", optional: true },
  language_code: { kind: "string", optional: true },
  is_premium: { kind: "boolean", optional: true },
  added_to_attachment_menu: { kind: "boolean", optional: true },
  can_join_groups: { kind: "boolean", optional: true },
  can_read_all_group_messages: { kind: "boolean", optional: true },
  supports_guest_queries: { kind: "boolean", optional: true },
  supports_inline_queries: { kind: "boolean", optional: true },
  can_connect_to_business: { kind: "boolean", optional: true },
  has_main_web_app: { kind: "boolean", optional: true },
  has_topics_enabled: { kind: "boolean", optional: true },
  allows_users_to_create_topics: { kind: "boolean", optional: true },
  can_manage_bots: { kind: "boolean", optional: true },
  supports_join_request_queries: { kind: "boolean", optional: true },
}

const canonicalizeRawTelegramUser = (
  value: unknown,
): TelegramRawUser | undefined => {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype ||
    Object.getOwnPropertySymbols(value).length > 0
  ) {
    return
  }

  const propertyNames = Object.getOwnPropertyNames(value)
  const allowedNames = new Set(Object.keys(rawTelegramUserFields))
  if (propertyNames.some((name) => !allowedNames.has(name))) {
    return
  }

  const canonical: Record<string, unknown> = {}
  for (const [name, field] of Object.entries(rawTelegramUserFields)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, name)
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
    canonical[name] = fieldValue
  }

  return canonical as TelegramRawUser
}

const canonicalizeTelegramRichTextScalar = (
  kind: Exclude<TelegramRichTextFieldKind, "richText">,
  value: unknown,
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
  return canonicalizeRawTelegramUser(value)
}

const canonicalizeTelegramRichText = (
  root: unknown,
): TelegramRichTextCanonicalizationResult => {
  let containerCount = 0
  let canonicalRoot: TelegramRichText | undefined
  let propertyCount = 0
  let textCodePoints = 0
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
        textCodePoints = addUnicodeCodePointsUpToLimit(
          entry.value,
          textCodePoints,
          TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
        )
        if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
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

      containerCount += 1
      if (containerCount > TELEGRAM_JSON_MAX_NODES) {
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

        const propertyNames = Object.getOwnPropertyNames(entry.value)
        if (
          propertyNames.length !== length + 1 ||
          Object.getOwnPropertySymbols(entry.value).length > 0
        ) {
          return {
            violation: { message: richTextStructureMessage, path: entry.path },
          }
        }

        propertyCount += length
        if (propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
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

      const propertyNames = Object.getOwnPropertyNames(entry.value)
      propertyCount += propertyNames.length
      if (propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
        return {
          violation: {
            message: `RichText supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} shared properties and array items`,
            path: entry.path,
          },
        }
      }

      const typeDescriptor = Object.getOwnPropertyDescriptor(
        entry.value,
        "type",
      )
      if (
        Object.getOwnPropertySymbols(entry.value).length > 0 ||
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
        const descriptor = Object.getOwnPropertyDescriptor(entry.value, name)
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
          (name === "alternative_text" || name === "expression")
        ) {
          textCodePoints = addUnicodeCodePointsUpToLimit(
            canonical,
            textCodePoints,
            TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS,
          )
          if (textCodePoints > TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS) {
            return {
              violation: {
                message: `RichText supports at most ${TELEGRAM_RICH_MESSAGE_MAX_TEXT_CODE_POINTS} cumulative Unicode code points`,
                path: [...entry.path, name],
              },
            }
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

const findTelegramJsonViolation = (
  root: unknown,
): TelegramJsonViolation | undefined => {
  let nodeCount = 0
  let propertyCount = 0
  let stringCodePoints = 0
  const seenObjects = new WeakSet<object>()
  const entries: TelegramJsonInspectionEntry[] = [
    { depth: 0, path: [], value: root },
  ]

  while (entries.length > 0) {
    const entry = entries.pop()
    if (!entry) {
      break
    }

    const { depth, path, value } = entry

    if (depth > TELEGRAM_JSON_MAX_DEPTH) {
      return {
        message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_DEPTH} levels of nesting`,
        path,
      }
    }

    if (value === null || typeof value === "boolean") {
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
          message: `Rich Message JSON strings support at most ${TELEGRAM_JSON_MAX_STRING_CODE_POINTS} cumulative Unicode code points`,
          path,
        }
      }
      continue
    }

    if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        return { message: jsonCompatibilityMessage, path }
      }
      continue
    }

    if (typeof value !== "object") {
      return { message: jsonCompatibilityMessage, path }
    }

    nodeCount += 1
    if (nodeCount > TELEGRAM_JSON_MAX_NODES) {
      return {
        message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_NODES} object or array nodes`,
        path,
      }
    }

    if (seenObjects.has(value)) {
      return {
        message: "Rich Message extension fields cannot contain circular values",
        path,
      }
    }

    seenObjects.add(value)

    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) {
        return {
          message:
            'Property key "__proto__" is not allowed in Rich Message JSON',
          path: [...path, "__proto__"],
        }
      }

      propertyCount += value.length
      if (propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
        return {
          message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} properties and array elements`,
          path,
        }
      }

      if (Object.getOwnPropertySymbols(value).length > 0) {
        return { message: jsonCompatibilityMessage, path }
      }

      const extraKeys = Object.getOwnPropertyNames(value).filter((key) => {
        if (key === "length") {
          return false
        }
        const index = Number(key)
        return !(
          Number.isInteger(index) &&
          index >= 0 &&
          index < value.length &&
          String(index) === key
        )
      })

      if (extraKeys.length > 0) {
        const key = extraKeys.sort()[0]
        propertyCount += extraKeys.length
        if (propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
          return {
            message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} properties and array elements`,
            path: key ? [...path, key] : path,
          }
        }
        if (key && dangerousTelegramJsonKeys.has(key)) {
          return {
            message: `Property key "${key}" is not allowed in Rich Message JSON`,
            path: [...path, key],
          }
        }
        return {
          message: jsonCompatibilityMessage,
          path: key ? [...path, key] : path,
        }
      }

      for (let index = value.length - 1; index >= 0; index -= 1) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index))
        if (!(descriptor && "value" in descriptor)) {
          return {
            message: jsonCompatibilityMessage,
            path: [...path, index],
          }
        }
        entries.push({
          depth: depth + 1,
          path: [...path, index],
          value: descriptor.value,
        })
      }
      continue
    }

    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) {
      return {
        message: 'Property key "__proto__" is not allowed in Rich Message JSON',
        path: [...path, "__proto__"],
      }
    }

    if (Object.getOwnPropertySymbols(value).length > 0) {
      return { message: jsonCompatibilityMessage, path }
    }

    const keys = Object.getOwnPropertyNames(value).sort()
    propertyCount += keys.length
    if (propertyCount > TELEGRAM_JSON_MAX_PROPERTIES) {
      return {
        message: `Rich Message JSON supports at most ${TELEGRAM_JSON_MAX_PROPERTIES} properties and array elements`,
        path,
      }
    }
    for (let index = keys.length - 1; index >= 0; index -= 1) {
      const key = keys[index]
      if (!key) {
        continue
      }
      if (dangerousTelegramJsonKeys.has(key)) {
        return {
          message: `Property key "${key}" is not allowed in Rich Message JSON`,
          path: [...path, key],
        }
      }

      const descriptor = Object.getOwnPropertyDescriptor(value, key)
      if (!(descriptor?.enumerable && "value" in descriptor)) {
        return {
          message: jsonCompatibilityMessage,
          path: [...path, key],
        }
      }
      entries.push({
        depth: depth + 1,
        path: [...path, key],
        value: descriptor.value,
      })
    }
  }

  return
}

const telegramSafeJsonGuardSchema = z.unknown().superRefine((value, ctx) => {
  let violation: TelegramJsonViolation | undefined
  try {
    violation = findTelegramJsonViolation(value)
  } catch {
    violation = { message: jsonCompatibilityMessage, path: [] }
  }
  if (violation) {
    ctx.addIssue({
      code: "custom",
      message: violation.message,
      path: violation.path,
    })
  }
})

const telegramJsonValueSchema = z
  .unknown()
  .transform((value) => value as TelegramJsonValue)

const telegramInputRichBlockShapeSchema = z
  .object({
    type: telegramRichBlockTypes,
  })
  .catchall(telegramJsonValueSchema)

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

const telegramInputMediaShapeSchema = z
  .object({
    type: telegramRichMessageMediaTypes,
    media: nonBlankStringSchema,
  })
  .catchall(telegramJsonValueSchema)

const telegramInputRichMessageMediaShapeSchema = z.strictObject({
  id: z
    .string()
    .min(1)
    .max(TELEGRAM_RICH_MESSAGE_MAX_MEDIA_ID_LENGTH)
    .regex(/^[A-Za-z0-9_-]+$/),
  media: telegramInputMediaShapeSchema,
})

export const telegramInputRichMessageMediaSchema =
  telegramSafeJsonGuardSchema.pipe(telegramInputRichMessageMediaShapeSchema)
export type TelegramInputRichMessageMedia = z.infer<
  typeof telegramInputRichMessageMediaSchema
>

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

const telegramRichTextBlockPropertyNames = [
  "text",
  "summary",
  "credit",
] as const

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
  value: unknown,
): void => {
  if (value === undefined) {
    return
  }

  entries.push({ baseBlockDepth, path, value })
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
        block[key],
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
      blockCount += block.items.length
      if (blockCount > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS) {
        break
      }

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
      blockCount += block.cells.length
      if (blockCount > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS) {
        break
      }

      appendTelegramRichTextEntry(
        richTextEntries,
        entry.blockDepth,
        [...entry.path, "caption"],
        block.caption,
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
            cell.text,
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
          block.caption[key],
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
  media?: TelegramInputRichMessageMedia[]
}

type TelegramRichMessageRepresentation =
  | {
      html: string
      markdown?: never
      blocks?: never
    }
  | {
      html?: never
      markdown: string
      blocks?: never
    }
  | {
      html?: never
      markdown?: never
      blocks: TelegramInputRichBlock[]
    }

type TelegramRichMessageContract = TelegramRichMessageCommon &
  TelegramRichMessageRepresentation
type TelegramRichDraftMessageContract = TelegramRichMessageContract

const telegramRichMessageCommonShape = {
  isRtl: z.boolean().optional(),
  skipEntityDetection: z.boolean().optional(),
  media: z
    .array(telegramInputRichMessageMediaShapeSchema)
    .max(TELEGRAM_RICH_MESSAGE_MAX_MEDIA)
    .optional(),
}

const telegramRichMessageBaseSchema = z.union([
  z.strictObject({
    ...telegramRichMessageCommonShape,
    html: nonBlankTextSchema,
    markdown: z.never().optional(),
    blocks: z.never().optional(),
  }),
  z.strictObject({
    ...telegramRichMessageCommonShape,
    html: z.never().optional(),
    markdown: nonBlankTextSchema,
    blocks: z.never().optional(),
  }),
  z.strictObject({
    ...telegramRichMessageCommonShape,
    html: z.never().optional(),
    markdown: z.never().optional(),
    blocks: z
      .array(telegramInputRichBlockShapeSchema)
      .min(1)
      .max(TELEGRAM_RICH_MESSAGE_MAX_BLOCKS),
  }),
])

type TelegramCanonicalBlock = Record<string, unknown> & {
  type: TelegramRichBlockType
}

type TelegramBlockReconstructionEntry = {
  destination: TelegramCanonicalBlock[]
  index: number
  source: TelegramCanonicalBlock
}

const canonicalizeEstablishedRichText = (
  value: unknown,
): TelegramRichText | undefined => {
  const result = telegramRichTextSchema.safeParse(value)
  return result.success ? result.data : undefined
}

const reconstructTelegramRichBlocks = (
  sourceBlocks: readonly TelegramCanonicalBlock[],
): TelegramCanonicalBlock[] | undefined => {
  const canonicalBlocks = new Array<TelegramCanonicalBlock>(sourceBlocks.length)
  const entries: TelegramBlockReconstructionEntry[] = sourceBlocks.map(
    (source, index) => ({ destination: canonicalBlocks, index, source }),
  )
  let reconstructedBlockCount = 0

  while (entries.length > 0) {
    const entry = entries.pop()
    if (!entry) {
      break
    }

    reconstructedBlockCount += 1
    if (reconstructedBlockCount > TELEGRAM_RICH_MESSAGE_MAX_BLOCKS) {
      return
    }

    const block: TelegramCanonicalBlock = { ...entry.source }
    entry.destination[entry.index] = block

    for (const key of telegramRichTextBlockPropertyNames) {
      if (entry.source[key] !== undefined) {
        const canonical = canonicalizeEstablishedRichText(entry.source[key])
        if (canonical === undefined) {
          return
        }
        block[key] = canonical
      }
    }

    if (
      telegramNestedRichBlockTypes.has(entry.source.type) &&
      Array.isArray(entry.source.blocks)
    ) {
      const nestedSources = entry.source.blocks as TelegramCanonicalBlock[]
      const nestedBlocks = new Array<TelegramCanonicalBlock>(
        nestedSources.length,
      )
      block.blocks = nestedBlocks
      for (let index = nestedSources.length - 1; index >= 0; index -= 1) {
        const source = nestedSources[index]
        if (source) {
          entries.push({ destination: nestedBlocks, index, source })
        }
      }
    }

    if (entry.source.type === "list" && Array.isArray(entry.source.items)) {
      block.items = entry.source.items.map((sourceItem) => {
        if (!isTelegramJsonObject(sourceItem)) {
          return sourceItem
        }

        const item = { ...sourceItem }
        if (!Array.isArray(sourceItem.blocks)) {
          return item
        }

        const nestedSources = sourceItem.blocks as TelegramCanonicalBlock[]
        const nestedBlocks = new Array<TelegramCanonicalBlock>(
          nestedSources.length,
        )
        item.blocks = nestedBlocks
        for (let index = nestedSources.length - 1; index >= 0; index -= 1) {
          const source = nestedSources[index]
          if (source) {
            entries.push({ destination: nestedBlocks, index, source })
          }
        }
        return item
      })
    }

    if (entry.source.type === "table" && Array.isArray(entry.source.cells)) {
      if (entry.source.caption !== undefined) {
        const canonicalCaption = canonicalizeEstablishedRichText(
          entry.source.caption,
        )
        if (canonicalCaption === undefined) {
          return
        }
        block.caption = canonicalCaption
      }
      const canonicalRows: unknown[] = []
      for (const sourceRow of entry.source.cells) {
        if (!Array.isArray(sourceRow)) {
          canonicalRows.push(sourceRow)
          continue
        }

        const canonicalRow: unknown[] = []
        for (const sourceCell of sourceRow) {
          if (!isTelegramJsonObject(sourceCell)) {
            canonicalRow.push(sourceCell)
            continue
          }
          const cell = { ...sourceCell }
          if (sourceCell.text !== undefined) {
            const canonicalText = canonicalizeEstablishedRichText(
              sourceCell.text,
            )
            if (canonicalText === undefined) {
              return
            }
            cell.text = canonicalText
          }
          canonicalRow.push(cell)
        }
        canonicalRows.push(canonicalRow)
      }
      block.cells = canonicalRows
    }

    if (
      telegramRichBlockCaptionTypes.has(entry.source.type) &&
      isTelegramJsonObject(entry.source.caption)
    ) {
      const sourceCaption = entry.source.caption
      const caption = { ...sourceCaption }
      for (const key of ["text", "credit"] as const) {
        if (sourceCaption[key] !== undefined) {
          const canonical = canonicalizeEstablishedRichText(sourceCaption[key])
          if (canonical === undefined) {
            return
          }
          caption[key] = canonical
        }
      }
      block.caption = caption
    }
  }

  return canonicalBlocks
}

const detachTelegramRichMessageBlocks = <
  Message extends TelegramRichMessageContract,
>(
  message: Message,
): Message | undefined => {
  if (!message.blocks) {
    return message
  }

  const blocks = reconstructTelegramRichBlocks(
    message.blocks as TelegramCanonicalBlock[],
  )
  if (!blocks) {
    return
  }

  return { ...message, blocks } as Message
}

const createTelegramRichMessageSchema = ({
  allowAttachMedia,
  allowThinking,
}: {
  allowAttachMedia: boolean
  allowThinking: boolean
}) =>
  telegramSafeJsonGuardSchema.pipe(
    telegramRichMessageBaseSchema
      .superRefine((message, ctx) => {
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

          for (const entry of blockInspection.richTextEntries) {
            const result = telegramRichTextSchema.safeParse(entry.value)
            if (!result.success) {
              for (const issue of result.error.issues) {
                ctx.addIssue({
                  code: "custom",
                  message: issue.message,
                  path: [...entry.path, ...issue.path],
                })
              }
            }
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
      })
      .transform((message, ctx) => {
        const detached = detachTelegramRichMessageBlocks(message)
        if (!detached) {
          ctx.addIssue({
            code: "custom",
            message: richTextStructureMessage,
            path: ["blocks"],
          })
          return z.NEVER
        }
        return detached
      }),
  )

export const telegramRichMessageSchema = createTelegramRichMessageSchema({
  allowAttachMedia: true,
  allowThinking: false,
}) as z.ZodType<TelegramRichMessageContract>
export type TelegramRichMessage = z.infer<typeof telegramRichMessageSchema>

export const telegramRichDraftMessageSchema = createTelegramRichMessageSchema({
  allowAttachMedia: false,
  allowThinking: true,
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
