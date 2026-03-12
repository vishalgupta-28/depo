// import { NodePgDatabase } from "drizzle-orm/node-postgres";
// import * as schema from "../db/schema/schema.js";
// import { eq } from "drizzle-orm";
import { logger } from "../utils/logger.js";
import { MultimodalService } from "./embed/multimodal.service.js";
import { ChunkingService } from "./embed/chunking.service.js";
import { PineconeService } from "./embed/pinecone.service.js";
import { DocumentsRepository } from "../repository/documents.repository.js";

export class IngestService {
  // private db: NodePgDatabase<typeof schema>;                 //dependency injection of the database
  private documentRepo: DocumentsRepository;
  private multimodalService: MultimodalService;
  private chunkingService: ChunkingService;
  private pineconeService: PineconeService;

  constructor(documentRepository: DocumentsRepository, multimodalService: MultimodalService, chunkingService: ChunkingService, pineconeService: PineconeService) {
    this.documentRepo = documentRepository;
    this.multimodalService = multimodalService;
    this.chunkingService = chunkingService;
    this.pineconeService = pineconeService;
  }

  async processDocument(documentId: string, userId: string) {
    try {
      // Step 1: Get document from database
      const document = await this.documentRepo.getDocumentById(documentId, userId);
      console.log('❤️ document : ', document)
      if (!document || document.length === 0) {
        throw new Error(`Document not found ${documentId}`);
      }

      const doc = document[0];
      logger.info({ documentId, s3Key: doc.s3Key }, "Processing document");

      // Update status to processing
      await this.documentRepo.updateDocumentStatus(documentId, "processing");

      // Step 2: Process document with LlamaParse via MultimodalService
      logger.info({ documentId }, "Sending document to LlamaParse for parsing");

      const parsedDocument = await this.multimodalService.processDocument(
        doc.s3Key,
        {
          filename: doc.filename,
          contentType: doc.contentType,
          sizeBytes: doc.sizeBytes,
          // pages: doc.pages,
          // title: doc.title,
          author: doc.uploaderId,
        }
      );

      logger.info(
        {
          documentId,
          contentLength: parsedDocument.content.length,
          pages: parsedDocument.parsedData.pages
        },
        "Document parsed successfully"
      );

      // Update document with page count
      const pageCount = parsedDocument.pages.length;
      await this.documentRepo.updateDocumentPages(documentId, pageCount);
      logger.info({ documentId, pageCount }, "Document page count updated");

      // Step 3: Chunk the parsed content
      logger.info({ documentId }, "Starting chunking process");
      const chunks = await this.chunkingService.chunkAndStore(
        documentId,
        doc.caseId,
        parsedDocument.content,
        parsedDocument.pages
      );

      // Step 4: Generate embeddings and store in Pinecone
      logger.info({ documentId }, "Starting embedding generation");
      const embeddingResults = await this.pineconeService.embedAndStoreChunks(
        documentId,
        doc.caseId,
        chunks
      );

      logger.info(
        { documentId, embeddingsCount: embeddingResults.length },
        "Embeddings generated and stored successfully"
      );

      // Update status to completed
      await this.documentRepo.updateDocumentStatus(documentId, "completed");

      return { parsedDocument, caseId: doc.caseId };
    } catch (error) {
      logger.error({ documentId, error }, "Failed to process document");
      await this.documentRepo.updateDocumentStatus(documentId, "failed");
      throw error;
    }
  }

  async processChronology(documentId: string, caseId: string, chronology: any[]) {
    try {
      logger.info({ documentId, caseId, itemsCount: chronology.length }, "Processing chronology");

      // Update status to processing
      await this.documentRepo.updateDocumentStatus(documentId, "processing");

      // Convert chronology items to Chunks
      const chunks: any[] = chronology.map((item, index) => {
        // Construct text representation
        const parts = [
          `Date: ${item.treatment_date || 'Unknown'}`,
          `Provider: ${item.medical_provider || 'Unknown'}`,
          `Visit Type: ${item.visit_type || 'Unknown'}`,
          `Treatment: ${item.treatment || ''}`
        ];

        if (item.icd_codes && item.icd_codes.length > 0) {
          const codes = item.icd_codes.map((c: any) => `${c.code}: ${c.description}`).join(', ');
          parts.push(`ICD Codes: ${codes}`);
        }

        const text = parts.join('\n');

        return {
          text,
          metadata: {
            pageNumber: item.page_number && item.page_number.length > 0 ? item.page_number[0] : 1,
            startOffset: 0,
            endOffset: text.length,
            chunkIndex: index,
            totalChunks: chronology.length,
            hasPageBreak: false
          }
        };
      });

      logger.info({ documentId, chunkCount: chunks.length }, "Chronology converted to chunks");

      // Generate embeddings and store in Pinecone
      const embeddingResults = await this.pineconeService.embedAndStoreChunks(
        documentId,
        caseId,
        chunks
      );

      logger.info(
        { documentId, embeddingsCount: embeddingResults.length },
        "Chronology embeddings generated and stored successfully"
      );

      // Update status to completed
      await this.documentRepo.updateDocumentStatus(documentId, "completed");

      return { success: true, caseId };
    } catch (error) {
      logger.error({ documentId, error }, "Failed to process chronology");
      await this.documentRepo.updateDocumentStatus(documentId, "failed");
      throw error;
    }
  }
}
