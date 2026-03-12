import { pgTable, text, timestamp, uuid, integer, json } from "drizzle-orm/pg-core";

export const jobs = pgTable("jobs", {
    id: uuid("id").defaultRandom().primaryKey(),
    caseId: uuid("case_id"),
    type: text("type").notNull(),
    payload: json("payload").notNull(),
    status: text("status").notNull(),
    progress: integer("progress").default(0).notNull(),
    result: json("result"),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});
