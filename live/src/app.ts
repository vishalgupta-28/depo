import express from "express";
import cors from "cors";
import { logger } from "./utils/logger";
import { requestLogger } from "./middleware/requestLogger";
import { SessionController } from "./controllers/sessionController";
import { setupSessionRoutes } from "./routes/sessionRoutes";


export function createApp() {
    const app = express();

    // Middleware
    // app.use(helmet());
    app.use(cors());
    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true }));

    app.use(requestLogger);

    logger.info("Express app created");
    return app;
}

export function setupRoutes(app: express.Application, sessionController: SessionController) {
    app.use("/session", setupSessionRoutes(sessionController));
}