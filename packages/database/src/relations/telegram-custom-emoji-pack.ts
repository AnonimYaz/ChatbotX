import { defineRelationsPart } from "drizzle-orm"
// biome-ignore lint/performance/noNamespaceImport: drizzle schema
import * as schema from "../schema"

export const telegramCustomEmojiPackRelations = defineRelationsPart(
  schema,
  (r) => ({
    telegramCustomEmojiPackModel: {
      workspace: r.one.workspaceModel({
        from: r.telegramCustomEmojiPackModel.workspaceId,
        to: r.workspaceModel.id,
        optional: false,
      }),
    },
  }),
)
