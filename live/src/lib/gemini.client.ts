import { Config } from '../config/config.js';
import { logger } from '../utils/logger.js';
import { GenerativeModel, GoogleGenerativeAI } from "@google/generative-ai";

export class GeminiClient {
    // private static instance: GoogleGenerativeAI;
    private static geminiModel: GenerativeModel;
    private static embeddingModel: GenerativeModel;

    private constructor() {}

    public static getInstance(): GoogleGenerativeAI {
        try {
            if (!Config.googleApiKey) {
                throw new Error('GOOGLE_API_KEY is required');
            }
            const instance = new GoogleGenerativeAI(Config.googleApiKey);
            logger.info('Google Generative AI client created');
            return instance;
        } catch (error) {
            logger.error({ error }, 'Failed to create Google Generative AI client');
            throw error;
        }
    }

    public static getGeminiModel(): GenerativeModel {
        try {
            if (!Config.googleApiKey) {
                throw new Error('GOOGLE_API_KEY is required');
            }
            
            if (!this.geminiModel) {
                this.geminiModel = this.getInstance().getGenerativeModel({ model: Config.geminiModel });
            }
            logger.info('Gemini model created');
            return this.geminiModel;
        } catch (error) {
            logger.error({ error }, 'Failed to create Gemini model');
            throw error;
        }
    }

    public static getEmbeddingModel(): GenerativeModel {
        try {
            if (!Config.googleApiKey) {
                throw new Error('GOOGLE_API_KEY is required');
            }
            
            if (!this.embeddingModel) {
                this.embeddingModel = this.getInstance().getGenerativeModel({ model: Config.embeddingModel });
            }
            logger.info('Embedding model created');
            return this.embeddingModel;
        } catch (error) {
            logger.error({ error }, 'Failed to create Embedding model');
            throw error;
        }
    }   
}
