import { Pinecone } from '@pinecone-database/pinecone';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../../db/schema/schema.js";
import { eq } from "drizzle-orm";
import { logger } from "../../utils/logger.js";
import { Config } from "../../config/config.js";
import { EmbeddingMetadata, PineconeVector, EmbeddingResult, Chunk } from "../../types/ingest.types.js";

export class PineconeService {
  private pinecone: Pinecone;
  private genAI: GoogleGenerativeAI;
  private db: NodePgDatabase<typeof schema>;
  private indexName: string;
  private embeddingModel: string;
  private dimension: number;

  constructor(db: NodePgDatabase<typeof schema>, pineconeClient: Pinecone, googleGenAIClient: GoogleGenerativeAI) {
    this.db = db;
    this.pinecone = pineconeClient;
    this.genAI = googleGenAIClient;
    this.indexName = Config.pineconeIndexName;
    this.embeddingModel = Config.embeddingModel;
    this.dimension = Config.embeddingDimension;

    logger.info(
      {
        indexName: this.indexName,
        model: this.embeddingModel,
        dimension: this.dimension,
      },
      'PineconeService initialized'
    );
  }

  /**
   * Initialize or verify Pinecone index
   */
  async initializeIndex(): Promise<void> {
    try {
      const existingIndexes = await this.pinecone.listIndexes();
      const indexExists = existingIndexes.indexes?.some(
        (index) => index.name === this.indexName
      );

      if (!indexExists) {
        logger.info({ indexName: this.indexName }, 'Creating Pinecone index');
        await this.pinecone.createIndex({
          name: this.indexName,
          dimension: this.dimension,
          metric: 'cosine',
          spec: {
            serverless: {
              cloud: 'aws',
              region: Config.pineconeEnvironment,
            },
          },
        });
        logger.info({ indexName: this.indexName }, 'Pinecone index created');
      } else {
        logger.info({ indexName: this.indexName }, 'Pinecone index already exists');
      }
    } catch (error) {
      logger.error({ error, indexName: this.indexName }, 'Failed to initialize Pinecone index');
      throw error;
    }
  }

  /**
   * Generate embedding for a single text using Google's Gemini embedding model
   */
  async generateEmbedding(text: string): Promise<number[]> {
    try {
      const model = this.genAI.getGenerativeModel({
        model: this.embeddingModel
      });

      const result = await model.embedContent(text);

      if (!result.embedding || !result.embedding.values) {
        throw new Error('No embedding returned from Google AI');
      }

      const embedding = result.embedding.values;

      if (embedding.length !== this.dimension) {
        throw new Error(
          `Expected ${this.dimension} dimensions, got ${embedding.length}`
        );
      }

      logger.debug(
        { textLength: text.length, dimension: embedding.length },
        'Embedding generated successfully'
      );

      return embedding;
    } catch (error) {
      logger.error({ error, textLength: text.length }, 'Failed to generate embedding');
      throw error;
    }
  }

  /**
   * Generate embeddings for multiple texts in batch
   */
  async generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
    try {
      const embeddings: number[][] = [];

      // Process in batches to avoid rate limits
      const batchSize = 10;
      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize);
        const batchEmbeddings = await Promise.all(
          batch.map((text) => this.generateEmbedding(text))
        );
        embeddings.push(...batchEmbeddings);

