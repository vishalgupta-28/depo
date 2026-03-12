ALTER TABLE "questions" ADD COLUMN "document_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "page_number" integer;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;