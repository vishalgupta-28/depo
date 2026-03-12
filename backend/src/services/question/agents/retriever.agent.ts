import { BaseAgent, AgentResult } from "./base.agent.js";
import { PineconeService } from "../../embed/pinecone.service.js";
import { logger } from "../../../utils/logger.js";

export interface RetrieverInput {
    caseId: string;
    query: string;
    topK?: number;
}

export interface RetrievedChunk {
    id: string;
    text: string;
    score: number;
    metadata: Record<string, any>;
}

export class RetrieverAgent extends BaseAgent<RetrieverInput, RetrievedChunk[]> {
    name = "RetrieverAgent";
    private pineconeService: PineconeService;

    constructor(pineconeService: PineconeService) {
        super();
        this.pineconeService = pineconeService;
    }

    async run(input: RetrieverInput): Promise<AgentResult<RetrievedChunk[]>> {
        try {
            logger.info({ agent: this.name, caseId: input.caseId }, "Retrieving chunks");

            const results = await this.pineconeService.querySimilarChunksByCase(
                input.query,
                input.caseId,
                input.topK || 10 // Retrieve more for reranking
            );

            const chunks: RetrievedChunk[] = results.map((match) => ({
                id: match.id,
                text: match.metadata?.text || "",
                score: match.score || 0,
                metadata: match.metadata || {},
            }));

            logger.info(
                { agent: this.name, count: chunks.length },
                "Chunks retrieved successfully"
            );

            return {
                success: true,
                data: chunks,
            };
        } catch (error) {
            logger.error({ agent: this.name, error }, "Failed to retrieve chunks");
            return this.handleError(error);
        }
    }
}
