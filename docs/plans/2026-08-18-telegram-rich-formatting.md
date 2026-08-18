# Telegram Rich Formatting and Styling Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task with strict RED-GREEN-REFACTOR and independent spec/quality reviews.

**Goal:** Add complete Telegram Bot API text, caption, button, effect, preview, custom-emoji, rich-message, and inbound rich-content support to ChatbotX without changing ordinary messages or other integrations.

**Architecture:** Store channel-specific configuration in existing JSON fields: `step.telegram` for flow/broadcast content and `message.contentAttributes.telegram` for manual inbox content. Use a shared Zod contract in `@chatbotx.io/flow-config`, a single Telegram payload serializer in the Telegram integration, and safe React renderers for incoming entities/rich blocks. Basic rich text is authored visually and serialized to Telegram-safe HTML; the advanced composer exposes Rich HTML, Rich Markdown, or raw block JSON so every Bot API rich-message feature is representable. No database migration is required.

**Tech Stack:** TypeScript, Zod 4, React 19, Next.js 16, Tiptap 3, React Hook Form, Vitest, pnpm/Turbo, Docker BuildKit, Docker Compose.

## Non-negotiable invariants

- Plain/Unicode messages with no `telegram` options must produce the same payloads as before.
- Non-Telegram integrations ignore Telegram options.
- Flow variable resolution happens before Telegram serialization; store markup as strings so substitutions cannot invalidate UTF-16 offsets.
- Explicit `entities`/`caption_entities` are still supported and validated for API clients and inbound preservation.
- Never combine `parse_mode` with explicit entities.
- Rich messages use exactly one of `html`, `markdown`, or `blocks`.
- Rich-message drafts reuse one non-zero `draft_id`, are bounded, and are always finalized with `sendRichMessage`.
- Unsupported/malformed channel options fail before enqueue/send with actionable errors; they never silently corrupt plain fallback text.
- Incoming Telegram content is rendered without `dangerouslySetInnerHTML`.
- Custom emoji and message effects remain subject to Telegram chat/account eligibility; the UI must state this.
- Do not expose paid-broadcast controls.

---

### Task 1: Add shared Telegram channel contracts

**Objective:** Define one serializable, bounded contract for conventional formatting, explicit entities, rich messages/drafts, media captions, link previews, effects, keyboards, and button appearance.

**Files:**
- Create: `packages/flow-config/src/telegram.ts`
- Modify: `packages/flow-config/src/index.ts`
- Modify: `packages/flow-config/src/steps/send-text.ts`
- Modify: `packages/flow-config/src/steps/send-image.ts`
- Modify: `packages/flow-config/src/steps/send-video.ts`
- Modify: `packages/flow-config/src/steps/send-file.ts`
- Modify: `packages/flow-config/src/steps/send-audio.ts`
- Modify: `packages/flow-config/src/steps/send-gif.ts`
- Modify: `packages/flow-config/src/steps/button.ts`
- Modify: `packages/flow-config/src/steps/send-card.ts`
- Modify: `packages/sdk/src/lib/shared/message.ts`
- Test: `packages/flow-config/__tests__/telegram.test.ts`

**RED tests:**
- Accept every Bot API entity type, including `custom_emoji` and `date_time`.
- Reject non-integer/negative/out-of-range UTF-16 entity ranges and invalid type-specific fields.
- Require exactly one rich input variant (`html`, `markdown`, or `blocks`).
- Enforce Telegram's published Rich Message limits: 32,768 UTF-8 characters, 500 blocks, 16 nesting levels, 50 media items, and 20 table columns; also bound conventional text/captions/drafts and validate HTTP(S) preview/media URLs.
- Accept `messageEffectId`, silent/protected flags, link preview options, spoiler/caption-above flags, inline/reply keyboard mode, and `primary|success|danger` button styles.
- Preserve existing step defaults when `telegram` is absent.

Run RED then GREEN:
```bash
pnpm --filter @chatbotx.io/flow-config test -- telegram
```

Commit: `feat(telegram): add shared rich message contracts`

### Task 2: Add Telegram editor serialization utilities

**Objective:** Convert Tiptap JSON into Telegram-safe HTML/plain fallback and provide template insertion for every Rich HTML block without raw browser HTML execution.

**Files:**
- Create: `apps/builder/src/features/telegram/lib/serialize-formatted-text.ts`
- Create: `apps/builder/src/features/telegram/lib/rich-message-templates.ts`
- Test: `apps/builder/__tests__/telegram-formatting-serializer.test.ts`
- Test: `apps/builder/__tests__/telegram-rich-message-templates.test.ts`

