import { Config } from './config/config';
import { logger } from './utils/logger';
import { createApp, setupRoutes } from './app';
import http from "http";
import { WebsocketServer } from './websocket/websocketService';
import { DiarizationService } from './services/stt/dialization';
import { LivekitService } from './services/livekit/livekit';
import { SessionService } from './services/sessions/sessionService';
import { SessionController } from './controllers/sessionController';
import { LiveAgentService } from './services/agent/liveAgent.service';
// import { RedisService } from './lib/redis.client'; // Removed - not needed
import { PineconeClient } from './lib/pinecone.client';
import { GroqClient } from './lib/groq.client';
import { GeminiClient } from './lib/gemini.client';
import { CohereClient } from 'cohere-ai';
import { Index } from "@upstash/vector";
import { AIModels } from './services/Agentv1/models';
import { AgentV1Service } from './services/Agentv1/service';
import { connectToDB } from './db/db';
import { AgentNodes } from './services/Agentv1/nodes';

async function startServer() {

    try {

        // Redis removed - not needed for current functionality
        // const redisClient = RedisService.getInstance();
        // redisClient.getClient();
        const pineconeClient = PineconeClient.getInstance();
        const groqClient = GroqClient.getInstance();
        const geminiClient = GeminiClient.getGeminiModel();
        const embeddingModel = GeminiClient.getEmbeddingModel();
        const cohereClient = new CohereClient({
            token: Config.cohereApiKey,
        });
        const upstash = new Index({
            url: Config.upstashVectorRestUrl,
            token: Config.upstashVectorRestToken,
        });

        const db = await connectToDB(Config.databaseUrl);
        const aiModels = new AIModels(pineconeClient, groqClient, geminiClient, embeddingModel, cohereClient, upstash);


        // ------- Create Express App -------
        const app = createApp();

        // ------- Create HTTP Server -------
        const server = http.createServer(app);

        const websocketServer = new WebsocketServer(server, '/ws/transcript');

        // const redFlagAgent = new RedFlagAgent(aiModels);
        const agentNodes = new AgentNodes(aiModels, websocketServer);

        const agentV1Service = new AgentV1Service(websocketServer);
        const liveAgentService = new LiveAgentService();
        const diarizationService = new DiarizationService(websocketServer, liveAgentService, agentV1Service);
        const livekitService = new LivekitService(diarizationService);
        const sessionService = new SessionService();
        const sessionController = new SessionController(sessionService, websocketServer, livekitService);

        setupRoutes(app, sessionController);


        // ------- Start the Server -------
        server.listen(Config.port, () => {
            logger.info(`Server is running on port ${Config.port}`);
            logger.info(`WebSocket endpoint available at ws://localhost:${Config.port}/ws/transcript`);
        });

    } catch (error: any) {
        logger.error({ error }, 'Failed to start server');
        process.exit(1);
    }
}

startServer();

