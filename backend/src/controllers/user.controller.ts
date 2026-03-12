import { NodePgDatabase } from "drizzle-orm/node-postgres";
import { Request, Response } from "express";
import { users } from "../db/schema/users.schema.js";
import * as schema from '../db/schema/schema.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { eq } from "drizzle-orm";

export class UsersController {
    private dbClient: NodePgDatabase<typeof schema>;

    constructor(dbClient: NodePgDatabase<typeof schema>) {
        this.dbClient = dbClient;
    }

    async createUser(req: Request, res: Response) {
        const { username, email, password } = req.body;

        const hashedPassword = await bcrypt.hash(password, 10);

        try {
            // create user in DB
            const newUser = await this.dbClient.insert(users).values({
                name: username,
                email: email,
                password: hashedPassword,
                role: 'user',
            }).returning();
             const payload={
                userid:newUser[0].id,
                email: email,
                name: username
             }
            const token = jwt.sign(payload , process.env.JWT_SECRET as string);

            res.status(201).json({ message: "user created",token});
        } catch (error) {
            res.status(500).json({ error: "internal server error" });
        }
    }

    async loginUser(req: Request , res : Response){
        const {email , password} = req.body;

        try{
            const user = await this.dbClient.select().from(users).where(eq(users.email , email));
            if(!user){
                return res.status(401).json({error: "invalid credentials"});
            }

            const isPasswordValid = await bcrypt.compare(password , user[0].password);
            if(!isPasswordValid){
                return res.status(401).json({error: "invalid credentials"});
            }

            const payload = {
                userid: user[0].id,
                email: user[0].email,
                name: user[0].name
            }
            const token = jwt.sign(payload, process.env.JWT_SECRET as string);
            res.status(200).json({message: "login successful", token});

            
        }catch(error){
            res.status(500).json({error: "internal server error"});
        }
    }
}