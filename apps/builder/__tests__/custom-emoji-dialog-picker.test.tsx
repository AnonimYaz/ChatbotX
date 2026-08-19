// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  deletePack: vi.fn(),
  importPack: vi.fn(),
  listPacks: vi.fn(),
  refreshPack: vi.fn(),
}))

vi.mock("@/hooks/routing", () => ({
  useWorkspaceId: () => "42",
}))

vi.mock("@/lib/orpc/orpc", () => ({
  client: {
    telegramCustomEmojiAPIs: {
      deleteTelegramCustomEmojiPackAPI: mocks.deletePack,
      importTelegramCustomEmojiPackAPI: mocks.importPack,
      listTelegramCustomEmojiPacksAPI: mocks.listPacks,
      refreshTelegramCustomEmojiPackAPI: mocks.refreshPack,
    },
  },
}))

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

import { CustomEmojiDialog } from "@/features/telegram/components/custom-emoji-dialog"

const pack = {
  id: "101",
  title: "Reaction Stars",
  name: "reaction_stars_by_example_bot",
  sourceUrl: "https://t.me/addemoji/reaction_stars_by_example_bot",
  createdAt: new Date("2026-08-19T00:00:00Z"),
  updatedAt: new Date("2026-08-19T00:00:00Z"),
  emojis: [
    {
      customEmojiId: "5368324170671202286",
      fallback: "👍",
      previewFileId: "thumb-1",
      previewFormat: "image" as const,
      needsRepainting: false,
    },
  ],
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true
  mocks.listPacks.mockReset().mockResolvedValue({ data: [pack] })
  mocks.importPack.mockReset()
  mocks.refreshPack.mockReset()
  mocks.deletePack.mockReset()
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ""
  vi.restoreAllMocks()
})

const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe("CustomEmojiDialog pack picker", () => {
  test("loads workspace packs and inserts a visual custom emoji", async () => {
    const onInsert = vi.fn()
    act(() => {
      root.render(
        <CustomEmojiDialog onInsert={onInsert} onOpenChange={vi.fn()} open />,
      )
    })
    await flush()

    expect(mocks.listPacks).toHaveBeenCalledWith({ workspaceId: "42" })
    expect(document.body.textContent).toContain("Reaction Stars")
    const emojiButton = document.body.querySelector<HTMLButtonElement>(
      '[data-custom-emoji-id="5368324170671202286"]',
    )
    expect(emojiButton).not.toBeNull()
    expect(
      emojiButton?.querySelector<HTMLImageElement>("img")?.getAttribute("src"),
    ).toContain(
      "/api/workspaces/42/telegram/custom-emoji-packs/101/emojis/5368324170671202286/preview",
    )

    act(() => emojiButton?.click())
    expect(onInsert).toHaveBeenCalledWith({
      emojiId: "5368324170671202286",
      fallback: "👍",
    })
  })

  test("imports a pasted custom emoji pack link and reloads the picker", async () => {
    mocks.listPacks
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [pack] })
    mocks.importPack.mockResolvedValueOnce(pack)
    act(() => {
      root.render(
        <CustomEmojiDialog onInsert={vi.fn()} onOpenChange={vi.fn()} open />,
      )
    })
    await flush()

    const input = document.body.querySelector<HTMLInputElement>(
      "#telegram-custom-emoji-pack-link",
    )
    expect(input).not.toBeNull()
    act(() => {
      if (input) {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )?.set
        setter?.call(input, pack.sourceUrl)
        input.dispatchEvent(new Event("input", { bubbles: true }))
      }
    })
    const form = input?.closest("form")
    act(() => {
      form?.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      )
    })
    await flush()

    expect(mocks.importPack).toHaveBeenCalledWith({
      workspaceId: "42",
      link: pack.sourceUrl,
    })
    expect(document.body.textContent).toContain("Reaction Stars")
  })
})