**RED tests:**
- Serialize nested bold/italic/underline/strike/spoiler/link/text-mention/code/pre/language/blockquote/expandable-blockquote marks/nodes.
- Serialize custom emoji as `<tg-emoji emoji-id="…">fallback</tg-emoji>` and localized time as `<tg-time unix="…" format="…">fallback</tg-time>`.
- Escape text/attributes and reject dangerous link schemes.
- Generate plain text without markup.
- Include templates for headings, paragraphs, lists/checklists, divider/footer, quotes, details, tables/alignment/borders/striping, mark/sub/sup, anchors/references, inline/block math, map, image/video/audio/voice/animation figures, spoilers, collage, slideshow, RTL, and thinking drafts.

Run:
```bash
pnpm --filter builder test -- telegram-formatting-serializer telegram-rich-message-templates
```

Commit: `feat(telegram): serialize visual and rich message content`

### Task 3: Expand the Telegram Bot API client

**Objective:** Add typed request/response support for entities, captions, media presentation, previews/effects, keyboards, rich messages, rich drafts, and custom emoji lookup.

**Files:**
- Modify: `integrations/telegram/src/schema.ts`
- Modify: `integrations/telegram/src/apis/bot.ts`
- Test: `integrations/telegram/__tests__/bot-api.test.ts`

**RED tests:**
- Verify exact snake_case JSON for `sendMessage`, photo/video/document/audio/animation, `sendRichMessage`, `sendRichMessageDraft`, and `getCustomEmojiStickers`.
- Verify Bot API errors retain safe descriptions and never include tokens.
- Verify inline/reply button `icon_custom_emoji_id` and `style` are forwarded.

Add the missing `sendAnimation` client so GIF flow steps use Telegram's animation caption, spoiler, and caption-placement fields instead of degrading to documents.

Run:
```bash
pnpm --filter @chatbotx.io/integration-telegram test -- bot-api
```

Commit: `feat(telegram): support complete rich Bot API payloads`

### Task 4: Centralize outbound Telegram payload serialization

**Objective:** Make manual, flow, broadcast, scheduled, text, and media sends consume the same channel options while preserving legacy output when absent.

**Files:**
- Create: `integrations/telegram/src/handlers/message/outgoing-message/telegram-options.ts`
- Modify: `integrations/telegram/src/handlers/message/outgoing-message/index.ts`
- Modify: `integrations/telegram/src/handlers/message/outgoing-message/send-text.ts`
- Modify: `integrations/telegram/src/handlers/message/outgoing-message/send-attachment.ts`
- Modify: `integrations/telegram/src/handlers/message/outgoing-message/send-button.ts`
- Modify: `integrations/telegram/src/handlers/message/outgoing-message/send-carousel.ts`
- Modify: `integrations/telegram/src/handlers/message/outgoing-message/send-quick-reply.ts`
- Modify: `apps/worker/src/chat/handlers/send-flow-step.ts` so canonical quick-reply/button objects preserve Telegram appearance metadata and resolved Telegram step metadata is persisted in outgoing `contentAttributes` for inbox rendering
- Test: `integrations/telegram/__tests__/rich-outgoing-message.test.ts`
- Test: `integrations/telegram/__tests__/rich-flow-step.test.ts`

**RED tests:**
- Legacy payload deep-equality with no options.
- Formatted HTML versus explicit entities, with mutual exclusion.
- Link-preview controls, silent/protected sends, private-chat effects.
- Rich HTML/Markdown/blocks and bounded draft sequence finalized under the same reply markup.
- Caption formatting/entities, media spoiler, caption-above only where supported, first-attachment caption semantics, and remaining attachments.
- GIF steps and GIF attachments use `sendAnimation` for equivalent caption/spoiler support.
- Custom emoji/color on inline buttons and optional reply-keyboard output.
- Flow variable substitutions inside markup and no stale offsets.
- Graceful Bot API feature errors mapped through existing channel-error logic.

Run:
```bash
pnpm --filter @chatbotx.io/integration-telegram test -- rich-outgoing-message rich-flow-step quick-replies-attachment
```

Commit: `feat(telegram): serialize rich outbound messages consistently`

### Task 5: Preserve incoming entities and rich messages

**Objective:** Accept Telegram rich webhook fields and persist them in `contentAttributes.telegram` with a useful plain fallback.

