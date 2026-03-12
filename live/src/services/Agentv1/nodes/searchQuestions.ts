import { AgentState, MatchedQuestion } from "../types/agentState";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Pinecone } from "@pinecone-database/pinecone";
import { Config } from "../../../config/config";

const genAI = new GoogleGenerativeAI(Config.googleApiKey || "");
const pinecone = new Pinecone({ apiKey: Config.pineconeApiKey || "" });
const index = pinecone.index(Config.pineconeIndexName || "stealth");

const QUESTION_MATCHING_PROMPT = `
You are matching a lawyer's question in a live deposition to pre-generated questions from case preparation.

## LAWYER'S ACTUAL QUESTION
"{{ACTUAL_QUESTION}}"

## PRE-GENERATED QUESTIONS FROM CASE PREP
{{GENERATED_QUESTIONS}}

## TASK
Determine if the lawyer's question matches or is similar to any pre-generated question.

**Matching Criteria:**
- EXACT: Same question, maybe minor wording differences (similarity > 0.9)
- SIMILAR: Asks about same topic/fact but different angle (similarity 0.7-0.9)
- RELATED: Same general area but different specific question (similarity 0.5-0.7)
- NO_MATCH: Different topic entirely (similarity < 0.5)

## OUTPUT FORMAT
{
  "bestMatch": {
    "questionId": "<ID of best matching question or null>",
    "questionText": "<text of matching question>",
    "similarity": <0.0-1.0>,
    "matchType": "EXACT|SIMILAR|RELATED|NO_MATCH"
  },
  "otherMatches": [
    // Up to 2 other related questions
    {"questionId": "...", "questionText": "...", "similarity": 0.0-1.0}
  ],
  "isNovelQuestion": <true if no good match exists>,
  "reasoning": "<why you matched or didn't match>"
}
`;

export async function searchQuestions(state: AgentState): Promise<Partial<AgentState>> {
  const { intentAnalysis, transcriptHistory, caseId } = state;

  // Only search if S1 asked a question
  if (!intentAnalysis?.isQuestion || intentAnalysis.speaker !== "S1") {
    return { matchedQuestions: [] };
  }

  // Get the question S1 asked
  const lastS1Question = transcriptHistory
    .slice()
    .reverse()
    .find(t => t.speaker === "S1");

  if (!lastS1Question) {
    return { matchedQuestions: [] };
  }

  try {
    // Step 1: Vector search for similar pre-generated questions
    // Use gemini-embedding-001 which produces 3072 dimensions to match Pinecone
    const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-001" });
    const embeddingResult = await embeddingModel.embedContent(lastS1Question.content);
    const questionEmbedding = embeddingResult.embedding.values;

    // Query Pinecone using caseId as namespace
    const vectorResults = await index.namespace(caseId).query({
      vector: questionEmbedding,
      topK: 5,
      includeMetadata: true,
      // Filter for questions if needed, assuming metadata distinguishes them
    });

    if (!vectorResults.matches || vectorResults.matches.length === 0) {
      return { matchedQuestions: [] };
    }

    // Step 2: LLM refinement for better matching
    const generatedQuestionsStr = vectorResults.matches
      .map((m: any, idx: number) => `[Q${idx + 1}] ID: ${m.id}\nQuestion: "${m.metadata?.text}"`)
      .join("\n\n");

    const prompt = QUESTION_MATCHING_PROMPT
      .replace("{{ACTUAL_QUESTION}}", lastS1Question.content)
      .replace("{{GENERATED_QUESTIONS}}", generatedQuestionsStr);

    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent(prompt);
    const response = result.response;
    const text = response.text();
    const jsonStr = text.replace(/```json\n?|\n?```/g, '').trim();

    const matching = JSON.parse(jsonStr);

    // Build matched questions array
    const matchedQuestions: MatchedQuestion[] = [];

    if (matching.bestMatch && matching.bestMatch.similarity > 0.5) {
      matchedQuestions.push({
        questionId: matching.bestMatch.questionId,
        questionText: matching.bestMatch.questionText,
        similarity: matching.bestMatch.similarity,
        wasAsked: true,
        answer: undefined // Will be filled when S2 responds
      });
    }

    // Add other matches
    matching.otherMatches?.forEach((m: any) => {
      if (m.similarity > 0.5) {
        matchedQuestions.push({
          questionId: m.questionId,
          questionText: m.questionText,
          similarity: m.similarity,
          wasAsked: false
        });
      }
    });

    return { matchedQuestions };
  } catch (error) {
    console.error("Error in searchQuestions:", error);
    return { matchedQuestions: [] };
  }
}
