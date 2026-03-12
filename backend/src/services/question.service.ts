import { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../db/schema/schema.js";
import { eq, inArray } from "drizzle-orm";
import { PineconeService } from "./embed/pinecone.service.js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { RetrieverAgent } from "./question/agents/retriever.agent.js";
import { RerankerAgent } from "./question/agents/reranker.agent.js";
import { GeneratorAgent } from "./question/agents/generator.agent.js";
import { QuestionPipeline } from "./question/pipeline.js";
import { logger } from "../utils/logger.js";
import { Index } from "@upstash/vector";
import { QuestionGenerationGraph } from "./question/graph/index.js";

export class QuestionService {
    private db: NodePgDatabase<typeof schema>;
    private pipeline: QuestionPipeline;
    private upstash: Index;
    private genAI: GoogleGenerativeAI;
    private pineconeService: PineconeService;
    private graph: QuestionGenerationGraph;

    constructor(
        db: NodePgDatabase<typeof schema>,
        pineconeService: PineconeService,
        genAI: GoogleGenerativeAI
    ) {
        this.db = db;
        this.genAI = genAI;
        this.pineconeService = pineconeService;

        // Initialize Agents (Legacy pipeline, keeping for reference or fallback)
        const retriever = new RetrieverAgent(pineconeService);
        const reranker = new RerankerAgent();
        const generator = new GeneratorAgent(genAI);
        this.pipeline = new QuestionPipeline(retriever, reranker, generator);

        // Initialize Graph
        this.graph = new QuestionGenerationGraph(genAI);

        // Initialize Upstash
        this.upstash = new Index({
            url: process.env.UPSTASH_VECTOR_REST_URL,
            token: process.env.UPSTASH_VECTOR_REST_TOKEN,
        });
    }

    async generateQuestions(caseId: string, topic?: string) {
        try {
            logger.info({ caseId, topic }, "Generating questions via LangGraph pipeline");

            // 1. Get all documents for case
            const documents = await this.db
                .select()
                .from(schema.documents)
                .where(eq(schema.documents.caseId, caseId));

            const allGeneratedQuestions: any[] = [];

            // 2. Process each document
            for (const doc of documents) {
                // Get chunks for document
                const chunks = await this.pineconeService.getAllChunksForDocument(doc.id);

                if (chunks.length === 0) continue;

                // Process a subset of chunks to avoid excessive API calls/time
                // In production, might want to process all or use a smarter selection strategy
                const chunksToProcess = chunks.slice(0, 5);

                logger.info({ documentId: doc.id, chunksFound: chunks.length, processing: chunksToProcess.length }, "Processing chunks for questions");

                for (const chunk of chunksToProcess) {
                    try {
                        const state = {
                            chunk,
                            caseId,
                            documentId: doc.id,
                            questions: []
                        };

                        const result = await this.graph.run(state);

                        if (result.questions && result.questions.length > 0) {
                            const mappedQuestions = result.questions.map((q: any) => ({
                                text: q.text,
                                rationale: q.rationale,
                                priority: q.priority,
                                documentId: doc.id,
                                pageNumber: chunk.metadata.pageNumber,
                                linkedChunkIds: [chunk.metadata.chunkIndex], // Using index as ID proxy
                                type: q.type
                            }));
                            allGeneratedQuestions.push(...mappedQuestions);
                        }
                    } catch (err) {
                        logger.error({ error: err, chunkIndex: chunk.metadata.chunkIndex }, "Failed to process chunk in graph");
                    }
                }
            }

            // Deduplicate across all documents (simple text check)
            const uniqueQuestions = [];
            const seenTexts = new Set();
            for (const q of allGeneratedQuestions) {
                if (!seenTexts.has(q.text)) {
                    seenTexts.add(q.text);
                    uniqueQuestions.push(q);
                }
            }

            logger.info({ totalGenerated: allGeneratedQuestions.length, unique: uniqueQuestions.length }, "Question generation complete");

            // Save to Database
            const savedQuestions = await Promise.all(
                uniqueQuestions.map(async (q) => {
                    const [inserted] = await this.db
                        .insert(schema.questions)
                        .values({
                            caseId: caseId,
                            text: q.text,
                            rationale: q.rationale,
                            priority: q.priority,
                            linkedChunkIds: q.linkedChunkIds,
                            documentId: q.documentId,
                            pageNumber: q.pageNumber,
                            authorId: "AI_AGENT",
                        })
                        .returning();
                    return inserted;
                })
            );

            logger.info(
                { caseId, count: savedQuestions.length },
                "Questions saved to database"
            );

            // Save to Upstash Vector
            try {
                const embeddingModel = this.genAI.getGenerativeModel({ model: "text-embedding-004" });

                // Batch embeddings
                const batchSize = 10;
                for (let i = 0; i < savedQuestions.length; i += batchSize) {
                    const batch = savedQuestions.slice(i, i + batchSize);
                    const vectors = await Promise.all(batch.map(async (q) => {
                        const embeddingResult = await embeddingModel.embedContent(q.text);
                        const embedding = embeddingResult.embedding.values;

                        return {
                            id: q.id,
                            vector: embedding,
                            metadata: {
                                caseId: q.caseId,
                                questionId: q.id,
                                text: q.text,
                                pageNumber: q.pageNumber,
                                rationale: q.rationale,
                            },
                        };
                    }));

                    await this.upstash.upsert(vectors, { namespace: caseId });
                }

                logger.info({ caseId, count: savedQuestions.length }, "Questions saved to Upstash Vector");
            } catch (error) {
                logger.error({ caseId, error }, "Failed to save questions to Upstash Vector");
            }

            return savedQuestions;
        } catch (error) {
            logger.error({ caseId, error }, "Failed to generate and save questions");
            throw error;
        }
    }
}
