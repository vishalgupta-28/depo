import { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Request, Response } from "express";
import * as schema from '../db/schema/schema.js';

export class JobsController {
    private dbClient: NodePgDatabase<typeof schema>;

    constructor(dbClient: NodePgDatabase<typeof schema>) {
        this.dbClient = dbClient;
    }

    async status(req: Request, res: Response) {
        // const { jobId } = req.params;
        // const job = await prisma.job.findUnique({ where: { id: jobId } });
        // if (!job) return res.status(404).json({ error: 'job not found' });
        // res.json({ job_id: job.id, status: job.status, progress: job.progress, result: job.result, error: job.error });
    }
}