**Files:**
- Modify: `integrations/telegram/src/schema.ts`
- Modify: `integrations/telegram/src/handlers/message/incoming-message.ts`
- Modify if needed: `packages/sdk/src/lib/shared/message.ts`
- Test: `integrations/telegram/__tests__/incoming-rich-message.test.ts`
- Test: `integrations/telegram/__tests__/incoming-message.test.ts`

**RED tests:**
- Preserve `entities`, `caption_entities`, `rich_message`, `effect_id`, chat type, and media spoiler metadata.
- Preserve custom emoji IDs/date-time metadata exactly.
- Extract deterministic text from nested rich blocks when ordinary `text`/`caption` is absent.
- Reject malformed entity ranges while accepting astral emoji UTF-16 offsets.
- Keep `/start` ref extraction and attachment download behavior unchanged.

Run:
```bash
pnpm --filter @chatbotx.io/integration-telegram test -- incoming-rich-message incoming-message
```

Commit: `feat(telegram): preserve incoming rich content`

### Task 6: Persist manual inbox Telegram options

**Objective:** Validate channel-specific manual composer input, store it in JSON content attributes, and include it in optimistic messages without affecting other channels.

**Files:**
- Modify: `apps/builder/src/features/messages/schema/mutation.ts`
- Modify: `apps/builder/src/features/messages/actions/create-message.action.ts`
- Modify: `apps/builder/src/features/messages/components/message-input.tsx`
- Test: `apps/builder/__tests__/create-message-action.test.ts`
- Test: `apps/builder/__tests__/telegram-message-request.test.ts`

**RED tests:**
- Telegram options persist only when the selected contact inbox is Telegram.
- Plain fallback and Telegram HTML/rich source stay paired.
- Attachments/captions and reply IDs survive.
- Non-Telegram requests remain byte-for-byte equivalent and forged Telegram options are discarded/rejected.
- Optimistic message includes the same formatting attributes.

Run:
```bash
pnpm --filter builder test -- create-message-action telegram-message-request
```

Commit: `feat(telegram): persist manual rich message options`

### Task 7: Build the reusable visual Telegram formatter

**Objective:** Provide a polished visual editor for conventional Telegram formatting plus ID-based custom emoji/time/link insertion.

**Files:**
- Create: `apps/builder/src/features/telegram/components/telegram-rich-text-editor.tsx`
- Create: `apps/builder/src/features/telegram/components/telegram-format-toolbar.tsx`
- Create: `apps/builder/src/features/telegram/components/custom-emoji-dialog.tsx`
- Create: `apps/builder/src/features/telegram/components/date-time-dialog.tsx`
- Modify: `apps/builder/package.json`
- Modify: `pnpm-lock.yaml`
- Test: `apps/builder/__tests__/telegram-rich-text-editor.test.tsx`

**RED tests:**
- Toolbar exposes bold, italic, underline, strike, spoiler, link/mention, inline/pre code/language, blockquote/expandable, custom emoji, and date-time controls.
- The component emits plain text plus safe HTML.
- ID dialogs validate numeric Telegram IDs; no nonexistent Bot API catalog is implied.
- A small device-local custom-emoji library stores only operator-entered IDs/fallback labels and supports add/remove/reinsert; it never claims that the Bot API can enumerate the owner's emoji packs.
- Paste and saved replies become escaped text, not active HTML.
- Keyboard use and accessible labels work.

Run:
```bash
pnpm --filter builder test -- telegram-rich-text-editor
```

Commit: `feat(telegram): add visual formatting editor`

### Task 8: Build complete advanced Rich Message controls

**Objective:** Expose Rich HTML, Rich Markdown, block JSON, embedded-media JSON, RTL/entity-detection, and bounded draft streaming with templates covering all documented rich blocks.

**Files:**
- Create: `apps/builder/src/features/telegram/components/telegram-rich-message-editor.tsx`
- Create: `apps/builder/src/features/telegram/components/telegram-rich-message-preview.tsx`
- Test: `apps/builder/__tests__/telegram-rich-message-editor.test.tsx`

**RED tests:**
- Mode switch enforces exactly one content representation.
- Template menu inserts every documented Rich HTML feature.
- Block/media JSON validates before save and shows actionable errors.
- Preview is sandboxed/safe and never uses unsanitized `dangerouslySetInnerHTML`.
- Draft sequence is bounded and includes a thinking template.
- RTL and skip-entity-detection settings round-trip.

