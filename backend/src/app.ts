import express from "express";
import cors from 'cors';
import helmet from 'helmet';
// import morgan from 'morgan';
import { NodePgDatabase } from "drizzle-orm/node-postgres";
import { setupCaseRoutes } from './routes/cases.routes.js';
import { setupDocumentRoutes } from "./routes/documents.routes.js";
import { setupJobsRoutes } from "./routes/jobs.routes.js";
import { setupUserRoutes } from "./routes/users.routes.js";
import { Queue } from "bullmq";
import * as schema from './db/schema/schema.js';
import { S3Service } from "./libs/s3.client.js";
import { logger } from "./utils/logger.js";
import { requestLogger } from "./middlewares/requestLogger.js";
import { DocumentsRepository } from "./repository/documents.repository.js";
import { setupQuestionsRoutes } from "./routes/question.routes.js";

export function createApp(
    dbClient: NodePgDatabase<typeof schema>, 
    ingestQueue: Queue, 
    questionQueue: Queue, 
    s3Service: S3Service,
    documentRepository: DocumentsRepository
) {
    const app = express();

    // Middleware
    app.use(helmet());
    app.use(cors());
    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true }));

    app.use(requestLogger);

    app.use('/api/cases', setupCaseRoutes(dbClient));
    app.use('/api/auth', setupUserRoutes(dbClient));
    app.use('/api', setupDocumentRoutes(dbClient, ingestQueue, s3Service, documentRepository));
    app.use('/api', setupJobsRoutes(dbClient));
    app.use('/api/questions', setupQuestionsRoutes(dbClient));

    
    logger.info("Express app created and routes set up.");
    return app;
}