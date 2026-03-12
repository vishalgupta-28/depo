import { Annotation } from "@langchain/langgraph";
import { z } from "zod";

export const AnalysisSchema = z.object({
    is_useful: z.boolean().describe("Whether the transcription contains substantive information worth generating a follow-up question for."),
    question: z.string().nullable().describe("The implied question being answered, if useful."),
    answer: z.string().nullable().describe("The substantive part of the transcription, if useful."),
});

export const RedFlagSchema = z.object({
    detected: z.boolean().describe("Whether a red flag or contradiction was detected."),
    reasoning: z.string().describe("The reasoning behind the detection."),
    severity: z.enum(["low", "medium", "high"]).describe("The severity of the red flag."),
    relevant_docs: z.array(z.string()).describe("List of relevant document snippets used for detection.")
});

export type AnalysisResult = z.infer<typeof AnalysisSchema>;
export type RedFlagResult = z.infer<typeof RedFlagSchema>;

export type TranscriptItem = {
    speaker: string;
    content: string;
};

export const AgentState = Annotation.Root({
    // data: Annotation<data>(),
    transcript: Annotation<TranscriptItem[]>(), // List of transcript items
    transcriptHistory: Annotation<TranscriptItem[]>(), // Full history of transcript
    caseId: Annotation<string>(),
    roomName: Annotation<string>(),
    analysisResult: Annotation<AnalysisResult>(),
    redflag: Annotation<RedFlagResult | null>(), // Redflag analysis result
    followUp: Annotation<any>(), // Placeholder for follow-up QA result

    questionSearchResults: Annotation<any[]>(),
    maxQuestionScore: Annotation<number>(),
    docSearchResults: Annotation<any[]>(),
    finalFollowUp: Annotation<{ question: string; answer: string } | null>(),
});

