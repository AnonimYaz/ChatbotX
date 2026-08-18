import { z } from "zod"

const nonEmptyStringSchema = z.string().trim().min(1)
const nonBlankTextSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: "Text must contain at least one non-whitespace character",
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

export const telegramUserSchema = z.object({
  id: z.number().int(),
  isBot: z.boolean(),
  firstName: nonEmptyStringSchema,
})
export type TelegramUser = z.infer<typeof telegramUserSchema>

const telegramMessageEntityRangeShape = {
  offset: z.number().int().nonnegative(),
  length: z.number().int().positive(),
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
    language: nonEmptyStringSchema.optional(),
  }),
  z.strictObject({
    type: z.literal("text_link"),
    ...telegramMessageEntityRangeShape,
    url: z.url(),
  }),
  z.strictObject({
    type: z.literal("text_mention"),
    ...telegramMessageEntityRangeShape,
    user: telegramUserSchema,
  }),
  z.strictObject({
    type: z.literal("custom_emoji"),
    ...telegramMessageEntityRangeShape,
    customEmojiId: nonEmptyStringSchema,
  }),
  z.strictObject({
    type: z.literal("date_time"),
    ...telegramMessageEntityRangeShape,
    unixTime: z.number().int(),
    dateTimeFormat: nonEmptyStringSchema.optional(),
  }),
])
export type TelegramMessageEntity = z.infer<typeof telegramMessageEntitySchema>

type TelegramEntityRange = Pick<TelegramMessageEntity, "offset" | "length">

export const validateTelegramEntityRanges = (
  text: string,
  entities: readonly TelegramEntityRange[],
): boolean =>
  entities.every(
    ({ offset, length }) =>
      Number.isInteger(offset) &&
      offset >= 0 &&
      Number.isInteger(length) &&
      length > 0 &&
      offset + length <= text.length,
  )

export const telegramMessageBlockSchema = z
  .object({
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
  .object({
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
  .object({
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
