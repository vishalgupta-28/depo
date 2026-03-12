import { Queue } from "bullmq";
import { randomUUID } from 'crypto';
import { and, eq } from "drizzle-orm";
import { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Request, Response } from "express";
import { documents } from "../db/schema/documents.schema.js";
import * as schema from '../db/schema/schema.js';
import { S3Service } from "../libs/s3.client.js";
import { DocumentsRepository } from "../repository/documents.repository.js";
import { logger } from "../utils/logger.js";


// It is used used to upload documents to S3 and track their ingestion status
export class DocumentsController {
    private dbClient: NodePgDatabase<typeof schema>;
    private ingestQueue: Queue;
    private s3Service: S3Service;
    private documentRepo: DocumentsRepository

    constructor(dbClient: NodePgDatabase<typeof schema>, ingestQueue: Queue, s3Service: S3Service, documentRepo: DocumentsRepository) {
        this.dbClient = dbClient;
        this.ingestQueue = ingestQueue;
        this.s3Service = s3Service;
        this.documentRepo = documentRepo;
    }

    // this endpoint generates a presigned url to upload a document to S3/r2
    async presign(req: Request, res: Response) {
        // steps required:
        // get request params/body
        const { caseId } = req.params;
        const { filename, contentType, fileSize } = req.body;

        const userId = req.userId as string;

        // Allowed MIME types
        const allowedTypes = ["application/pdf"];

        // Max file size in bytes (20 MB)
        const MAX_SIZE = 20 * 1024 * 1024;

        if (!allowedTypes.includes(contentType)) {
            return res.status(400).json({ error: "Invalid file type." });
        }

        if (fileSize > MAX_SIZE) {
            return res.status(400).json({ error: "File too large." });
        }

        // create a unique id for the document - UUID
        const docId = randomUUID();

        // create a s3 key based on caseId and documentId
        const docKey = `cases/${caseId}/documents/${docId}/${filename}`;

        try {
            // use S3 client to generate presigned url
            const url = await this.s3Service.getUploadURL(docKey, contentType);
            logger.info(`Generated presigned URL for Document ID: ${docId} in Case ID: ${caseId}`);

            // save document record in the database with status 'pending_upload' : TODo: do this in redis cache
            const result = await this.documentRepo.insertDocument({
                id: docId,
                caseId: caseId as string,
                uploaderId: userId,
                filename,
                contentType: contentType,
                s3Key: docKey,
                sizeBytes: fileSize,
                status: 'pending_upload'
            })

            // const result = await this.dbClient.insert(documents).values({
            //     id: docId,
            //     caseId,
            //     uploaderId: userId,
            //     filename,
            //     contentType: contentType,
            //     s3Key: docKey,
            //     sizeBytes: fileSize,
            //     status: 'pending_upload'
            // }).returning();
            const doc = result;
            if (!doc) return res.status(400).json({ error: 'failed to create document' });

            // return presigned url and document id to client
            return res.status(201).json({ document_id: doc.id, upload_url: url, expires_in: 3600 });
        } catch (error: any) {
            logger.error({ error }, `Error in presign for Case ID: ${caseId}`);
            return res.status(500).json({ error: 'internal server error', details: error.message });
        }
    }

    // this endpoint is called by the client after successful upload to S3/r2
    async complete(req: Request, res: Response) {
        // steps required:
        // get request params
        const { caseId, docId } = req.params as { caseId: string, docId: string };
        const userId = req.userId;
        try {
            // verify document exists in db
            const result = await this.dbClient.select().from(documents).where(
                and(eq(documents.id, docId as string), eq(documents.caseId, caseId as string))
            ).limit(1);
            const doc = result[0];
            if (!doc) return res.status(404).json({ error: 'document not found' });
            // enqueue ingest job
            await this.ingestQueue.add('ingest', { documentId: docId, userId }, { attempts: 3 });
            logger.info(`Ingest job queued for Document ID: ${docId} in Case ID: ${caseId}`);

            // update document status to 'ingest_queued'  - TODO: do this in redis cache
            await this.documentRepo.updateDocumentStatus(docId as string, "ingest_queued");
            // return success response
            res.json({ job: 'queued' });

        } catch (error: any) {
            logger.error({ error }, `Error in complete for Document ID: ${docId} in Case ID: ${caseId}`);
            res.status(500).json({ error: 'internal server error', details: error.message });
        }

    }

