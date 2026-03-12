import { StateGraph, START, END } from "@langchain/langgraph";
import { QuestionGraphState } from "./state.js";
import { QuestionGraphNodes } from "./nodes.js";
import { GoogleGenerativeAI } from "@google/generative-ai";

export class QuestionGenerationGraph {
    private graph: any;

    constructor(genAI: GoogleGenerativeAI) {
        const nodes = new QuestionGraphNodes(genAI);

        // Define channels with overwrite behavior for all fields
        const channels = {
            chunk: { reducer: (x: any, y: any) => y ?? x },
            caseId: { reducer: (x: any, y: any) => y ?? x },
            documentId: { reducer: (x: any, y: any) => y ?? x },
            context: { reducer: (x: any, y: any) => y ?? x },
            questions: { reducer: (x: any, y: any) => y ?? x },
        };

        const workflow = new StateGraph<QuestionGraphState>({
            channels: channels
        })
            .addNode("contextEnricher", nodes.contextEnricher.bind(nodes))
            .addNode("factualGenerator", nodes.factualGenerator.bind(nodes))
            .addNode("inferentialGenerator", nodes.inferentialGenerator.bind(nodes))
            .addNode("analyticalGenerator", nodes.analyticalGenerator.bind(nodes))
            .addNode("answerableValidator", nodes.answerableValidator.bind(nodes))
            .addNode("deduplicator", nodes.deduplicator.bind(nodes))

            .addEdge(START, "contextEnricher")
            .addEdge("contextEnricher", "factualGenerator")
            .addEdge("factualGenerator", "inferentialGenerator")
            .addEdge("inferentialGenerator", "analyticalGenerator")
            .addEdge("analyticalGenerator", "answerableValidator")
            .addEdge("answerableValidator", "deduplicator")
            .addEdge("deduplicator", END);

        this.graph = workflow.compile();
    }

    async run(state: QuestionGraphState) {
        return await this.graph.invoke(state);
    }
}