        // Small delay to respect rate limits
        if (i + batchSize < texts.length) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }

      logger.info(
        { totalTexts: texts.length, batchSize },
        'Batch embeddings generated successfully'
      );

      return embeddings;
    } catch (error) {
      logger.error({ error, textsCount: texts.length }, 'Failed to generate batch embeddings');
      throw error;
    }
  }

  /**
   * Enrich chunks with AI-generated metadata (title, topics)
   */
  async enrichChunksWithAI(chunks: Chunk[]): Promise<Chunk[]> {
    try {
      logger.info({ chunkCount: chunks.length }, 'Enriching chunks with AI metadata');

      const model = this.genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
      const enrichedChunks = [...chunks];

      // Process in batches to avoid rate limits
      const batchSize = 5;
      for (let i = 0; i < chunks.length; i += batchSize) {
        const batch = chunks.slice(i, i + batchSize);

        await Promise.all(batch.map(async (chunk, batchIndex) => {
          const globalIndex = i + batchIndex;
          try {
            const prompt = `
              Analyze the following text chunk and provide:
              1. A short, descriptive title (max 10 words).
              2. 3-5 relevant topic tags.
              
              Text:
              "${chunk.text.substring(0, 1000)}..." 
              
              Return ONLY a JSON object in the following format:
              {
                "title": "string",
                "topics": ["string", "string"]
              }
            `;

            const result = await model.generateContent(prompt);
            const response = result.response;
            const text = response.text();

            // Clean up markdown code blocks if present
            const jsonStr = text.replace(/```json\n?|\n?```/g, '').trim();
            const metadata = JSON.parse(jsonStr);

            enrichedChunks[globalIndex].metadata.chunkTitle = metadata.title;
            enrichedChunks[globalIndex].metadata.topics = metadata.topics;

          } catch (error) {
            logger.warn({ chunkIndex: globalIndex, error }, 'Failed to enrich chunk with AI');
            // Continue without enrichment for this chunk
          }
        }));

        // Small delay
        if (i + batchSize < chunks.length) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }

      return enrichedChunks;
    } catch (error) {
      logger.error({ error }, 'Failed to enrich chunks with AI');
      return chunks; // Return original chunks on failure
    }
  }

  /**
   * Embed chunks and store in Pinecone
   */
  async embedAndStoreChunks(documentId: string, caseId: string, chunks: Chunk[]): Promise<EmbeddingResult[]> {
    const startTime = Date.now();
    const results: EmbeddingResult[] = [];

    try {
      logger.info({ documentId, caseId }, 'Starting chunk embedding process');

      if (chunks.length === 0) {
        logger.warn({ documentId }, 'No chunks provided for embedding');
        return results;
      }

      logger.info({ documentId, chunkCount: chunks.length }, 'Received chunks for embedding');

      // Get document metadata for context
      const document = await this.db
        .select()
        .from(schema.documents)
        .where(eq(schema.documents.id, documentId))
        .limit(1);

      const filename = document[0]?.filename || 'unknown';

      // Enrich chunks with AI metadata
      const enrichedChunks = await this.enrichChunksWithAI(chunks);

      // Generate embeddings for all chunks
      const texts = enrichedChunks.map((chunk) => chunk.text);
      const embeddings = await this.generateEmbeddingsBatch(texts);

      // Prepare vectors for Pinecone
      const vectors: PineconeVector[] = enrichedChunks.map((chunk, index) => {
        const vectorId = `${documentId}_chunk_${chunk.metadata.chunkIndex}`;

        // Create a unique UUID for the chunk since it's not in DB
        // In a real scenario we might want to generate this UUID in chunking service
        // For now, we'll skip chunkId or generate a placeholder if required by type
        const chunkId = `chunk_${index}`; // Placeholder since DB insert is skipped

        const metadata: EmbeddingMetadata = {
          documentId,
          chunkId,
          chunkIndex: chunk.metadata.chunkIndex,
          pageNumber: chunk.metadata.pageNumber,
          text: chunk.text,
          caseId,
          filename,
          sectionHeader: chunk.metadata.sectionHeader,
          chunkTitle: chunk.metadata.chunkTitle,
          topics: chunk.metadata.topics,
        };

        return {
          id: vectorId,
          values: embeddings[index],
          metadata,
        };
      });

      // Store vectors in Pinecone using caseId as namespace
      await this.upsertVectors(vectors, caseId);

      // Update chunks table with embedding IDs - SKIPPED since chunks are not in DB
      /*
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const vectorId = vectors[i].id;

        await this.db
          .update(schema.chunks)
          .set({ embeddingId: vectorId })
          .where(eq(schema.chunks.id, chunk.id));
      }
      */

      // Populate results
      for (let i = 0; i < chunks.length; i++) {
        results.push({
          chunkId: `chunk_${i}`,
          vectorId: vectors[i].id,
          dimension: this.dimension,
          success: true,
        });
      }

      const processingTime = Date.now() - startTime;
      logger.info(
        {
          documentId,
          caseId,
          chunkCount: chunks.length,
          processingTimeMs: processingTime,
        },
        'Chunks embedded and stored successfully'
      );

      return results;
    } catch (error) {
      logger.error({ documentId, caseId, error }, 'Failed to embed and store chunks');
      throw error;
    }
  }

  /**
   * Upsert vectors to Pinecone using documentId as namespace
   */
  async upsertVectors(vectors: PineconeVector[], namespace: string): Promise<void> {
    try {
      const index = this.pinecone.index(this.indexName).namespace(namespace);

      // Upsert in batches of 100 (Pinecone recommendation)
      const batchSize = 100;
      for (let i = 0; i < vectors.length; i += batchSize) {
        const batch = vectors.slice(i, i + batchSize);
        await index.upsert(batch);

        logger.debug(
          { namespace, batchStart: i, batchEnd: i + batch.length },
          'Batch upserted to Pinecone'
        );
      }

      logger.info(
        { namespace, vectorCount: vectors.length },
        'All vectors upserted to Pinecone successfully in namespace'
      );
    } catch (error) {
      logger.error({ error, namespace, vectorCount: vectors.length }, 'Failed to upsert vectors to Pinecone');
      throw error;
    }
  }

  /**
   * Query Pinecone for similar chunks
   */
  async querySimlarChunks(
    queryText: string,
    topK: number = 5,
    filter?: Record<string, any>,
    namespace?: string
  ): Promise<any[]> {
    try {
      // Generate embedding for query
      const queryEmbedding = await this.generateEmbedding(queryText);

      // Query Pinecone
      const index = this.pinecone.index(this.indexName);
      const targetIndex = namespace ? index.namespace(namespace) : index;

      const queryResponse = await targetIndex.query({
        vector: queryEmbedding,
        topK,
        includeMetadata: true,
        filter,
      });

      logger.info(
        { queryTextLength: queryText.length, topK, resultsCount: queryResponse.matches.length, namespace },
        'Query executed successfully'
      );

      return queryResponse.matches;
    } catch (error) {
      logger.error({ error, queryText, topK, namespace }, 'Failed to query similar chunks');
      throw error;
    }
  }

  /**
   * Query similar chunks by case ID
   */
  async querySimilarChunksByCase(
    queryText: string,
    caseId: string,
    topK: number = 5
  ): Promise<any[]> {
    // Query using caseId namespace
    return this.querySimlarChunks(queryText, topK, undefined, caseId);
  }

  /**
   * Query similar chunks by document ID (uses namespace)
   */
  async querySimilarChunksByDocument(
    queryText: string,
    documentId: string,
    topK: number = 5
  ): Promise<any[]> {
    try {
      // Get caseId for document to determine namespace
      const document = await this.db
        .select({ caseId: schema.documents.caseId })
        .from(schema.documents)
        .where(eq(schema.documents.id, documentId))
        .limit(1);

      if (!document.length) {
        throw new Error(`Document not found: ${documentId}`);
      }

      const caseId = document[0].caseId;

      // Query Pinecone using caseId namespace and documentId filter
      return this.querySimlarChunks(
        queryText,
        topK,
        { documentId: { $eq: documentId } },
        caseId
      );
    } catch (error) {
      logger.error({ error, documentId, queryText, topK }, 'Failed to query similar chunks by document');
      throw error;
    }
  }

  /**
   * Delete vectors for a document
   */
  async deleteDocumentVectors(documentId: string): Promise<void> {
    try {
      // Get caseId for document
      const document = await this.db
        .select({ caseId: schema.documents.caseId })
        .from(schema.documents)
        .where(eq(schema.documents.id, documentId))
        .limit(1);

      if (!document.length) {
        logger.warn({ documentId }, 'Document not found, cannot delete vectors');
        return;
      }

      const caseId = document[0].caseId;

      const index = this.pinecone.index(this.indexName).namespace(caseId);

      // Delete vectors with matching documentId
      await index.deleteMany({ documentId: { $eq: documentId } });

      logger.info({ documentId, caseId }, 'Document vectors deleted from Pinecone');
    } catch (error) {
      logger.error({ documentId, error }, 'Failed to delete document vectors');
      throw error;
    }
  }

  /**
   * Delete vectors for a case (deletes entire namespace)
   */
  async deleteCaseVectors(caseId: string): Promise<void> {
    try {
      const index = this.pinecone.index(this.indexName).namespace(caseId);

      // Delete all vectors in the namespace
      await index.deleteAll();

      logger.info({ caseId }, 'Case vectors (namespace) deleted from Pinecone');
    } catch (error) {
      logger.error({ caseId, error }, 'Failed to delete case vectors');
      throw error;
    }
  }

  /**
   * Get index stats
   */
  async getIndexStats(): Promise<any> {
    try {
      const index = this.pinecone.index(this.indexName);
      const stats = await index.describeIndexStats();

      logger.info({ stats }, 'Retrieved index stats');
      return stats;
    } catch (error) {
      logger.error({ error }, 'Failed to get index stats');
      throw error;
    }
  }

  /**
   * Health check for Pinecone service
   */
  async healthCheck(): Promise<{ pinecone: boolean; googleAI: boolean }> {
    const health = {
      pinecone: false,
      googleAI: false,
    };

    try {
      // Test Pinecone connection
      await this.pinecone.listIndexes();
      health.pinecone = true;
    } catch (error) {
      logger.error({ error }, 'Pinecone health check failed');
    }

    try {
      // Test Google AI embedding
      await this.generateEmbedding('health check');
      health.googleAI = true;
    } catch (error) {
      logger.error({ error }, 'Google AI health check failed');
    }

    return health;
  }

  /**
   * Get all chunks for a document
   */
  async getAllChunksForDocument(documentId: string): Promise<Chunk[]> {
    try {
      const index = this.pinecone.index(this.indexName);

      // Since we can't easily list by metadata filter without list+fetch pattern which is complex with namespaces,
      // and we don't have a DB of chunks, we will try to query with a dummy vector and high topK.
      // This is not ideal for very large documents (limit is usually 10k).
      // For a better solution, we should have kept the DB table.
      // But for now, we'll try this.

      // Get caseId for namespace
      const document = await this.db
        .select({ caseId: schema.documents.caseId })
        .from(schema.documents)
        .where(eq(schema.documents.id, documentId))
        .limit(1);

      if (!document.length) return [];
      const caseId = document[0].caseId;

      const dummyVector = new Array(this.dimension).fill(0.01);

      const response = await index.namespace(caseId).query({
        vector: dummyVector,
        filter: { documentId: { $eq: documentId } },
        topK: 1000, // Fetch up to 1000 chunks
        includeMetadata: true,
      });

      return response.matches.map(match => ({
        text: match.metadata?.text as string || '',
        metadata: {
          chunkIndex: match.metadata?.chunkIndex as number,
          startOffset: 0,
          endOffset: 0,
          pageNumber: match.metadata?.pageNumber as number,
          sectionHeader: match.metadata?.sectionHeader as string,
          chunkTitle: match.metadata?.chunkTitle as string,
          topics: match.metadata?.topics as string[],
        }
      }));

    } catch (error) {
      logger.error({ error, documentId }, 'Failed to get chunks for document');
      return [];
    }
  }
}
