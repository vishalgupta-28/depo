import { GoogleGenerativeAI } from '@google/generative-ai';
import { Config } from '../config/config.js';
import { logger } from '../utils/logger.js';

export class GoogleGenAIClient {
    private static instance: GoogleGenerativeAI;

    private constructor() { }

    public static getInstance(): GoogleGenerativeAI {
        try {
            if (!Config.googleApiKey) {
                throw new Error('GOOGLE_API_KEY is required');
            }
            
            if (!this.instance) {
                this.instance = new GoogleGenerativeAI(Config.googleApiKey);
            }
            logger.info('Google Generative AI client created');
            return this.instance;
        } catch (error) {
            logger.error({ error }, 'Failed to create Google Generative AI client');
            throw error;
        }
    }
}