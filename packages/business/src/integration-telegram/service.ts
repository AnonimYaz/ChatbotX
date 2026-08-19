import { and, db, eq } from "@chatbotx.io/database/client"
import {
  type TelegramCustomEmojiPackEmoji,
  telegramCustomEmojiPackModel,
} from "@chatbotx.io/database/schema"
import type {
  IntegrationTelegramModel,
  TelegramCustomEmojiPackModel,
} from "@chatbotx.io/database/types"
import { createId } from "@chatbotx.io/utils"
import { BaseService } from "../base.service"

export type UpsertTelegramCustomEmojiPackInput = Readonly<{
  workspaceId: string
  name: string
  title: string
  sourceUrl: string
  emojis: TelegramCustomEmojiPackEmoji[]
}>

class TelegramCustomEmojiPackService extends BaseService {
  list(workspaceId: string): Promise<TelegramCustomEmojiPackModel[]> {
    return db.query.telegramCustomEmojiPackModel.findMany({
      where: { workspaceId },
      orderBy: { title: "asc" },
    })
  }

  findByIdForWorkspace(input: { id: string; workspaceId: string }) {
    return db.query.telegramCustomEmojiPackModel.findFirst({
      where: { id: input.id, workspaceId: input.workspaceId },
    })
  }

  async upsert(
    input: UpsertTelegramCustomEmojiPackInput,
  ): Promise<TelegramCustomEmojiPackModel> {
    const [pack] = await db
      .insert(telegramCustomEmojiPackModel)
      .values({ id: createId(), ...input })
      .onConflictDoUpdate({
        target: [
          telegramCustomEmojiPackModel.workspaceId,
          telegramCustomEmojiPackModel.name,
        ],
        set: {
          title: input.title,
          sourceUrl: input.sourceUrl,
          emojis: input.emojis,
        },
      })
      .returning()
    if (!pack) {
      throw new Error("Failed to store Telegram custom emoji pack")
    }
    return pack
  }

  async delete(input: { id: string; workspaceId: string }): Promise<void> {
    await db
      .delete(telegramCustomEmojiPackModel)
      .where(
        and(
          eq(telegramCustomEmojiPackModel.id, input.id),
          eq(telegramCustomEmojiPackModel.workspaceId, input.workspaceId),
        ),
      )
  }
}

class TelegramIntegrationService extends BaseService {
  findFirstByWorkspaceId(
    workspaceId: string,
  ): Promise<IntegrationTelegramModel | undefined> {
    return db.query.integrationTelegramModel.findFirst({
      where: { workspaceId },
      orderBy: { createdAt: "asc" },
    })
  }
}

export const telegramCustomEmojiPackService =
  new TelegramCustomEmojiPackService()
export const telegramIntegrationService = new TelegramIntegrationService()
