import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./users.schema.js";
import { documents } from "./documents.schema.js";
import { questions } from "./questions.schema.js";

export const cases = pgTable("cases", {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    ownerId: uuid("owner_id").notNull().references(() => users.id),
    jurisdiction: text("jurisdiction"),
    status: text("status").default("inactive").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export const casesRelations = relations(cases, ({ one, many }) => ({
    owner: one(users, {
        fields: [cases.ownerId],
        references: [users.id],
    }),
    documents: many(documents),
    questions: many(questions),
}));