    async status(req: Request, res: Response) {
        const { caseId, docId } = req.params as { caseId: string, docId: string };

        // fetch the document from db   - TODO ->  Add this method to Document Reposotiry
        const result = await this.dbClient.select({
            id: documents.id,
            status: documents.status,
            ingestErrors: documents.ingestErrors,
            updatedAt: documents.processedAt
        }).from(documents).where(
            and(eq(documents.id, docId as string), eq(documents.caseId, caseId as string))
        ).limit(1);
        const doc = result[0];

        if (!doc) return res.status(404).json({ error: 'document not found' });

        res.json({ document_id: doc.id, status: doc.status, ingest_errors: doc.ingestErrors, updated_at: doc.updatedAt });
    }

    async getAllDocuments(req: Request, res: Response) {
        const { caseId } = req.params as { caseId: string };
        const userId = req.userId as string;

        try {
            // Fetch all documents for this case with selected fields
            const caseDocuments = await this.documentRepo.getAllDocumentsForCase(caseId, userId);

            res.status(200).json({
                message: "Documents retrieved successfully",
                caseId: caseId,
                userId: req.userId,
                documents: caseDocuments
            });
        } catch (error: any) {
            logger.error({ error }, `Error in getAllDocuments for Case ID: ${caseId}`);
            res.status(500).json({
                error: "Internal server error",
                message: "Failed to retrieve documents"
            });
        }
    }

    //  endpoint -> /api/documents/:docId
    async fetchDocument(req: Request, res: Response) {
        const userId = req.userId as string;
        const { docId } = req.params as { docId: string };

        try {
            // check document exist or not
            const doc = await this.documentRepo.getDocumentById(docId, userId);
            if (doc.length == 0) {
                res.status(400).json({
                    error: "Bad Request",
                    message: "No document exist"
                });
            }
            const docKey = doc[0].s3Key
            const url = await this.s3Service.getLoadURL(docKey);
            res.status(200).json({
                message: "Document fetched successfully",
                url: url
            });
        } catch (error) {
            logger.error({ error }, `Error in fetch document url`);
            res.status(500).json({
                error: "Internal server error",
                message: "Failed to fetch document url"
            });
        }
    }

    async embedChronology(req: Request, res: Response) {
        const { caseId } = req.params as { caseId: string };
        const { chronology } = req.body;
        const userId = req.userId as string;

        if (!chronology || !Array.isArray(chronology)) {
            return res.status(400).json({ error: "Invalid chronology data. Expected an array." });
        }

        const docId = randomUUID();
        const filename = `chronology_${new Date().toISOString()}.json`;

        try {
            // Create a document record for this chronology import
            // We use a dummy s3Key since we are not uploading a file, but the schema might require it
            // Or we could upload the JSON to S3 if we wanted to persist the source data.
            // For now, let's assume we can just store the record.
            // If s3Key is strictly required and used later, we might need to actually upload it.
            // But IngestService.processChronology doesn't use s3Key.
            // However, DocumentsRepository.insertDocument might expect it.

            const docKey = `cases/${caseId}/chronology/${docId}/${filename}`;

            await this.documentRepo.insertDocument({
                id: docId,
                caseId: caseId,
                uploaderId: userId,
                filename,
                contentType: "application/json",
                s3Key: docKey,
                sizeBytes: JSON.stringify(chronology).length,
                status: 'ingest_queued'
            });

            // Enqueue ingest job
            await this.ingestQueue.add('ingest_chronology', {
                documentId: docId,
                caseId,
                userId,
                chronology
            }, { attempts: 3 });

            logger.info(`Ingest chronology job queued for Document ID: ${docId} in Case ID: ${caseId}`);

            res.status(200).json({
                message: "Chronology embedding queued",
                document_id: docId,
                job: 'queued'
            });

        } catch (error: any) {
            logger.error({ error }, `Error in embedChronology for Case ID: ${caseId}`);
            res.status(500).json({ error: 'internal server error', details: error.message });
        }
    }
}