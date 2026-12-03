ALTER TABLE "projects" ADD COLUMN "code" text;--> statement-breakpoint
UPDATE "projects" SET "code" = substr(md5(random()::text || "id"::text), 1, 10) WHERE "code" IS NULL;--> statement-breakpoint
ALTER TABLE "projects" ALTER COLUMN "code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_code_unique" UNIQUE("code");
