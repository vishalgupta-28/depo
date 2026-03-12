import { AgentState, IntentType, IntentAnalysis, QuestionType, TranscriptEntry } from "../types/agentState";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Config } from "../../../config/config";

const genAI = new GoogleGenerativeAI(Config.googleApiKey || "");

const INTENT_DETECTION_PROMPT = `
You are an expert legal deposition analyst. Your task is to classify the intent of utterances in a live deposition.

## SPEAKERS
- **S1 (Lawyer)**: The examining attorney. We are assisting S1.
- **S2 (Witness)**: The person being deposed.

## CONVERSATION CONTEXT
Last 10 exchanges:
{{CONVERSATION_HISTORY}}

## CURRENT UTTERANCE TO ANALYZE
Speaker: {{SPEAKER}}
Content: "{{CONTENT}}"
Turn #: {{TURN_NUMBER}}

## CLASSIFICATION TASK

### If Speaker is S1 (Lawyer):
Classify into ONE of these intents:

1. **FACTUAL_QUESTION** - Seeks specific facts
   - Patterns: "What time...", "Where were you...", "Who was present..."
   - Purpose: Establish facts on record
   
2. **ANALYTICAL_QUESTION** - Seeks explanation or reasoning
   - Patterns: "Why did you...", "How did you decide...", "What made you think..."
   - Purpose: Understand witness's thought process
   
3. **LEADING_QUESTION** - Suggests the answer within the question
   - Patterns: "Isn't it true that...", "You would agree that...", "So you're saying..."
   - Purpose: Confirm or pin down facts
   
4. **FOUNDATION_QUESTION** - Establishes context for later questions
   - Patterns: "Are you familiar with...", "Do you know what X means...", "Have you ever..."
   - Purpose: Build groundwork for substantive questions
   
5. **CLARIFICATION_REQUEST** - Asks witness to clarify previous answer
   - Patterns: "What do you mean by...", "Can you explain...", "When you said X..."
   - Purpose: Get precise testimony
   
6. **DOCUMENT_REFERENCE** - References or introduces a document
   - Patterns: "I'm showing you Exhibit...", "Looking at this document...", "Do you recognize..."
   - Purpose: Authenticate or use documents
   
7. **PROCEDURAL** - About deposition process, not substance
   - Patterns: "Let's take a break...", "Off the record...", "Objection..."

### If Speaker is S2 (Witness):
Classify into ONE of these intents:

1. **DIRECT_ANSWER** - Clearly and fully answers the question
   - Patterns: Specific facts, dates, names, clear yes/no
   - Quality: Good testimony, responsive
   
2. **PARTIAL_ANSWER** - Answers part but not all of the question
   - Patterns: Addresses some aspects, leaves gaps
   - Quality: Needs follow-up
   
3. **EVASIVE_RESPONSE** - Avoids directly answering
   - Patterns: "I don't recall specifically...", "It depends...", "I'm not sure what you mean..."
   - Patterns: Answering a different question, excessive qualifiers
   - Quality: 🚩 Potential red flag
   
4. **DENIAL** - Explicitly denies something
   - Patterns: "No", "That's not true", "I never said/did that"
   - Quality: Note for potential contradiction check
   
5. **ADMISSION** - Explicitly admits or confirms something
   - Patterns: "Yes", "That's correct", "I agree", "I did do that"
   - Quality: Important for case - note this
   
6. **UNCERTAIN_RESPONSE** - Genuinely uncertain, not evasive
   - Patterns: "I honestly don't remember", "I'm not certain but I think..."
   - Quality: May be genuine or strategic
   
7. **ELABORATION** - Provides more detail than asked
   - Patterns: Long answers, volunteered information, narrative responses
   - Quality: May contain useful information or attempts to control narrative
   
8. **PROCEDURAL** - Not answering, addressing process
   - Patterns: "Can you repeat that?", "I need to consult with counsel"

## QUESTION TYPE (Only if S1 asked a question)
- **OPEN**: Allows free-form answer (What, How, Why, Describe)
- **CLOSED**: Yes/No or limited choices
- **LEADING**: Suggests the answer
- **COMPOUND**: Multiple questions combined (should be separated)
- **HYPOTHETICAL**: "What if..." scenarios

## ANSWER STATUS
If S1 asked a question, check if S2's subsequent response actually answered it:
- Look at the next 1-2 S2 responses after the question
- Did they directly address what was asked?
- Is there still an unanswered component?

## OUTPUT FORMAT
Respond with ONLY this JSON (no markdown, no explanation):
{
  "speaker": "S1" | "S2",
  "intentType": "<one of the intent types above>",
  "confidence": <0.0 to 1.0>,
  "isQuestion": <true if S1 asked a question, false otherwise>,
  "questionType": "<OPEN|CLOSED|LEADING|COMPOUND|HYPOTHETICAL|null>",
  "isAnswered": <true if question was answered, false if pending, null if not a question>,
  "reasoning": "<brief explanation of classification>"
}

## IMPORTANT RULES
1. Be STRICT with confidence - only >0.85 if very certain
2. For S2: Distinguish between genuine uncertainty and strategic evasion
3. For S1: Distinguish between substantive questions and procedural statements
4. If S1 makes a statement (not a question), isQuestion = false
5. EVASIVE_RESPONSE requires clear pattern, not just short answers
`;

