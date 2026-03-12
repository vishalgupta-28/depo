import { Router } from 'express';
import { SessionController } from '../controllers/sessionController';


export function setupSessionRoutes(sessionController: SessionController): Router {
    const router = Router();

    router.post('/start', sessionController.startSession.bind(sessionController));
    router.get('/status/:sessionId', sessionController.sessionStatus.bind(sessionController));
    router.post('/end/:sessionId', sessionController.endSession.bind(sessionController));

    return router;
}