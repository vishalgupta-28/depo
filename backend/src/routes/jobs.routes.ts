import { Router } from 'express';
import { JobsController} from '../controllers/jobs.controller.js';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
// import { Queue } from 'bullmq';
import * as schema from '../db/schema/schema.js';


export function setupJobsRoutes(dbClient: NodePgDatabase<typeof schema>): Router {
    const router = Router();

    const jobsController = new JobsController(dbClient);

    router.get('/jobs/:jobId', jobsController.status.bind(jobsController));

    return router;
}