Run:
```bash
pnpm --filter builder test -- telegram-rich-message-editor
```

Commit: `feat(telegram): add advanced rich message editor`

### Task 9: Integrate Telegram controls into the manual inbox composer

**Objective:** Show the visual/advanced composer, previews/effects, caption/spoiler controls, and warnings only for Telegram conversations.

**Files:**
- Create: `apps/builder/src/features/telegram/components/telegram-message-options.tsx`
- Modify: `apps/builder/src/features/messages/components/message-input.tsx`
- Modify: `apps/builder/src/features/messages/components/input-menu.tsx` if necessary
- Test: `apps/builder/__tests__/telegram-message-input.test.tsx`

**RED tests:**
- Telegram channel shows formatting and settings controls; all other channels retain current textarea/menu.
- Send/reset/reply/file/saved-reply/emoji workflows still work.
- Settings expose preview URL/size/position/disable, message effect ID, silent/protected flags, caption formatting, media spoiler, caption-above, conventional/rich mode, and draft sequence.
- Eligibility warnings explain Premium-owner private/group support and Fragment channel requirements.

Run:
```bash
pnpm --filter builder test -- telegram-message-input message-editor-coupon-variables
```

Commit: `feat(telegram): integrate rich inbox composer`

### Task 10: Integrate Telegram controls into flow and broadcast authoring

**Objective:** Persist channel options on text/media flow steps and Telegram appearance on buttons so scheduled broadcasts inherit the exact same behavior.

**Files:**
- Create: `apps/builder/src/features/telegram/components/telegram-flow-step-options.tsx`
- Create: `apps/builder/src/features/telegram/components/telegram-button-options.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/steps/send-text/editor.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/steps/send-image/editor.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/steps/send-video/editor.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/steps/send-file/editor.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/steps/send-audio/editor.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/steps/send-gif/editor.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/steps/send-card/editor.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/steps/send-carousel/editor.tsx`
- Modify: `apps/builder/src/features/flows/react-flow/button-editor-dialog.tsx`
- Modify relevant viewers under `apps/builder/src/features/flows/react-flow/steps/*/viewer.tsx`
- Test: `apps/builder/src/features/flows/react-flow/steps/__tests__/telegram-options.test.tsx`

**RED tests:**
- Text/media step options round-trip through the existing node form schema.
- Visual editor keeps contact/coupon variable tokens intact.
- Buttons persist `iconCustomEmojiId` and `primary|success|danger` style.
- Quick replies can opt into a reply keyboard with an explicit behavior warning.
- Existing flows without options remain valid.

Run:
```bash
pnpm --filter builder test -- telegram-options message-editor-coupon-variables
```

Commit: `feat(telegram): add rich flow and broadcast controls`

### Task 11: Safely render incoming/outgoing Telegram rich content in the inbox

**Objective:** Display nested entities, captions, custom emoji fallbacks, spoilers, and all rich block families without XSS.

**Files:**
- Create: `apps/builder/src/features/telegram/components/telegram-entity-text.tsx`
- Create: `apps/builder/src/features/telegram/components/telegram-rich-blocks.tsx`
- Modify: `apps/builder/src/features/messages/components/message-item.tsx`
- Test: `apps/builder/__tests__/telegram-entity-text.test.tsx`
- Test: `apps/builder/__tests__/telegram-rich-blocks.test.tsx`

**RED tests:**
- UTF-16 slicing works around surrogate pairs and nested ranges.
- Links whitelist safe schemes and use safe target/rel handling.
- Spoilers are revealable and keyboard-accessible.
- Custom emoji/date-time/text mention render visible fallback plus metadata.
- Rich text and block renderers cover paragraph/headings/pre/footer/divider/math/anchor/list/quotes/collage/slideshow/table/details/map/media/thinking with safe unknown-type fallback.
- Plain messages render exactly as before.

Run:
```bash
pnpm --filter builder test -- telegram-entity-text telegram-rich-blocks message-item-avatar
```

Commit: `feat(telegram): render rich inbox content safely`

### Task 12: Add UI copy and compatibility guidance

**Objective:** Add translations and concise operator guidance for API limits and eligibility.

**Files:**
- Modify: `apps/builder/messages/en.json`
- Modify: `apps/builder/messages/tr.json`
- Modify: every other `apps/builder/messages/*.json` with English fallback keys
- Test: `apps/builder/__tests__/i18n-messages.test.ts`

