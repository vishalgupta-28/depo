import { Job, Queue, Worker } from 'bullmq';
import { logger } from '../utils/logger.js';
import { QueueManager } from '../queue/QueueManager.js';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema/schema.js';
import { IngestService } from '../services/ingest.service.js';

export async function createIngestWorker(queueManager: QueueManager, ingestQueue: Queue, questionQueue: Queue, db: NodePgDatabase<typeof schema>, ingestService: IngestService) {
  try {
    queueManager.createWorker(ingestQueue.name,
      (job: Job) => ingestDocumentProcessor(job, ingestService, db, questionQueue),
      5
    );
    logger.info('Ingest worker created successfully');
  } catch (error) {
    logger.error({ error }, 'Failed to create ingest worker');
    throw error;
  }
}

async function ingestDocumentProcessor(job: Job, ingestService: IngestService, db: NodePgDatabase<typeof schema>, questionQueue: Queue) {
  const { documentId, userId, caseId, chronology } = job.data;

  logger.info({ documentId, jobId: job.id, jobName: job.name }, 'Starting ingestion job');

  try {
    let result;

    if (job.name === 'ingest_chronology') {
      // Process chronology JSON directly
      result = await ingestService.processChronology(documentId, caseId, chronology);
    } else {
      // Default: Process document file
      // Process the document through the full pipeline:
      // 1. Parse with LlamaParse
      // 2. Chunk the content
      // 3. Generate embeddings
      // 4. Store in Pinecone
      result = await ingestService.processDocument(documentId, userId);
    }

    // update in db that document is ingested

    // 5. Trigger Question Generation
    if (result.caseId) {
      logger.info({ documentId, caseId: result.caseId }, "Triggering question generation");
      await questionQueue.add('generate_questions', {
        caseId: result.caseId,
        documentId: documentId
      });
    }

    logger.info({
      documentId,
      jobId: job.id,
      jobName: job.name,
      success: true
    },
      'Ingestion completed successfully'
    );

    return result;

  } catch (error: any) {
    logger.error({
      documentId,
      jobId: job.id,
      jobName: job.name,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    },
      'Ingestion failed'
    );

    // Re-throw error so BullMQ can handle retry logic
    throw error;
  }
}