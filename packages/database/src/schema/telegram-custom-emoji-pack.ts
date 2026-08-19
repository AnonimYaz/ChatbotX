import { index, jsonb, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core"
import { bigintAsString, sharedColumns } from "../partials/shared"
import { workspaceModel } from "./workspace"

export type TelegramCustomEmojiPackEmoji = Readonly<{
  customEmojiId: string
  fallback: string
  previewFileId: string | null
  previewFormat: "image" | "video" | null
  needsRepainting: boolean
}>

export const telegramCustomEmojiPackModel = pgTable(
  "TelegramCustomEmojiPack",
  {
    ...sharedColumns,
    workspaceId: bigintAsString()
      .notNull()
      .references(() => workspaceModel.id, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    name: text().notNull(),
    title: text().notNull(),
    sourceUrl: text().notNull(),
    emojis: jsonb().$type<TelegramCustomEmojiPackEmoji[]>().notNull(),
  },
  (table) => [
    index("TelegramCustomEmojiPack_workspaceId_idx").using(
      "btree",
      table.workspaceId.asc().nullsLast(),
    ),
    uniqueIndex("TelegramCustomEmojiPack_workspaceId_name_key").on(
      table.workspaceId,
      table.name,
    ),
  ],
)
