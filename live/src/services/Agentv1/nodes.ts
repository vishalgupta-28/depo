import { END } from "@langchain/langgraph";
import { AgentState, AnalysisSchema } from "./types";
import { AIModels } from "./models";
import { TRANSCRIPT_ANALYSIS_PROMPT, FOLLOW_UP_GENERATION_PROMPT } from "../../config/prompts";
import { z } from "zod";
import { RedFlagAgent } from "./redflag";
import { Config } from "../../config/config";
import { logger } from "../../utils/logger";
import { WebsocketServer } from "../../websocket/websocketService";

export class AgentNodes {
    private models: AIModels;
    private redFlagAgent: RedFlagAgent;
    private websocketService: WebsocketServer;

    constructor(aiModels: AIModels, websocketService: WebsocketServer) {
        this.models = aiModels;
        this.websocketService = websocketService;
        this.redFlagAgent = new RedFlagAgent(aiModels);
    }

    private formatTranscript(transcript: { speaker: string; content: string }[]): string {
        return transcript.map(t => `${t.speaker}: ${t.content}`).join("\n");
    }

    public generateQA = async (state: typeof AgentState.State) => {
        logger.info("Starting generateQA node");
        const { transcript } = state;
        const transcriptText = this.formatTranscript(transcript);
        logger.info({ transcript: transcriptText }, "Transcript passed to generateQA");
        logger.debug({ transcriptLength: transcriptText.length }, "Formatted transcript for QA");

        const structuredModel = this.models.groqModel.withStructuredOutput(AnalysisSchema);

        const prompt = TRANSCRIPT_ANALYSIS_PROMPT
            .replace("Transcription Buffer", transcriptText);

        try {
            const result = await structuredModel.invoke([
                { role: "system", content: "You are a helpful assistant." },
                { role: "user", content: prompt }
            ]);

            logger.info({ result }, "generateQA result");

            return {
                analysisResult: result
            };
        } catch (error) {
            logger.error({ error }, "Error in generateQA");
            return {
                analysisResult: { is_useful: false, question: null, answer: null }
            };
        }
    }

    public shouldContinue = (state: typeof AgentState.State) => {
        const result = state.analysisResult?.is_useful ? "continue" : END;
        logger.info({ decision: result }, "shouldContinue decision");
        return result;
    }

    public redflagAnalyzer = async (state: typeof AgentState.State) => {
        logger.info("Starting redflagAnalyzer node");
        const { transcript, analysisResult, docSearchResults, roomName } = state;
        const transcriptText = this.formatTranscript(transcript);

        const result = await this.redFlagAgent.analyze(
            transcriptText,
            analysisResult?.question || null,
            analysisResult?.answer || null,
            docSearchResults || []
        );

        logger.info({ redflagResult: result }, "redflagAnalyzer result");

        if (result && result.detected) {
            this.websocketService.broadcast(roomName, {
                type: 'redflag',
                data: result
            });
        }

        return {
            redflag: result
        };
    }



    public searchQuestions = async (state: typeof AgentState.State) => {
        logger.info("Starting searchQuestions node");
        const { analysisResult, roomName, caseId } = state;
        const results = [];
        let maxScore = 0;

        const query = analysisResult?.question;
        if (!query) {
            logger.warn("No question to search for");
            return { questionSearchResults: [], maxQuestionScore: 0 };
        }

        const searchQueries = [query];

        for (const query of searchQueries) {
            try {
                logger.debug({ query }, "Embedding query for Upstash search");
                // Generate embedding for query using Gemini
                const embedding = await this.models.embeddingModel.embedContent(query);
                const vector = embedding.embedding.values;

                logger.info({
                    vectorLength: vector.length,
                    upstashUrlPresent: !!Config.upstashVectorRestUrl,
                    upstashTokenPresent: !!Config.upstashVectorRestToken,
                    namespace: caseId
                }, "Upstash Search Debug");

                // Using Upstash vector search
                // Querying specific namespace (caseId)
                const res = await this.models.upstash.namespace(caseId).query({
                    vector: vector,
                    topK: 2,
                    includeMetadata: true
                });
                logger.info({ res }, "Upstash raw result");
                results.push(...res);

                // Update max score
                for (const r of res) {
                    if (r.score > maxScore) {
                        maxScore = r.score;
                    }
                }

                // Check for high similarity to mark question as asked
                if (res.length > 0 && res[0].score > 0.60) {
                    const match = res[0];
                    if (match.metadata && match.metadata.questionId) {
                        logger.info({ questionId: match.metadata.questionId, score: match.score }, "Found matching question (asked)");
                        this.websocketService.broadcast(roomName, {
                            type: 'question_asked',
                            questionId: match.metadata.questionId
                        });
                    }
                }

            } catch (e) {
                logger.error({ error: e, query }, "Error searching questions");
            }
        }
        logger.info({ resultCount: results.length, maxScore }, "searchQuestions completed");
        return { questionSearchResults: results, maxQuestionScore: maxScore };
    }

