import { Config } from '../config/config.js';
import { logger } from '../utils/logger.js';
import { ChatGroq } from "@langchain/groq";

export class GroqClient {
    private static instance: ChatGroq;

    private constructor() { }

    public static getInstance(): ChatGroq {
        try {
            if (!Config.groqApiKey) {
                throw new Error('GROQ_API_KEY is required');
            }

            if (!this.instance) {
                this.instance = new ChatGroq({
                    apiKey: Config.groqApiKey,
                    model: "llama-3.1-8b-instant",
                    temperature: 0,
                });
            }
            logger.info('Groq client created');
            return this.instance;
        } catch (error) {
            logger.error({ error }, 'Failed to create Groq client');
            throw error;
        }
    }
}