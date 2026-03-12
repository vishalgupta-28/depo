import { pgTable, text, timestamp, uuid, integer, json } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { documents } from "./documents.schema.js";
import { embeddings } from "./embeddings.schema.js";

export const chunks = pgTable("chunks", {
    id: uuid("id").defaultRandom().primaryKey(),
    documentId: uuid("document_id").notNull().references(() => documents.id),
    caseId: uuid("case_id").notNull(), // Denormalized reference, no strict FK in schema.md but good to have. Keeping as uuid.
    chunkIndex: integer("chunk_index").notNull(),
    text: text("text").notNull(),
    startOffset: integer("start_offset"),
    endOffset: integer("end_offset"),
    pageNumber: integer("page_number"),
    embeddingId: text("embedding_id"), // Optional reference
    nerEntities: json("ner_entities"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const chunksRelations = relations(chunks, ({ one, many }) => ({
    document: one(documents, {
        fields: [chunks.documentId],
        references: [documents.id],
    }),
    embeddings: many(embeddings), // Assuming 1 chunk can have multiple embeddings (e.g. different models) or 1:1. Schema implies 1:many from Embedding side.
}));
