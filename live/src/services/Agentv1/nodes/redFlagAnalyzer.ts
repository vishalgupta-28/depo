import { AgentState, RedFlag, RedFlagType } from "../types/agentState";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Config } from "../../../config/config";

const genAI = new GoogleGenerativeAI(Config.googleApiKey || "");

const RED_FLAG_ANALYSIS_PROMPT = `
You are a senior litigation consultant analyzing a live deposition for RED FLAGS - indicators of witness credibility issues, inconsistencies, or areas requiring follow-up.

## CONTEXT
- **S1**: Examining attorney (our client)
- **S2**: Witness being deposed
- **Our Goal**: Help S1 identify issues in S2's testimony in real-time

## FULL TRANSCRIPT SO FAR
{{FULL_TRANSCRIPT}}

## CURRENT EXCHANGE BEING ANALYZED
{{CURRENT_EXCHANGE}}

## CURRENT INTENT CLASSIFICATION
Speaker: {{SPEAKER}}
Intent: {{INTENT_TYPE}}
Confidence: {{CONFIDENCE}}

## RED FLAG CATEGORIES TO DETECT

### 1. CONTRADICTION
The witness says something that directly conflicts with their earlier testimony.
- **Look for**: Same topic, different facts
- **Example**: Earlier said "I arrived at 3 PM" → Now says "I got there around 2"
- **Severity**: CRITICAL if material fact, HIGH if supporting detail

### 2. TIMELINE_ERROR
Events described in impossible or inconsistent sequence.
- **Look for**: "Before/after" statements that don't add up
- **Example**: "I called him after the meeting" but earlier "I didn't have his number until the next day"
- **Severity**: HIGH if affects causation, MEDIUM otherwise

### 3. FACT_CHANGE
A fact subtly shifts between tellings (not direct contradiction but drift).
- **Look for**: Numbers changing, descriptions evolving
- **Example**: "About 5 people" → "7 or 8 people"
- **Severity**: MEDIUM to HIGH depending on materiality

### 4. EVASION_PATTERN
Witness repeatedly avoids answering direct questions.
- **Look for**: 3+ instances of non-responsive answers to direct questions
- **Patterns**: 
  - Answering different question than asked
  - Excessive "I don't recall" on memorable events
  - Pivoting to unrelated topics
- **Severity**: HIGH - suggests hiding something

### 5. SELECTIVE_MEMORY
Witness remembers convenient details but forgets inconvenient ones.
- **Look for**: Detailed recall of helpful facts, vague on harmful ones
- **Example**: Remembers exact time of exculpatory event, can't remember date of key meeting
- **Severity**: HIGH - credibility issue

### 6. IMPLAUSIBLE_CLAIM
Statement that defies common sense or logic.
- **Look for**: Claims that are technically possible but highly unlikely
- **Example**: "I never looked at my phone during the 3-hour drive"
- **Severity**: MEDIUM to HIGH

### 7. HEDGING_LANGUAGE
Excessive qualifiers that allow witness to later change story.
- **Look for**: "To the best of my recollection", "I believe", "Generally speaking", "As far as I know"
- **Red flag if**: Used on facts witness should know directly
- **Severity**: LOW to MEDIUM

### 8. DOC_CONTRADICTION
Testimony conflicts with documents in evidence.
- **Compare against**: {{RELEVANT_DOCS}}
- **Look for**: Dates, amounts, names, events that differ
- **Severity**: CRITICAL - documented impeachment opportunity

### 9. COACHED_RESPONSE
Signs that witness is reciting prepared answers.
- **Look for**: 
  - Overly legalistic language from lay witness
  - Identical phrasing to earlier answers
  - Unnaturally smooth narrative
  - "As I said before" (scripted repetition)
- **Severity**: MEDIUM - note for jury perception

### 10. DEFENSIVE_REACTION
Disproportionate emotional response to neutral question.
- **Look for**: Hostility, over-explanation, attacking the question
- **Example**: Simple question gets "Why are you asking me that?"
- **Severity**: MEDIUM - may indicate sensitive area

## ANALYSIS INSTRUCTIONS

1. **Review the full transcript** for patterns, not just current exchange
2. **Compare current statement** to ALL prior S2 statements
3. **Check against documents** if relevant content available
4. **Consider context** - some "flags" have innocent explanations
5. **Be precise** - cite exact quotes that trigger the flag
6. **Prioritize material flags** - focus on facts that matter to the case

## OUTPUT FORMAT
Respond with ONLY this JSON:
{
  "redFlagsDetected": [
    {
      "type": "<RED_FLAG_TYPE>",
      "severity": "critical|high|medium|low",
      "confidence": <0.0-1.0>,
      "description": "<What the issue is>",
      "evidence": {
        "currentStatement": "<exact quote triggering flag>",
        "conflictingStatement": "<prior statement or doc that conflicts, if applicable>",
        "turnNumbers": [<list of relevant turn numbers>]
      },
      "suggestedAction": "<What S1 should do about this>"
    }
  ],
  "analysisNotes": "<Brief overall assessment of witness credibility this exchange>"
}

If NO red flags detected, return:
{
  "redFlagsDetected": [],
  "analysisNotes": "<Brief note on why testimony appears consistent>"
}

## CRITICAL RULES
1. Only flag if confidence > 0.6
2. CONTRADICTION requires EXACT conflicting statements - don't infer
3. EVASION_PATTERN requires 3+ instances, not single non-answer
4. Don't flag nervous language as red flag - many honest witnesses are nervous
5. Quality over quantity - 1 solid flag > 5 weak ones
`;

