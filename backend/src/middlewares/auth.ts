import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Config } from "../config/config.js";

interface JwtPayload {
    userid: string;
    email: string;
    name: string;
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
    try {
        // Get token from Authorization header
        const authHeader = req.headers.authorization;
        
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ 
                error: "Unauthorized", 
                message: "No token provided" 
            });
        }

        // Extract token from "Bearer <token>"
        const token = authHeader.substring(7);

        // Verify JWT token
        const decoded = jwt.verify(token, Config.jwtSecret) as JwtPayload;

        // Validate all required fields are present in token
        if (!decoded.userid || !decoded.email || !decoded.name) {
            return res.status(401).json({ 
                error: "Unauthorized", 
                message: "Invalid token: missing required fields" 
            });
        }

        // Attach user info to request
        req.userId = decoded.userid;
        req.userEmail = decoded.email;
        req.userName = decoded.name;

        // Continue to next middleware/controller
        next();
    } catch (error) {
        if (error instanceof jwt.JsonWebTokenError) {
            return res.status(401).json({ 
                error: "Unauthorized", 
                message: "Invalid token" 
            });
        }
        if (error instanceof jwt.TokenExpiredError) {
            return res.status(401).json({ 
                error: "Unauthorized", 
                message: "Token expired" 
            });
        }
        
        return res.status(500).json({ 
            error: "Internal server error",
            message: "Authentication failed" 
        });
    }
}