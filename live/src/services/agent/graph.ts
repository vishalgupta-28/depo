import { StateGraph, Annotation } from "@langchain/langgraph";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Index } from "@upstash/vector";
import { logger } from "../../utils/logger";

// Define the state of the graph
export const AgentState = Annotation.Root({
    transcript: Annotation<string>(),
    roomName: Annotation<string>(),
    caseId: Annotation<string>(),
    matchedQuestions: Annotation<any[]>(),
    generatedFollowUp: Annotation<any>(),
    conversationHistory: Annotation<string[]>(),
});

// Initialize services
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY || "");
const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
const embeddingModel = genAI.getGenerativeModel({ model: "text-embedding-004" });

const upstash = new Index({
    url: process.env.UPSTASH_VECTOR_REST_URL,
    token: process.env.UPSTASH_VECTOR_REST_TOKEN,
});

// Node: Search for matching questions in Upstash
async function searchQuestions(state: typeof AgentState.State) {
    const { transcript, caseId } = state;
    logger.info({ transcript, caseId }, "Searching for matching questions");

    try {
        const embeddingResult = await embeddingModel.embedContent(transcript);
        const embedding = embeddingResult.embedding.values;

        const results = await upstash.query({
            vector: embedding,
            topK: 3,
            includeMetadata: true,
            includeVectors: false,
        });

        logger.info({ results }, "Search results");

        // Filter results based on similarity score (threshold)
        const matches = results.filter(r => r.score > 0.85).map(r => r.metadata);

        if (matches.length > 0) {
            logger.info({ matches }, "Found matching questions");
        }

        return { matchedQuestions: matches };
    } catch (error) {
        logger.error({ error }, "Error searching Upstash");
        return { matchedQuestions: [] };
    }
}

// Node: Assess context and decide if follow-up is needed
async function assessContext(state: typeof AgentState.State) {
    const { transcript, matchedQuestions, conversationHistory } = state;

    // If we matched a question, we might want to mark it as asked (handled in service)
    // But we also want to see if the answer provided (in transcript) warrants a follow-up.

    // For now, let's just pass through. The decision to generate follow-up can be logic-based or LLM-based.
    // Let's use LLM to decide if a follow-up is interesting.

    return {};
}

// Node: Generate follow-up question
async function generateFollowUp(state: typeof AgentState.State) {
    const { transcript, matchedQuestions, conversationHistory } = state;

    // Only generate if we have some context
    if (!transcript || transcript.length < 10) return { generatedFollowUp: null };

    const prompt = `
    You are an expert legal assistant listening to a deposition.
    
    Context:
    Recent Transcript: "${transcript}"
    Matched Questions (already asked/relevant): ${JSON.stringify(matchedQuestions)}
    
    Task:
    If the transcript reveals new, ambiguous, or contradictory information that requires clarification, generate a follow-up question.
    If the transcript is clear or irrelevant, return "NO_FOLLOWUP".
    
    Output format: JSON { "text": "question text", "rationale": "why this is needed" } or "NO_FOLLOWUP"
    `;

    try {
        const result = await model.generateContent(prompt);
        const response = result.response.text();

        if (response.includes("NO_FOLLOWUP")) {
            return { generatedFollowUp: null };
        }

        // Clean up JSON
        const jsonStr = response.replace(/```json/g, "").replace(/```/g, "").trim();
        const followUp = JSON.parse(jsonStr);

        logger.info({ followUp }, "Generated follow-up question");
        return { generatedFollowUp: followUp };
    } catch (error) {
        logger.error({ error }, "Error generating follow-up");
        return { generatedFollowUp: null };
    }
}

// Build the graph
const workflow = new StateGraph(AgentState)
    .addNode("search_questions", searchQuestions)
    .addNode("assess_context", assessContext)
    .addNode("generate_followup", generateFollowUp)
    .addEdge("__start__", "search_questions")
    .addEdge("search_questions", "assess_context")
    .addEdge("assess_context", "generate_followup")
    .addEdge("generate_followup", "__end__");

export const agentGraph = workflow.compile();
