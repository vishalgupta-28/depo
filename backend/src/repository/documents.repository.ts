import { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../db/schema/schema.js";
import { and, eq, InferInsertModel } from "drizzle-orm";
import { logger } from "../utils/logger.js";

type DocumentInsert = InferInsertModel<typeof schema.documents>;

export class DocumentsRepository {
    private db: NodePgDatabase<typeof schema>;

    constructor(db: NodePgDatabase<typeof schema>) {
        this.db = db;
    }

    async getDocumentById(documentId: string, userId: string) {
        try {
            const res = await this.db.select().from(schema.documents).where(and(eq(schema.documents.id, documentId), eq(schema.documents.uploaderId, userId)));
            return res;
        } catch (error: any) {
            logger.error({ documentId, userId, error }, "Failed to get document by ID");
            throw error;
        }
    }

    async updateDocumentStatus(documentId: string, status: string) {
        try {
            await this.db.update(schema.documents).set({ status }).where(eq(schema.documents.id, documentId));
            logger.info({ documentId, status }, "Document status updated successfully");
        } catch (error: any) {
            logger.error({ documentId, status, error }, "Failed to update document status");
            throw error;
        }
    }

    async updateDocumentPages(documentId: string, pages: number) {
        try {
            await this.db.update(schema.documents).set({ pages }).where(eq(schema.documents.id, documentId));
            logger.info({ documentId, pages }, "Document pages updated successfully");
        } catch (error: any) {
            logger.error({ documentId, pages, error }, "Failed to update document pages");
            throw error;
        }
    }

    async getAllDocumentsForCase(caseId: string, userId: string) {
        try {
            const res = await this.db.select().from(schema.documents).where(and(eq(schema.documents.caseId, caseId), eq(schema.documents.uploaderId, userId)));
            return res;
        } catch (error: any) {
            logger.error({ caseId, error }, "Failed to get documents for case");
            throw error;
        }
    }

    async insertDocument(documentData: DocumentInsert) {
        try {
            const res = await this.db.insert(schema.documents).values(documentData).returning();
            logger.info({ documentId: res[0].id }, "Document inserted successfully");
            return res[0];
        } catch (error: any) {
            logger.error({ documentData, error }, "Failed to insert document");
            throw error;
        }
    }

    async deleteDocument(documentId: string) {
        try {
            await this.db.delete(schema.documents).where(eq(schema.documents.id, documentId));
            logger.info({ documentId }, "Document deleted successfully");
        } catch (error: any) {
            logger.error({ documentId, error }, "Failed to delete document");
            throw error;
        }
    }
}