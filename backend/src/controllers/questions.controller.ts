import { and, asc, eq } from "drizzle-orm";
import { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Request, Response } from "express";
import { questions } from "../db/schema/questions.schema.js";
import * as schema from '../db/schema/schema.js';
import { cases } from "../db/schema/schema.js";


// routes -->  status of ques gen pipline
    //            getall ques 
    //            change order/priprity
    //            create new question
    //            get ques info
    //            
    // case -> (all ques)  ques pack - json formate
    // get all for case  -> get pack for case
    // case  -> ques 
    // select pack wher pa

export class QuestionsController {
    private dbClient: NodePgDatabase<typeof schema>;

    constructor(dbClient: NodePgDatabase<typeof schema>) {
        this.dbClient = dbClient;
    }

    async getQuesGenStatus(req: Request, res: Response) {
        const userId = req.userId;
        
        // here we use redis to get update or status
    }
            
    // endpoint -> GET : /api/questions/:caseId
    async getAllQuestions(req: Request, res: Response) {
        const { caseId } = req.params as { caseId: string };
        const userId = req.userId as string;

        try {
            const cnt = await this.dbClient.select().from(cases).where(and(eq(cases.id, caseId as string), eq(cases.ownerId, userId)))
            if(!cnt){
                res.status(400).json({
                    error: "Bad Request", 
                    message: "User provide bad request"
                })
            }
            const ques = await this.dbClient.select().from(questions).where(eq(questions.caseId, caseId as string)).orderBy(asc(questions.priority))

            return res.status(200).json({
                message: "success",
                questionsCount: ques.length,
                data: ques
            })
        } catch (error) {
            res.status(500).json({ 
                error: "Internal server error",
                message: "Failed to retrieve cases" 
            });
        } 
    }
    // endpoint -> POST : /api/questions/{quesId}/change_priority
    // request body { 
    //    new_priority:number
    //  }
    async changeQuesOrder(req: Request, res: Response){
        const userId = req.userId  // use this for authorisied updates
        const { quesId } = req.params as { quesId: string }
        const { new_priority } = req.body

        // change priority to number

        try {
            const result = await this.dbClient.update(questions).set({priority: new_priority}).where(eq(questions.id, quesId as string));
            if(result.rowCount != 0){
                res.status(400).json({ 
                    error: "Bad request",
                    message: "Invalid quesId or user" 
                });
            }
            res.status(200).json({
                message: "success"
            })
        } catch (error) {
            res.status(500).json({ 
                error: "Internal server error",
                message: "Failed to update priority" 
            });
        }
    }

    // endpoint -> POST : /api/questions
    // request body { 
    //    question_text: string,
    //    priority : number,
    //    caseId: string,
    //    
    //  }
    async createNewQues(req: Request, res: Response) {
        const userId = req.userId as string;
        const {question_text, priority, caseId } = req.body;

        try {
            const result = await this.dbClient.insert(questions).values({
                caseId: caseId,
                authorId: "user",
                text: question_text,
                priority: priority,
            }).returning();

            res.status(201).json({
                message: "success",
                data: result
            })
        } catch (error) {
            res.status(500).json({ 
                error: "Internal server error",
                message: "Failed to add question" 
            });
        }
    }

    // endpoint -> GET : /api/questions/:quesId
    async getQuesInfo(req: Request, res: Response) {
        const { quesId } = req.params as { quesId: string }

        try {
            const ans = await this.dbClient.select().from(questions).where(eq(questions.id, quesId as string)).limit(1);

            res.status(201).json({
                message: "success",
                data: ans
            })
        } catch (error) {
            res.status(500).json({ 
                error: "Internal server error",
                message: "Failed to retrive question info" 
            });
        }
    }
}
