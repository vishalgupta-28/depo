import { pgTable, text, timestamp, uuid, integer } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { chunks } from "./chunks.schema.js";

export const embeddings = pgTable("embeddings", {
    id: uuid("id").defaultRandom().primaryKey(),
    chunkId: uuid("chunk_id").notNull().references(() => chunks.id),
    vectorDbId: text("vector_db_id").notNull(),
    model: text("model").notNull(),
    dim: integer("dim").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const embeddingsRelations = relations(embeddings, ({ one }) => ({
    chunk: one(chunks, {
        fields: [embeddings.chunkId],
        references: [chunks.id],
    }),
}));
