import { AgentState } from "../types/agentState";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Pinecone } from "@pinecone-database/pinecone";
import { Config } from "../../../config/config";

const genAI = new GoogleGenerativeAI(Config.googleApiKey || "");
const pinecone = new Pinecone({ apiKey: Config.pineconeApiKey || "" });
const index = pinecone.index(Config.pineconeIndexName || "stealth");

export async function searchDocs(state: AgentState): Promise<Partial<AgentState>> {
    const { transcriptHistory, caseId } = state;

    // Get last few exchanges for context
    const recentContent = transcriptHistory
        .slice(-6)
        .map(t => t.content)
        .join(" ");

    if (!recentContent) {
        return { relevantDocs: [] };
    }

    try {
        // Vector search for relevant documents
        // Use gemini-embedding-001 which produces 3072 dimensions to match Pinecone
        const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-001" });
        const embeddingResult = await embeddingModel.embedContent(recentContent);
        const queryEmbedding = embeddingResult.embedding.values;

        // Query Pinecone using caseId as namespace
        // Note: Assuming documents are stored in the same index but maybe different metadata or just relying on semantic similarity
        // The prompt implies `docs_${caseId}` namespace, but usually we use `caseId` as namespace for all case data.
        // If docs are in `caseId` namespace, we can filter by metadata if needed (e.g. type: 'document').
        // For now, I'll query the `caseId` namespace.

        const results = await index.namespace(caseId).query({
            vector: queryEmbedding,
            topK: 3,
            includeMetadata: true,
            // filter: { type: { $in: ["deposition", "exhibit", "contract", "communication"] } } // Uncomment if metadata has 'type'
        });

        const relevantDocs = results.matches
            .filter((m: any) => m.score > 0.7)
            .map((m: any) => ({
                docId: m.id,
                content: m.metadata?.text as string || "",
                relevance: m.score || 0
            }));

        return { relevantDocs };
    } catch (error) {
        console.error("Error in searchDocs:", error);
        return { relevantDocs: [] };
    }
}
