// @vitest-environment jsdom

import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

const { TelegramBroadcastFormattingNotice } = await import(
  "@/features/broadcasts/components/telegram-broadcast-formatting-notice"
)

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe("TelegramBroadcastFormattingNotice", () => {
  test.each([
    ["now", "broadcasts.telegramFormatting.sendNow"],
    ["future", "broadcasts.telegramFormatting.scheduled"],
  ] as const)("explains %s delivery", (scheduleType, expectedKey) => {
    act(() =>
      root.render(
        <TelegramBroadcastFormattingNotice scheduleType={scheduleType} />,
      ),
    )

    expect(container.textContent).toContain(
      "broadcasts.telegramFormatting.title",
    )
    expect(container.textContent).toContain(expectedKey)
    expect(container.textContent).toContain(
      "broadcasts.telegramFormatting.compatibility",
    )
  })
})
