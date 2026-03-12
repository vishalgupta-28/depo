import { AgentState, FollowUpQuestion, FollowUpType } from "../types/agentState";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Config } from "../../../config/config";

const genAI = new GoogleGenerativeAI(Config.googleApiKey || "");

const FOLLOW_UP_GENERATION_PROMPT = `
You are a senior litigation strategist helping a lawyer (S1) in a live deposition. Generate strategic follow-up questions based on the witness's (S2) testimony.

## DEPOSITION CONTEXT
Case ID: {{CASE_ID}}

## RECENT EXCHANGE (Last 8 turns)
{{RECENT_EXCHANGE}}

## CURRENT ANALYSIS
- Last Question by Lawyer: "{{LAST_QUESTION}}"
- Witness Intent: {{WITNESS_INTENT}}
- Was Question Answered: {{WAS_ANSWERED}}

## RED FLAGS DETECTED
{{RED_FLAGS}}

## MATCHED PRE-GENERATED QUESTIONS
{{MATCHED_QUESTIONS}}

## RELEVANT CASE DOCUMENTS
{{RELEVANT_DOCS}}

## FOLLOW-UP QUESTION STRATEGY

Based on the above, generate follow-up questions using these strategies:

### 1. PIN_DOWN (For vague/incomplete answers)
- Force specificity: "You said 'around that time' - what exact time?"
- Binary choice: "Was it before or after 3 PM?"
- Eliminate wiggle room: "Yes or no - did you see the document?"

### 2. CLARIFY (For ambiguous responses)
- Define terms: "What do you mean by 'handled'?"
- Expand: "You mentioned 'others' - who specifically?"
- Context: "When you say you 'knew' - how did you know?"

### 3. CONFRONT (For contradictions/red flags)
- Direct: "Earlier you said X. Now you're saying Y. Which is accurate?"
- Gentle: "Help me understand - how does X fit with Y?"
- Document: "This email says X. Do you disagree with this document?"

### 4. EXPLORE_GAP (For narrative holes)
- Missing time: "What happened between 2 PM and 4 PM?"
- Missing person: "Who else was in the room?"
- Missing action: "After you saw that, what did you do?"

### 5. TEST_CONSISTENCY (For credibility checking)
- Same fact, different angle: Ask about same event from different perspective
- Peripheral detail: Ask about surrounding facts they should know
- Sequence: "Walk me through step by step what happened"

### 6. DOCUMENT_CHALLENGE (When docs contradict testimony)
- Introduce doc: "I'm showing you Exhibit X. Do you recognize this?"
- Highlight conflict: "This document says X. Your testimony was Y. Explain."
- Pin to doc: "Does this refresh your recollection?"

## OUTPUT REQUIREMENTS

Generate 2-4 follow-up questions. For each:
1. Make it a REAL, COMPLETE question the lawyer can ask verbatim
2. Don't be generic - reference specific testimony
3. Prioritize based on importance to case
4. If red flag detected, at least one question should address it

## OUTPUT FORMAT
{
  "followUps": [
    {
      "question": "<Complete question S1 can ask>",
      "type": "PIN_DOWN|CLARIFY|CONFRONT|EXPLORE_GAP|TEST_CONSISTENCY|DOCUMENT_CHALLENGE",
      "priority": "immediate|high|medium|low",
      "purpose": "<What this question aims to accomplish>",
      "basedOn": "<What triggered this - quote from testimony or red flag>",
      "estimatedImpact": "<Why this matters for the case>"
    }
  ],
  "strategicNote": "<Brief tactical advice for S1>"
}

## RULES
1. **IMMEDIATE priority** = Must ask now, before moving on (contradictions, critical gaps)
2. **HIGH priority** = Should ask soon, within next few exchanges
3. **MEDIUM priority** = Good to ask if time permits
4. **LOW priority** = Nice to have, can skip if running low on time

5. If witness gave DIRECT_ANSWER with no issues → Generate 0-1 follow-ups only
6. If EVASIVE_RESPONSE → Generate PIN_DOWN as immediate priority
7. If CONTRADICTION red flag → Generate CONFRONT as immediate priority
8. If PARTIAL_ANSWER → Generate CLARIFY to complete the answer

DO NOT generate follow-ups if:
- The question was fully answered with no red flags
- The topic has been exhausted
- It would be repetitive of already-asked questions
`;

