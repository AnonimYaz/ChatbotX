CREATE TABLE "TelegramCustomEmojiPack" (
	"id" bigint PRIMARY KEY,
	"createdAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp(6) with time zone DEFAULT now() NOT NULL,
	"workspaceId" bigint NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"sourceUrl" text NOT NULL,
	"emojis" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "TelegramCustomEmojiPack_workspaceId_idx" ON "TelegramCustomEmojiPack" ("workspaceId");--> statement-breakpoint
CREATE UNIQUE INDEX "TelegramCustomEmojiPack_workspaceId_name_key" ON "TelegramCustomEmojiPack" ("workspaceId","name");--> statement-breakpoint
ALTER TABLE "TelegramCustomEmojiPack" ADD CONSTRAINT "TelegramCustomEmojiPack_workspaceId_Workspace_id_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;