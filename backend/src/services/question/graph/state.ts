import { Chunk } from "../../../types/ingest.types.js";

export interface GeneratedQuestion {
    text: string;
    rationale: string;
    type: 'FACTUAL' | 'INFERENTIAL' | 'ANALYTICAL';
    priority: number;
    confidence: number;
}

export interface QuestionGraphState {
    chunk: Chunk;
    caseId: string;
    documentId: string;
    context?: string;
    questions: GeneratedQuestion[];
}