Run:
```bash
pnpm --filter builder i18n:check
pnpm --filter builder test -- i18n-messages
```

Commit: `feat(telegram): document formatting eligibility in UI`

### Task 13: Two-stage reviews and full local quality gates

**Objective:** Resolve all spec, correctness, security, accessibility, and regression findings before creating images.

**Review order:**
1. Independent spec-compliance reviewer against this plan and official Bot API docs.
2. Independent code-quality/security reviewer.
3. Fix and re-review until both approve.
4. Final integration reviewer.

**Commands:**
```bash
pnpm lint
pnpm check:circular
pnpm turbo run check-types --concurrency=4
pnpm --filter @chatbotx.io/flow-config test
pnpm --filter @chatbotx.io/integration-telegram test
pnpm --filter builder test
pnpm test
pnpm test:coverage
pnpm turbo run build --filter=builder --filter=worker --concurrency=2
pnpm exec dependency-cruiser packages/flow-config/src integrations/telegram/src apps/builder/src/features/telegram --config .dependency-cruiser.cjs
```

Also run `git diff --check`, inspect status/diff, and commit a coherent final integration fix if needed.

### Task 14: Build immutable production images and rollback bundle

**Objective:** Produce x86_64 builder/worker images from the verified commit and preserve source identity.

**Files/artifacts:**
- Git commit on `feat/telegram-rich-formatting`
- `chatbotx-builder:telegram-rich-<shortsha>`
- `chatbotx-worker:telegram-rich-<shortsha>`
- compressed Docker image archive(s)
- Git bundle containing the feature branch
- checksums for every transferred artifact

**Commands:**
```bash
docker build --pull -f apps/builder/docker/Dockerfile -t chatbotx-builder:telegram-rich-<sha> .
docker build --pull -f apps/worker/docker/Dockerfile -t chatbotx-worker:telegram-rich-<sha> .
docker image inspect chatbotx-builder:telegram-rich-<sha> chatbotx-worker:telegram-rich-<sha>
git bundle create chatbotx-telegram-rich-<sha>.bundle feat/telegram-rich-formatting
```

Run each image as its declared final user/entrypoint where practical and health-probe a temporary isolated stack before production.

### Task 15: Back up and deploy only builder/worker services

**Objective:** Roll out the tested images without recreating Chatwoot, Postgres, Redis, storage, realtime, or unrelated containers.

**Pre-flight gate:**
- Capture current builder/worker image IDs, running container IDs, restart counts, compose-resolved images, public/local health, authenticated WebSocket, storage round-trip, and host memory/disk.
- Create `/opt/chatbotx/backups/<UTC timestamp>/`.
- Back up `.env`/Compose/nginx config with restrictive permissions; take a compressed logical Postgres dump even though no migration is expected.
- Transfer and checksum the source bundle and image archives.
- Load images and verify their IDs/tags.
- Patch the production override to immutable local tags; prove `docker compose ... config --images` selects them.

**Deployment:**
```bash
docker compose -f docker-compose.yml -f compose.production.yml up -d --no-deps builder worker worker-integration worker-schedule
```

Never run `compose down`; keep stateful and Chatwoot services untouched.

**Rollback:** Restore the backed-up override and recreate only the same four stateless services against prior image IDs/tags.

### Task 16: Production verification

**Objective:** Prove UI, application, workers, Telegram serialization, and existing public services remain healthy.

**Checks:**
- All recreated containers use the intended image IDs and stay up with stable restart counts.
- `GET /api/health`, sign-in, authenticated API, public app redirect/title, authenticated WebSocket `101`, object-storage upload/read/delete and CORS pass.
- `cw.paradisebet.club` remains healthy.
- Worker logs show no startup, queue, Zod, Telegram, or migration errors.
- Browser visual QA: Telegram manual composer common formatting toolbar, advanced Rich Message editor/templates, caption/media settings, effects/previews, button style/icon fields, and incoming rich renderer; non-Telegram composer remains unchanged.
- Exercise serializers through automated integration tests inside the deployed worker image or a local mock Bot API endpoint. Do not send to a real customer/contact without Doruk's explicit customer-facing-message approval.
- Safe live Bot API reads such as `getMe`/`getCustomEmojiStickers` may be used when credentials are available without displaying them; report outbound live-delivery verification separately if no approved test chat exists.

**Completion evidence:** record commit, image IDs, backup/rollback path, test/build counts, live endpoint statuses, container stability, and any remaining Telegram account/chat eligibility caveat.