    public searchDocs = async (state: typeof AgentState.State) => {
        logger.info("Starting searchDocs node");
        const { analysisResult } = state;
        const results = [];
        const index = this.models.pinecone.index(Config.pineconeIndexName);

        const query = analysisResult?.question;
        if (!query) {
            logger.warn("No question to search for docs");
            return { docSearchResults: [] };
        }

        const searchQueries = [query];

        for (const query of searchQueries) {
            try {
                logger.debug({ query }, "Embedding query for Pinecone search");
                // Generate embedding for query using Gemini
                const embedding = await this.models.embeddingModel.embedContent(query);
                const vector = embedding.embedding.values;

                const queryResponse = await index.query({
                    vector: vector,
                    topK: 5,
                    includeMetadata: true
                });

                // Rerank with Cohere
                if (queryResponse.matches.length > 0) {
                    const docs = queryResponse.matches.map(match => match.metadata?.text as string || "");
                    logger.debug({ docsCount: docs.length }, "Reranking documents with Cohere");
                    const rerank = await this.models.cohere.rerank({
                        documents: docs,
                        query: query,
                        topN: 2
                    });
                    results.push(...rerank.results.map(r => ({ text: docs[r.index], score: r.relevanceScore })));
                }
            } catch (e) {
                logger.error({ error: e, query }, "Error searching docs");
            }
        }
        logger.info({ resultCount: results.length }, "searchDocs completed");
        return { docSearchResults: results };
    }

    public generateFollowUp = async (state: typeof AgentState.State) => {
        logger.info("Starting generateFollowUp node");
        const { transcript, transcriptHistory, analysisResult, questionSearchResults, docSearchResults, roomName, maxQuestionScore } = state;

        // Check if we should generate a follow-up based on question similarity
        if (!maxQuestionScore || maxQuestionScore < 0.8) {
            logger.info({ maxQuestionScore }, "Skipping follow-up generation due to low similarity");
            return { finalFollowUp: null };
        }

        // Check if the last speaker was the Witness (Speaker 2)
        // We assume Speaker 1 is Lawyer, Speaker 2 is Witness
        const lastTranscript = transcript[transcript.length - 1];
        if (lastTranscript && lastTranscript.speaker === "Speaker 1") {
            logger.info({ lastSpeaker: lastTranscript.speaker }, "Skipping follow-up generation: Last speaker was Lawyer");
            return { finalFollowUp: null };
        }

        const transcriptText = this.formatTranscript(transcript);

        // Format previous history (excluding current batch to avoid duplication)
        // We take the history up to the start of the current batch
        const previousHistory = transcriptHistory.slice(0, Math.max(0, transcriptHistory.length - transcript.length));
        // Take last 20 items of previous history for context
        const previousContext = this.formatTranscript(previousHistory.slice(-20));

        const prompt = FOLLOW_UP_GENERATION_PROMPT
            .replace("Current Testimony", transcriptText)
            .replace("Context", `Previous Testimony:\n${previousContext}\n\nQ: ${analysisResult?.question}\nA: ${analysisResult?.answer || "Not provided"}`)
            .replace("Relevant Precedents/Past Questions", JSON.stringify(questionSearchResults))
            .replace("Case Documents", JSON.stringify(docSearchResults));

        try {
            // Use Gemini for high-quality generation
            const model = this.models.geminiModel;
            const result = await model.generateContent(prompt);
            const responseText = result.response.text();

            // Clean up JSON markdown if present
            const cleanJson = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
            const parsedResult = JSON.parse(cleanJson);

            logger.info({ followUp: parsedResult }, "Generated follow-up question");

            if (parsedResult) {
                this.websocketService.broadcast(roomName, {
                    type: 'follow_up',
                    data: parsedResult
                });
            }

            return { finalFollowUp: parsedResult };
        } catch (e) {
            logger.error({ error: e }, "Error generating follow-up");
            return { finalFollowUp: null };
        }
    }
}

