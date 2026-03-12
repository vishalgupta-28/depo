import { Router } from 'express';
import { DocumentsController } from '../controllers/documents.controller.js';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Queue } from 'bullmq';
import * as schema from '../db/schema/schema.js';
import { S3Service } from '../libs/s3.client.js';
import { authMiddleware } from '../middlewares/auth.js';
import { DocumentsRepository } from '../repository/documents.repository.js';

export function setupDocumentRoutes(dbClient: NodePgDatabase<typeof schema>, ingestQueue: Queue, s3Service: S3Service, documentRepository: DocumentsRepository): Router {
    const router = Router();

    const documentsController = new DocumentsController(dbClient, ingestQueue, s3Service, documentRepository);

    router.post('/:caseId/documents/presign', authMiddleware, documentsController.presign.bind(documentsController));
    router.post('/:caseId/documents/:docId/complete', authMiddleware, documentsController.complete.bind(documentsController));
    router.get('/:caseId/documents/:docId/status', authMiddleware, documentsController.status.bind(documentsController));
    router.get('/:caseId/documents', authMiddleware, documentsController.getAllDocuments.bind(documentsController));
    router.get('/:caseId/documents/:docId', authMiddleware, documentsController.fetchDocument.bind(documentsController));

    // Route for embedding chronology directly
    router.post('/:caseId/chronology', authMiddleware, documentsController.embedChronology.bind(documentsController));

    return router;
}