// @vitest-environment jsdom

import type { TelegramMessageOptions } from "@chatbotx.io/flow-config"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { FormProvider, type UseFormReturn, useForm } from "react-hook-form"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const telegramOptionsCapture = vi.hoisted(() => ({
  props: undefined as
    | {
        draftKey: string
        hasFiles: boolean
        onChange: (value: TelegramMessageOptions | undefined) => void
        onTextChange: (value: string) => void
        text: string
        value: TelegramMessageOptions | undefined
      }
    | undefined,
}))

vi.mock("@/features/telegram/components/telegram-message-options", () => ({
  TelegramMessageOptions: (
    props: NonNullable<typeof telegramOptionsCapture.props>,
  ) => {
    telegramOptionsCapture.props = props
    return <div data-slot="telegram-message-options" />
  },
}))

vi.mock("@chatbotx.io/ui/components/form/input-field", () => ({
  InputField: ({ label, name }: { label: string; name: string }) => (
    <input aria-label={label} data-name={name} />
  ),
}))

vi.mock("@chatbotx.io/ui/components/form/select-field", () => ({
  SelectField: ({
    label,
    name,
    options,
  }: {
    label: string
    name: string
    options: { label: string; value: string }[]
  }) => (
    <select aria-label={label} data-name={name}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  ),
}))

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}))

const { TelegramFlowMessageOptionsField } = await import(
  "@/features/flows/react-flow/steps/telegram-message-options-field"
)
const { TelegramButtonAppearanceFields } = await import(
  "@/features/flows/react-flow/steps/button/telegram-appearance-fields"
)

type FlowForm = {
  steps: {
    text?: string
    telegram?: TelegramMessageOptions
  }[]
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
  telegramOptionsCapture.props = undefined
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe("TelegramFlowMessageOptionsField", () => {
  test("writes canonical Telegram options and the plain fallback to the selected step", () => {
    let form: UseFormReturn<FlowForm> | undefined

    const Harness = () => {
      const methods = useForm<FlowForm>({
        defaultValues: { steps: [{ text: "Plain fallback" }] },
      })
      form = methods
      return (
        <FormProvider {...methods}>
          <TelegramFlowMessageOptionsField
            hasFiles={false}
            parentName="steps.0"
            textName="steps.0.text"
          />
        </FormProvider>
      )
    }

    act(() => root.render(<Harness />))

    expect(telegramOptionsCapture.props).toMatchObject({
      draftKey: "steps.0",
      hasFiles: false,
      text: "Plain fallback",
      value: undefined,
    })

    act(() => {
      telegramOptionsCapture.props?.onChange({ html: "<b>Formatted</b>" })
      telegramOptionsCapture.props?.onTextChange("Formatted")
    })

    expect(form?.getValues().steps[0]?.telegram).toEqual({
      html: "<b>Formatted</b>",
    })
    expect(form?.getValues().steps[0]?.text).toBe("Formatted")
  })

  test("does not invent a text field for media-only steps", () => {
    let form: UseFormReturn<FlowForm> | undefined

    const Harness = () => {
      const methods = useForm<FlowForm>({ defaultValues: { steps: [{}] } })
      form = methods
      return (
        <FormProvider {...methods}>
          <TelegramFlowMessageOptionsField hasFiles parentName="steps.0" />
        </FormProvider>
      )
    }

    act(() => root.render(<Harness />))
    act(() => telegramOptionsCapture.props?.onTextChange("ignored"))

    expect(form?.getValues().steps[0]?.text).toBeUndefined()
    expect(telegramOptionsCapture.props?.hasFiles).toBe(true)
  })
})

describe("TelegramButtonAppearanceFields", () => {
  test("binds the official style and custom emoji fields", () => {
    const Harness = () => {
      const methods = useForm({ defaultValues: { telegram: {} } })
      return (
        <FormProvider {...methods}>
          <TelegramButtonAppearanceFields />
        </FormProvider>
      )
    }

    act(() => root.render(<Harness />))

    const style = container.querySelector(
      '[data-name="telegram.style"]',
    ) as HTMLSelectElement | null
    const emoji = container.querySelector(
      '[data-name="telegram.iconCustomEmojiId"]',
    )

    expect(style).not.toBeNull()
    expect(
      Array.from(style?.options ?? []).map((option) => option.value),
    ).toEqual(["primary", "success", "danger"])
    expect(emoji).not.toBeNull()
  })
})
