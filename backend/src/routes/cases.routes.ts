import { Router } from 'express';
import { CasesController } from '../controllers/cases.controller.js'; 
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema/schema.js';
import { authMiddleware } from '../middlewares/auth.js';


export function setupCaseRoutes(dbClient: NodePgDatabase<typeof schema>): Router {
    const router = Router();

    const casesController = new CasesController(dbClient);

    router.post('/', authMiddleware, casesController.createCase.bind(casesController));
    router.get('/', authMiddleware, casesController.getAllCases.bind(casesController));
    router.get('/:caseId', casesController.getCase.bind(casesController));

    return router;
}