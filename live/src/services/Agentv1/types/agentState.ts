export interface TranscriptEntry {
    id: string;
    speaker: "S1" | "S2";  // S1 = Lawyer (our client), S2 = Witness
    content: string;
    timestamp: number;
    turnNumber: number;
}

export interface IntentAnalysis {
    speaker: "S1" | "S2";
    intentType: IntentType;
    confidence: number;
    isQuestion: boolean;
    questionType: QuestionType | null;
    isAnswered: boolean;
    reasoning: string;
}

export enum IntentType {
    // Lawyer intents (S1)
    FACTUAL_QUESTION = "FACTUAL_QUESTION",
    ANALYTICAL_QUESTION = "ANALYTICAL_QUESTION",
    LEADING_QUESTION = "LEADING_QUESTION",
    FOUNDATION_QUESTION = "FOUNDATION_QUESTION",
    CLARIFICATION_REQUEST = "CLARIFICATION_REQUEST",
    DOCUMENT_REFERENCE = "DOCUMENT_REFERENCE",

    // Witness intents (S2)
    DIRECT_ANSWER = "DIRECT_ANSWER",
    PARTIAL_ANSWER = "PARTIAL_ANSWER",
    EVASIVE_RESPONSE = "EVASIVE_RESPONSE",
    DENIAL = "DENIAL",
    ADMISSION = "ADMISSION",
    UNCERTAIN_RESPONSE = "UNCERTAIN_RESPONSE",
    ELABORATION = "ELABORATION",

    // Shared
    PROCEDURAL = "PROCEDURAL",
    OFF_TOPIC = "OFF_TOPIC"
}

export enum QuestionType {
    OPEN = "OPEN",           // What happened?
    CLOSED = "CLOSED",       // Yes/No questions
    LEADING = "LEADING",     // Suggests the answer
    COMPOUND = "COMPOUND",   // Multiple questions in one
    HYPOTHETICAL = "HYPOTHETICAL"
}

export interface RedFlag {
    id: string;
    type: RedFlagType;
    severity: "critical" | "high" | "medium" | "low";
    confidence: number;
    triggeredBy: TranscriptEntry[];
    description: string;
    suggestedAction: string;
    timestamp: number;
}

export enum RedFlagType {
    // Consistency
    CONTRADICTION = "CONTRADICTION",
    TIMELINE_ERROR = "TIMELINE_ERROR",
    FACT_CHANGE = "FACT_CHANGE",

    // Credibility
    EVASION_PATTERN = "EVASION_PATTERN",
    SELECTIVE_MEMORY = "SELECTIVE_MEMORY",
    IMPLAUSIBLE_CLAIM = "IMPLAUSIBLE_CLAIM",
    HEDGING_LANGUAGE = "HEDGING_LANGUAGE",

    // Document
    DOC_CONTRADICTION = "DOC_CONTRADICTION",

    // Behavioral
    COACHED_RESPONSE = "COACHED_RESPONSE",
    DEFENSIVE_REACTION = "DEFENSIVE_REACTION"
}

export interface FollowUpQuestion {
    id: string;
    question: string;
    type: FollowUpType;
    priority: "immediate" | "high" | "medium" | "low";
    purpose: string;
    basedOn: string[];  // IDs of transcript entries or red flags
    estimatedImpact: string;
}

export enum FollowUpType {
    PIN_DOWN = "PIN_DOWN",
    CLARIFY = "CLARIFY",
    CONFRONT = "CONFRONT",
    EXPLORE_GAP = "EXPLORE_GAP",
    TEST_CONSISTENCY = "TEST_CONSISTENCY",
    DOCUMENT_CHALLENGE = "DOCUMENT_CHALLENGE"
}

export interface MatchedQuestion {
    questionId: string;
    questionText: string;
    similarity: number;
    wasAsked: boolean;
    answer?: string;
}

export interface AgentState {
    // Room context
    roomName: string;
    caseId: string;

    // Transcript
    transcriptHistory: TranscriptEntry[];
    currentBatch: TranscriptEntry[];  // Latest batch to process

    // Analysis results
    intentAnalysis: IntentAnalysis | null;
    matchedQuestions: MatchedQuestion[];
    relevantDocs: Array<{ docId: string; content: string; relevance: number }>;

    // Red flags
    activeRedFlags: RedFlag[];
    newRedFlags: RedFlag[];

    // Follow-ups
    suggestedFollowUps: FollowUpQuestion[];

    // Control flow
    shouldContinue: boolean;
    skipReason: string | null;

    // Output for frontend
    output: {
        matchedQuestion: MatchedQuestion | null;
        redFlags: RedFlag[];
        followUps: FollowUpQuestion[];
        analysisNotes: string;
    };
}
