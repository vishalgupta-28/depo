import { S3Service } from "../../libs/s3.client.js";
import { DocumentMetadata, DocumentType, LlamaParseResponse, ParsedDocument } from "../../types/ingest.types.js";
import { logger } from "../../utils/logger.js";
import { LlamaParseReader } from "llama-cloud-services";
import fs from "fs";
import path from "path";
import os from "os";
import { Config } from "../../config/config.js";
// import { tmpNameSync } from "tmp";

export class MultimodalService {
  private s3Service: S3Service;
  private llamaParseReader: LlamaParseReader;
  private llamaParseApiKey: string;
  private bucketName: string;

  constructor(s3Service: S3Service, llamaParseReader: LlamaParseReader) {
    this.s3Service = s3Service;
    this.llamaParseReader = llamaParseReader;
    this.llamaParseApiKey = Config.llamaCloudApiKey;
    this.bucketName = Config.doBucketName;

    if (!this.llamaParseApiKey) {
      logger.warn('LLAMA_CLOUD_API_KEY not provided');
    }
    if (!this.bucketName) {
      throw new Error("S3_BUCKET_NAME is required");
    }

    // this.llamaParseReader = new LlamaParseReader({
    //   apiKey: this.llamaParseApiKey,
    //   resultType: "markdown",
    //   verbose: true,
    // });
  }

  /**
   * Main method to download, prepare, and parse document
   */
  async processDocument(s3Key: string, metadata: Partial<DocumentMetadata>): Promise<ParsedDocument> {
    try {
      // Download and prepare document
      const { buffer, type, metadata: preparedMetadata } = await this.downloadandPrepare(s3Key, metadata);

      // Parse document with LlamaParse
      const parsedDocument = await this.parseDocument(buffer, preparedMetadata);

      return parsedDocument;
    } catch (error) {
      logger.error({ error, s3Key }, 'Failed to process document');
      throw error;
    }
  }

