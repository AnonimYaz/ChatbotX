import { z } from "zod"
import { workspaceAuthorizedMidddleware } from "@/middlewares/auth"
import { authorizedAPI } from "@/orpc"
import {
  importTelegramCustomEmojiPackRequest,
  listTelegramCustomEmojiPacksRequest,
  listTelegramCustomEmojiPacksResponse,
  mutateTelegramCustomEmojiPackRequest,
  telegramCustomEmojiPackResource,
} from "../schema/custom-emoji-pack"
import {
  deleteTelegramCustomEmojiPack,
  importTelegramCustomEmojiPack,
  listTelegramCustomEmojiPacks,
  refreshTelegramCustomEmojiPack,
} from "../server/telegram-custom-emoji-pack-service"

export const telegramCustomEmojiAPIs = {
  listTelegramCustomEmojiPacksAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/telegram/custom-emoji-packs",
      summary: "List Telegram custom emoji packs",
      tags: ["Telegram"],
    })
    .input(listTelegramCustomEmojiPacksRequest)
    .output(listTelegramCustomEmojiPacksResponse)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => ({
      data: await listTelegramCustomEmojiPacks(input.workspaceId),
    })),

  importTelegramCustomEmojiPackAPI: authorizedAPI
    .route({
      method: "POST",
      path: "/workspaces/{workspaceId}/telegram/custom-emoji-packs",
      summary: "Import a Telegram custom emoji pack",
      tags: ["Telegram"],
    })
    .input(importTelegramCustomEmojiPackRequest)
    .output(telegramCustomEmojiPackResource)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => await importTelegramCustomEmojiPack(input)),

  refreshTelegramCustomEmojiPackAPI: authorizedAPI
    .route({
      method: "POST",
      path: "/workspaces/{workspaceId}/telegram/custom-emoji-packs/{packId}/refresh",
      summary: "Refresh a Telegram custom emoji pack",
      tags: ["Telegram"],
    })
    .input(mutateTelegramCustomEmojiPackRequest)
    .output(telegramCustomEmojiPackResource)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => await refreshTelegramCustomEmojiPack(input)),

  deleteTelegramCustomEmojiPackAPI: authorizedAPI
    .route({
      method: "DELETE",
      path: "/workspaces/{workspaceId}/telegram/custom-emoji-packs/{packId}",
      summary: "Delete a Telegram custom emoji pack",
      tags: ["Telegram"],
    })
    .input(mutateTelegramCustomEmojiPackRequest)
    .output(z.void())
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => {
      await deleteTelegramCustomEmojiPack(input)
    }),
}
