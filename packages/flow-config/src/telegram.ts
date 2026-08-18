import { z } from "zod"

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

const safeTelegramUrlProtocols = new Set(["http:", "https:", "tg:"])

const hasSafeTelegramUrlProtocol = (value: string): boolean => {
  try {
    return safeTelegramUrlProtocols.has(new URL(value).protocol)
  } catch {
    return false
  }
}

const safeTelegramUrlSchema = z.url().refine(hasSafeTelegramUrlProtocol, {
  message: "URL must use the http, https, or tg protocol",
})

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
    customEmojiId: nonBlankStringSchema,
  }),
  z.strictObject({
    type: z.literal("date_time"),
    ...telegramMessageEntityRangeShape,
    unixTime: safeIntegerSchema,
    dateTimeFormat: nonBlankStringSchema.optional(),
  }),
])
export type TelegramMessageEntity = z.infer<typeof telegramMessageEntitySchema>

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
): boolean =>
  entities.every(({ offset, length }) => {
    const end = offset + length

    return (
      Number.isSafeInteger(offset) &&
      offset >= 0 &&
      Number.isSafeInteger(length) &&
      length > 0 &&
      Number.isSafeInteger(end) &&
      end <= text.length &&
      isUtf16CodePointBoundary(text, offset) &&
      isUtf16CodePointBoundary(text, end)
    )
  })

export const telegramMessageBlockSchema = z
  .strictObject({
    text: nonBlankTextSchema,
    entities: z.array(telegramMessageEntitySchema),
  })
  .superRefine((block, ctx) => {
    if (!validateTelegramEntityRanges(block.text, block.entities)) {
      ctx.addIssue({
        code: "custom",
        message: "Entity ranges must fit within the block text",
        path: ["entities"],
      })
    }
  })
export type TelegramMessageBlock = z.infer<typeof telegramMessageBlockSchema>

export const telegramRichMessageSchema = z
  .strictObject({
    html: nonBlankTextSchema.optional(),
    markdown: nonBlankTextSchema.optional(),
    blocks: z.array(telegramMessageBlockSchema).min(1).optional(),
  })
  .refine(
    ({ html, markdown, blocks }) =>
      [html, markdown, blocks].filter((value) => value !== undefined).length ===
      1,
    { message: "Exactly one rich-message representation is required" },
  )
export type TelegramRichMessage = z.infer<typeof telegramRichMessageSchema>

export const telegramMessageOptionsSchema = z
  .strictObject({
    html: nonBlankTextSchema.optional(),
    entities: z.array(telegramMessageEntitySchema).optional(),
  })
  .refine(
    ({ html, entities }) => html === undefined || entities === undefined,
    { message: "HTML and entities cannot be combined" },
  )
export type TelegramMessageOptions = z.infer<
  typeof telegramMessageOptionsSchema
>
