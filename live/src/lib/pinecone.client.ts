import { Pinecone } from '@pinecone-database/pinecone';
import { Config } from '../config/config.js';
import { logger } from '../utils/logger.js';

export class PineconeClient {
    private static instance: Pinecone;

    private constructor() { }

    public static getInstance(): Pinecone {
        try {
            if (!Config.pineconeApiKey) {
                throw new Error('PINECONE_API_KEY is required');
            }
            
            if (!this.instance) {
                this.instance = new Pinecone({
                    apiKey: Config.pineconeApiKey
                })
            }
            logger.info('Pinecone client created');
            return this.instance;
        } catch (error) {
            logger.error({ error }, 'Failed to create Pinecone client');
            throw error;
        }
    }
}