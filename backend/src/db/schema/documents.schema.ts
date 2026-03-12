import { pgTable, text, timestamp, uuid, integer, json } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { cases } from "./cases.schema.js";

export const documents = pgTable("documents", {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: uuid("case_id").notNull().references(() => cases.id),
    uploaderId: text("uploader_id").notNull(), // Keeping as text as per schema.md implication of String, but could be uuid
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    s3Key: text("s3_key").notNull(),
    pages: integer("pages"),
    sizeBytes: integer("size_bytes").notNull(),
    status: text("status").default("uploaded").notNull(),
    ingestErrors: json("ingest_errors"),
    uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
    processedAt: timestamp("processed_at"),
});

export const documentsRelations = relations(documents, ({ one }) => ({
    case: one(cases, {
        fields: [documents.caseId],
        references: [cases.id],
    }),
}));
