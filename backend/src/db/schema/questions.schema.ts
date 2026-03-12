import { pgTable, text, timestamp, uuid, integer, json } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { cases } from "./cases.schema.js";
import { documents } from "./documents.schema.js";

export const questions = pgTable("questions", {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: uuid("case_id").notNull().references(() => cases.id),
    authorId: text("author_id"),
    text: text("text").notNull(),
    priority: integer("priority").notNull(),
    rationale: text("rationale"),
    linkedChunkIds: text("linked_chunk_ids").array().default([]), // Using array of text/uuid
    documentId: uuid("document_id").references(() => documents.id),
    pageNumber: integer("page_number"),
    followups: json("followups"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export const questionsRelations = relations(questions, ({ one }) => ({
    case: one(cases, {
        fields: [questions.caseId],
        references: [cases.id],
    }),
}));