  async downloadandPrepare(s3Key: string, metadata: Partial<DocumentMetadata>) {
    const startTime = Date.now();
    try {
      logger.info({ s3Key }, "getting file url from S3");

      const buffer = await this.downloadFromS3(s3Key);
      logger.info({ s3Key, buffer }, "fetched file url from S3");

      // Detect document type
      const type = this.detectDocumentType(metadata.contentType, metadata.filename);

      // Validate document
      this.validateDocument(buffer, type);

      // Prepare metadata
      const preparedMetadata: DocumentMetadata = {
        filename: metadata.filename || 'unknown',
        contentType: metadata.contentType || 'application/octet-stream',
        sizeBytes: buffer.length,
        pages: metadata.pages,
        title: metadata.title,
        author: metadata.author,
      };

      const processingTime = Date.now() - startTime;
      logger.info(
        { s3Key, type, sizeBytes: buffer.length, processingTimeMs: processingTime },
        'Document downloaded and prepared successfully'
      );

      return { buffer, type, metadata: preparedMetadata };
    } catch (error) {
      logger.error({ error, s3Key }, 'Failed to download and prepare document');
      throw new Error(`Failed to download document: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Download document from S3
   */
  private async downloadFromS3(s3Key: string): Promise<Buffer> {
    try {
      const data = await this.s3Service.getObject(this.bucketName, s3Key);

      if (!data) {
        throw new Error('Document not found in S3');
      }

      // Convert stream to buffer
      const buffer = Buffer.from(await data.arrayBuffer());
      return buffer;
    } catch (error) {
      logger.error({ error, s3Key }, 'S3 download failed');
      throw error;
    }
  }

  private detectDocumentType(contentType?: string, filename?: string): DocumentType {
    // Check content type first
    if (contentType) {
      if (contentType.includes('pdf')) return DocumentType.PDF;
      if (contentType.includes('image')) return DocumentType.IMAGE;
      if (
        contentType.includes('word') ||
        contentType.includes('document') ||
        contentType.includes('officedocument')
      ) {
        return DocumentType.DOCX;
      }
      if (contentType.includes('text/plain')) return DocumentType.TXT;
    }

    // Fallback to filename extension
    if (filename) {
      const ext = filename.split('.').pop()?.toLowerCase();
      switch (ext) {
        case 'pdf':
          return DocumentType.PDF;
        case 'jpg':
        case 'jpeg':
        case 'png':
        case 'gif':
        case 'bmp':
        case 'webp':
        case 'tiff':
          return DocumentType.IMAGE;
        case 'doc':
        case 'docx':
          return DocumentType.DOCX;
        case 'txt':
          return DocumentType.TXT;
      }
    }

    logger.warn({ contentType, filename }, 'Unknown document type');
    return DocumentType.UNKNOWN;
  }

  private validateDocument(buffer: Buffer, type: DocumentType) {
    // Check if buffer is empty
    if (!buffer || buffer.length === 0) {
      throw new Error("Document is empty");
    }

    // Check file size limits (100MB max)
    const maxSizeBytes = 100 * 1024 * 1024;
    if (buffer.length > maxSizeBytes) {
      throw new Error(
        `Document size exceeds maximum allowed (${maxSizeBytes} bytes)`
      );
    }

    // Basic magic number validation for PDFs
    if (type === DocumentType.PDF) {
      const pdfHeader = buffer.slice(0, 5).toString("utf8");
      if (!pdfHeader.startsWith("%PDF")) {
        logger.warn("Invalid PDF header detected");
        // Don't throw, just warn - some PDFs might have different headers
      }
    }

    logger.debug(
      { type, sizeBytes: buffer.length },
      "Document validation passed"
    );
  }

  /**
   * Parse document using LlamaParse
   */
  async parseDocument(buffer: Buffer, metadata: DocumentMetadata): Promise<ParsedDocument> {
    const startTime = Date.now();
    let tempFilePath: string | null = null;

    try {
      // Create a temporary file for LlamaParse
      const tempDir = os.tmpdir();
      const tempFileName = `llamaparse_${Date.now()}_${metadata.filename}`;
      tempFilePath = path.join(tempDir, tempFileName);

      // Write buffer to temporary file
      fs.writeFileSync(tempFilePath, buffer);
      logger.info({ filename: metadata.filename, tempFilePath }, 'Temporary file created for parsing');

      // Parse document using LlamaParse
      logger.info({ filename: metadata.filename }, 'Sending document to LlamaParse');
      const documents = await this.llamaParseReader.loadData(tempFilePath);

      if (!documents || documents.length === 0) {
        throw new Error('LlamaParse returned no documents');
      }

      // Extract text content from parsed documents
      const parsedContent = documents.map((doc: any) => doc.text).join('\n\n');

      // Map documents to parsed pages
      const parsedPages = documents.map((doc: any, index: number) => ({
        text: doc.text,
        pageNumber: index + 1,
      }));

      // Build LlamaParse response
      const llamaParseResponse: LlamaParseResponse = {
        text: parsedContent,
        pages: metadata.pages,
        metadata: {
          filename: metadata.filename,
          pageCount: documents.length,
        },
      };

      const processingTime = Date.now() - startTime;
      logger.info(
        {
          filename: metadata.filename,
          contentLength: parsedContent.length,
          documentCount: documents.length,
          processingTimeMs: processingTime
        },
        'Document parsed successfully with LlamaParse'
      );

      return {
        content: parsedContent,
        pages: parsedPages,
        metadata,
        parsedData: llamaParseResponse,
      };
    } catch (error) {
      logger.error(
        { error, filename: metadata.filename },
        'Failed to parse document with LlamaParse'
      );
      throw new Error(
        `LlamaParse failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    } finally {
      // Clean up temporary file
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        try {
          fs.unlinkSync(tempFilePath);
          logger.debug({ tempFilePath }, 'Temporary file cleaned up');
        } catch (cleanupError) {
          logger.warn({ cleanupError, tempFilePath }, 'Failed to clean up temporary file');
        }
      }
    }
  }
}