export async function generateFollowUp(state: AgentState): Promise<Partial<AgentState>> {
  const {
    transcriptHistory,
    intentAnalysis,
    newRedFlags,
    activeRedFlags,
    matchedQuestions,
    relevantDocs,
    caseId
  } = state;

  // Build recent exchange
  const recentExchange = transcriptHistory
    .slice(-8)
    .map(t => `[Turn ${t.turnNumber}] ${t.speaker === "S1" ? "LAWYER" : "WITNESS"}: "${t.content}"`)
    .join("\n");

  // Get last S1 question
  const lastQuestion = transcriptHistory
    .slice()
    .reverse()
    .find(t => t.speaker === "S1" && intentAnalysis?.isQuestion);

  // Build red flags string
  const redFlagsStr = [...newRedFlags, ...activeRedFlags.slice(-3)]
    .map(rf => `- [${rf.severity.toUpperCase()}] ${rf.type}: ${rf.description}\n  Suggested: ${rf.suggestedAction}`)
    .join("\n") || "No red flags detected in recent testimony.";

  // Build matched questions string  
  const matchedQStr = matchedQuestions.length > 0
    ? matchedQuestions.map(mq => `- [${mq.similarity > 0.8 ? "MATCHED" : "RELATED"}] "${mq.questionText}" (${(mq.similarity * 100).toFixed(0)}% similar)`)
      .join("\n")
    : "No pre-generated questions matched.";

  // Build docs string
  const docsStr = relevantDocs.length > 0
    ? relevantDocs.map(d => `[${d.docId}] (Relevance: ${(d.relevance * 100).toFixed(0)}%)\n${d.content.substring(0, 300)}...`).join("\n\n")
    : "No directly relevant documents for this exchange.";

  const prompt = FOLLOW_UP_GENERATION_PROMPT
    .replace("{{CASE_ID}}", caseId)
    .replace("{{RECENT_EXCHANGE}}", recentExchange)
    .replace("{{LAST_QUESTION}}", lastQuestion?.content || "N/A")
    .replace("{{WITNESS_INTENT}}", intentAnalysis?.intentType || "Unknown")
    .replace("{{WAS_ANSWERED}}", intentAnalysis?.isAnswered ? "Yes" : "No / Partially")
    .replace("{{RED_FLAGS}}", redFlagsStr)
    .replace("{{MATCHED_QUESTIONS}}", matchedQStr)
    .replace("{{RELEVANT_DOCS}}", docsStr);

  try {
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.text();
    const jsonStr = text.replace(/```json\n?|\n?```/g, '').trim();

    const resultJson = JSON.parse(jsonStr);

    // Convert to FollowUpQuestion objects
    const followUps: FollowUpQuestion[] = resultJson.followUps.map((fu: any, idx: number) => ({
      id: `fu_${Date.now()}_${idx}`,
      question: fu.question,
      type: fu.type as FollowUpType,
      priority: fu.priority,
      purpose: fu.purpose,
      basedOn: [fu.basedOn],
      estimatedImpact: fu.estimatedImpact
    }));

    return {
      suggestedFollowUps: followUps,
      output: {
        matchedQuestion: matchedQuestions[0] || null,
        redFlags: newRedFlags,
        followUps: followUps,
        analysisNotes: resultJson.strategicNote
      }
    };
  } catch (error) {
    console.error("Error in generateFollowUp:", error);
    return {
      suggestedFollowUps: [],
      output: {
        matchedQuestion: matchedQuestions[0] || null,
        redFlags: newRedFlags,
        followUps: [],
        analysisNotes: "Error generating follow-ups"
      }
    };
  }
}
