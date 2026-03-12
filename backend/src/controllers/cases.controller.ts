import { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { cases } from "../db/schema/cases.schema.js";
import * as schema from '../db/schema/schema.js';
import { logger } from "../utils/logger.js";

export class CasesController {
    private dbClient: NodePgDatabase<typeof schema>;

    constructor(dbClient: NodePgDatabase<typeof schema>) {
        this.dbClient = dbClient;
    }

    async createCase(req: Request, res: Response) {
        try {
            // Get userId from authenticated request
            const userId = req.userId;

            if (!userId) {
                return res.status(401).json({ 
                    error: "Unauthorized", 
                    message: "User not authenticated" 
                });
            }

            // Get case data from request body
            const { title, description, jurisdiction } = req.body;

            // Validate required fields
            if (!title) {
                return res.status(400).json({ 
                    error: "Bad request", 
                    message: "Title is required" 
                });
            }

            // Create case in DB with user's id as ownerId
            const [newCase] = await this.dbClient.insert(cases).values({
                title,
                description,
                ownerId: userId,
                jurisdiction,
            }).returning();

            logger.info(`Case created with ID: ${newCase.id} by User ID: ${userId}`);

            res.status(201).json({ 
                message: "Case created successfully", 
                case: newCase 
            });
        } catch (error) {
            res.status(500).json({ 
                error: "Internal server error",
                message: "Failed to create case" 
            });
        }
    }

    async getCase(req: Request, res: Response) {
        const { caseId } = req.params;

        // fetch case from DB - TODO: implement actual DB logic

        // if (!c) return res.status(404).json({ error: "not found" });
        res.json({ /* case data */ });
    }

    async getAllCases(req: Request, res: Response) {
        try {
            // Get userId from authenticated request
            const userId = req.userId;

            if (!userId) {
                return res.status(401).json({ 
                    error: "Unauthorized", 
                    message: "User not authenticated" 
                });
            }

            // Fetch all cases for this user by ownerId
            const userCases = await this.dbClient
                .select()
                .from(cases)
                .where(eq(cases.ownerId, userId));

            res.status(200).json({ 
                message: "Cases retrieved successfully",
                userId: userId,
                cases: userCases 
            });
        } catch (error) {
            res.status(500).json({ 
                error: "Internal server error",
                message: "Failed to retrieve cases" 
            });
        }
    }
}
