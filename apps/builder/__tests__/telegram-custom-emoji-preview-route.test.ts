import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  assertAccess: vi.fn(),
  getCurrentUserId: vi.fn(),
  getPreviewSource: vi.fn(),
  proxyPreview: vi.fn(),
}))

vi.mock("@/lib/auth/utils", () => ({
  assertCurrentUserCanAccessChatbot: mocks.assertAccess,
  getCurrentUserId: mocks.getCurrentUserId,
}))

vi.mock(
  "../src/features/telegram/server/telegram-custom-emoji-pack-service",
  () => ({
    getTelegramCustomEmojiPreviewSource: mocks.getPreviewSource,
  }),
)

vi.mock(
  "../src/features/telegram/server/telegram-custom-emoji-preview",
  () => ({
    proxyTelegramCustomEmojiPreview: mocks.proxyPreview,
  }),
)

vi.mock("@chatbotx.io/integration-telegram", () => ({
  getTelegramFileUrl: vi.fn(),
}))

import { GET } from "../src/app/api/workspaces/[workspaceId]/telegram/custom-emoji-packs/[packId]/emojis/[customEmojiId]/preview/route"

const context = {
  params: Promise.resolve({
    workspaceId: "10",
    packId: "20",
    customEmojiId: "5368324170671202286",
  }),
}

describe("Telegram custom emoji preview route auth", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getCurrentUserId.mockResolvedValue("30")
    mocks.assertAccess.mockResolvedValue(undefined)
    mocks.getPreviewSource.mockResolvedValue({})
    mocks.proxyPreview.mockResolvedValue(
      new Response("preview", { status: 200 }),
    )
  })

  test("returns 401 before workspace lookup when there is no session", async () => {
    mocks.getCurrentUserId.mockResolvedValue(null)

    const response = await GET(undefined as never, context)

    expect(response.status).toBe(401)
    expect(mocks.assertAccess).not.toHaveBeenCalled()
    expect(mocks.getPreviewSource).not.toHaveBeenCalled()
  })

  test("returns 404 when the signed-in user cannot access the workspace", async () => {
    mocks.assertAccess.mockRejectedValue(new Error("not associated"))

    const response = await GET(undefined as never, context)

    expect(response.status).toBe(404)
    expect(mocks.getPreviewSource).not.toHaveBeenCalled()
  })

  test("serves the proxied preview after authorization", async () => {
    const response = await GET(undefined as never, context)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe("preview")
    expect(mocks.getPreviewSource).toHaveBeenCalledWith({
      workspaceId: "10",
      packId: "20",
      customEmojiId: "5368324170671202286",
    })
  })
})
