import { Router } from 'express';
import { QuestionsController } from '../controllers/questions.controller.js'; 
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema/schema.js';
import { authMiddleware } from '../middlewares/auth.js';


export function setupQuestionsRoutes(dbClient: NodePgDatabase<typeof schema>): Router {
    const router = Router();

    const quesController = new QuestionsController(dbClient);

    router.get('/:caseId', authMiddleware, quesController.getAllQuestions.bind(quesController));
    router.post('/', authMiddleware, quesController.createNewQues.bind(quesController));
    router.get('/:quesId', authMiddleware, quesController.getQuesInfo.bind(quesController));
    router.post('/:quesId/change_priority', authMiddleware, quesController.changeQuesOrder.bind(quesController));

    return router;
}