import { GenerativeModel, GoogleGenerativeAI } from "@google/generative-ai";
import { ChatGroq } from "@langchain/groq";
import { Pinecone } from "@pinecone-database/pinecone";
import { CohereClient } from "cohere-ai";
import { Index } from "@upstash/vector";
import { Config } from "../../config/config";

export class AIModels {
    public groqModel: ChatGroq;
    public geminiModel: GenerativeModel;
    public embeddingModel: GenerativeModel;
    public pinecone: Pinecone;
    public cohere: CohereClient;
    public upstash: Index;

    constructor(pinecone: Pinecone, groqClient: ChatGroq, geminiClient: GenerativeModel, embeddingModel: GenerativeModel, cohereClient: CohereClient, upstash: Index) {
        this.pinecone = pinecone;
        this.groqModel = groqClient;
        this.geminiModel = geminiClient;
        this.embeddingModel = embeddingModel;
        this.cohere = cohereClient;
        this.upstash = upstash;
    }
}
