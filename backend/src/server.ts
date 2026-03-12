import { LlamaParseReader } from "llama-cloud-services";
import 'dotenv/config';
import { logger } from './utils/logger.js';
import { Config } from './config/config.js';
import { createApp } from './app.js';
import { RedisClient } from './libs/redis.client.js';
import { QueueManager } from './queue/QueueManager.js';
import { connectToDB } from './db/db.js';
import { createIngestWorker, createQuestionWorker } from './workers/index.js';
import { S3Service } from './libs/s3.client.js';
import { MultimodalService } from './services/embed/multimodal.service.js';
import { ChunkingService } from './services/embed/chunking.service.js';
import { PineconeService } from './services/embed/pinecone.service.js';
import { IngestService } from './services/ingest.service.js';
import { QuestionService } from './services/question.service.js';
import { PineconeClient } from './libs/pinecone.client.js';
import { GoogleGenAIClient } from './libs/google_genai.client.js';
import { DocumentsRepository } from "./repository/documents.repository.js";

async function startServer() {

    try {

        //  Create nessesary clients
        const redisClient = RedisClient.getInstance();
        const s3Service = S3Service.getInstance();
        const pineconeClient = PineconeClient.getInstance();
        const googleGenAIClient = GoogleGenAIClient.getInstance();

        // Create Queue Manager 
        const queueManager = new QueueManager(redisClient);

        // Create queues
        const ingestQueue = queueManager.createQueue(Config.ingestQueueName);
        const questionQueue = queueManager.createQueue(Config.questionQueueName);   // generate ques

        // Connect to Database   -> it should also be singleton class
        const db = await connectToDB(Config.databaseUrl);

        // ------- Initialize repositories -------
        const documentsRepository = new DocumentsRepository(db);

        // ------- Initialize Services -------

        // Create llama Parser
        const llamaParseReader = new LlamaParseReader({
            apiKey: Config.llamaCloudApiKey,
            resultType: "markdown",
            verbose: true,
        });

        // Create Services with dependency injection
        const multimodalService = new MultimodalService(s3Service, llamaParseReader);
        const chunkingService = new ChunkingService(db);
        const pineconeService = new PineconeService(db, pineconeClient, googleGenAIClient);
        const ingestService = new IngestService(documentsRepository, multimodalService, chunkingService, pineconeService);
        const questionService = new QuestionService(db, pineconeService, googleGenAIClient);

        // ------- Create Workers -------
        createIngestWorker(queueManager, ingestQueue, questionQueue, db, ingestService);
        createQuestionWorker(queueManager, questionQueue, questionService);

        // ------- Create Express Router -------
        const app = createApp(db, ingestQueue, questionQueue, s3Service, documentsRepository);

        // Start the server
        app.listen(Config.port, () => {
            logger.info(`Server is running on port ${Config.port}`);
        });

    } catch (error: any) {
        logger.error({ error }, 'Failed to start server');
        process.exit(1);
    }
}

startServer();

