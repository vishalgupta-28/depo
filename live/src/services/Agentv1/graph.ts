import { StateGraph, END, START } from "@langchain/langgraph";
import { AgentState } from "./types";
import { AgentNodes } from "./nodes";
import { AIModels } from "./models";

export function getGraph(nodes: AgentNodes) {
    const workflow = new StateGraph(AgentState)
        .addNode("start", nodes.generateQA)
        .addNode("redflagAnalyzer", nodes.redflagAnalyzer)
        .addNode("searchQuestions", nodes.searchQuestions)
        .addNode("searchDocs", nodes.searchDocs)
        .addNode("generateFollowUp", nodes.generateFollowUp)

        .addEdge(START, "start")

        .addConditionalEdges("start", nodes.shouldContinue, {
            continue: "searchQuestions",
            [END]: END
        })

        // Serial: searchQuestions -> searchDocs
        // We serialize these to ensure generateFollowUp has all data before running
        // and to avoid race conditions where generateFollowUp runs twice (once per branch)
        .addEdge("searchQuestions", "searchDocs")

        // Fork: searchDocs -> (redflagAnalyzer AND generateFollowUp)
        .addEdge("searchDocs", "redflagAnalyzer")
        .addEdge("searchDocs", "generateFollowUp")

        // End branches
        .addEdge("redflagAnalyzer", END)
        .addEdge("generateFollowUp", END);

    return workflow.compile();
}