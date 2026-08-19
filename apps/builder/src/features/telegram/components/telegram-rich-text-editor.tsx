"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { cn } from "@chatbotx.io/ui/lib/utils"
import {
  EditorContent,
  Extension,
  type JSONContent,
  Mark,
  Node,
  useEditor,
} from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { useTranslations } from "next-intl"
import {
  type FormEvent,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react"
import { htmlToPlainTextWithBlocks } from "@/components/tiptap/html-to-plain-text"
import { serializeFormattedText } from "@/features/telegram/lib/serialize-formatted-text"
import {
  CustomEmojiDialog,
  type CustomEmojiLibraryItem,
  isCanonicalTelegramId,
} from "./custom-emoji-dialog"
import { DateTimeDialog, type TelegramDateTimeValue } from "./date-time-dialog"
import { TelegramFormatToolbar } from "./telegram-format-toolbar"

export type TelegramRichTextEditorHandle = Readonly<{
  focus: () => void
  insertText: (text: string) => void
  setText: (text: string) => void
}>

export type TelegramRichTextEditorProps = Readonly<{
  className?: string
  disabled?: boolean
  initialContent?: JSONContent | string
  onChange?: (value: TelegramRichTextEditorValue) => void
  placeholder?: string
}>

export type TelegramRichTextEditorValue = Readonly<{
  document: unknown
  html: string
  plainText: string
}>

const PREFORMATTED_LANGUAGE = /^[A-Za-z0-9][A-Za-z0-9_+#.-]{0,31}$/u
const TELEGRAM_USER_LINK = /^tg:\/\/user\?id=(\d+)$/u

const telegramAttribute = (
  element: HTMLElement,
  canonical: string,
  editor: string,
): string | null =>
  element.getAttribute(canonical) ?? element.getAttribute(editor)

const Spoiler = Mark.create({
  name: "spoiler",
  excludes: "code",
  parseHTML: () => [
    { tag: "tg-spoiler" },
    { tag: "span[data-telegram-spoiler]" },
  ],
  renderHTML: () => ["span", { "data-telegram-spoiler": "true" }, 0],
})

const TelegramLink = Mark.create({
  name: "link",
  inclusive: false,
  excludes: "code textMention",
  addAttributes: () => ({ href: {} }),
  parseHTML: () => [{ tag: "a[href]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "a",
    { href: HTMLAttributes.href, rel: "noopener noreferrer" },
    0,
  ],
})

const TextMention = Mark.create({
  name: "textMention",
  priority: 100,
  inclusive: false,
  excludes: "code link textMention",
  addAttributes: () => ({
    userId: {
      parseHTML: (element) => {
        const explicit = element.getAttribute("data-telegram-user-id")
        if (explicit) {
          return explicit
        }
        return TELEGRAM_USER_LINK.exec(element.getAttribute("href") ?? "")?.[1]
      },
    },
  }),
  parseHTML: () => [
    { tag: 'a[href^="tg://user?id="]' },
    { tag: "span[data-telegram-user-id]" },
  ],
  renderHTML: ({ HTMLAttributes }) => [
    "span",
    { "data-telegram-user-id": HTMLAttributes.userId },
    0,
  ],
})

const CustomEmoji = Node.create({
  name: "customEmoji",
  atom: true,
  group: "inline",
  inline: true,
  selectable: true,
  addAttributes: () => ({
    emojiId: {
      parseHTML: (element) =>
        telegramAttribute(element, "emoji-id", "data-telegram-custom-emoji"),
    },
    fallback: { parseHTML: (element) => element.textContent ?? "" },
  }),
  parseHTML: () => [
    { tag: "tg-emoji[emoji-id]" },
    { tag: "span[data-telegram-custom-emoji]" },
  ],
  renderHTML: ({ node }) => [
    "span",
    {
      "data-telegram-custom-emoji": node.attrs.emojiId,
      contenteditable: "false",
    },
    String(node.attrs.fallback),
  ],
})

const LocalizedTime = Node.create({
  name: "localizedTime",
  atom: true,
  group: "inline",
  inline: true,
  selectable: true,
  addAttributes: () => ({
    fallback: { parseHTML: (element) => element.textContent ?? "" },
    format: {
      default: undefined,
      parseHTML: (element) =>
        telegramAttribute(
          element,
          "format",
          "data-telegram-localized-format",
        ) ?? undefined,
    },
    unix: {
      parseHTML: (element) => {
        const value = telegramAttribute(
          element,
          "unix",
          "data-telegram-localized-time",
        )
        return value === null ? null : Number(value)
      },
    },
  }),
  parseHTML: () => [
    { tag: "tg-time[unix]" },
    { tag: "span[data-telegram-localized-time]" },
  ],
  renderHTML: ({ node }) => [
    "span",
    {
      "data-telegram-localized-time": String(node.attrs.unix),
      ...(node.attrs.format
        ? { "data-telegram-localized-format": String(node.attrs.format) }
        : {}),
      contenteditable: "false",
    },
    String(node.attrs.fallback),
  ],
})

const TelegramBlockquoteAttributes = Extension.create({
  name: "telegramBlockquoteAttributes",
  addGlobalAttributes: () => [
    {
      types: ["blockquote"],
      attributes: {
        expandable: {
          default: false,
          parseHTML: (element) =>
            element.hasAttribute("expandable") ||
            element.hasAttribute("data-telegram-expandable"),
          renderHTML: (attributes) =>
            attributes.expandable ? { "data-telegram-expandable": "true" } : {},
        },
      },
    },
  ],
})

const telegramExtensions = [
  StarterKit.configure({
    bulletList: false,
    heading: false,
    horizontalRule: false,
    link: false,
    listItem: false,
    listKeymap: false,
    orderedList: false,
    trailingNode: false,
  }),
  Spoiler,
  TelegramLink,
  TextMention,
  CustomEmoji,
  LocalizedTime,
  TelegramBlockquoteAttributes,
]

const textDocument = (text: string): JSONContent => ({
  content:
    text.length > 0
      ? [{ content: [{ text, type: "text" }], type: "paragraph" }]
      : [],
  type: "doc",
})

const isApprovedLink = (href: string): boolean => {
  try {
    serializeFormattedText({
      content: [
        {
          content: [
            {
              text: "link",
              type: "text",
              marks: [{ attrs: { href }, type: "link" }],
            },
          ],
          type: "paragraph",
        },
      ],
      type: "doc",
    })
    return true
  } catch {
    return false
  }
}

type InputDialogProps = Readonly<{
  description: string
  error: string
  inputLabel: string
  onOpenChange: (open: boolean) => void
  onSubmit: (value: string) => void
  open: boolean
  title: string
  validate: (value: string) => boolean
}>

const InputDialog = ({
  description,
  error,
  inputLabel,
  onOpenChange,
  onSubmit,
  open,
  title,
  validate,
}: InputDialogProps) => {
  const t = useTranslations("telegramRichTextEditor")
  const [value, setValue] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const inputId = `telegram-rich-text-${title.replace(/[^a-z0-9]/giu, "-")}`
  const valid = validate(value)

  useEffect(() => {
    if (open) {
      setValue("")
      setSubmitted(false)
    }
  }, [open])

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    setSubmitted(true)
    if (!valid) {
      return
    }
    onSubmit(value)
    onOpenChange(false)
  }

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-4">
            <Label htmlFor={inputId}>{inputLabel}</Label>
            <Input
              aria-describedby={
                submitted && !valid ? `${inputId}-error` : undefined
              }
              aria-invalid={submitted && !valid}
              autoComplete="off"
              id={inputId}
              onChange={(event) => setValue(event.target.value)}
              value={value}
            />
            {submitted && !valid && (
              <p
                className="text-destructive text-sm"
                id={`${inputId}-error`}
                role="alert"
              >
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              {t("actions.cancel")}
            </Button>
            <Button type="submit">{t("actions.apply")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const emitValue = (
  editorDocument: JSONContent,
  onChange: ((value: TelegramRichTextEditorValue) => void) | undefined,
): void => {
  // ProseMirror stores attrs in null-prototype objects. Canonicalize its trusted
  // JSON snapshot before passing it to the strict plain-data serializer.
  const document = JSON.parse(JSON.stringify(editorDocument)) as JSONContent
  const serialized = serializeFormattedText(document)
  onChange?.(
    Object.freeze({
      document,
      html: serialized.html,
      plainText: serialized.plainText,
    }),
  )
}

export const TelegramRichTextEditor = forwardRef<
  TelegramRichTextEditorHandle,
  TelegramRichTextEditorProps
>(function TelegramRichTextEditor(
  {
    className,
    disabled = false,
    initialContent = textDocument(""),
    onChange,
    placeholder,
  },
  ref,
) {
  const t = useTranslations("telegramRichTextEditor")
  const [dialog, setDialog] = useState<
    "customEmoji" | "dateTime" | "link" | "mention" | "pre" | null
  >(null)
  const onChangeRef = useRef(onChange)
  const resolvedPlaceholder = placeholder ?? t("editor.placeholder")

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const editor = useEditor({
    content: initialContent,
    editable: !disabled,
    editorProps: {
      attributes: {
        "aria-label": t("editor.ariaLabel"),
        "aria-placeholder": resolvedPlaceholder,
        class:
          "min-h-28 whitespace-pre-wrap px-3 py-2 text-sm outline-none disabled:cursor-not-allowed",
      },
      handlePaste(view, event) {
        const html = event.clipboardData?.getData("text/html")
        const plainText = event.clipboardData?.getData("text/plain")
        const text = html ? htmlToPlainTextWithBlocks(html) : (plainText ?? "")
        if (!text) {
          return false
        }
        view.dispatch(view.state.tr.insertText(text).scrollIntoView())
        return true
      },
      transformPastedText: (text) => text.replace(/\xA0/g, " "),
    },
    extensions: telegramExtensions,
    immediatelyRender: false,
    onCreate: ({ editor: createdEditor }) => {
      emitValue(createdEditor.getJSON(), onChangeRef.current)
    },
    onUpdate: ({ editor: updatedEditor }) => {
      emitValue(updatedEditor.getJSON(), onChangeRef.current)
    },
    parseOptions: { preserveWhitespace: "full" },
  })

  useEffect(() => {
    editor?.setEditable(!disabled)
  }, [disabled, editor])

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        editor?.commands.focus()
      },
      insertText: (text) => {
        editor?.chain().focus().insertContent({ text, type: "text" }).run()
      },
      setText: (text) => {
        editor?.commands.setContent(textDocument(text))
      },
    }),
    [editor],
  )

  const insertMarkedText = (
    mark: Readonly<{ attrs: Record<string, unknown>; type: string }>,
    fallback: string,
  ): void => {
    if (!editor) {
      return
    }
    if (editor.state.selection.empty) {
      editor
        .chain()
        .focus()
        .insertContent({ marks: [mark], text: fallback, type: "text" })
        .run()
      return
    }
    editor.chain().focus().setMark(mark.type, mark.attrs).run()
  }

  const insertCustomEmoji = (item: CustomEmojiLibraryItem): void => {
    editor
      ?.chain()
      .focus()
      .insertContent({ attrs: item, type: "customEmoji" })
      .run()
  }

  const insertDateTime = (value: TelegramDateTimeValue): void => {
    editor
      ?.chain()
      .focus()
      .insertContent({ attrs: value, type: "localizedTime" })
      .run()
  }

  return (
    <div
      className={cn(
        "overflow-hidden rounded-md border bg-background",
        className,
      )}
    >
      <TelegramFormatToolbar
        disabled={disabled}
        editor={editor}
        onCustomEmoji={() => setDialog("customEmoji")}
        onDateTime={() => setDialog("dateTime")}
        onLink={() => setDialog("link")}
        onMention={() => setDialog("mention")}
        onPreformatted={() => setDialog("pre")}
      />
      <EditorContent editor={editor} />
      <InputDialog
        description={t("link.description")}
        error={t("link.error")}
        inputLabel={t("link.urlLabel")}
        onOpenChange={(open) => setDialog(open ? "link" : null)}
        onSubmit={(href) =>
          insertMarkedText({ attrs: { href }, type: "link" }, href)
        }
        open={dialog === "link"}
        title={t("link.title")}
        validate={isApprovedLink}
      />
      <InputDialog
        description={t("mention.description")}
        error={t("mention.error")}
        inputLabel={t("mention.userIdLabel")}
        onOpenChange={(open) => setDialog(open ? "mention" : null)}
        onSubmit={(userId) =>
          insertMarkedText(
            { attrs: { userId }, type: "textMention" },
            t("mention.fallback", { userId }),
          )
        }
        open={dialog === "mention"}
        title={t("mention.title")}
        validate={isCanonicalTelegramId}
      />
      <InputDialog
        description={t("pre.description")}
        error={t("pre.error")}
        inputLabel={t("pre.languageLabel")}
        onOpenChange={(open) => setDialog(open ? "pre" : null)}
        onSubmit={(language) => {
          editor?.chain().focus().setCodeBlock({ language }).run()
        }}
        open={dialog === "pre"}
        title={t("pre.title")}
        validate={(language) => PREFORMATTED_LANGUAGE.test(language)}
      />
      <CustomEmojiDialog
        onInsert={insertCustomEmoji}
        onOpenChange={(open) => setDialog(open ? "customEmoji" : null)}
        open={dialog === "customEmoji"}
      />
      <DateTimeDialog
        onInsert={insertDateTime}
        onOpenChange={(open) => setDialog(open ? "dateTime" : null)}
        open={dialog === "dateTime"}
      />
    </div>
  )
})
