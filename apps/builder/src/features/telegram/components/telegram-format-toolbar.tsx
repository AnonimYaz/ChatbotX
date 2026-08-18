"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@chatbotx.io/ui/components/ui/tooltip"
import type { Editor } from "@tiptap/react"
import {
  Bold,
  Braces,
  CalendarClock,
  Code,
  CodeXml,
  Italic,
  Languages,
  Link,
  MessageSquareQuote,
  Quote,
  SmilePlus,
  Sparkles,
  Strikethrough,
  Underline,
  UserRound,
} from "lucide-react"
import { useTranslations } from "next-intl"
import type { ComponentType, KeyboardEvent, SVGProps } from "react"

type ToolbarIcon = ComponentType<SVGProps<SVGSVGElement>>

type TelegramFormatToolbarProps = Readonly<{
  disabled?: boolean
  editor: Editor | null
  onCustomEmoji: () => void
  onDateTime: () => void
  onLink: () => void
  onMention: () => void
  onPreformatted: () => void
}>

type ToolbarButtonProps = Readonly<{
  active?: boolean
  disabled?: boolean
  icon: ToolbarIcon
  label: string
  onPress: () => void
}>

const ToolbarButton = ({
  active = false,
  disabled = false,
  icon: Icon,
  label,
  onPress,
}: ToolbarButtonProps) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <Button
          aria-label={label}
          aria-pressed={active}
          className="size-8 px-0"
          disabled={disabled}
          onClick={onPress}
          onKeyDown={focusSiblingToolbarButton}
          type="button"
          variant="ghost"
        >
          <Icon aria-hidden="true" className="size-4" />
        </Button>
      }
    />
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
)

const focusSiblingToolbarButton = (
  event: KeyboardEvent<HTMLButtonElement>,
): void => {
  const supportedKeys = ["ArrowLeft", "ArrowRight", "Home", "End"]
  if (!supportedKeys.includes(event.key)) {
    return
  }

  const toolbar = event.currentTarget.closest('[role="toolbar"]')
  const buttons = Array.from(
    toolbar?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
  )
  const currentIndex = buttons.indexOf(event.currentTarget)
  if (currentIndex < 0 || buttons.length === 0) {
    return
  }

  event.preventDefault()
  let nextIndex = currentIndex
  if (event.key === "Home") {
    nextIndex = 0
  } else if (event.key === "End") {
    nextIndex = buttons.length - 1
  } else {
    const direction = event.key === "ArrowRight" ? 1 : -1
    nextIndex = (currentIndex + direction + buttons.length) % buttons.length
  }
  buttons[nextIndex]?.focus()
}

export const TelegramFormatToolbar = ({
  disabled = false,
  editor,
  onCustomEmoji,
  onDateTime,
  onLink,
  onMention,
  onPreformatted,
}: TelegramFormatToolbarProps) => {
  const t = useTranslations("telegramRichTextEditor")
  const editorDisabled = disabled || editor === null
  const run = (command: () => boolean): void => {
    if (!editorDisabled) {
      command()
    }
  }

  return (
    <div
      aria-label={t("toolbar.label")}
      className="flex flex-wrap items-center gap-0.5 border-b bg-muted/30 p-1"
      role="toolbar"
    >
      <ToolbarButton
        active={editor?.isActive("bold")}
        disabled={editorDisabled}
        icon={Bold}
        label={t("toolbar.bold")}
        onPress={() =>
          run(() => editor?.chain().focus().toggleBold().run() ?? false)
        }
      />
      <ToolbarButton
        active={editor?.isActive("italic")}
        disabled={editorDisabled}
        icon={Italic}
        label={t("toolbar.italic")}
        onPress={() =>
          run(() => editor?.chain().focus().toggleItalic().run() ?? false)
        }
      />
      <ToolbarButton
        active={editor?.isActive("underline")}
        disabled={editorDisabled}
        icon={Underline}
        label={t("toolbar.underline")}
        onPress={() =>
          run(() => editor?.chain().focus().toggleUnderline().run() ?? false)
        }
      />
      <ToolbarButton
        active={editor?.isActive("strike")}
        disabled={editorDisabled}
        icon={Strikethrough}
        label={t("toolbar.strike")}
        onPress={() =>
          run(() => editor?.chain().focus().toggleStrike().run() ?? false)
        }
      />
      <ToolbarButton
        active={editor?.isActive("spoiler")}
        disabled={editorDisabled}
        icon={Sparkles}
        label={t("toolbar.spoiler")}
        onPress={() =>
          run(
            () => editor?.chain().focus().toggleMark("spoiler").run() ?? false,
          )
        }
      />
      <ToolbarButton
        disabled={editorDisabled}
        icon={Link}
        label={t("toolbar.link")}
        onPress={onLink}
      />
      <ToolbarButton
        disabled={editorDisabled}
        icon={UserRound}
        label={t("toolbar.mention")}
        onPress={onMention}
      />
      <ToolbarButton
        active={editor?.isActive("code")}
        disabled={editorDisabled}
        icon={Code}
        label={t("toolbar.code")}
        onPress={() =>
          run(() => editor?.chain().focus().toggleCode().run() ?? false)
        }
      />
      <ToolbarButton
        active={editor?.isActive("codeBlock")}
        disabled={editorDisabled}
        icon={Languages}
        label={t("toolbar.pre")}
        onPress={onPreformatted}
      />
      <ToolbarButton
        active={editor?.isActive("blockquote", { expandable: false })}
        disabled={editorDisabled}
        icon={Quote}
        label={t("toolbar.blockquote")}
        onPress={() =>
          run(
            () =>
              editor
                ?.chain()
                .focus()
                .toggleWrap("blockquote", { expandable: false })
                .run() ?? false,
          )
        }
      />
      <ToolbarButton
        active={editor?.isActive("blockquote", { expandable: true })}
        disabled={editorDisabled}
        icon={MessageSquareQuote}
        label={t("toolbar.expandableBlockquote")}
        onPress={() =>
          run(
            () =>
              editor
                ?.chain()
                .focus()
                .toggleWrap("blockquote", { expandable: true })
                .run() ?? false,
          )
        }
      />
      <ToolbarButton
        disabled={editorDisabled}
        icon={SmilePlus}
        label={t("toolbar.customEmoji")}
        onPress={onCustomEmoji}
      />
      <ToolbarButton
        disabled={editorDisabled}
        icon={CalendarClock}
        label={t("toolbar.dateTime")}
        onPress={onDateTime}
      />
      <span
        aria-hidden="true"
        className="ms-auto flex items-center gap-1 px-1 text-muted-foreground text-xs"
      >
        <Braces className="size-3.5" />
        <CodeXml className="size-3.5" />
      </span>
    </div>
  )
}
