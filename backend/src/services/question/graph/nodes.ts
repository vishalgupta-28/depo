import { QuestionGraphState, GeneratedQuestion } from "./state.js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { logger } from "../../../utils/logger.js";

export class QuestionGraphNodes {
    private genAI: GoogleGenerativeAI;

    constructor(genAI: GoogleGenerativeAI) {
        this.genAI = genAI;
    }

    async contextEnricher(state: QuestionGraphState): Promise<Partial<QuestionGraphState>> {
        logger.info({ chunkId: state.chunk.metadata.chunkIndex }, "Enriching context");
        // In a full implementation, we would fetch neighboring chunks here.
        // For now, we'll use the chunk text and its metadata as context.
        const context = `
      Content: ${state.chunk.text}
      Section: ${state.chunk.metadata.sectionHeader || 'N/A'}
      Title: ${state.chunk.metadata.chunkTitle || 'N/A'}
      Topics: ${state.chunk.metadata.topics?.join(', ') || 'N/A'}
    `;
        return { context };
    }

    private async generateLayer(state: QuestionGraphState, type: 'FACTUAL' | 'INFERENTIAL' | 'ANALYTICAL', promptInstruction: string): Promise<Partial<QuestionGraphState>> {
        try {
            const model = this.genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
            const prompt = `
        Based on the following context, generate 2 ${type} questions.
        ${promptInstruction}
        
        Context:
        ${state.context}
        
        Return ONLY a JSON array of objects in this format:
        [
          { 
            "text": "Question text", 
            "rationale": "Why this is important", 
            "priority": number (1-10, 10 is highest)
          }
        ]
      `;

            const result = await model.generateContent(prompt);
            const text = result.response.text();
            const jsonStr = text.replace(/```json\n?|\n?```/g, '').trim();
            const rawQuestions = JSON.parse(jsonStr);

            const newQuestions: GeneratedQuestion[] = rawQuestions.map((q: any) => ({
                text: q.text,
                rationale: q.rationale,
                type,
                priority: q.priority,
                confidence: 1.0 // Initial confidence
            }));

            // Append to existing questions
            return { questions: [...(state.questions || []), ...newQuestions] };
        } catch (error) {
            logger.error({ error, type }, "Failed to generate questions for layer");
            return { questions: state.questions || [] };
        }
    }

    async factualGenerator(state: QuestionGraphState): Promise<Partial<QuestionGraphState>> {
        return this.generateLayer(state, 'FACTUAL', 'Focus on concrete details: What, Who, When, Where. "What did the document say?"');
    }

    async inferentialGenerator(state: QuestionGraphState): Promise<Partial<QuestionGraphState>> {
        return this.generateLayer(state, 'INFERENTIAL', 'Focus on connections and implications: How, Why. "How does this connect to X?"');
    }

    async analyticalGenerator(state: QuestionGraphState): Promise<Partial<QuestionGraphState>> {
        return this.generateLayer(state, 'ANALYTICAL', 'Focus on impact and analysis. "What is the impact of this?"');
    }

    async answerableValidator(state: QuestionGraphState): Promise<Partial<QuestionGraphState>> {
        // Filter questions that might not be answerable from the context
        // For simplicity/speed, we'll assume generated questions are answerable since they came from context.
        // But we can filter out low priority ones.
        const filtered = state.questions.filter(q => q.priority >= 5);
        // We need to return the *new* list. 
        // Wait, if the state reducer is "concat", returning a filtered list might append it?
        // LangGraph state updates are usually merges. 
        // If I want to *replace* the list, I need to handle that in the state definition or return the full list if the reducer allows overwrite.
        // For this simple implementation, let's assume we are just filtering in place or passing through.
        // Actually, to implement "Validator" properly in a graph where state accumulates, 
        // we might need a separate "validQuestions" field or overwrite "questions".
        // Let's assume we overwrite "questions" in the final steps if we change the reducer to overwrite.

        // However, since I defined the reducer as `(x, y) => x.concat(y)`, I can't easily delete.
        // I should probably change the reducer to just replace, and have each node return the *accumulated* list?
        // Or, better: Have generators return `newQuestions`, and Validator takes `questions` (all accumulated) and returns `questions` (filtered).
        // So I will change the state definition in the next step to allow overwriting or just use a default "last write wins" if I remove the reducer.

        // For now, I'll return the filtered list, and I'll update the state definition to NOT use a concat reducer, 
        // but instead I'll handle accumulation manually in the nodes if needed, or just let them append to a list in the object.

        // Actually, standard LangGraph behavior: if I return { questions: [...] }, it merges.
        // If I want to filter, I should probably do it in a node that reads 'questions' and writes 'questions'.
        // To support this, I will remove the reducer from the state definition in the next file edit, so it becomes a simple overwrite.
        // Then the generators need to append manually? No, that's annoying.

        // Alternative: Generators write to `factualQuestions`, `inferentialQuestions` etc., and Validator merges them.
        // Let's stick to a simple "questions" list. I will change the reducer to overwrite in the state file.
        // And each generator will read `state.questions` and append to it.

        const allQuestions = state.questions || [];
        // Just filter
        const validQuestions = allQuestions.filter(q => q.priority >= 4);

        return { questions: validQuestions };
    }

    async deduplicator(state: QuestionGraphState): Promise<Partial<QuestionGraphState>> {
        const uniqueQuestions: GeneratedQuestion[] = [];
        const seen = new Set<string>();

        for (const q of state.questions) {
            if (!seen.has(q.text)) {
                seen.add(q.text);
                uniqueQuestions.push(q);
            }
        }

        return { questions: uniqueQuestions };
    }
}
