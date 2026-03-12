import { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../../db/schema/schema.js";
import { eq, and } from "drizzle-orm";
import { logger } from "../../utils/logger.js";
import { Chunk, ChunkMetadata, ChunkingConfig, ParsedPage } from "../../types/ingest.types.js";

export class ChunkingService {
  private db: NodePgDatabase<typeof schema>;
  private defaultConfig: ChunkingConfig = {
    chunkSize: 512,
    chunkOverlap: 50,
    preserveParagraphs: true,
    minChunkSize: 100,
  };

  constructor(db: NodePgDatabase<typeof schema>) {
    this.db = db;
  }

  /**
   * Main method to chunk content
   */
  async chunkAndStore(
    documentId: string,
    caseId: string,
    content: string,
    pages: ParsedPage[],
    config?: Partial<ChunkingConfig>
  ): Promise<Chunk[]> {
    const startTime = Date.now();
    const chunkingConfig = { ...this.defaultConfig, ...config };

    try {
      logger.info({ documentId, caseId }, "Starting document chunking");

      // Extract page information from content
      const { chunks, pageMap } = this.chunkContent(content, pages, chunkingConfig);

      logger.info(
        { documentId, chunkCount: chunks.length },
        "Content chunked successfully"
      );

      // Store chunks in database
      // await this.storeChunks(documentId, caseId, chunks);

      const processingTime = Date.now() - startTime;
      logger.info(
        {
          documentId,
          caseId,
          chunkCount: chunks.length,
          processingTimeMs: processingTime,
        },
        "Chunks generated successfully (skipped DB storage)"
      );

      return chunks;
    } catch (error) {
      logger.error(
        { documentId, caseId, error },
        "Failed to chunk document"
      );
      throw error;
    }
  }

  /**
   * Chunk content into smaller pieces with metadata
   */
  private chunkContent(
    content: string,
    pages: ParsedPage[],
    config: ChunkingConfig
  ): { chunks: Chunk[]; pageMap: Map<number, number> } {
    const chunks: Chunk[] = [];
    const pageMap = new Map<number, number>(); // Maps chunk index to page number

    // Calculate start position for each page in the concatenated content
    // Assumes content is joined by '\n\n' as done in MultimodalService
    const pagePositions: Array<{ pageNum: number; startPos: number }> = [];
    let currentPos = 0;

    for (const page of pages) {
      pagePositions.push({
        pageNum: page.pageNumber,
        startPos: currentPos
      });
      // content length + separator length (2 for \n\n)
      currentPos += page.text.length + 2;
    }

    // Split into chunks based on configuration
    const textChunks = this.splitText(content, config);

    // Add metadata to each chunk
    let globalOffset = 0;
    for (let i = 0; i < textChunks.length; i++) {
      const chunkText = textChunks[i];
      const startOffset = globalOffset;
      const endOffset = globalOffset + chunkText.length;

      // Determine page number for this chunk
      const pageNumber = this.getPageNumberForOffset(startOffset, pagePositions);

      // Determine section header for this chunk
      const sectionHeader = this.findSectionHeader(content, startOffset);

      const chunkMetadata: ChunkMetadata = {
        pageNumber,
        startOffset,
        endOffset,
        chunkIndex: i,
        totalChunks: textChunks.length,
        hasPageBreak: this.hasPageBreak(chunkText),
        sectionHeader,
      };

      chunks.push({
        text: chunkText.trim(),
        metadata: chunkMetadata,
      });

      pageMap.set(i, pageNumber || 1);
      globalOffset = endOffset - config.chunkOverlap;
    }

    logger.debug(
      { chunkCount: chunks.length, pageCount: pages.length },
      "Chunks created with metadata"
    );

    return { chunks, pageMap };
  }

  /**
   * Split text into chunks with overlap
   */
  private splitText(text: string, config: ChunkingConfig): string[] {
    const chunks: string[] = [];

    if (config.preserveParagraphs) {
      // Split by paragraphs first
      const paragraphs = text.split(/\n\s*\n/);
      let currentChunk = "";

      for (const paragraph of paragraphs) {
        const trimmedParagraph = paragraph.trim();
        if (!trimmedParagraph) continue;

        // If adding this paragraph exceeds chunk size, save current chunk
        if (
          currentChunk.length > 0 &&
          currentChunk.length + trimmedParagraph.length > config.chunkSize
        ) {
          if (currentChunk.length >= (config.minChunkSize || 0)) {
            chunks.push(currentChunk);
          }

          // Start new chunk with overlap
          currentChunk = this.getOverlapText(currentChunk, config.chunkOverlap);
          currentChunk += (currentChunk ? "\n\n" : "") + trimmedParagraph;
        } else {
          currentChunk += (currentChunk ? "\n\n" : "") + trimmedParagraph;
        }
      }

      // Add remaining chunk
      if (currentChunk.length >= (config.minChunkSize || 0)) {
        chunks.push(currentChunk);
      }
    } else {
      // Simple character-based chunking
      let start = 0;
      while (start < text.length) {
        const end = Math.min(start + config.chunkSize, text.length);
        const chunk = text.slice(start, end);

        if (chunk.trim().length >= (config.minChunkSize || 0)) {
          chunks.push(chunk);
        }

        start = end - config.chunkOverlap;
      }
    }

    return chunks;
  }

  /**
   * Get overlap text from the end of a chunk
   */
  private getOverlapText(text: string, overlapSize: number): string {
    if (text.length <= overlapSize) {
      return text;
    }

    // Try to find a word boundary for cleaner overlap
    const overlap = text.slice(-overlapSize);
    const spaceIndex = overlap.indexOf(" ");

    if (spaceIndex > 0) {
      return overlap.slice(spaceIndex + 1);
    }

    return overlap;
  }

  /**
   * Determine page number for a given offset
   */
  private getPageNumberForOffset(
    offset: number,
    pages: Array<{ pageNum: number; startPos: number }>
  ): number | undefined {
    if (pages.length === 0) return undefined;

    // Find the page that starts before or at this offset
    let currentPage = pages[0].pageNum;

    for (const page of pages) {
      if (page.startPos <= offset) {
        currentPage = page.pageNum;
      } else {
        break;
      }
    }

    return currentPage;
  }

  /**
   * Check if chunk contains a page break marker
   */
  private hasPageBreak(text: string): boolean {
    return /\f|\[PAGE_BREAK\]/.test(text);
  }

  /**
   * Find the nearest preceding section header
   */
  private findSectionHeader(content: string, offset: number): string | undefined {
    // Look backwards from offset for a line starting with #
    const precedingText = content.slice(0, offset);
    const lines = precedingText.split('\n');

    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim();
      if (line.startsWith('#')) {
        // Remove # characters and trim
        return line.replace(/^#+\s*/, '').trim();
      }
    }

    return undefined;
  }

  /**
   * Store chunks in database - REMOVED: chunks now only stored in Pinecone
   */
  /*
  private async storeChunks(
    documentId: string,
    caseId: string,
    chunks: Chunk[]
  ): Promise<void> {
    try {
      const chunkInserts = chunks.map((chunk) => ({
        documentId,
        caseId,
        chunkIndex: chunk.metadata.chunkIndex,
        text: chunk.text,
        startOffset: chunk.metadata.startOffset,
        endOffset: chunk.metadata.endOffset,
        pageNumber: chunk.metadata.pageNumber,
        nerEntities: null, // To be populated by NER processing later
      }));

      // Batch insert all chunks
      await this.db.insert(schema.chunks).values(chunkInserts);

      logger.info(
        { documentId, caseId, chunkCount: chunks.length },
        "Chunks inserted into database"
      );
    } catch (error) {
      logger.error(
        { documentId, caseId, error },
        "Failed to insert chunks into database"
      );
      throw error;
    }
  }
  */

  /**
   * Get chunks for a document - REMOVED: chunks now only in Pinecone
   */
  /*
  async getChunks(documentId: string): Promise<any[]> {
    try {
      const chunks = await this.db
        .select()
        .from(schema.chunks)
        .where(eq(schema.chunks.documentId, documentId))
        .orderBy(schema.chunks.chunkIndex);

      return chunks;
    } catch (error) {
      logger.error({ documentId, error }, "Failed to retrieve chunks");
      throw error;
    }
  }
  */

  /**
   * Get chunks for a specific page - REMOVED: chunks now only in Pinecone
   */
  /*
  async getChunksByPage(documentId: string, pageNumber: number): Promise<any[]> {
    try {
      const chunks = await this.db
        .select()
        .from(schema.chunks)
        .where(
          and(
            eq(schema.chunks.documentId, documentId),
            eq(schema.chunks.pageNumber, pageNumber)
          )
        )
        .orderBy(schema.chunks.chunkIndex);

      return chunks;
    } catch (error) {
      logger.error({ documentId, pageNumber, error }, "Failed to retrieve chunks by page");
      throw error;
    }
  }
  */

  /**
   * Delete chunks for a document - REMOVED: chunks now only in Pinecone
   */
  /*
  async deleteChunks(documentId: string): Promise<void> {
    try {
      await this.db
        .delete(schema.chunks)
        .where(eq(schema.chunks.documentId, documentId));

      logger.info({ documentId }, "Chunks deleted successfully");
    } catch (error) {
      logger.error({ documentId, error }, "Failed to delete chunks");
      throw error;
    }
  }
  */
}
