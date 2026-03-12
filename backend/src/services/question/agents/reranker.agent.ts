import axios from "axios";
import { BaseAgent, AgentResult } from "./base.agent.js";
import { RetrievedChunk } from "./retriever.agent.js";
import { Config } from "../../../config/config.js";
import { logger } from "../../../utils/logger.js";

export interface RerankerInput {
    query: string;
    documents: RetrievedChunk[];
    topN?: number;
}

export class RerankerAgent extends BaseAgent<RerankerInput, RetrievedChunk[]> {
    name = "RerankerAgent";
    private apiKey: string;

    constructor() {
        super();
        this.apiKey = Config.cohereApiKey;
    }

    async run(input: RerankerInput): Promise<AgentResult<RetrievedChunk[]>> {
        try {
            if (!this.apiKey) {
                logger.warn(
                    { agent: this.name },
                    "Cohere API key not found, skipping reranking and returning original chunks"
                );
                return {
                    success: true,
                    data: input.documents.slice(0, input.topN || 5),
                };
            }

            if (input.documents.length === 0) {
                return {
                    success: true,
                    data: [],
                };
            }

            logger.info({ agent: this.name }, "Reranking chunks with Cohere");

            const documentsText = input.documents.map((doc) => doc.text);

            const response = await axios.post(
                "https://api.cohere.ai/v1/rerank",
                {
                    model: "rerank-english-v3.0",
                    query: input.query,
                    documents: documentsText,
                    top_n: input.topN || 5,
                },
                {
                    headers: {
                        Authorization: `Bearer ${this.apiKey}`,
                        "Content-Type": "application/json",
                    },
                }
            );

            const results = response.data.results;

            // Map back to RetrievedChunk objects
            const rerankedChunks: RetrievedChunk[] = results.map((result: any) => {
                const originalDoc = input.documents[result.index];
                return {
                    ...originalDoc,
                    score: result.relevance_score, // Update score with reranker score
                };
            });

            logger.info(
                { agent: this.name, count: rerankedChunks.length },
                "Chunks reranked successfully"
            );

            return {
                success: true,
                data: rerankedChunks,
            };
        } catch (error) {
            logger.error({ agent: this.name, error }, "Failed to rerank chunks");
            // Fallback to original chunks if reranking fails
            return {
                success: true,
                data: input.documents.slice(0, input.topN || 5),
                metadata: { warning: "Reranking failed, used fallback" },
            };
        }
    }
}
