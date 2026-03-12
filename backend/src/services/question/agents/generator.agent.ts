import { GoogleGenerativeAI } from "@google/generative-ai";
import { BaseAgent, AgentResult } from "./base.agent.js";
import { RetrievedChunk } from "./retriever.agent.js";
import { Config } from "../../../config/config.js";
import { logger } from "../../../utils/logger.js";

export interface GeneratorInput {
    context: RetrievedChunk[];
    topic?: string;
    numQuestions?: number;
}

export interface GeneratedQuestion {
    text: string;
    rationale: string;
    priority: number;
    linkedChunkIds: string[];
    documentId?: string;
    pageNumber?: number;
}

export class GeneratorAgent extends BaseAgent<GeneratorInput, GeneratedQuestion[]> {
    name = "GeneratorAgent";
    private genAI: GoogleGenerativeAI;
    private modelName = "gemini-pro"; // Efficient model for generation

    constructor(genAI: GoogleGenerativeAI) {
        super();
        this.genAI = genAI;
    }

    async run(input: GeneratorInput): Promise<AgentResult<GeneratedQuestion[]>> {
        // Prioritize thinking models and latest releases for better reasoning
        const models = [
            "gemini-3-pro-preview",
            "gemini-2.5-flash-lite-preview-09-2025",
            "gemini-2.0-flash-thinking-exp-1219",
            "gemini-2.0-flash-thinking-exp",
            "gemini-2.0-flash",
            "gemini-1.5-pro"
        ];

        for (const modelName of models) {
            try {
                logger.info({ agent: this.name, model: modelName }, "Attempting to generate questions");
                return await this.generateWithModel(input, modelName);
            } catch (error: any) {
                logger.warn({ agent: this.name, model: modelName, error: error.message }, "Model failed, trying next");
                if (modelName === models[models.length - 1]) {
                    logger.error({ agent: this.name, error }, "All models failed");
                    return this.handleError(error);
                }
            }
        }
        return { success: false, error: "All models failed" };
    }

    private async generateWithModel(input: GeneratorInput, modelName: string): Promise<AgentResult<GeneratedQuestion[]>> {
        if (input.context.length === 0) {
            return {
                success: false,
                error: "No context provided for question generation",
            };
        }

        const contextText = input.context
            .map((chunk, index) => `[Chunk ${index + 1}] (Page ${chunk.metadata.pageNumber || '?'}, DocID: ${chunk.metadata.documentId || 'unknown'}): ${chunk.text}`)
            .join("\n\n");

        const prompt = `
        You are an expert deposition attorney preparing for a high-stakes deposition. Your goal is to generate a comprehensive list of ${input.numQuestions || 30} deposition questions based on the provided case documents.

        **Objective:**
        Uncover inconsistencies, verify facts, challenge the witness's credibility, and establish key elements of the case.

        **Instructions:**
        1.  **Analyze the Context:** deeply analyze the provided chunks. Look for contradictions, vague statements, timeline gaps, and emotionally charged language.
        2.  **Think Like a Lawyer:** Formulate questions that are precise, strategic, and designed to elicit specific information. Use a mix of open-ended questions (to get the witness talking) and closed questions (to pin them down).
        3.  **Cover Key Themes:** Ensure questions cover various aspects such as:
            *   Timeline of events
            *   Witness's role and responsibilities
            *   Communication (emails, meetings)
            *   Knowledge of specific facts
            *   Potential bias or motive
        4.  **Cite Sources:** For each question, identify the specific Chunk ID, Document ID, and Page Number that triggered the question.

        **Context:**
        ${contextText}
        
        ${input.topic ? `**Focus Topic:** "${input.topic}"` : ""}
        
        **Output Format:**
        Return a valid JSON array of objects. Do not use markdown.
        [
          {
            "text": "The exact question to ask the witness.",
            "rationale": "Strategic reasoning for asking this question (e.g., 'To establish knowledge of the email on date X').",
            "priority": 1 (High) to 3 (Low),
            "linkedChunkIndices": [1], // The 1-based index of the chunk in the provided context
            "documentId": "uuid-of-document", // Extracted from the chunk metadata
            "pageNumber": 12 // Extracted from the chunk metadata
          }
        ]
      `;

        const model = this.genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(prompt);
        const response = result.response;
        let text = response.text();

        // Clean up markdown if present
        text = text.replace(/```json/g, "").replace(/```/g, "").trim();

        let parsedQuestions;
        try {
            parsedQuestions = JSON.parse(text);
        } catch (e) {
            logger.error({ text }, "Failed to parse JSON response");
            throw new Error("Invalid JSON response from model");
        }

        const questions: GeneratedQuestion[] = parsedQuestions.map((q: any) => {
            // Resolve linked chunks to get metadata if model didn't provide it correctly or to verify
            // Actually, we asked model to provide docId/pageNumber, but it's safer to take it from the chunk index if valid
            let docId = q.documentId;
            let pageNum = q.pageNumber;
            const linkedIds: string[] = [];

            if (q.linkedChunkIndices && Array.isArray(q.linkedChunkIndices)) {
                q.linkedChunkIndices.forEach((idx: number) => {
                    const chunk = input.context[idx - 1];
                    if (chunk) {
                        linkedIds.push(chunk.id);
                        // If model didn't return docId/page, use the first chunk's
                        if (!docId) docId = chunk.metadata.documentId;
                        if (!pageNum) pageNum = chunk.metadata.pageNumber;
                    }
                });
            }

            return {
                text: q.text,
                rationale: q.rationale,
                priority: q.priority,
                linkedChunkIds: linkedIds,
                documentId: docId,
                pageNumber: pageNum
            };
        });

        logger.info(
            { agent: this.name, count: questions.length, model: modelName },
            "Questions generated successfully"
        );

        return {
            success: true,
            data: questions,
        };
    }
}
