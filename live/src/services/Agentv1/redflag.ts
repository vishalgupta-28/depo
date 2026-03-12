
import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { createAgent } from "langchain";
import { AIModels } from "./models";
import { HumanMessage } from "@langchain/core/messages";
import { Config } from "../../config/config";
import { logger } from "../../utils/logger";

export class RedFlagAgent {
    private models: AIModels;
    private agent: any;

    constructor(aiModels: AIModels) {
        this.models = aiModels;
    }

    private async initAgent() {
        if (this.agent) return;

        const tools = [this.createVectorSearchTool()];

        // createReactAgent creates a compiled graph
        this.agent = createAgent({
            model: this.models.groqModel,
            tools,
            systemPrompt: `You are a highly skilled legal analyst specializing in detecting contradictions, risks, and red flags in deposition testimonies. 
            You MUST follow this strict 3-step process for every analysis:

            1.  **Analyze**: Read the user's transcription and identify potential issues, vague statements, or contradictions.
            2.  **Search**: You MUST generate a search query and use the 'search_case_documents' tool to find relevant evidence or context. Do not skip this step.
            3.  **Conclusion**: Analyze the search results combined with the transcription to determine if a red flag exists.
            
            IMPORTANT: You MUST return your final answer as a valid JSON object. Do not include any conversational text outside the JSON.`,
        });
    }

    private createVectorSearchTool() {
        return new DynamicStructuredTool({
            name: "search_case_documents",
            description: "Search for relevant case documents, evidence, or prior depositions based on a query.",
            schema: z.object({
                query: z.string().describe("The search query to find relevant documents."),
            }),
            func: async ({ query }) => {
                try {
                    logger.debug({ query }, "RedFlagAgent: Searching case documents");
                    const index = this.models.pinecone.index(Config.pineconeIndexName);
                    const embedding = await this.models.embeddingModel.embedContent(query);
                    const vector = embedding.embedding.values;

                    const queryResponse = await index.query({
                        vector: vector,
                        topK: 3,
                        includeMetadata: true
                    });

                    if (queryResponse.matches.length > 0) {
                        logger.debug({ matchCount: queryResponse.matches.length }, "RedFlagAgent: Found relevant documents");
                        return JSON.stringify(queryResponse.matches.map(m => m.metadata?.text));
                    }
                    logger.debug("RedFlagAgent: No relevant documents found");
                    return "No relevant documents found.";
                } catch (error) {
                    logger.error({ error }, "RedFlagAgent: Error in vector search tool");
                    return "Error searching documents.";
                }
            },
        });
    }

    public async analyze(transcript: string, question: string | null, answer: string | null, initialDocs: any[]) {
        logger.info("RedFlagAgent: Starting analysis");
        await this.initAgent();

        const context = `
Transcription: ${transcript}
        Implied Question: ${question}
        Implied Answer: ${answer || "Not specified"}
        
        Initial Relevant Docs: ${JSON.stringify(initialDocs)}
`;

        const input = `Perform the following 3-step analysis on the testimony:

        1.  **Analyze**: Review the testimony for potential red flags.
        2.  **Search**: Use 'search_case_documents' to find relevant case facts.
        3.  **Conclusion**: Return your final analysis in JSON format matching this schema:

    Context:
        ${context}
        
        Return your final analysis in JSON format matching this schema:
{
    "detected": boolean,
        "reasoning": "string",
            "severity": "low" | "medium" | "high",
                "relevant_docs": ["doc snippet 1", "doc snippet 2"]
}

If NO red flag is detected, return:
{
    "detected": false,
        "reasoning": "No contradictions or risks found.",
            "severity": "low",
                "relevant_docs": []
}
`;

        try {
            const result = await this.agent.invoke({
                messages: [new HumanMessage(input)],
            });

            // Result from createReactAgent is a state object with 'messages'
            const lastMessage = result.messages[result.messages.length - 1];
            const outputText = lastMessage.content;

            const cleanJson = outputText.replace(/```json/g, "").replace(/```/g, "").trim();
            const start = cleanJson.indexOf("{");
            const end = cleanJson.lastIndexOf("}");

            if (start !== -1 && end !== -1) {
                try {
                    const parsed = JSON.parse(cleanJson.substring(start, end + 1));
                    logger.info({ redFlagDetected: parsed.detected }, "RedFlagAgent: Analysis complete");
                    return parsed;
                } catch (e) {
                    logger.error({ error: e, output: cleanJson }, "RedFlagAgent: Failed to parse JSON");
                    return null;
                }
            }
            logger.warn({ output: outputText }, "RedFlagAgent: Could not find JSON in output");
            return null;

        } catch (error) {
            logger.error({ error }, "RedFlagAgent: Analysis failed");
            return null;
        }
    }
}
