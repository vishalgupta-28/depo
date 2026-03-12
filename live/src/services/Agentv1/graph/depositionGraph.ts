import { StateGraph, START, END, Annotation } from "@langchain/langgraph";
import { AgentState, IntentAnalysis, MatchedQuestion, RedFlag, FollowUpQuestion, TranscriptEntry } from "../types/agentState";
import { detectIntent } from "../nodes/detectIntent";
import { analyzeRedFlags } from "../nodes/redFlagAnalyzer";
import { searchQuestions } from "../nodes/searchQuestions";
import { searchDocs } from "../nodes/searchDocs";
import { generateFollowUp } from "../nodes/generateFollowUp";

// Define the state annotation
const GraphAnnotation = Annotation.Root({
    roomName: Annotation<string>({
        reducer: (x, y) => y ?? x,
        default: () => "",
    }),
    caseId: Annotation<string>({
        reducer: (x, y) => y ?? x,
        default: () => "",
    }),
    transcriptHistory: Annotation<TranscriptEntry[]>({
        reducer: (x, y) => y ?? x,
        default: () => [],
    }),
    currentBatch: Annotation<TranscriptEntry[]>({
        reducer: (x, y) => y ?? x,
        default: () => [],
    }),
    intentAnalysis: Annotation<IntentAnalysis | null>({
        reducer: (x, y) => y ?? x,
        default: () => null,
    }),
    matchedQuestions: Annotation<MatchedQuestion[]>({
        reducer: (x, y) => y ?? x,
        default: () => [],
    }),
    relevantDocs: Annotation<Array<{ docId: string; content: string; relevance: number }>>({
        reducer: (x, y) => y ?? x,
        default: () => [],
    }),
    activeRedFlags: Annotation<RedFlag[]>({
        reducer: (x, y) => y ?? x,
        default: () => [],
    }),
    newRedFlags: Annotation<RedFlag[]>({
        reducer: (x, y) => y ?? x,
        default: () => [],
    }),
    suggestedFollowUps: Annotation<FollowUpQuestion[]>({
        reducer: (x, y) => y ?? x,
        default: () => [],
    }),
    shouldContinue: Annotation<boolean>({
        reducer: (x, y) => y ?? x,
        default: () => true,
    }),
    skipReason: Annotation<string | null>({
        reducer: (x, y) => y ?? x,
        default: () => null,
    }),
    output: Annotation<{
        matchedQuestion: MatchedQuestion | null;
        redFlags: RedFlag[];
        followUps: FollowUpQuestion[];
        analysisNotes: string;
    }>({
        reducer: (x, y) => y ?? x,
        default: () => ({ matchedQuestion: null, redFlags: [], followUps: [], analysisNotes: "" }),
    }),
});

// Conditional edge functions
function shouldContinueAfterIntent(state: typeof GraphAnnotation.State): "continue" | "skip" {
    if (!state.shouldContinue) {
        return "skip";
    }
    return "continue";
}

function routeAfterRedFlags(state: typeof GraphAnnotation.State): "searchBoth" | "onlyDocs" | "generateOnly" {
    const { intentAnalysis, newRedFlags } = state;

    // If S1 asked a question → search for matching pre-generated questions
    if (intentAnalysis?.speaker === "S1" && intentAnalysis?.isQuestion) {
        return "searchBoth";
    }

    // If red flags found → search docs for evidence
    if (newRedFlags.length > 0) {
        return "onlyDocs";
    }

    // Otherwise just generate follow-ups based on what we have
    return "generateOnly";
}

export function createDepositionGraph() {
    const workflow = new StateGraph(GraphAnnotation)
        // Add nodes
        .addNode("detectIntent", detectIntent)
        .addNode("analyzeRedFlags", analyzeRedFlags)
        .addNode("searchQuestions", searchQuestions)
        .addNode("searchDocs", searchDocs)
        .addNode("generateFollowUp", generateFollowUp)
        .addNode("skipNode", async (state) => ({
            output: {
                matchedQuestion: null,
                redFlags: [],
                followUps: [],
                analysisNotes: state.skipReason || "Skipped - no action needed"
            }
        }))

        // Define edges
        // Start → Intent Detection
        .addEdge(START, "detectIntent")

        // Intent Detection → Conditional
        .addConditionalEdges("detectIntent", shouldContinueAfterIntent, {
            continue: "analyzeRedFlags",
            skip: "skipNode"
        })

        // Red Flag Analysis → Conditional Routing
        .addConditionalEdges("analyzeRedFlags", routeAfterRedFlags, {
            searchBoth: "searchQuestions",    // S1 question → match to generated Qs
            onlyDocs: "searchDocs",           // Red flags → get doc evidence
            generateOnly: "generateFollowUp"  // No special needs → generate
        })

        // Search Questions → Search Docs (serial to avoid race)
        .addEdge("searchQuestions", "searchDocs")

        // Search Docs → Generate Follow-up
        .addEdge("searchDocs", "generateFollowUp")

        // End nodes
        .addEdge("generateFollowUp", END)
        .addEdge("skipNode", END);

    return workflow.compile();
}

// Export compiled graph
export const depositionGraph = createDepositionGraph();