export async function detectIntent(state: AgentState): Promise<Partial<AgentState>> {
   console.log(`[detectIntent] Starting...`);
   const { transcriptHistory, currentBatch } = state;

   if (!currentBatch || currentBatch.length === 0) {
      return {
         shouldContinue: false,
         skipReason: "No new transcript to process"
      };
   }

   // Get the latest utterance to analyze
   const latestUtterance = currentBatch[currentBatch.length - 1];

   // Build conversation history string
   const historyStr = state.transcriptHistory
      .slice(-10)
      .map(t => `[Turn ${t.turnNumber}] ${t.speaker === "S1" ? "LAWYER" : "WITNESS"}: "${t.content}"`)
      .join("\n");

   // Build prompt
   const prompt = INTENT_DETECTION_PROMPT
      .replace("{{CONVERSATION_HISTORY}}", historyStr)
      .replace("{{SPEAKER}}", latestUtterance.speaker === "S1" ? "S1 (Lawyer)" : "S2 (Witness)")
      .replace("{{CONTENT}}", latestUtterance.content)
      .replace("{{TURN_NUMBER}}", String(latestUtterance.turnNumber));

   try {
      console.log(`[detectIntent] Calling Gemini API...`);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
      const result = await model.generateContent(prompt);
      const response = result.response;
      const text = response.text();
      const jsonStr = text.replace(/```json\n?|\n?```/g, '').trim();

      console.log(`[detectIntent] Got response, parsing JSON...`);
      const intentAnalysis: IntentAnalysis = JSON.parse(jsonStr);
      console.log(`[detectIntent] Intent: ${intentAnalysis.intentType}, shouldContinue: ${determineShouldContinue(intentAnalysis, latestUtterance)}`);

      // Determine if we should continue processing
      const shouldContinue = determineShouldContinue(intentAnalysis, latestUtterance);

      return {
         intentAnalysis,
         shouldContinue,
         skipReason: shouldContinue ? null : getSkipReason(intentAnalysis),
         // Update transcript history
         transcriptHistory: [...state.transcriptHistory, ...currentBatch]
      };
   } catch (error) {
      console.error("Error in detectIntent:", error);
      return {
         shouldContinue: false,
         skipReason: "Error in intent detection"
      };
   }
}

function determineShouldContinue(intent: IntentAnalysis, utterance: TranscriptEntry): boolean {
   // Skip if low confidence
   if (intent.confidence < 0.7) return false;

   // Skip procedural statements
   if (intent.intentType === IntentType.PROCEDURAL) return false;

   // Skip off-topic
   if (intent.intentType === IntentType.OFF_TOPIC) return false;

   // Always process S1 questions
   if (intent.speaker === "S1" && intent.isQuestion) return true;

   // Always process S2 responses that might be red flags
   if (intent.speaker === "S2") {
      const potentialRedFlagIntents = [
         IntentType.EVASIVE_RESPONSE,
         IntentType.DENIAL,
         IntentType.ADMISSION,
         IntentType.PARTIAL_ANSWER
      ];
      if (potentialRedFlagIntents.includes(intent.intentType)) return true;
   }

   // Process if we have enough dialogue (every 4 turns)
   return utterance.turnNumber % 4 === 0;
}

function getSkipReason(intent: IntentAnalysis): string {
   if (intent.confidence < 0.7) return "Low confidence classification";
   if (intent.intentType === IntentType.PROCEDURAL) return "Procedural statement";
   if (intent.intentType === IntentType.OFF_TOPIC) return "Off-topic content";
   return "Does not meet processing criteria";
}
