import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => {
  const findMany = vi.fn()
  const findFirstPack = vi.fn()
  const findFirstIntegration = vi.fn()
  const returning = vi.fn()
  const onConflictDoUpdate = vi.fn(() => ({ returning }))
  const values = vi.fn(() => ({ onConflictDoUpdate }))
  const insert = vi.fn(() => ({ values }))
  const deleteWhere = vi.fn()
  const deleteFrom = vi.fn(() => ({ where: deleteWhere }))
  return {
    and: vi.fn((...conditions: unknown[]) => ({ conditions })),
    deleteFrom,
    deleteWhere,
    eq: vi.fn((column: unknown, value: unknown) => ({ column, value })),
    findFirstIntegration,
    findFirstPack,
    findMany,
    insert,
    onConflictDoUpdate,
    returning,
    values,
  }
})

vi.mock("@chatbotx.io/database/client", () => ({
  and: mocks.and,
  db: {
    delete: mocks.deleteFrom,
    insert: mocks.insert,
    query: {
      integrationTelegramModel: {
        findFirst: mocks.findFirstIntegration,
      },
      telegramCustomEmojiPackModel: {
        findFirst: mocks.findFirstPack,
        findMany: mocks.findMany,
      },
    },
  },
  eq: mocks.eq,
}))

vi.mock("@chatbotx.io/redis", () => ({
  invalidateCacheByTags: vi.fn(async () => undefined),
}))

vi.mock("@chatbotx.io/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@chatbotx.io/utils")>()
  return {
    ...actual,
    createId: vi.fn(() => "generated-pack-id"),
  }
})

const { telegramCustomEmojiPackService, telegramIntegrationService } =
  await import("../src/integration-telegram/service")

const packInput = {
  workspaceId: "workspace-1",
  name: "favorite_pack_by_example_bot",
  title: "Favorite pack",
  sourceUrl: "https://t.me/addemoji/favorite_pack_by_example_bot",
  emojis: [
    {
      customEmojiId: "5368324170671202286",
      fallback: "👍",
      previewFileId: "thumbnail-file",
      previewFormat: "image" as const,
      needsRepainting: false,
    },
  ],
}

describe("telegramCustomEmojiPackService", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test("lists only packs from the requested workspace", async () => {
    mocks.findMany.mockResolvedValueOnce([{ id: "pack-1" }])

    await expect(
      telegramCustomEmojiPackService.list(packInput.workspaceId),
    ).resolves.toEqual([{ id: "pack-1" }])
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { workspaceId: packInput.workspaceId },
      orderBy: { title: "asc" },
    })
  })

  test("upserts a normalized pack by workspace and Telegram set name", async () => {
    const stored = { id: "pack-1", ...packInput }
    mocks.returning.mockResolvedValueOnce([stored])

    await expect(
      telegramCustomEmojiPackService.upsert(packInput),
    ).resolves.toEqual(stored)
    expect(mocks.values).toHaveBeenCalledWith({
      id: "generated-pack-id",
      ...packInput,
    })
    expect(mocks.onConflictDoUpdate).toHaveBeenCalledOnce()
  })

  test("finds a pack with both workspace and pack id scope", async () => {
    mocks.findFirstPack.mockResolvedValueOnce({ id: "pack-1" })

    await expect(
      telegramCustomEmojiPackService.findByIdForWorkspace({
        id: "pack-1",
        workspaceId: packInput.workspaceId,
      }),
    ).resolves.toEqual({ id: "pack-1" })
    expect(mocks.findFirstPack).toHaveBeenCalledWith({
      where: { id: "pack-1", workspaceId: packInput.workspaceId },
    })
  })

  test("deletes a pack with both workspace and pack id scope", async () => {
    mocks.deleteWhere.mockResolvedValueOnce(undefined)

    await telegramCustomEmojiPackService.delete({
      id: "pack-1",
      workspaceId: packInput.workspaceId,
    })

    expect(mocks.eq).toHaveBeenCalledWith(expect.anything(), "pack-1")
    expect(mocks.eq).toHaveBeenCalledWith(
      expect.anything(),
      packInput.workspaceId,
    )
    expect(mocks.deleteWhere).toHaveBeenCalledOnce()
  })
})

describe("telegramIntegrationService", () => {
  test("finds credentials only in the requested workspace", async () => {
    mocks.findFirstIntegration.mockResolvedValueOnce({ id: "integration-1" })

    await expect(
      telegramIntegrationService.findFirstByWorkspaceId(packInput.workspaceId),
    ).resolves.toEqual({ id: "integration-1" })
    expect(mocks.findFirstIntegration).toHaveBeenCalledWith({
      where: { workspaceId: packInput.workspaceId },
      orderBy: { createdAt: "asc" },
    })
  })
})
