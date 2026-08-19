import { getTableName } from "drizzle-orm"
import { describe, expect, test } from "vitest"
import { telegramCustomEmojiPackModel } from "../src/schema"

describe("TelegramCustomEmojiPack schema", () => {
  test("is workspace-scoped and stores bounded picker metadata", () => {
    expect(getTableName(telegramCustomEmojiPackModel)).toBe(
      "TelegramCustomEmojiPack",
    )
    expect(telegramCustomEmojiPackModel.workspaceId).toBeDefined()
    expect(telegramCustomEmojiPackModel.name).toBeDefined()
    expect(telegramCustomEmojiPackModel.title).toBeDefined()
    expect(telegramCustomEmojiPackModel.sourceUrl).toBeDefined()
    expect(telegramCustomEmojiPackModel.emojis).toBeDefined()
  })
})
