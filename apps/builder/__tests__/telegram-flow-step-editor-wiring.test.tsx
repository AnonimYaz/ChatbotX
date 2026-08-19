// @vitest-environment jsdom

import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { FormProvider, useForm } from "react-hook-form"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const reactTestEnvironment = globalThis as typeof globalThis & {
  IS_REACT_ACT_ENVIRONMENT?: boolean
}
reactTestEnvironment.IS_REACT_ACT_ENVIRONMENT = true

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "flow-1", workspaceId: "workspace-1" }),
}))

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

vi.mock("next/dynamic", () => ({ default: () => () => null }))
vi.mock("next/image", () => ({ default: () => null }))

vi.mock("@chatbotx.io/ui/components/ui/button", () => ({
  Button: ({ children }: { children?: ReactNode }) => (
    <button type="button">{children}</button>
  ),
}))

vi.mock("@chatbotx.io/ui/components/ui/dialog", () => ({
  Dialog: ({ children }: { children?: ReactNode }) => children ?? null,
  DialogContent: ({ children }: { children?: ReactNode }) => children ?? null,
  DialogDescription: () => null,
  DialogHeader: ({ children }: { children?: ReactNode }) => children ?? null,
  DialogTitle: ({ children }: { children?: ReactNode }) => children ?? null,
  DialogTrigger: () => null,
}))

vi.mock(
  "@/features/platform-credentials/provider/platform-credentials-store-context",
  () => ({ usePlatformCredentialsStore: () => undefined }),
)

vi.mock("@/features/flows/react-flow/steps/base/editor", () => ({
  BaseStepEditor: ({ children }: { children?: ReactNode }) => children ?? null,
}))

vi.mock("@/components/direct-upload", () => ({
  DirectUploadOrInsertLink: () => <div data-slot="upload" />,
}))

vi.mock("@/components/tiptap/tiptap-editor-field", () => ({
  TiptapEditorField: () => <div data-slot="tiptap" />,
}))

vi.mock("@/features/flows/react-flow/steps/button/editor", () => ({
  ButtonGroupEditor: () => <div data-slot="buttons" />,
}))

vi.mock(
  "@/features/flows/react-flow/steps/telegram-message-options-field",
  () => ({
    TelegramFlowMessageOptionsField: ({
      hasFiles,
      parentName,
      textName,
    }: {
      hasFiles: boolean
      parentName: string
      textName?: string
    }) => (
      <div
        data-files={String(hasFiles)}
        data-parent={parentName}
        data-slot="telegram-flow-options"
        data-text={textName ?? ""}
      />
    ),
  }),
)

const { default: SendTextStepEditor } = await import(
  "@/features/flows/react-flow/steps/send-text/editor"
)
const { default: SendImageStepEditor } = await import(
  "@/features/flows/react-flow/steps/send-image/editor"
)
const { default: SendVideoStepEditor } = await import(
  "@/features/flows/react-flow/steps/send-video/editor"
)
const { default: SendAudioStepEditor } = await import(
  "@/features/flows/react-flow/steps/send-audio/editor"
)
const { default: SendFileStepEditor } = await import(
  "@/features/flows/react-flow/steps/send-file/editor"
)
const { default: SendCardStepEditor } = await import(
  "@/features/flows/react-flow/steps/send-card/editor"
)
const { default: SendGifStepEditor } = await import(
  "@/features/flows/react-flow/steps/send-gif/editor"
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

const renderEditor = (editor: ReactNode) => {
  const Harness = () => {
    const methods = useForm({
      defaultValues: {
        steps: [
          {
            id: "step-1",
            image: { url: "https://example.com/image.png" },
            text: "Fallback",
            title: "Card title",
          },
        ],
      },
    })
    return <FormProvider {...methods}>{editor}</FormProvider>
  }
  act(() => root.render(<Harness />))
}

describe("Telegram flow step editor wiring", () => {
  test("text steps bind rich formatting to their plain fallback", () => {
    renderEditor(<SendTextStepEditor parentName="steps.0" />)

    expect(
      container.querySelector('[data-slot="telegram-flow-options"]')?.outerHTML,
    ).toContain('data-text="steps.0.text"')
    expect(
      container
        .querySelector('[data-slot="telegram-flow-options"]')
        ?.getAttribute("data-files"),
    ).toBe("false")
  })

  test.each([
    ["image", SendImageStepEditor],
    ["video", SendVideoStepEditor],
    ["audio", SendAudioStepEditor],
    ["file", SendFileStepEditor],
  ])("%s steps expose Telegram media and caption options", (_name, Editor) => {
    renderEditor(<Editor parentName="steps.0" />)

    expect(
      container
        .querySelector('[data-slot="telegram-flow-options"]')
        ?.getAttribute("data-files"),
    ).toBe("true")
  })

  test("cards bind rich formatting to their title and image", () => {
    renderEditor(<SendCardStepEditor parentName="steps.0" />)

    const options = container.querySelector(
      '[data-slot="telegram-flow-options"]',
    )
    expect(options?.getAttribute("data-files")).toBe("true")
    expect(options?.getAttribute("data-text")).toBe("steps.0.title")
  })

  test("GIF steps expose Telegram media and caption options", () => {
    renderEditor(<SendGifStepEditor parentName="steps.0" />)

    expect(
      container
        .querySelector('[data-slot="telegram-flow-options"]')
        ?.getAttribute("data-files"),
    ).toBe("true")
  })
})
