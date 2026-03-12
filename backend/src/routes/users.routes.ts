import { Router } from 'express';
import { UsersController } from '../controllers/user.controller.js'; 
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema/schema.js';
import { CasesController } from '../controllers/cases.controller.js';


export function setupUserRoutes(dbClient: NodePgDatabase<typeof schema>): Router {
    const router = Router();

    const usersController = new UsersController(dbClient);

    router.post('/signup', usersController.createUser.bind(usersController));
    // router.get('/:userId', usersController.getUser.bind(usersController));

    router.post('/login', usersController.loginUser.bind(usersController));

    return router;
}