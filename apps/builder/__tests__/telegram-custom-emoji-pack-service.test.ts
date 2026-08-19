import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  decryptObject: vi.fn(),
  deletePack: vi.fn(),
  findIntegration: vi.fn(),
  findPack: vi.fn(),
  getStickerSet: vi.fn(),
  listPacks: vi.fn(),
  upsertPack: vi.fn(),
}))

vi.mock("@chatbotx.io/business", () => ({
  telegramCustomEmojiPackService: {
    delete: mocks.deletePack,
    findByIdForWorkspace: mocks.findPack,
    list: mocks.listPacks,
    upsert: mocks.upsertPack,
  },
  telegramIntegrationService: {
    findFirstByWorkspaceId: mocks.findIntegration,
  },
}))

vi.mock("@chatbotx.io/encryption", () => ({
  encryptedDataSchema: { parse: (value: unknown) => value },
  encryptUtils: { decryptObject: mocks.decryptObject },
}))

vi.mock("@chatbotx.io/integration-telegram", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@chatbotx.io/integration-telegram")>()
  return { ...actual, getStickerSet: mocks.getStickerSet }
})

const {
  getTelegramCustomEmojiPreviewSource,
  importTelegramCustomEmojiPack,
  refreshTelegramCustomEmojiPack,
} = await import(
  "../src/features/telegram/server/telegram-custom-emoji-pack-service"
)

const WORKSPACE_ID = "workspace-1"
const PACK_ID = "pack-1"
const PACK_LINK = "https://t.me/addemoji/favorite_pack_by_example_bot"
const SYNTHETIC_AUTH = {
  authType: "secretText" as const,
  secretText: "123456789:TEST_ONLY_BOT_TOKEN",
}
const telegramSet = {
  name: "favorite_pack_by_example_bot",
  title: "Favorite pack",
  sticker_type: "custom_emoji",
  stickers: [
    {
      file_id: "sticker-file",
      file_unique_id: "sticker-unique",
      width: 100,
      height: 100,
      type: "custom_emoji",
      emoji: "👍",
      custom_emoji_id: "5368324170671202286",
      thumbnail: {
        file_id: "thumbnail-file",
        file_unique_id: "thumbnail-unique",
        width: 100,
        height: 100,
      },
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.findIntegration.mockResolvedValue({
    id: "integration-1",
    auth: { encrypted: true },
  })
  mocks.decryptObject.mockResolvedValue(SYNTHETIC_AUTH)
  mocks.getStickerSet.mockResolvedValue(telegramSet)
})

describe("Telegram custom emoji pack orchestration", () => {
  test("imports an explicit pack link through the workspace Telegram integration", async () => {
    const stored = { id: PACK_ID, workspaceId: WORKSPACE_ID }
    mocks.upsertPack.mockResolvedValueOnce(stored)

    await expect(
      importTelegramCustomEmojiPack({
        workspaceId: WORKSPACE_ID,
        link: PACK_LINK,
      }),
    ).resolves.toBe(stored)

    expect(mocks.getStickerSet).toHaveBeenCalledWith(
      SYNTHETIC_AUTH,
      telegramSet.name,
    )
    expect(mocks.upsertPack).toHaveBeenCalledWith({
      workspaceId: WORKSPACE_ID,
      name: telegramSet.name,
      title: telegramSet.title,
      sourceUrl: PACK_LINK,
      emojis: [
        {
          customEmojiId: "5368324170671202286",
          fallback: "👍",
          previewFileId: "thumbnail-file",
          previewFormat: "image",
          needsRepainting: false,
        },
      ],
    })
  })

  test("requires a connected Telegram integration", async () => {
    mocks.findIntegration.mockResolvedValueOnce(undefined)

    await expect(
      importTelegramCustomEmojiPack({
        workspaceId: WORKSPACE_ID,
        link: PACK_LINK,
      }),
    ).rejects.toThrowError(
      "Connect a Telegram bot before importing emoji packs",
    )
    expect(mocks.getStickerSet).not.toHaveBeenCalled()
  })

  test("refreshes only a pack scoped to the workspace", async () => {
    mocks.findPack.mockResolvedValueOnce({
      id: PACK_ID,
      workspaceId: WORKSPACE_ID,
      name: telegramSet.name,
      sourceUrl: PACK_LINK,
    })
    mocks.upsertPack.mockResolvedValueOnce({ id: PACK_ID })

    await refreshTelegramCustomEmojiPack({
      workspaceId: WORKSPACE_ID,
      packId: PACK_ID,
    })

    expect(mocks.findPack).toHaveBeenCalledWith({
      id: PACK_ID,
      workspaceId: WORKSPACE_ID,
    })
    expect(mocks.getStickerSet).toHaveBeenCalledWith(
      SYNTHETIC_AUTH,
      telegramSet.name,
    )
  })

  test("resolves preview metadata without returning a bot token URL", async () => {
    mocks.findPack.mockResolvedValueOnce({
      id: PACK_ID,
      workspaceId: WORKSPACE_ID,
      emojis: [
        {
          customEmojiId: "5368324170671202286",
          fallback: "👍",
          previewFileId: "thumbnail-file",
          previewFormat: "image",
          needsRepainting: false,
        },
      ],
    })

    await expect(
      getTelegramCustomEmojiPreviewSource({
        workspaceId: WORKSPACE_ID,
        packId: PACK_ID,
        customEmojiId: "5368324170671202286",
      }),
    ).resolves.toEqual({
      auth: SYNTHETIC_AUTH,
      fileId: "thumbnail-file",
      format: "image",
    })
  })
})
