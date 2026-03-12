import { RetrieverAgent } from "./agents/retriever.agent.js";
import { RerankerAgent } from "./agents/reranker.agent.js";
import { GeneratorAgent, GeneratedQuestion } from "./agents/generator.agent.js";
import { logger } from "../../utils/logger.js";
import { Config } from "../../config/config.js";

export class QuestionPipeline {
    private retriever: RetrieverAgent;
    private reranker: RerankerAgent;
    private generator: GeneratorAgent;

    constructor(
        retriever: RetrieverAgent,
        reranker: RerankerAgent,
        generator: GeneratorAgent
    ) {
        this.retriever = retriever;
        this.reranker = reranker;
        this.generator = generator;
    }

    async run(
        caseId: string,
        topic?: string
    ): Promise<GeneratedQuestion[]> {
        logger.info({ caseId, topic }, "Starting Question Generation Pipeline");

        // Step 1: Retrieve
        const query = topic || "important case details and legal strategies";
        const retrieveResult = await this.retriever.run({
            caseId,
            query,
            topK: 20, // Fetch more for reranking
        });

        if (!retrieveResult.success || !retrieveResult.data) {
            throw new Error(`Retrieval failed: ${retrieveResult.error}`);
        }

        // Step 2: Rerank
        const rerankResult = await this.reranker.run({
            query,
            documents: retrieveResult.data,
            topN: 5, // Top 5 most relevant chunks for generation
        });

        if (!rerankResult.success || !rerankResult.data) {
            throw new Error(`Reranking failed: ${rerankResult.error}`);
        }

        // Step 3: Generate
        const generateResult = await this.generator.run({
            context: rerankResult.data,
            topic,
            numQuestions: Config.questionCount,
        });

        if (!generateResult.success || !generateResult.data) {
            throw new Error(`Generation failed: ${generateResult.error}`);
        }

        logger.info(
            { caseId, questionCount: generateResult.data.length },
            "Question Generation Pipeline completed"
        );

        return generateResult.data;
    }
}
