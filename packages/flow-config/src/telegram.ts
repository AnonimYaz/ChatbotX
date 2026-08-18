import { z } from "zod"

const nonEmptyStringSchema = z.string().trim().min(1)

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

export const telegramMessageEntitySchema = z
  .object({
    type: telegramMessageEntityTypes,
    offset: z.number().int().nonnegative(),
    length: z.number().int().positive(),
    url: z.url().optional(),
    user: telegramUserSchema.optional(),
    language: nonEmptyStringSchema.optional(),
    customEmojiId: nonEmptyStringSchema.optional(),
    unixTime: z.number().int().optional(),
    dateTimeFormat: nonEmptyStringSchema.optional(),
  })
  .superRefine((entity, ctx) => {
    if (entity.type === "text_link" && entity.url === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "text_link entities require a URL",
        path: ["url"],
      })
    }
    if (entity.type === "text_mention" && entity.user === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "text_mention entities require a user",
        path: ["user"],
      })
    }
    if (entity.type === "custom_emoji" && entity.customEmojiId === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "custom_emoji entities require a custom emoji ID",
        path: ["customEmojiId"],
      })
    }
    if (entity.type === "date_time" && entity.unixTime === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "date_time entities require a Unix time",
        path: ["unixTime"],
      })
    }
  })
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
    text: nonEmptyStringSchema,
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
    html: nonEmptyStringSchema.optional(),
    markdown: nonEmptyStringSchema.optional(),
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
    html: nonEmptyStringSchema.optional(),
    entities: z.array(telegramMessageEntitySchema).optional(),
  })
  .refine(
    ({ html, entities }) => html === undefined || entities === undefined,
    { message: "HTML and entities cannot be combined" },
  )
export type TelegramMessageOptions = z.infer<
  typeof telegramMessageOptionsSchema
>
