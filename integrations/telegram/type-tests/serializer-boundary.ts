import type * as TelegramOptionsModule from "../src/handlers/message/outgoing-message/telegram-options"

type ForbiddenSerializerExport = Extract<
  keyof typeof TelegramOptionsModule,
  "serializeTelegramEntities" | "serializeTelegramRichMessage"
>
type SerializersStayPrivate = [ForbiddenSerializerExport] extends [never]
  ? true
  : false

// Restoring either arbitrary-object serializer export makes this assignment fail.
export const serializersStayPrivate: SerializersStayPrivate = true

const cyclic: Record<string, unknown> = {}
cyclic.self = cyclic
const repeated = {}

// These hostile shapes document the graphs that no external serializer accepts.
export const hostileSerializerGraphs = [
  Object.defineProperty({}, "html", { get: () => "unsafe" }),
  new Proxy({}, {}),
  cyclic,
  { blocks: [repeated, repeated] },
]