export async function analyzeRedFlags(state: AgentState): Promise<Partial<AgentState>> {
  const { transcriptHistory, intentAnalysis, relevantDocs, activeRedFlags } = state;

  if (!intentAnalysis || !state.shouldContinue) {
    return { newRedFlags: [] };
  }

  // Build full transcript string
  const fullTranscript = transcriptHistory
    .map(t => `[Turn ${t.turnNumber}] ${t.speaker === "S1" ? "LAWYER" : "WITNESS"}: "${t.content}"`)
    .join("\n");

  // Build current exchange (last 4 turns)
  const currentExchange = transcriptHistory
    .slice(-4)
    .map(t => `[Turn ${t.turnNumber}] ${t.speaker === "S1" ? "LAWYER" : "WITNESS"}: "${t.content}"`)
    .join("\n");

  // Build docs reference
  const docsStr = relevantDocs && relevantDocs.length > 0
    ? relevantDocs.map(d => `[Doc ${d.docId}]: ${d.content.substring(0, 500)}...`).join("\n\n")
    : "No relevant documents loaded for this exchange.";

  const prompt = RED_FLAG_ANALYSIS_PROMPT
    .replace("{{FULL_TRANSCRIPT}}", fullTranscript)
    .replace("{{CURRENT_EXCHANGE}}", currentExchange)
    .replace("{{SPEAKER}}", intentAnalysis.speaker)
    .replace("{{INTENT_TYPE}}", intentAnalysis.intentType)
    .replace("{{CONFIDENCE}}", String(intentAnalysis.confidence))
    .replace("{{RELEVANT_DOCS}}", docsStr);

  try {
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.text();
    const jsonStr = text.replace(/```json\n?|\n?```/g, '').trim();

    const analysis = JSON.parse(jsonStr);

    // Convert to RedFlag objects with IDs
    const newRedFlags: RedFlag[] = analysis.redFlagsDetected
      .filter((rf: any) => rf.confidence > 0.6)
      .map((rf: any, idx: number) => ({
        id: `rf_${Date.now()}_${idx}`,
        type: rf.type as RedFlagType,
        severity: rf.severity,
        confidence: rf.confidence,
        triggeredBy: rf.evidence.turnNumbers.map((tn: number) =>
          transcriptHistory.find(t => t.turnNumber === tn)
        ).filter(Boolean),
        description: rf.description,
        suggestedAction: rf.suggestedAction,
        timestamp: Date.now()
      }));

    // Dedupe against existing flags (same type + similar evidence)
    const dedupedFlags = newRedFlags.filter(newFlag =>
      !activeRedFlags.some(existing =>
        existing.type === newFlag.type &&
        existing.description === newFlag.description
      )
    );

    return {
      newRedFlags: dedupedFlags,
      activeRedFlags: [...activeRedFlags, ...dedupedFlags]
    };
  } catch (error) {
    console.error("Error in analyzeRedFlags:", error);
    return { newRedFlags: [] };
  }
}
